import { createServer } from 'node:http'
import { httpServerHandler } from 'cloudflare:node'
import { DurableObject } from 'cloudflare:workers'
import { createApiRoutes } from '../../src/apiRoutes.js'
import { createHttpApp } from '../../src/httpApp.js'
import { browserSecurityHeaders, securityConfig } from '../../src/services/httpSecurity.js'
import { createSqliteAdapter } from '../cloudflare-prototype/sqlite.js'
import { createAccessVerifier } from './access.js'
import { createDataOperations, initializeStorage, scheduleStoredRestore } from './storage.js'
import seed from './.generated/seed.json' with { type: 'json' }

const publicFiles = new Set(['/sw.js', '/offline.html'])
const accessVerifiers = new WeakMap()

export class WorkoutTraining extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const security = securityConfig({ NODE_ENV: 'production', PUBLIC_ORIGIN: env.PUBLIC_ORIGIN })
    initializeStorage(ctx.storage, seed)
    const db = createSqliteAdapter(ctx.storage)
    this.dataOperations = createDataOperations(ctx.storage)
    const api = createHttpApp({ security, routes: createApiRoutes(db, this.dataOperations) })
    this.bridge = httpServerHandler(createServer(api))
  }

  fetch(request) {
    const pathname = new URL(request.url).pathname
    if (pathname === '/api/v1/admin/backups' && this.env.RECOVERY_ENABLED === '1') {
      if (request.method === 'GET') return Response.json({ backups: this.dataOperations.listBackups() })
      if (request.method === 'POST') return this.restore(request)
    }
    return this.bridge.fetch(request)
  }

  async restore(request) {
    if (request.headers.get('origin') !== this.env.PUBLIC_ORIGIN) {
      return Response.json({ error: 'CROSS_ORIGIN_FORBIDDEN' }, { status: 403 })
    }
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      return Response.json({ error: 'JSON_REQUIRED' }, { status: 415 })
    }
    let name
    try { name = (await request.json())?.name }
    catch { return Response.json({ error: 'INVALID_JSON' }, { status: 400 }) }
    if (typeof name !== 'string' || name.length > 64) {
      return Response.json({ error: 'INVALID_BACKUP' }, { status: 400 })
    }
    if (!await scheduleStoredRestore(this.ctx.storage, this.dataOperations, name)) {
      return Response.json({ error: 'BACKUP_NOT_FOUND' }, { status: 404 })
    }
    this.ctx.abort()
  }
}

function noStore(response, extraHeaders = {}) {
  const headers = new Headers(response.headers)
  headers.set('Cache-Control', 'no-store')
  for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value)
  return new Response(response.body, { status: response.status, headers })
}

function authorizationError(error, status) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function serve(request, env) {
  const url = new URL(request.url)
  if (url.origin !== env.PUBLIC_ORIGIN) return authorizationError('NOT_FOUND', 404)
  if (publicFiles.has(url.pathname)) return noStore(await env.ASSETS.fetch(request), browserSecurityHeaders(true))
  if (!request.headers.get('Cf-Access-Jwt-Assertion')) return authorizationError('AUTH_REQUIRED', 401)

  let verify = accessVerifiers.get(env)
  try {
    if (!verify) {
      verify = createAccessVerifier({
        teamDomain: env.ACCESS_TEAM_DOMAIN,
        audience: env.ACCESS_AUDIENCE,
        allowedEmail: env.ACCESS_ALLOWED_EMAIL,
      })
      accessVerifiers.set(env, verify)
    }
    if (!await verify(request)) return authorizationError('AUTH_REQUIRED', 401)
  } catch (error) {
    console.error('[Access]', error.message)
    return authorizationError('AUTH_UNAVAILABLE', 503)
  }

  if (url.pathname === '/auth/login') return noStore(Response.redirect(new URL('/', url), 302))
  if (url.pathname === '/auth/logout') {
    return noStore(Response.redirect(new URL('/cdn-cgi/access/logout', url), 302))
  }
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
    const response = await env.TRAINING.getByName('workoutbuddy').fetch(request)
    return noStore(response, { 'X-WorkoutBuddy-Logout': '/auth/logout' })
  }
  return noStore(await env.ASSETS.fetch(request), browserSecurityHeaders(true))
}

export default { fetch: serve }
