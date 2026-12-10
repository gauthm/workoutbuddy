import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const [origin, secretsFile, fixtureFile] = process.argv.slice(2)
if (!origin || !secretsFile || !fixtureFile) {
  throw new Error('Usage: node check-data.js ORIGIN SECRETS_JSON FIXTURE_JSON (run check-session.js first)')
}
const baseUrl = new URL(origin)
const { PROBE_KEY: key } = JSON.parse(readFileSync(secretsFile, 'utf8'))
const { cases } = JSON.parse(readFileSync(fixtureFile, 'utf8'))
assert.ok(typeof key === 'string' && key.length, 'Missing PROBE_KEY')
assert.equal(cases.length, 6, 'Expected the six-day synthetic training fixture')

async function request(path, { status = 200, method = 'GET', body } = {}) {
  const started = performance.now()
  const response = await fetch(new URL(`/api/v1${path}`, baseUrl), {
    method,
    body,
    headers: {
      Authorization: `Bearer ${key}`,
      ...(method === 'POST' ? { Origin: baseUrl.origin } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    redirect: 'error',
    signal: AbortSignal.timeout(30_000),
  })
  const raw = await response.text()
  const elapsedMs = Math.round(performance.now() - started)
  assert.equal(response.status, status, `${method} ${path}: ${raw.slice(0, 300)}`)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const rowsRead = response.headers.get('x-prototype-rows-read')
  const rowsWritten = response.headers.get('x-prototype-rows-written')
  return {
    result: JSON.parse(raw), elapsedMs, bytes: Buffer.byteLength(raw),
    sql: rowsRead !== null && rowsWritten !== null ? {
      rowsRead: Number(rowsRead), rowsWritten: Number(rowsWritten),
    } : undefined,
  }
}

async function exportData() {
  const snapshot = await request('/export')
  assert.equal(snapshot.result.version, 1)
  assert.equal(snapshot.result.app, 'workoutbuddy')
  return snapshot
}

function compareValue(actual, expected, label) {
  // Export queries need not return rows in the same order after a restore.
  if (Array.isArray(expected)) {
    assert.ok(Array.isArray(actual), label)
    const sortedRows = rows => rows.map(row => JSON.stringify(row, (_key, value) => {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return value
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]))
    })).sort()
    assert.deepEqual(sortedRows(actual), sortedRows(expected), label)
  } else {
    assert.deepEqual(actual, expected, label)
  }
}

function compareData(actual, expected, label) {
  assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), label)
  for (const [table, value] of Object.entries(expected)) {
    compareValue(actual[table], value, `${label}: ${table}`)
  }
}

function checkProgressedFixture(data) {
  assert.equal(data.user_profile.display_name, 'Synthetic Athlete')
  const active = data.programs.filter(program => program.is_active === 1)
  assert.equal(active.length, 1)
  assert.equal(active[0].name, 'Synthetic six-day program')

  for (const { sessionId, exercises } of cases) {
    const session = data.sessions.find(row => row.id === sessionId)
    assert.equal(session?.status, 'completed', `Complete synthetic session ${sessionId} with check-session.js first`)
    assert.equal(session.program_id, active[0].id)
    const loggedExercises = data.session_exercises.filter(row => row.session_id === sessionId)
    assert.equal(loggedExercises.length, exercises.length)
    let volume = 0

    for (const { exerciseId, templateExerciseId, sets } of exercises) {
      const exercise = loggedExercises.find(row => row.template_exercise_id === templateExerciseId)
      assert.equal(exercise?.exercise_id, exerciseId)
      const saved = data.set_logs.filter(row => row.session_exercise_id === exercise.id)
        .sort((a, b) => a.set_number - b.set_number)
      assert.equal(saved.length, sets.length)
      for (const [index, set] of sets.entries()) {
        const { set_number, weight_kg, reps, rpe, is_completed } = saved[index]
        assert.deepEqual({ set_number, weight_kg, reps, rpe, is_completed: Boolean(is_completed) }, set)
        volume += weight_kg * reps
      }
    }

    assert.equal(session.total_volume_kg, volume)
  }
  assert.ok(data.exercise_progressions.length > 0, 'Expected saved exercise progression')
  assert.ok(data.exercise_progression_events.length > 0, 'Expected saved progression events')
  return active[0].id
}

