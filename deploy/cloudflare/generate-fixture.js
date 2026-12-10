import { parseArgs } from 'node:util'
import { migrate } from '../../src/db/migrate.js'
import { seedExercises } from '../../src/seed/seed.js'
import { initializeTemplateProgression } from '../../src/services/exerciseProgression.js'

// node generate-fixture.js --size grown --as-of 2026-01-05 > fixture.json
// The date anchors the synthetic calendar. Pass today's date for calendar checks.
const HISTORY_WEEKS = { empty: 0, small: 2, grown: 52 }
const TRAINING_DAYS = [0, 1, 2, 3, 4, 5]
const WORKOUTS = [
  { name: 'Push A', lifts: [['barbell_bench_press_medium_grip', 55], ['barbell_shoulder_press', 30], ['dumbbell_bench_press', 20]] },
  { name: 'Pull A', lifts: [['bent_over_barbell_row', 45], ['barbell_deadlift', 75], ['pullups', 0]] },
  { name: 'Legs A', lifts: [['barbell_squat', 65], ['barbell_lunge', 25], ['standing_barbell_calf_raise', 30]] },
  { name: 'Push B', lifts: [['dumbbell_bench_press', 20], ['barbell_shoulder_press', 30], ['close_grip_barbell_bench_press', 40]] },
  { name: 'Pull B', lifts: [['pullups', 0], ['bent_over_barbell_row', 45], ['barbell_deadlift', 75]] },
  { name: 'Legs B', lifts: [['barbell_lunge', 25], ['barbell_squat', 65], ['standing_barbell_calf_raise', 30]] },
]

const MAX_BINDINGS = 100 // SQLite-backed Durable Object limit per statement.
const quoteIdentifier = name => '"' + name.replaceAll('"', '""') + '"'

function dateOffset(date, days) {
  const utc = new Date(date + 'T12:00:00Z')
  utc.setUTCDate(utc.getUTCDate() + days)
  return utc.toISOString().slice(0, 10)
}

function startOfWeek(date) {
  const weekday = new Date(date + 'T12:00:00Z').getUTCDay()
  return dateOffset(date, -((weekday + 6) % 7))
}

