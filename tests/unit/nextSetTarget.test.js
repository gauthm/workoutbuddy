import assert from 'node:assert/strict'
import { test } from 'node:test'
import { suggestNextSet } from '../../public/js/utils/nextSetTarget.js'

const goal = { weight_kg: 20, reps: 8 }
const equipment = { loads: [18, 19, 16, 20], formula: 'epley', rmApplicable: true }

test('a set below the estimated 1RM target selects a usable load with a rep margin', () => {
  assert.deepEqual(suggestNextSet({ weight_kg: 20, reps: 6 }, goal, equipment), { weight_kg: 18, reps: 8 })
  assert.deepEqual(suggestNextSet({ weight_kg: 17, reps: 9 }, goal, equipment), { weight_kg: 16, reps: 8 })
  assert.deepEqual(suggestNextSet({ weight_kg: 20, reps: 6 }, goal, { ...equipment, formula: 'brzycki' }),
    { weight_kg: 16, reps: 8 })
})

test('a missed target falls back to repetitions without a usable load or estimate', () => {
  const actual = { weight_kg: 20, reps: 6 }
  assert.deepEqual(suggestNextSet(actual, goal, { ...equipment, loads: [19, 20] }), { weight_kg: 20, reps: 5 })
  assert.deepEqual(suggestNextSet(actual, goal, { ...equipment, rmApplicable: false }), { weight_kg: 20, reps: 5 })
  assert.deepEqual(suggestNextSet({ weight_kg: 0, reps: 4 }, { weight_kg: 0, reps: 8 }, equipment),
    { weight_kg: 0, reps: 3 })
  assert.deepEqual(suggestNextSet({ weight_kg: 20, reps: 14 }, { weight_kg: 20, reps: 15 }, equipment),
    { weight_kg: 20, reps: 13 })
})

test('achieving the target or overperforming does not suggest an adjustment', () => {
  assert.equal(suggestNextSet(goal, goal, equipment), null)
  assert.equal(suggestNextSet({ weight_kg: 30, reps: 6 }, goal, equipment), null)
  assert.equal(suggestNextSet({ weight_kg: 0, reps: 8 }, { weight_kg: 0, reps: 8 }, equipment), null)
})
