import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { createAccessVerifier } from '../../deploy/cloudflare/access.js';

const issuer = 'https://workoutbuddy.cloudflareaccess.com';
const audience = 'workoutbuddy-audience';
const email = 'owner@example.com';
const options = { teamDomain: issuer, audience, allowedEmail: email };
const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

let original;
let rotated;

async function signingKey(kid) {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({
    ...algorithm,
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
  }, true, ['sign', 'verify']);
  const jwk = { ...await crypto.subtle.exportKey('jwk', publicKey), kid, use: 'sig' };
  return { privateKey, jwk };
}

before(async () => {
  [original, rotated] = await Promise.all([signingKey('original'), signingKey('rotated')]);
});

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

async function assertion({ claims, header, signer = original } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const data = [
    encode({ alg: 'RS256', kid: signer.jwk.kid, typ: 'JWT', ...header }),
    encode({ iss: issuer, aud: [audience], email, exp: now + 600, nbf: now, iat: now, type: 'app', ...claims }),
  ].join('.');
  const signature = await crypto.subtle.sign(algorithm, signer.privateKey, Buffer.from(data));
  return `${data}.${Buffer.from(signature).toString('base64url')}`;
}

function request(token, headers = {}) {
  return new Request('https://training.example.com/api/v1/settings', {
    headers: token === undefined ? headers : { ...headers, 'Cf-Access-Jwt-Assertion': token },
  });
}

function jwks(...keys) {
  return Response.json({ keys });
}

test('verifies signed Access assertions and reuses the configured team keys', async () => {
  let fetches = 0;
  const verify = createAccessVerifier({
    ...options,
    teamDomain: 'workoutbuddy.cloudflareaccess.com',
    fetcher: async (url, init) => {
      fetches++;
      assert.equal(url, `${issuer}/cdn-cgi/access/certs`);
      assert.deepEqual(init, { redirect: 'manual' });
      return jwks(original.jwk);
    },
  });

  assert.equal(await verify(request(await assertion(), { 'Cf-Access-Authenticated-User-Email': 'other@example.com' })), true);
  assert.equal(await verify(request(await assertion({ claims: { aud: ['other', audience] } }))), true);
  assert.equal(await verify(request(await assertion({ claims: { aud: audience, nbf: undefined, iat: undefined } }))), true);
  assert.equal(fetches, 1);
});

test('rejects bare identity headers, cookie fallbacks, malformed tokens and unsupported JOSE headers', async () => {
  const verify = createAccessVerifier({ ...options, fetcher: () => assert.fail('Unexpected JWKS request') });
  const token = await assertion();
  assert.equal(await verify(request(undefined, {
    'Cf-Access-Authenticated-User-Email': email,
    Cookie: `CF_Authorization=${token}`,
    Authorization: `Bearer ${token}`,
  })), false);
  for (const invalid of ['', 'a.b.c', `${token}=`, `${token}, ${token}`, `${token}.extra`,
    await assertion({ header: { alg: 'none' } }),
    await assertion({ header: { alg: 'HS256' } }),
    await assertion({ header: { kid: undefined } }),
    await assertion({ header: { kid: 7 } }),
    await assertion({ header: { crit: ['example'] } }),
    await assertion({ header: { b64: false } }),
  ]) {
    assert.equal(await verify(request(invalid)), false);
  }
});

test('rejects signed claims for another team, application or identity and enforces token lifetime', async () => {
  const now = Math.floor(Date.now() / 1000);
  const verify = createAccessVerifier({ ...options, fetcher: () => assert.fail('Unexpected JWKS request') });
  for (const claims of [
    { iss: 'https://other.cloudflareaccess.com' }, { iss: `${issuer}/` },
    { aud: ['wrong'] }, { aud: [audience, null] }, { aud: undefined },
    { email: 'intruder@example.com' }, { email: undefined }, { type: 'org' },
    { exp: now }, { exp: undefined }, { exp: String(now + 600) },
    { nbf: now + 120 }, { nbf: null }, { iat: now + 120 }, { iat: '0' },
  ]) {
    const token = await assertion({ claims });
    assert.equal(await verify(request(token, { 'Cf-Access-Authenticated-User-Email': email })), false);
  }
});

