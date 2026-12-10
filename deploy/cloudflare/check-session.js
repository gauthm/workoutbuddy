import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const [origin, secretsFile, fixtureFile] = process.argv.slice(2)
if (!origin || !secretsFile || !fixtureFile) {
  throw new Error('Usage: node check-session.js ORIGIN SECRETS_JSON FIXTURE_JSON')
}
const { PROBE_KEY: key } = JSON.parse(readFileSync(secretsFile, 'utf8'))
const { cases } = JSON.parse(readFileSync(fixtureFile, 'utf8'))
assert.ok(key && cases.length)

async function request(path, { status = 200, method = 'GET', body, authorized = true, headers = {} } = {}) {
  const started = performance.now()
  const response = await fetch(new URL(`/api/v1${path}`, origin), {
    method,
    body,
    headers: {
      ...(authorized ? { Authorization: `Bearer ${key}` } : {}),
      ...(method === 'POST' ? { Origin: new URL(origin).origin } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...headers,
    },
    signal: AbortSignal.timeout(30_000),
  })
  const elapsedMs = Math.round(performance.now() - started)
  const result = await response.json()
  assert.equal(response.status, status, `${method} ${path}: ${JSON.stringify(result)}`)
  assert.equal(response.headers.get('cache-control'), authorized ? 'no-store' : null)
  return { result, elapsedMs }
}

assert.deepEqual((await request('/settings', { status: 404, authorized: false })).result, { error: 'NOT_FOUND' })
assert.ok((await request('/settings')).result.unit)
assert.deepEqual((await request('/unknown', { status: 404 })).result, { error: 'NOT_FOUND' })

for (const { sessionId, exercises } of cases) {
  const path = `/sessions/${sessionId}`
  assert.deepEqual((await request(`${path}/start`, {
    method: 'POST', status: 403, headers: { Origin: 'https://unrelated.example' },
  })).result, { error: 'CROSS_ORIGIN_FORBIDDEN' })
  assert.deepEqual((await request(`${path}/start`, { method: 'POST', status: 400, body: '{' })).result,
    { error: 'INVALID_JSON' })
  const { result: started, elapsedMs: startMs } = await request(`${path}/start`, { method: 'POST' })
  assert.equal(started.status, 'in_progress')
  const { result: inProgress } = await request(path)
  assert.deepEqual(inProgress.exercises.map(exercise => exercise.template_exercise_id),
    exercises.map(exercise => exercise.templateExerciseId))

  const saveTimes = []
  let volume = 0
  for (const [index, exercise] of inProgress.exercises.entries()) {
    const setPath = `/session-exercises/${exercise.id}/sets`
    const expectedSets = exercises[index].sets
    const post = set => request(setPath, {
      method: 'POST', status: 201, body: JSON.stringify(set),
    })
    const [first, retry] = await Promise.all([post(expectedSets[0]), post(expectedSets[0])])
    assert.equal(first.result.id, retry.result.id)
    saveTimes.push(first.elapsedMs, retry.elapsedMs)
    for (const set of expectedSets.slice(1)) saveTimes.push((await post(set)).elapsedMs)
    const { result: { sets } } = await request(setPath)
    assert.deepEqual(sets.map(row => row.set_number), expectedSets.map(row => row.set_number))
    volume += expectedSets.reduce((total, set) => total + set.reps * set.weight_kg, 0)
  }

  const { result: completed, elapsedMs: completeMs } = await request(`${path}/complete`, { method: 'POST' })
  assert.equal(completed.status, 'completed')
  assert.equal(completed.total_volume_kg, volume)
  const { result: persisted } = await request(path)
  assert.equal(persisted.status, 'completed')
  assert.equal(persisted.total_volume_kg, completed.total_volume_kg)
  assert.deepEqual(persisted.exercises.map(exercise => exercise.sets.length),
    exercises.map(exercise => exercise.sets.length))
  assert.deepEqual((await request(`${path}/complete`, { method: 'POST', status: 409 })).result,
    { error: 'SESSION_ALREADY_COMPLETED' })
  console.log(JSON.stringify({
    sessionId, exercises: inProgress.exercises.length, startMs, completeMs,
    setMs: { min: Math.min(...saveTimes), max: Math.max(...saveTimes) },
  }))
}
