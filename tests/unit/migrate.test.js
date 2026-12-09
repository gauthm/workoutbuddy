import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { migrate } from '../../src/db/migrate.js'
import { retiredSettings } from '../helpers/retired-coach.js'

function createMemoryDb() {
  const db = new Database(':memory:')
  db.pragma('foreign_keys = ON')
  return db
}

describe('T1.2 — Migrations', () => {
  it('applies all 19 migrations to a fresh DB', () => {
    const db = createMemoryDb()
    migrate(db)
    const versions = db.prepare('SELECT version FROM schema_version ORDER BY version').all()
    assert.deepEqual(versions.map(r => r.version), Array.from({ length: 19 }, (_, index) => index + 1))
  })

  it('migration 019 removes coach data and preserves training and ordinary settings', (t) => {
    const db = createMemoryDb()
    t.after(() => db.close())
    // Let the real migrator build the 018 schema by temporarily marking 019 as applied.
    db.exec(`
      CREATE TABLE schema_version (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO schema_version (version) VALUES (19);
    `)
    migrate(db)
    db.exec(`
      DELETE FROM schema_version WHERE version = 19;
      INSERT INTO exercise (id, name_fr, name_en, category, movement_pattern, primary_muscles)
        VALUES ('fixture', 'Test', 'Test', 'strength', 'hinge', '[]');
      INSERT INTO program (id, name, goal, level, days_per_week, is_active)
        VALUES (1, 'Current', 'strength', 'beginner', 1, 1);
      INSERT INTO session (id, program_id, name, scheduled_date, status, completed_at)
        VALUES (1, 1, 'Training', '2026-10-01', 'completed', '2026-10-01 10:00:00');
      INSERT INTO session_exercise (id, session_id, exercise_id) VALUES (1, 1, 'fixture');
      INSERT INTO set_log (session_exercise_id, set_number, weight_kg, reps, is_completed)
        VALUES (1, 1, 20, 10, 1);
      INSERT INTO exercise_progression (exercise_id, current_weight_kg, last_session_id)
        VALUES ('fixture', 22, 1);
      INSERT INTO coach_conversation (id, title) VALUES (1, 'Legacy');
      INSERT INTO coach_message (conversation_id, role, content) VALUES (1, 'user', 'Legacy message');
      INSERT INTO equipment_advice (signal_type, exercise_id, signal_data)
        VALUES ('max_load_reached', 'fixture', '{}');
      UPDATE settings SET value = '"lb"' WHERE key = 'unit';
    `)
    const insert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)')
    for (const [key, value] of Object.entries(retiredSettings)) insert.run(key, JSON.stringify(value))
    const tables = ['exercise', 'program', 'session', 'session_exercise', 'set_log', 'exercise_progression']
    const snapshot = () => tables.map(table => db.prepare(`SELECT * FROM ${table}`).all())
    const before = snapshot()
    const schema = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name = ?")
    const readSetting = db.prepare('SELECT value FROM settings WHERE key = ?')

    migrate(db)
    assert.ok(db.prepare('SELECT version FROM schema_version WHERE version = 19').get())
    for (const table of ['coach_message', 'coach_conversation', 'equipment_advice']) {
      assert.equal(schema.get(table), undefined, table)
    }
    for (const key of Object.keys(retiredSettings)) assert.equal(readSetting.get(key), undefined, key)
    assert.equal(JSON.parse(readSetting.get('unit').value), 'lb')
    assert.deepEqual(snapshot(), before)
    assert.deepEqual(db.pragma('foreign_key_check'), [])
    migrate(db)
    assert.deepEqual(snapshot(), before)
  })

  it('is idempotent — rerunning migrate() raises no error', () => {
    const db = createMemoryDb()
    migrate(db)
    assert.doesNotThrow(() => migrate(db))
  })

  it('creates the exercise table', () => {
    const db = createMemoryDb()
    migrate(db)
    const row = db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='exercise'"
    ).get()
    assert.ok(row)
  })

  it('inserts default settings', () => {
    const db = createMemoryDb()
    migrate(db)
    const row = db.prepare("SELECT value FROM settings WHERE key='unit'").get()
    assert.equal(JSON.parse(row.value), 'kg')
  })

  it('enables foreign keys', () => {
    const db = createMemoryDb()
    db.pragma('foreign_keys = ON')
    migrate(db)
    // Inserting a session_exercise with an invalid session_id must fail
    migrate(db)
    assert.throws(() => {
      db.prepare(
        "INSERT INTO session_exercise (session_id, exercise_id) VALUES (9999, 'x')"
      ).run()
    })
  })
})
