import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { readSeedCatalog } from '../../src/seed/seed.js'

const [origin, secretsFile, mode] = process.argv.slice(2)
if (!origin || !secretsFile || (mode !== undefined && !['--pitr', '--named-pitr'].includes(mode))) {
  throw new Error('Usage: node check-platform.js ORIGIN SECRETS_JSON [--pitr|--named-pitr]')
}
const url = new URL(origin)
const { PROBE_KEY: key } = JSON.parse(readFileSync(secretsFile, 'utf8'))
assert.ok(key, 'Missing PROBE_KEY')

function request(path, { method = 'GET', body } = {}) {
  return fetch(new URL(`/api${path}`, url), {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
    headers: {
      Authorization: `Bearer ${key}`,
      ...(method !== 'GET' ? { Origin: url.origin } : {}),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    signal: AbortSignal.timeout(10_000),
  })
}

async function json(path, options) {
  const response = await request(path, options)
  const data = await response.json()
  assert.ok(response.ok, `${path}: ${response.status} ${JSON.stringify(data)}`)
  return data
}

const [settings, profile, catalogue, equipment, stats, bodyWeight, programs] = await Promise.all([
  json('/v1/settings'), json('/v1/user-profile'), json('/v1/exercises'), json('/v1/equipment'),
  json('/v1/stats/overview'), json('/v1/bodyweight'), json('/v1/programs?active=1'),
])
assert.ok(settings.unit)
assert.equal(profile.display_name, 'Synthetic Athlete')
const imagePaths = exercises => Object.fromEntries(exercises.map(exercise => [exercise.id, exercise.image_paths]))
assert.deepEqual(imagePaths(catalogue.exercises), imagePaths(readSeedCatalog()))
assert.ok(equipment.items.length > 0)
assert.ok(stats.total_sessions >= 12)
assert.ok(bodyWeight.entries.length > 0)
assert.equal(programs.programs.length, 1)
const program = await json(`/v1/programs/${programs.programs[0].id}`)
const template = await json(`/v1/templates/${program.templates[0].id}`)
assert.ok(template.exercises.length)
const exercise = await json(`/v1/exercises/${template.exercises[0].exercise_id}`)
assert.ok(exercise.image_paths[0])
for (const [instant, date] of [
  ['2026-03-29T21:59:59Z', '2026-03-29'],
  ['2026-03-29T22:00:00Z', '2026-03-30'],
  ['2026-10-25T22:59:59Z', '2026-10-25'],
  ['2026-10-25T23:00:00Z', '2026-10-26'],
]) {
  assert.deepEqual(await json(`/probe/calendar-date?instant=${instant}`), { date })
}

if (mode) {
  let marker
  if (mode === '--named-pitr') {
    const backup = await json('/v1/backup', { method: 'POST' })
    assert.ok(backup.latest && backup.backup_count > 0)
    marker = { name: backup.latest }
  } else {
    const { bookmark } = await json('/probe/bookmark')
    marker = { bookmark }
  }
  const theme = settings.theme === 'dark' ? 'light' : 'dark'
  const changed = await json('/v1/settings/save', {
    method: 'POST',
    body: { settings: { theme }, profile: { display_name: 'Synthetic Restore Test' } },
  })
  assert.equal(changed.settings.theme, theme)
  assert.equal(changed.profile.display_name, 'Synthetic Restore Test')
  const response = await request('/probe/restore', { method: 'POST', body: marker })
    .catch(error => {
      // The response can be disconnected when the object aborts.
      if (error instanceof TypeError) return null
      throw error
    })
  assert.ok(!response || response.ok || response.status >= 500, 'Restore request was rejected')

  let restored = false
  for (let attempt = 0; attempt < 20; attempt++) {
    await delay(500)
    const [currentSettings, currentProfile] = await Promise.all([
      json('/v1/settings'), json('/v1/user-profile'),
    ])
    if (currentSettings.theme !== settings.theme || currentProfile.display_name !== profile.display_name) continue
    assert.deepEqual(currentSettings, settings)
    assert.deepEqual(currentProfile, profile)
    restored = true
    break
  }
  assert.ok(restored, 'Point-in-time recovery did not restore both settings and profile')
}

console.log(JSON.stringify({
  exercises: catalogue.exercises.length, equipment: equipment.items.length,
  completedSessions: stats.total_sessions, bodyWeightEntries: bodyWeight.entries.length,
  templateExercises: template.exercises.length, pointInTimeRecovery: mode ?? false,
}))
