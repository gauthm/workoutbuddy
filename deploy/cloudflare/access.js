const TEAM_DOMAIN = /^(?:https:\/\/)?([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.cloudflareaccess\.com)\/?$/i;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const RSA = 'RSASSA-PKCS1-v1_5';
const KEY_TTL_MS = 5 * 60_000;
const UNKNOWN_KEY_COOLDOWN_MS = 30_000;
const MAX_TOKEN_LENGTH = 16_384;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const decoded = atob(base64);
  if (btoa(decoded).replace(/=+$/, '') !== base64) {
    throw new Error('Non-canonical base64url');
  }
  return Uint8Array.from(decoded, char => char.charCodeAt(0));
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseToken(token) {
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || !parts.every(part => BASE64URL.test(part))) return null;

  const [headerPart, claimsPart, signaturePart] = parts;
  try {
    const header = JSON.parse(decoder.decode(decodeBase64Url(headerPart)));
    const claims = JSON.parse(decoder.decode(decodeBase64Url(claimsPart)));
    if (!isObject(header) || !isObject(claims) || header.alg !== 'RS256'
      || typeof header.kid !== 'string' || !header.kid || header.kid.length > 128
      || Object.hasOwn(header, 'crit') || Object.hasOwn(header, 'b64')) return null;

    return {
      kid: header.kid,
      claims,
      data: encoder.encode(`${headerPart}.${claimsPart}`),
      signature: decodeBase64Url(signaturePart),
    };
  } catch {
    return null;
  }
}

function validLifetime({ exp, nbf, iat }, now) {
  return Number.isFinite(exp) && exp > now
    && (nbf === undefined || (Number.isFinite(nbf) && nbf <= now))
    && (iat === undefined || (Number.isFinite(iat) && iat <= now));
}

async function loadKeys(fetcher, issuer) {
  const response = await fetcher(`${issuer}/cdn-cgi/access/certs`, { redirect: 'manual' });
  if (!response.ok || response.redirected) throw new Error('Access JWKS request failed');

  const jwks = await response.json();
  if (!Array.isArray(jwks?.keys) || jwks.keys.length === 0) {
    throw new Error('Access JWKS contains no keys');
  }

  const keys = new Map();
  for (const jwk of jwks.keys) {
    if (!isObject(jwk) || jwk.kty !== 'RSA' || (jwk.alg !== undefined && jwk.alg !== 'RS256')
      || (jwk.use !== undefined && jwk.use !== 'sig')
      || typeof jwk.kid !== 'string' || !jwk.kid || keys.has(jwk.kid)
      || Object.hasOwn(jwk, 'd')) {
      throw new Error('Invalid Access signing key');
    }

    const key = await crypto.subtle.importKey('jwk', jwk, { name: RSA, hash: 'SHA-256' }, false, ['verify']);
    if (!(key.algorithm.modulusLength >= 2048)) throw new Error('Access signing key is too short');
    keys.set(jwk.kid, key);
  }
  return keys;
}

// Keep one verifier per Worker isolate and configuration to reuse imported keys.
// Invalid assertions return false. Configuration and JWKS failures propagate.
export function createAccessVerifier({ teamDomain, audience, allowedEmail, fetcher = fetch }) {
  const domain = typeof teamDomain === 'string' && TEAM_DOMAIN.exec(teamDomain)?.[1];
  if (!domain || /\s/.test(teamDomain)) throw new TypeError('Invalid Access team domain');
  if (typeof audience !== 'string' || !/^[^\s]+$/.test(audience) || audience !== audience.trim()) {
    throw new TypeError('Invalid Access audience');
  }
  if (typeof allowedEmail !== 'string' || !/^[^\s@]+@[^\s@]+$/.test(allowedEmail)
    || allowedEmail !== allowedEmail.trim()) {
    throw new TypeError('Invalid Access email');
  }
  if (typeof fetcher !== 'function') throw new TypeError('Invalid Access JWKS fetcher');

  const issuer = `https://${domain.toLowerCase()}`;
  let cache;
  let refreshAfter = 0;

  async function getKey(kid) {
    const now = Date.now();
    if (cache && now < cache.expiresAt) {
      if (cache.keys.has(kid)) return cache.keys.get(kid);
      if (now < refreshAfter) return undefined;
      refreshAfter = now + UNKNOWN_KEY_COOLDOWN_MS;
    }

    // Share completed keys only. A Worker fetch belongs to its initiating request.
    const keys = await loadKeys(fetcher, issuer);
    if (!cache || now >= cache.loadedAt) {
      cache = { keys, loadedAt: now, expiresAt: now + KEY_TTL_MS };
    }
    return cache.keys.get(kid);
  }

  return async request => {
    const jwt = parseToken(request.headers.get('Cf-Access-Jwt-Assertion'));
    if (!jwt) return false;

    const { claims } = jwt;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== issuer || claims.email !== allowedEmail
      || (claims.type !== undefined && claims.type !== 'app')
      || !audiences.every(value => typeof value === 'string') || !audiences.includes(audience)
      || !validLifetime(claims, Date.now() / 1000)) return false;

    const key = await getKey(jwt.kid);
    if (!key || !await crypto.subtle.verify(RSA, key, jwt.signature, jwt.data)) return false;
    return validLifetime(claims, Date.now() / 1000);
  };
}
