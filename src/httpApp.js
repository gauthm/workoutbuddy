import express from 'express'
import path from 'node:path'
import { securityConfig, securityHeaders, sameOriginApi, rateLimit, expensiveRequests } from './services/httpSecurity.js'

export function createHttpApp({ routes, security = securityConfig(), staticDirectory }) {
  const app = express()
  app.disable('x-powered-by')
  app.set('trust proxy', security.trustProxy)
  app.use(securityHeaders(security))
  app.use('/api', sameOriginApi(security), rateLimit({limit: 600}))
  app.use('/api/v1', expensiveRequests())

  app.use('/api/v1/import', express.json({ limit: '20mb', inflate: false }))
  app.use(express.json({ limit: '100kb', inflate: false }))
  // Keep the API's empty-body validation behavior when Express skips JSON parsing.
  app.use((req, _res, next) => {
    if (req.body === undefined) req.body = {}
    next()
  })
  if (staticDirectory) app.use(express.static(staticDirectory))

  for (const [prefix, router] of routes) app.use(prefix, router)

  if (staticDirectory) {
    app.get('/{*splat}', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next()
      if (path.extname(req.path)) return res.status(404).end()
      res.sendFile(path.join(staticDirectory, 'index.html'))
    })
  }

  app.use('/api', (_req, res) => res.status(404).json({ error: 'NOT_FOUND' }))
  app.use((err, _req, res, _next) => {
    if (res.headersSent) return _next(err)
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'PAYLOAD_TOO_LARGE' })
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'INVALID_JSON' })
    if (err.status === 415) return res.status(415).json({ error: 'UNSUPPORTED_ENCODING' })
    console.error('[HTTP]', err.message)
    res.status(500).json({ error: 'INTERNAL_ERROR' })
  })

  return app
}
