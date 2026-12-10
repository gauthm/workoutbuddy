import { estimate1RM } from './rm.js'

const RESERVE_REPS = 2
const MAX_ESTIMATE_REPS = 15

export function suggestNextSet(actual, goal, { loads, formula, rmApplicable }) {
  if (!Number.isInteger(actual.reps) || actual.reps < 1 || goal.reps < 1) return null

  const reserveTarget = goal.reps + RESERVE_REPS
  const canCompareStrength = rmApplicable && actual.reps <= MAX_ESTIMATE_REPS &&
    reserveTarget <= MAX_ESTIMATE_REPS && actual.weight_kg > 0 && goal.weight_kg > 0
  if (canCompareStrength) {
    const achieved = estimate1RM(actual.weight_kg, actual.reps, formula)
    const expected = estimate1RM(goal.weight_kg, goal.reps, formula)
    if (achieved >= expected) return null

    // Compare each available load at the goal plus the reserve, equivalent to
    // inverting the formula and rounding down to an available load.
    const load = loads.reduce((best, candidate) => {
      if (candidate <= best || candidate > actual.weight_kg || candidate >= goal.weight_kg) return best
      return estimate1RM(candidate, reserveTarget, formula) <= achieved ? candidate : best
    }, 0)
    if (load > 0) return { weight_kg: load, reps: goal.reps }
  } else if (actual.reps >= goal.reps) {
    return null
  }

  const weight = goal.weight_kg > 0 ? Math.min(actual.weight_kg, goal.weight_kg) : actual.weight_kg
  const reps = Math.max(1, Math.min(goal.reps, actual.reps - 1))
  return weight === goal.weight_kg && reps === goal.reps ? null : { weight_kg: weight, reps }
}
