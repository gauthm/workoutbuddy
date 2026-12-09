import { createHttpApp } from './src/httpApp.js'
import { createApiRoutes } from './src/apiRoutes.js'
import path from 'path'
import { fileURLToPath } from 'url'
import { getDb, getDbPath } from './src/db/database.js'
import { createBackup, listBackupFiles } from './src/db/backup.js'
import { migrate } from './src/db/migrate.js'
import { seedExercises } from './src/seed/seed.js'
import { mergeCatalogueAliases } from './src/services/catalogueCleanup.js'
import { scheduleWeeks } from './src/services/sessionScheduler.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const db = getDb()
const app = createHttpApp({
  staticDirectory: path.join(__dirname, 'public'),
  routes: createApiRoutes(db, {
    backup: options => createBackup(db, getDbPath(), options),
    listBackups: () => listBackupFiles(getDbPath()),
    mergeAliases: mergeCatalogueAliases,
  }),
})

// ── Startup ─────────────────────────────────────────────────
let httpServer
let stopping = false

function shutdown() {
  if (stopping) return
  stopping = true
  const finish = () => {
    db.close()
    process.exit(0)
  }
  if (!httpServer) return finish()
  httpServer.close(finish)
  httpServer.closeIdleConnections()
  // Allow active requests to finish before enforcing the shutdown deadline.
  setTimeout(() => { httpServer.closeAllConnections() }, 25_000).unref()
}

async function bootstrap() {
  migrate(db)
  seedExercises(db)

  try {
    const scheduled = scheduleWeeks(db)
    if (scheduled > 0) {
      console.log(`[scheduler] ${scheduled} session(s) scheduled at startup`)
    }
  } catch (err) {
    console.warn('[scheduler] Startup scheduling error:', err.message)
    // Non-blocking
  }

  // Precedence: environment variables > settings table > defaults
  const portRow = db.prepare("SELECT value FROM settings WHERE key='network_port'").get()
  const hostRow = db.prepare("SELECT value FROM settings WHERE key='network_host'").get()
  const port = process.env.PORT ? Number(process.env.PORT)
    : portRow ? JSON.parse(portRow.value) : 3000
  const host = process.env.HOST || (hostRow ? JSON.parse(hostRow.value) : '127.0.0.1')

  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid network port.')
  await new Promise((resolve, reject) => {
    const server = app.listen(port, host, resolve)
    httpServer = server
    server.requestTimeout = 60_000
    server.headersTimeout = 15_000
    server.keepAliveTimeout = 5_000
    server.maxHeadersCount = 100
    server.once('error', reject)
  })
  console.log(`WorkoutBuddy started → http://${host}:${port}`)
}

const isMain = process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isMain) {
  process.on('SIGTERM', shutdown)
  process.on('SIGINT', shutdown)
  bootstrap().catch(err => {
    console.error('Startup error:', err.message)
    process.exit(1)
  })
}

export { app } // for supertest
