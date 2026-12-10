import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildSessionWarmup } from '../../public/js/utils/sessionWarmup.js'

const strength = movement_pattern => ({ category: 'strength', movement_pattern })
const duration = plan => plan.reduce((sum, step) => sum + step.seconds, 0)

test('the warm-up groups similar movement patterns and rehearses the opening lift last', () => {
  const plan = buildSessionWarmup(['squat', 'hinge', 'lunge', 'lunge'].map(strength))
  assert.deepEqual(plan.map(step => step.movement), ['march', 'hinge', 'lunge', 'squat'])
  assert.equal(duration(plan), 180)

  const upper = buildSessionWarmup(['push_horizontal', 'pull_horizontal'].map(strength))
  assert.deepEqual(upper.map(step => step.movement), ['march', 'shoulders', 'row', 'press'])
})

test('primary muscles provide a fallback and cardio exercises keep an equipment-free plan', () => {
  const calf = { ...strength('other'), primary_muscles: ['calves'] }
  assert.deepEqual(buildSessionWarmup([calf]).map(step => step.movement), ['march', 'side_steps', 'calves'])
  assert.deepEqual(buildSessionWarmup([{ category: 'cardio', movement_pattern: 'other' }])
    .map(step => step.movement), ['march', 'arm_swings', 'side_steps'])
})

test('circuits stay within two to five minutes even with the optional cardio interval', () => {
  assert.equal(duration(buildSessionWarmup([strength('squat')])), 120)
  const workout = ['squat', 'lunge', 'push_vertical', 'pull_horizontal', 'core'].map(strength)
  const plan = buildSessionWarmup(workout, true)
  assert.deepEqual(plan[1], { movement: 'brisk_march', seconds: 60 })
  assert.equal(duration(plan) - duration(buildSessionWarmup(workout)), 60)
  assert.ok(duration(plan) <= 300)
})
