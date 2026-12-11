import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import request from 'supertest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { retiredSettings } from '../helpers/retired-coach.js'

// Isolated DB (otherwise shared file DB → race with other test files)
process.env.DB_PATH = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wb-t61-')), 'test.db')

const { getDb } = await import('../../src/db/database.js')
const { migrate } = await import('../../src/db/migrate.js')
migrate(getDb())

const { app } = await import('../../server.js')

describe('T6.1 — Complete Settings API', () => {

  // ── GET /settings ──────────────────────────────────────────
  describe('GET /settings', () => {
    it('returns 200 with all expected keys', async () => {
      const res = await request(app).get('/api/v1/settings')
      assert.equal(res.status, 200)
      const REQUIRED_KEYS = [
        'unit', 'rm_formula', 'default_rest_seconds', 'theme', 'language', 'keep_screen_awake',
        'network_host', 'network_port',
        'progression_failure_threshold', 'progression_weight_reduction_pct',
        'plateau_detection_sessions',
        'deload_auto_enabled', 'deload_frequency_weeks',
        'deload_load_reduction_pct', 'deload_volume_reduction_pct', 'deload_min_sets',
        'linear_increment_kg', 'linear_dumbbell_increment_kg',
        'bodyweight_display_days', 'timer_sound_enabled', 'timer_vibration_enabled',
        'show_rpe_field', 'show_rir_field', 'warmup_sets_count', 'auto_next_exercise',
      ]
      for (const key of REQUIRED_KEYS) {
        assert.ok(key in res.body, `Missing key: ${key}`)
      }
    })

    it('returns correct defaults', async () => {
      const res = await request(app).get('/api/v1/settings')
      assert.equal(res.body.unit,               'kg')
      assert.equal(res.body.rm_formula,         'epley')
      assert.equal(res.body.default_rest_seconds, 90)
      assert.equal(res.body.theme,              'dark')
      assert.equal(res.body.language,           'fr')
      assert.equal(res.body.keep_screen_awake, false)
    })
  })

  // ── PUT /settings ──────────────────────────────────────────
  describe('PUT /settings', () => {
    it('saves screen wake lock and rejects non-boolean values', async () => {
      const saved = await request(app).post('/api/v1/settings/save').send({settings:{keep_screen_awake:true}})
      assert.equal(saved.status, 200)
      assert.equal((await request(app).get('/api/v1/settings')).body.keep_screen_awake, true)
      const invalid = await request(app).put('/api/v1/settings').send({keep_screen_awake:'false'})
      assert.equal(invalid.status, 400)
      assert.equal((await request(app).get('/api/v1/settings')).body.keep_screen_awake, true)
      assert.equal((await request(app).put('/api/v1/settings').send({keep_screen_awake:false})).status, 200)
    })
    it('updates a valid string key', async () => {
      const res = await request(app).put('/api/v1/settings').send({ language: 'en' })
      assert.equal(res.status, 200)
      assert.equal(res.body.language, 'en')
      // Restore the default
      await request(app).put('/api/v1/settings').send({ language: 'fr' })
    })

    it('updates a boolean', async () => {
      const res = await request(app).put('/api/v1/settings').send({ show_rpe_field: true })
      assert.equal(res.status, 200)
      assert.equal(res.body.show_rpe_field, true)
      await request(app).put('/api/v1/settings').send({ show_rpe_field: false })
    })

    it('updates an in-range number', async () => {
      const res = await request(app).put('/api/v1/settings').send({ default_rest_seconds: 120 })
      assert.equal(res.status, 200)
      assert.equal(res.body.default_rest_seconds, 120)
      await request(app).put('/api/v1/settings').send({ default_rest_seconds: 90 })
    })

    it('rejects a value outside the enum → 400', async () => {
      const res = await request(app).put('/api/v1/settings').send({ unit: 'stones' })
      assert.equal(res.status, 400)
      assert.equal(res.body.error, 'VALIDATION_ERRORS')
      assert.ok(Array.isArray(res.body.details))
      assert.ok(res.body.details.length > 0)
    })

    it('rejects an out-of-range number → 400', async () => {
      const res = await request(app).put('/api/v1/settings').send({ default_rest_seconds: 5 })
      assert.equal(res.status, 400)
    })

    it('rejects an unknown key → 400', async () => {
      const res = await request(app).put('/api/v1/settings').send({ foobar_key: 'test' })
      assert.equal(res.status, 400)
    })

    it('network change → restart_required=true', async () => {
      const res = await request(app).put('/api/v1/settings').send({ network_port: 3001 })
      assert.equal(res.status, 200)
      assert.equal(res.body.restart_required, true)
      await request(app).put('/api/v1/settings').send({ network_port: 3000 })
    })

    it('non-network change → no restart_required', async () => {
      const res = await request(app).put('/api/v1/settings').send({ theme: 'light' })
      assert.equal(res.status, 200)
      assert.ok(!res.body.restart_required)
      await request(app).put('/api/v1/settings').send({ theme: 'dark' })
    })

    it('multiple keys in one request → all updated', async () => {
      const res = await request(app).put('/api/v1/settings').send({
        timer_sound_enabled:     true,
        timer_vibration_enabled: false,
        warmup_sets_count:       1,
      })
      assert.equal(res.status, 200)
      assert.equal(res.body.timer_sound_enabled,     true)
      assert.equal(res.body.timer_vibration_enabled, false)
      assert.equal(res.body.warmup_sets_count,        1)
      // Restore defaults
      await request(app).put('/api/v1/settings').send({
        timer_sound_enabled: true, timer_vibration_enabled: true, warmup_sets_count: 0
      })
    })
  })

})