test('rejects altered claims and signatures even when tokens advertise other key material', async () => {
  const verify = createAccessVerifier({
    ...options,
    fetcher: async url => {
      assert.equal(url, `${issuer}/cdn-cgi/access/certs`);
      return jwks(original.jwk);
    },
  });
  const forged = await assertion({
    signer: rotated,
    header: { kid: original.jwk.kid, jwk: rotated.jwk, jku: 'https://untrusted.example/keys' },
  });
  assert.equal(await verify(request(forged)), false);

  const token = await assertion({ claims: { email: 'intruder@example.com' } });
  const [headerPart, claimsPart, signature] = token.split('.');
  const claims = JSON.parse(Buffer.from(claimsPart, 'base64url'));
  assert.equal(await verify(request(`${headerPart}.${encode({ ...claims, email })}.${signature}`)), false);
});

test('refreshes for rotation, throttles unknown keys and discards expired cached keys', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  let fetches = 0;
  let published = [original.jwk];
  const verify = createAccessVerifier({
    ...options,
    fetcher: async () => {
      fetches++;
      return jwks(...published);
    },
  });

  const originalToken = await assertion();
  assert.equal(await verify(request(originalToken)), true);
  published = [rotated.jwk, original.jwk];
  assert.equal(await verify(request(await assertion({ signer: rotated }))), true);
  assert.equal(await verify(request(originalToken)), true);
  assert.equal(await verify(request(await assertion({ header: { kid: 'unknown' } }))), false);
  assert.equal(fetches, 2);

  t.mock.timers.tick(30_000);
  assert.equal(await verify(request(await assertion({ header: { kid: 'still-unknown' } }))), false);
  assert.equal(fetches, 3);

  published = [rotated.jwk];
  t.mock.timers.tick(300_000);
  assert.equal(await verify(request(originalToken)), false);
  assert.equal(await verify(request(await assertion({ signer: rotated }))), true);
  assert.equal(fetches, 4);
});

test('fails closed on unavailable, redirected or malformed JWKS and retries expired keys', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  let response = () => jwks(original.jwk);
  const verify = createAccessVerifier({ ...options, fetcher: async () => response() });
  const token = await assertion();
  assert.equal(await verify(request(token)), true);
  t.mock.timers.tick(300_000);

  response = () => { throw new Error('network outage'); };
  await assert.rejects(verify(request(token)), /network outage/);
  response = () => new Response(null, { status: 503 });
  await assert.rejects(verify(request(token)), /JWKS request failed/);
  response = () => Response.redirect('https://untrusted.example/keys', 302);
  await assert.rejects(verify(request(token)), /JWKS request failed/);
  response = () => ({ ok: true, redirected: true });
  await assert.rejects(verify(request(token)), /JWKS request failed/);
  response = () => jwks();
  await assert.rejects(verify(request(token)), /contains no keys/);
  response = () => jwks(original.jwk, original.jwk);
  await assert.rejects(verify(request(token)), /Invalid Access signing key/);
  response = () => jwks(original.jwk);
  assert.equal(await verify(request(token)), true);
});

test('rejects a token that expires while verification keys are loading', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: 1_800_000_000_000 });
  const verify = createAccessVerifier({
    ...options,
    fetcher: async () => {
      t.mock.timers.tick(1_000);
      return jwks(original.jwk);
    },
  });
  assert.equal(await verify(request(await assertion({ claims: { exp: Date.now() / 1000 + 1 } }))), false);
});

test('requires a single canonical Cloudflare team host and explicit identity configuration', () => {
  for (const teamDomain of [
    '', 'cloudflareaccess.com', 'https://other.example', 'http://workoutbuddy.cloudflareaccess.com',
    `${issuer}:443`, `${issuer}/certs`, `${issuer}?`, `${issuer}#`, `${issuer}.evil.example`,
    `${issuer}\n`, 'https://user@workoutbuddy.cloudflareaccess.com', 'one.two.cloudflareaccess.com',
  ]) {
    assert.throws(() => createAccessVerifier({ ...options, teamDomain }), /Invalid Access team domain/);
  }
  assert.throws(() => createAccessVerifier({ ...options, audience: '' }), /Invalid Access audience/);
  assert.throws(() => createAccessVerifier({ ...options, allowedEmail: '' }), /Invalid Access email/);
});
