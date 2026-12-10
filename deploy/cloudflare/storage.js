import mergeAliasesSql from '../../src/db/mergeCatalogueAliases.sql'

// Cloudflare SQLite rejects TEMP tables. These scratch tables are created
// and dropped inside the same import transaction.
const mergeAliases = mergeAliasesSql.replaceAll('CREATE TEMP TABLE', 'CREATE TABLE')
  .split(/;\s*(?=\n|$)/).filter(statement => statement.trim())
const backupKey = 'workoutbuddy-backups'

export function initializeStorage(storage, seed) {
  const { sql } = storage
  const installed = sql.exec("SELECT 1 FROM sqlite_schema WHERE name = 'schema_version'").toArray().length > 0
  if (!installed) {
    storage.transactionSync(() => {
      for (const statement of seed.schema) sql.exec(statement).toArray()
      for (const [statement, ...parameters] of seed.rows) sql.exec(statement, ...parameters).toArray()
    })
  }
  const { version } = sql.exec('SELECT MAX(version) AS version FROM schema_version').one()
  if (version !== seed.schemaVersion) {
    throw new Error(`Unsupported WorkoutBuddy schema ${version}. Expected ${seed.schemaVersion}.`)
  }
}

export function createDataOperations(storage) {
  const readBackups = () => storage.kv.get(backupKey) ?? []
  return {
    async backup({ force = false } = {}) {
      const now = new Date().toISOString()
      const date = now.slice(0, 10)
      if (!force && readBackups().some(item => item.name.startsWith(date))) return
      const bookmark = await storage.getCurrentBookmark()
      const existing = readBackups()
      if (!force && existing.some(item => item.name.startsWith(date))) return
      const name = `${force ? now : date}-${crypto.randomUUID().slice(0, 8)}`
      storage.kv.put(backupKey, [{ name, bookmark }, ...existing].slice(0, 7))
    },
    listBackups: () => readBackups().map(item => item.name),
    findBookmark: name => readBackups().find(item => item.name === name)?.bookmark,
    mergeAliases(db) {
      for (const statement of mergeAliases) db.exec(statement)
    },
  }
}

export async function scheduleStoredRestore(storage, operations, name) {
  const bookmark = operations.findBookmark(name)
  if (!bookmark) return false
  await storage.onNextSessionRestoreBookmark(bookmark)
  return true
}