describe('Atomic settings-page save',()=>{
 it('rejects inherited field names without saving other changes', async () => {
  const stored = getDb().prepare('SELECT key, value FROM settings ORDER BY key')
  const before = stored.all()
  const settings = { toString: 'unexpected', unit: 'lb' }
  const update = await request(app).put('/api/v1/settings').send(settings)
  const save = await request(app).post('/api/v1/settings/save').send({ settings })
  for (const response of [update, save]) {
   assert.equal(response.status, 400)
   assert.equal(response.body.error, 'VALIDATION_ERRORS')
  }
  assert.deepEqual(stored.all(), before)
 })

 it('saves general preferences and personal identity together and preserves unrelated data',async()=>{
  const db=getDb()
  db.prepare("UPDATE user_profile SET injury_notes='Preserve',fitness_level='intermediate',date_of_birth='1991-03-05' WHERE id=1").run()
  const result=await request(app).post('/api/v1/settings/save').send({settings:{unit:'lb',rm_formula:'brzycki'},profile:{display_name:'Alex',sex:'female'}})
  assert.equal(result.status,200)
  assert.equal(result.body.settings.unit,'lb')
  assert.equal(result.body.settings.rm_formula,'brzycki')
  assert.deepEqual(result.body.profile,{display_name:'Alex',sex:'female',date_of_birth:'1991-03-05'})
  assert.equal(result.body.restart_required,false)
  const identity=db.prepare('SELECT * FROM user_profile WHERE id=1').get()
  assert.equal(identity.injury_notes,'Preserve')
  assert.equal(identity.fitness_level,'intermediate')
  const network=await request(app).post('/api/v1/settings/save').send({settings:{network_host:'0.0.0.0'}})
  assert.equal(network.body.restart_required,true)
 })
 it('validates every group before any change and keeps all data after rejected saves',async()=>{
  const db=getDb()
  const snapshot=()=>({settings:db.prepare('SELECT * FROM settings ORDER BY key').all(),profile:db.prepare('SELECT * FROM user_profile WHERE id=1').get()})
  const before=snapshot()
  for(const body of [
   {settings:{unit:'kg'},profile:{date_of_birth:'1990-02-30'}},
   {settings:{network_port:0},profile:{display_name:'Unwanted'}},
   {settings:{unknown:1},profile:{display_name:'Unwanted'}},
   {settings:{unit:'kg'},profile:{fitness_level:'beginner'}},
   {settings:[]}, {profile:null}, {unexpected:1}, {}, [],
  ]){
   const result=await request(app).post('/api/v1/settings/save').send(body)
   assert.equal(result.status,400)
   assert.deepEqual(snapshot(),before)
  }
 })
})

describe('Retired coach API', () => {
  const routes = {
    get: ['/ai/conversations', '/ai/conversations/1/messages', '/ai/advice', '/settings/ai-models'],
    post: [
      '/ai/conversations', '/ai/chat', '/ai/apply-action', '/ai/apply-actions',
      '/ai/advice/1/dismiss', '/ai/advice/1/purchased', '/ai/generate-equipment-advice',
      '/settings/test-ai', '/settings/ai-models',
    ],
    patch: ['/ai/conversations/1'],
    delete: ['/ai/conversations/1'],
  }

  it('returns the standard JSON 404 for former coach and provider endpoints', async () => {
    for (const [method, paths] of Object.entries(routes)) {
      for (const path of paths) {
        const res = await request(app)[method]('/api/v1' + path)
        assert.equal(res.status, 404, `${method} ${path}`)
        assert.deepEqual(res.body, { error: 'NOT_FOUND' })
      }
    }
  })

  it('rejects retired settings through both write paths and omits them from reads', async () => {
    const stored = getDb().prepare('SELECT value FROM settings WHERE key = ?')
    for (const [key, value] of Object.entries(retiredSettings)) {
      const patch = { [key]: value }
      assert.equal((await request(app).put('/api/v1/settings').send(patch)).status, 400, key)
      assert.equal((await request(app).post('/api/v1/settings/save').send({ settings: patch })).status, 400, key)
      assert.equal(stored.get(key), undefined, key)
    }
    const res = await request(app).get('/api/v1/settings')
    assert.equal(res.status, 200)
    for (const key of Object.keys(retiredSettings)) assert.equal(Object.hasOwn(res.body, key), false, key)
  })
})