const baseline = await exportData()
const original = baseline.result.data
const originalProgramId = checkProgressedFixture(original)
const params = {
  goal: 'hypertrophy',
  level: 'intermediate',
  days_per_week: 6,
  training_days: [0, 1, 2, 3, 4, 5],
  session_duration_min: 45,
  duration_weeks: 8,
  priority_muscles: [],
  language: 'en',
}
const body = JSON.stringify(params)
const preview = await request('/programs/preview', { method: 'POST', body })
assert.equal(preview.result.templates.length, params.days_per_week)
assert.ok(preview.result.templates.every(template => template.exercises.length > 0))
compareData((await exportData()).result.data, original, 'Preview must leave data untouched')

const generated = await request('/programs/generate', { method: 'POST', body, status: 201 })
const { id, ...draft } = generated.result
assert.ok(Number.isSafeInteger(id) && !original.programs.some(program => program.id === id))
assert.deepEqual(draft, preview.result)
const { result: saved } = await request(`/programs/${id}`)
assert.equal(saved.is_active, false)
assert.deepEqual(saved.plan.parameters, params)
assert.deepEqual(saved.templates.map(template => ({
  day_of_week: template.day_of_week,
  exercises: template.exercises.map(exercise => exercise.exercise_id),
})), preview.result.templates.map(template => ({
  day_of_week: template.day_of_week,
  exercises: template.exercises.map(exercise => exercise.exercise_id),
})))

const activated = await request(`/programs/${id}/activate`, { method: 'POST' })
assert.equal(activated.result.program_id, id)
assert.ok(activated.result.sessions_scheduled > 0)
const checkpoint = await exportData()
const beforeFailure = checkpoint.result.data
assert.deepEqual(beforeFailure.programs.filter(program => program.is_active === 1).map(program => program.id), [id])
assert.equal(beforeFailure.programs.find(program => program.id === originalProgramId)?.is_active, 0)
assert.equal(beforeFailure.sessions.filter(session => session.program_id === id && session.status === 'planned').length,
  activated.result.sessions_scheduled)
compareValue(beforeFailure.sessions.filter(session => session.program_id !== id), original.sessions, 'Saved sessions')
for (const table of ['session_exercises', 'set_logs', 'exercise_progressions', 'exercise_progression_events',
  'personal_records', 'body_weights', 'session_schedule_exclusions']) {
  compareValue(beforeFailure[table], original[table], `Program activation must preserve ${table}`)
}

// The duplicate passes input validation. The set_log primary key rejects it
// after the import has deleted existing data and inserted the preceding rows.
const invalid = structuredClone(baseline.result)
invalid.data.set_logs.push({ ...invalid.data.set_logs.at(-1) })
const failedImport = await request('/import', { method: 'POST', status: 400, body: JSON.stringify(invalid) })
assert.equal(failedImport.result.error, 'INVALID_IMPORT_FORMAT')
assert.match(failedImport.result.detail, /UNIQUE constraint failed: set_log\.id/i)
compareData((await exportData()).result.data, beforeFailure, 'Rollback must preserve the entire pre-import export')

// Restore the original export over a different active program and schedule.
const imported = await request('/import', { method: 'POST', body: JSON.stringify(baseline.result) })
for (const table of ['programs', 'sessions', 'session_exercises', 'set_logs', 'personal_records']) {
  assert.equal(imported.result.imported[table], original[table].length, `Imported ${table}`)
}
const restored = await exportData()
compareData(restored.result.data, original, 'Export/import round trip')
assert.equal(checkProgressedFixture(restored.result.data), originalProgramId)

console.log(JSON.stringify({
  programId: id,
  sessionsScheduled: activated.result.sessions_scheduled,
  restoredSessions: original.sessions.length,
  restoredSetLogs: original.set_logs.length,
  exportBytes: baseline.bytes,
  previewMs: preview.elapsedMs,
  generateMs: generated.elapsedMs,
  activateMs: activated.elapsedMs,
  exportMs: baseline.elapsedMs,
  failedImportMs: failedImport.elapsedMs,
  importMs: imported.elapsedMs,
  sql: {
    preview: preview.sql, generate: generated.sql, activate: activated.sql,
    export: baseline.sql, failedImport: failedImport.sql, import: imported.sql,
  },
}))
