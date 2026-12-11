import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Isolated DB (AGENTS.md §3: never touch data/workoutbuddy.db)
process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wb-t41-')), 'test.db')

const { migrate }       = await import('../../src/db/migrate.js')
const { getDb }         = await import('../../src/db/database.js')
const { seedExercises } = await import('../../src/seed/seed.js')
migrate(getDb())
seedExercises(getDb())

const { app } = await import('../../server.js')

function addCompletedSession(scheduledDate, sets) {
  const db = getDb()
  const sessionId = db.prepare(`INSERT INTO session (name, status, scheduled_date, completed_at)
    VALUES ('Test', 'completed', ?, ?)`).run(scheduledDate, `${scheduledDate} 12:00:00`).lastInsertRowid
  const exerciseId = db.prepare('INSERT INTO session_exercise (session_id, exercise_id) VALUES (?, ?)')
    .run(sessionId, 'barbell_bench_press_medium_grip').lastInsertRowid
  const insert = db.prepare(`INSERT INTO set_log
    (session_exercise_id, set_number, weight_kg, reps, is_warmup, is_completed) VALUES (?, ?, ?, ?, ?, ?)`)
  sets.forEach(([weight, reps, warmup = 0, completed = 1], index) =>
    insert.run(exerciseId, index + 1, weight, reps, warmup, completed))
  return sessionId
}

describe('T4.1 — Stats API', () => {

  it('GET /stats/overview returns the expected structure', async () => {
    const res = await request(app).get('/api/v1/stats/overview')
    assert.equal(res.status, 200)
    assert.ok('total_sessions'      in res.body)
    assert.ok('current_week_streak' in res.body)
    assert.ok('longest_week_streak' in res.body)
    assert.ok('total_weeks_trained' in res.body)
    assert.ok('personal_records_count' in res.body)
  })

  it('GET /stats/streaks returns current and longest', async () => {
    const res = await request(app).get('/api/v1/stats/streaks')
    assert.equal(res.status, 200)
    assert.ok(typeof res.body.current_week_streak === 'number')
    assert.ok(typeof res.body.longest_week_streak === 'number')
  })

  it('GET /stats/volume returns a data array', async () => {
    const res = await request(app).get('/api/v1/stats/volume?weeks=4')
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.body.data))
  })

  it('GET /stats/volume?group_by=muscle returns entries with muscle', async () => {
    const res = await request(app).get('/api/v1/stats/volume?group_by=muscle&weeks=4')
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.body.data))
  })

  it('groups the selected calendar weeks across an ISO year boundary', async t => {
    t.mock.timers.enable({ apis: ['Date'], now: new Date('2021-01-05T12:00:00Z') })
    const ids = [
      addCompletedSession('2020-12-27', [[100, 1]]),
      addCompletedSession('2020-12-28', [[10, 5]]),
      addCompletedSession('2021-01-03', [[15, 2], [100, 1, 1], [100, 1, 0, 0]]),
      addCompletedSession('2021-01-04', [[20, 2]]),
      addCompletedSession('2021-01-06', [[100, 1]]),
    ]
    try {
      for (const grouping of ['week', 'muscle']) {
        const res = await request(app).get(`/api/v1/stats/volume?weeks=2&group_by=${grouping}`)
        assert.equal(res.status, 200)
        const expected = [
          { period: '2020-W53', volume_kg: 80, sets: 2 },
          { period: '2021-W01', volume_kg: 40, sets: 1 },
        ]
        assert.deepEqual(res.body.data, grouping === 'week' ? expected : expected.map(row => ({ ...row, muscle: 'chest' })))
      }
    } finally {
      for (const id of ids) getDb().prepare('DELETE FROM session WHERE id = ?').run(id)
    }
  })

  it('GET /stats/exercises/:id/progress returns data + formula', async () => {
    const res = await request(app)
      .get('/api/v1/stats/exercises/barbell_bench_press_medium_grip/progress?days=30')
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.body.data))
    assert.ok(typeof res.body.formula === 'string')
  })

  it('GET /stats/exercises/unknown/progress → 404', async () => {
    const res = await request(app).get('/api/v1/stats/exercises/nonexistent/progress')
    assert.equal(res.status, 404)
  })

  it('chooses the best actual series for the requested 1RM formula', async () => {
    const db = getDb()
    const { date } = db.prepare("SELECT date('now') AS date").get()
    const id = addCompletedSession(date, [[100, 1], [70, 12], [200, 1, 1], [200, 1, 0, 0]])
    try {
      const path = '/api/v1/stats/exercises/barbell_bench_press_medium_grip/progress'
      const epley = await request(app).get(path)
      assert.deepEqual(epley.body, {
        exercise_id: 'barbell_bench_press_medium_grip', formula: 'epley',
        data: [{ date, weight_kg: 100, reps: 1, estimated_1rm_kg: 100 }],
      })
      const brzycki = await request(app).get(path + '?formula=brzycki')
      assert.deepEqual(brzycki.body, {
        exercise_id: 'barbell_bench_press_medium_grip', formula: 'brzycki',
        data: [{ date, weight_kg: 70, reps: 12, estimated_1rm_kg: 100.8 }],
      })
      const settings = await request(app).put('/api/v1/settings').send({ rm_formula: 'brzycki' })
      assert.equal(settings.status, 200)
      const history = await request(app).get('/api/v1/exercises/barbell_bench_press_medium_grip/rm-history')
      assert.deepEqual(history.body.history, [{ date, estimated_1rm_kg: 100.8, formula: 'brzycki' }])
    } finally {
      db.prepare('DELETE FROM session WHERE id = ?').run(id)
      const settings = await request(app).put('/api/v1/settings').send({ rm_formula: 'epley' })
      assert.equal(settings.status, 200)
    }
  })

  it('GET /stats/personal-records returns an array', async () => {
    const res = await request(app).get('/api/v1/stats/personal-records')
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.body.records))
  })

  it('GET /bodyweight returns entries', async () => {
    const res = await request(app).get('/api/v1/bodyweight')
    assert.equal(res.status, 200)
    assert.ok(Array.isArray(res.body.entries))
  })

  it('POST /bodyweight creates an entry', async () => {
    const res = await request(app).post('/api/v1/bodyweight')
      .send({ date: '2025-07-01', weight_kg: 75.5 })
    assert.equal(res.status, 201)
    assert.equal(res.body.weight_kg, 75.5)
  })

  it('duplicate POST /bodyweight → 409', async () => {
    await request(app).post('/api/v1/bodyweight')
      .send({ date: '2025-07-02', weight_kg: 75.0 })
    const res = await request(app).post('/api/v1/bodyweight')
      .send({ date: '2025-07-02', weight_kg: 76.0 })
    assert.equal(res.status, 409)
  })
})