function addTrainingFixture(db, anchor, weeks) {
  const currentMonday = startOfWeek(anchor)
  const weekday = (new Date(anchor + 'T12:00:00Z').getUTCDay() + 6) % 7
  const firstMonday = dateOffset(currentMonday, -weeks * 7)
  const createdAt = firstMonday + ' 08:00:00'
  const programId = Number(db.prepare(`
    INSERT INTO program (name, goal, level, days_per_week, is_active, current_week, started_on, created_at, updated_at)
    VALUES ('Synthetic six-day program', 'hypertrophy', 'intermediate', 6, 1, ?, ?, ?, ?)
  `).run(weeks + 1, firstMonday, createdAt, createdAt).lastInsertRowid)

  db.prepare('INSERT INTO program_plan (program_id, parameters) VALUES (?, ?)')
    .run(programId, JSON.stringify({ training_days: TRAINING_DAYS }))
  db.prepare(`
    UPDATE user_profile SET display_name = 'Synthetic Athlete', age = 32, weight_kg = 78,
      height_cm = 175, fitness_level = 'intermediate', primary_goal = 'hypertrophy',
      sessions_per_week = 6, session_duration_min = 45, onboarding_completed = 1 WHERE id = 1
  `).run()

  const equipment = db.prepare(`
    INSERT INTO equipment_item (category, name, weight_kg, count, created_at) VALUES (?, ?, ?, ?, ?)
  `)
  equipment.run('barbell', 'Synthetic barbell', 20, 1, createdAt)
  equipment.run('bench', 'Synthetic flat bench', null, 1, createdAt)
  equipment.run('rack', 'Synthetic squat rack', null, 1, createdAt)
  equipment.run('pullup_bar', 'Synthetic pull-up bar', null, 1, createdAt)
  for (const weight of [1.25, 2.5, 5, 10, 20]) {
    equipment.run('plate', `Synthetic ${weight} kg plate`, weight, 4, createdAt)
  }
  for (const weight of [15, 17.5, 20, 22.5, 25]) {
    equipment.run('dumbbell_fixed', `Synthetic ${weight} kg dumbbell`, weight, 2, createdAt)
  }

  const addTemplate = db.prepare(`
    INSERT INTO workout_template (program_id, name, day_of_week, order_index, created_at)
    VALUES (?, ?, ?, ?, ?)
  `)
  const addTemplateExercise = db.prepare(`
    INSERT INTO template_exercise (workout_template_id, exercise_id, order_index, rpe_target, created_at)
    VALUES (?, ?, ?, 8, ?)
  `)
  const templates = WORKOUTS.map(({ name, lifts }, day) => {
    const templateId = Number(addTemplate.run(programId, name, day, day, createdAt).lastInsertRowid)
    const exercises = lifts.map(([exerciseId, weight], orderIndex) => ({
      exerciseId,
      templateExerciseId: Number(addTemplateExercise.run(templateId, exerciseId, orderIndex, createdAt).lastInsertRowid),
      orderIndex,
      weight,
    }))
    return { name, templateId, exercises }
  })

  const addSession = db.prepare(`
    INSERT INTO session (program_id, workout_template_id, name, scheduled_date, original_scheduled_date, status,
      started_at, completed_at, duration_seconds, total_volume_kg, rpe_avg, created_at, updated_at)
    VALUES (@programId, @templateId, @name, @date, @date, @status, @startedAt, @completedAt,
      @duration, @volume, @rpe, @createdAt, @updatedAt)
  `)
  const addSessionExercise = db.prepare(`
    INSERT INTO session_exercise (session_id, exercise_id, template_exercise_id, order_index, created_at)
    VALUES (?, ?, ?, ?, ?)
  `)
  const addSet = db.prepare(`
    INSERT INTO set_log (session_exercise_id, set_number, weight_kg, reps, rpe, is_completed, created_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `)
  const addBodyWeight = db.prepare('INSERT INTO body_weight (date, weight_kg, created_at) VALUES (?, ?, ?)')

  for (let week = 0; week < weeks; week++) {
    const monday = dateOffset(firstMonday, week * 7)
    addBodyWeight.run(monday, 78 + (week % 7) / 10, monday + ' 08:00:00')
    const reps = 8 + week % 5
    for (const [day, template] of templates.entries()) {
      const date = dateOffset(monday, day)
      const startedAt = date + ' 17:00:00'
      const completedAt = date + ' 17:30:00'
      const volume = template.exercises.reduce((total, exercise) => total + exercise.weight * reps * 3, 0)
      const sessionId = Number(addSession.run({
        programId, ...template, date, status: 'completed', startedAt, completedAt,
        duration: 1800, volume, rpe: 8, createdAt: startedAt, updatedAt: completedAt,
      }).lastInsertRowid)

      for (const { exerciseId, templateExerciseId, orderIndex, weight } of template.exercises) {
        const { lastInsertRowid } = addSessionExercise.run(sessionId, exerciseId, templateExerciseId, orderIndex, startedAt)
        for (const setNumber of [1, 2, 3]) addSet.run(lastInsertRowid, setNumber, weight, reps, 8, completedAt)
      }
    }
  }

  // Let the real start route materialize session exercises from the template.
  // Read their IDs from GET /api/v1/sessions/:id and match by template_exercise_id.
  return templates.map(({ name, templateId, exercises }, day) => {
    const date = dateOffset(currentMonday, day + (day < weekday ? 7 : 0))
    const sessionId = Number(addSession.run({
      programId, templateId, name, date, status: 'planned', startedAt: null, completedAt: null,
      duration: null, volume: null, rpe: null, createdAt, updatedAt: createdAt,
    }).lastInsertRowid)

    return {
      sessionId,
      exercises: exercises.map(({ exerciseId, templateExerciseId, orderIndex, weight }) => {
        initializeTemplateProgression(db, templateExerciseId)
        return {
          exerciseId, templateExerciseId, orderIndex,
          sets: [1, 2, 3].map(set_number => ({ set_number, weight_kg: weight, reps: 10, rpe: 8, is_completed: true })),
        }
      }),
    }
  })
}

