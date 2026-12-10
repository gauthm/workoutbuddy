import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import express from 'express'
import request from 'supertest'
import { getDb } from '../../src/db/database.js'
import { migrate } from '../../src/db/migrate.js'
import { createDataRouter } from '../../src/routes/exportImport.js'
import { createSessionsRouter } from '../../src/routes/sessions.js'

process.env.DB_PATH = ':memory:'
const db = getDb()
migrate(db)

function api(backup, listBackups = () => []) {
  const app = express()
  app.use(express.json())
  app.use('/sessions', createSessionsRouter(db, backup))
  app.use(createDataRouter(db, { backup, listBackups, mergeAliases() {} }))
  return request(app)
}

function startSession() {
  return db.prepare(`
    INSERT INTO session (name, scheduled_date, status)
    VALUES ('Backup test', '2026-01-01', 'in_progress')
  `).run().lastInsertRowid
}

const readStatus = id => db.prepare('SELECT status FROM session WHERE id = ?').get(id)?.status

beforeEach(() => {
  db.prepare('DELETE FROM session').run()
})

for (const path of ['/import', '/reset-stats', '/reset-all', '/sessions/reset']) {
  test(`${path} waits for a forced backup and preserves data on rejection`, async () => {
    const id = startSession()
    const { promise: backup, reject } = Promise.withResolvers()
    const { promise: entered, resolve: recordOptions } = Promise.withResolvers()
    const client = api(options => {
      recordOptions(options)
      return backup
    })
    const sessionReset = path === '/sessions/reset'
    const body = path === '/import' ? (await client.get('/export')).body : { expected_status: 'in_progress' }
    if (path === '/import') body.data.sessions = []

    const response = client.post(sessionReset ? `/sessions/${id}/reset` : path).send(body).then(result => result)
    const options = await entered
    const statusWhilePending = readStatus(id)
    reject(new Error('Backup unavailable'))
    const result = await response

    assert.deepEqual(options, { force: true })
    assert.equal(statusWhilePending, 'in_progress')
    assert.equal(result.status, path === '/import' ? 400 : 500)
    assert.equal(result.body.error, path === '/import' ? 'INVALID_IMPORT_FORMAT' : 'INTERNAL_ERROR')
    assert.equal(readStatus(id), 'in_progress')
  })
}

test('session reset rechecks status after a pending backup', async () => {
  const id = startSession()
  const { promise: backup, resolve: finishBackup } = Promise.withResolvers()
  const { promise: entered, resolve: recordStart } = Promise.withResolvers()
  const client = api(() => {
    recordStart()
    return backup
  })
  const response = client.post(`/sessions/${id}/reset`)
    .send({ expected_status: 'in_progress' }).then(result => result)
  await entered
  db.prepare("UPDATE session SET status = 'completed' WHERE id = ?").run(id)
  finishBackup()

  const result = await response
  assert.equal(result.status, 409)
  assert.equal(result.body.error, 'SESSION_STATUS_CHANGED')
  assert.equal(readStatus(id), 'completed')
})

test('session reset retains the synchronous backup failure behavior on Node', async () => {
  const id = startSession()
  const response = await api(() => { throw new Error('Backup unavailable') })
    .post(`/sessions/${id}/reset`).send({ expected_status: 'in_progress' })
  assert.equal(response.status, 200)
  assert.equal(readStatus(id), 'planned')
})

test('completion commits before its backup and succeeds if the backup rejects', async () => {
  const id = startSession()
  let backupStatus
  const response = await api(async options => {
    assert.equal(options, undefined)
    backupStatus = readStatus(id)
    throw new Error('Backup unavailable')
  }).post(`/sessions/${id}/complete`)

  assert.equal(backupStatus, 'completed')
  assert.equal(response.status, 200)
  assert.equal(response.body.status, 'completed')
  assert.equal(readStatus(id), 'completed')
})

test('manual backup waits for creation and the async listing', async () => {
  const events = []
  const response = await api(async options => {
    assert.deepEqual(options, { force: true })
    await Promise.resolve()
    events.push('created')
  }, async () => {
    events.push('listed')
    return ['current', 'previous']
  }).post('/backup')

  assert.deepEqual(events, ['created', 'listed'])
  assert.equal(response.status, 200)
  assert.equal(response.body.backup_count, 2)
  assert.equal(response.body.latest, 'current')
})