function snapshot(db, cases, timestamp) {
  const objects = db.prepare(`
    SELECT type, name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND substr(name, 1, 7) <> 'sqlite_'
    ORDER BY rowid
  `).all()
  const pending = objects.filter(object => object.type === 'table')
  const tables = []
  const foreignKeys = db.prepare('SELECT DISTINCT "table" FROM pragma_foreign_key_list(?)')
  const dependencies = new Map(pending.map(({ name }) => [name,
    foreignKeys.all(name).map(row => row.table).filter(parent => parent !== name),
  ]))
  const ordered = new Set()

  // Replay with foreign keys enabled, including the program table rebuilt by migration 018.
  while (pending.length) {
    const index = pending.findIndex(({ name }) => dependencies.get(name).every(parent => ordered.has(parent)))
    if (index === -1) throw new Error('Cannot order fixture tables by foreign-key dependencies.')
    const [table] = pending.splice(index, 1)
    ordered.add(table.name)
    tables.push(table)
  }

  const rows = []
  const tableInfo = db.prepare('SELECT * FROM pragma_table_info(?) ORDER BY cid')
  for (const { name } of tables) {
    const columns = tableInfo.all(name)
    const columnNames = columns.map(column => quoteIdentifier(column.name))
    const key = columns.filter(column => column.pk).sort((a, b) => a.pk - b.pk)
      .map(column => quoteIdentifier(column.name)).join(', ') || 'rowid'
    const values = db.prepare(`SELECT * FROM ${quoteIdentifier(name)} ORDER BY ${key}`).raw().all()

    // Startup and the progression initializer use datetime('now'). Pin their
    // generated values while retaining the explicit timestamps in training history.
    const normalizeTimes = ['schema_version', 'exercise', 'settings', 'user_profile', 'progression_state'].includes(name)
    if (normalizeTimes) {
      const timestampColumns = columns.filter(column => column.dflt_value === "datetime('now')")
      for (const value of values) {
        for (const { cid } of timestampColumns) value[cid] = timestamp
      }
    }

    const batchSize = Math.floor(MAX_BINDINGS / columns.length)
    const placeholders = '(' + columns.map(() => '?').join(',') + ')'
    const insert = `INSERT INTO ${quoteIdentifier(name)} (${columnNames.join(',')}) VALUES `
    for (let start = 0; start < values.length; start += batchSize) {
      const batch = values.slice(start, start + batchSize)
      rows.push([insert + batch.map(() => placeholders).join(','), ...batch.flat()])
    }
  }

  const { version: schemaVersion } = db.prepare('SELECT MAX(version) AS version FROM schema_version').get()
  return {
    schema: [...tables, ...objects.filter(object => object.type !== 'table')].map(object => object.sql),
    rows,
    cases,
    schemaVersion,
  }
}

async function main() {
  const { values } = parseArgs({
    options: {
      size: { type: 'string', default: 'small' },
      'as-of': { type: 'string', default: '2026-01-05' },
    },
  })
  const { size, 'as-of': anchor } = values
  if (!Object.hasOwn(HISTORY_WEEKS, size)) throw new Error('--size must be empty, small, or grown.')
  const date = new Date(anchor + 'T12:00:00Z')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(anchor) ||
      !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== anchor) {
    throw new Error('--as-of must be a date in YYYY-MM-DD format.')
  }

  // Assign before importing the singleton so a local .env cannot select a real database.
  process.env.DB_PATH = ':memory:'
  const { getDb } = await import('../../src/db/database.js')
  const db = getDb()
  const log = console.log
  try {
    console.log = console.error
    // Match Node startup. Legacy catalogue aliases are handled by migrations and imports.
    migrate(db)
    seedExercises(db)
    if (!db.prepare('SELECT 1 FROM exercise WHERE is_custom = 0 LIMIT 1').get()) {
      throw new Error('Exercise catalog is required for the fixture.')
    }

    const weeks = HISTORY_WEEKS[size]
    const cases = weeks ? db.transaction(() => addTrainingFixture(db, anchor, weeks))() : []
    if (db.pragma('foreign_key_check').length) throw new Error('Fixture has invalid foreign keys.')
    process.stdout.write(JSON.stringify(snapshot(db, cases, anchor + ' 08:00:00')) + '\n')
  } finally {
    console.log = log
    db.close()
  }
}

await main()
