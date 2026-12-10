const STORAGE_KEY = 'workoutbuddy-session-warmup'

const PATTERNS = {
  squat: ['squat', 'hinge'],
  lunge: ['lunge', 'hinge'],
  hinge: ['hinge', 'squat'],
  push_horizontal: ['press', 'shoulders'],
  push_vertical: ['reach', 'shoulders'],
  pull_horizontal: ['row', 'shoulders'],
  pull_vertical: ['pulldown', 'shoulders'],
  carry: ['march', 'brace'],
  core: ['brace', 'trunk'],
}

const MUSCLE_PATTERNS = {
  quads: 'squat', inner_thigh: 'lunge', glutes: 'hinge', hamstrings: 'hinge',
  lower_back: 'hinge', core: 'core', chest: 'push_horizontal', triceps: 'push_horizontal',
  shoulders: 'push_vertical', back: 'pull_horizontal', biceps: 'pull_horizontal',
  forearms: 'carry', traps: 'pull_horizontal', neck: 'push_vertical',
}

function exerciseMoves(exercise) {
  if (Object.hasOwn(PATTERNS, exercise.movement_pattern)) return PATTERNS[exercise.movement_pattern]
  for (const muscle of exercise.primary_muscles ?? []) {
    if (muscle === 'calves') return ['calves', 'side_steps']
    if (Object.hasOwn(MUSCLE_PATTERNS, muscle)) return PATTERNS[MUSCLE_PATTERNS[muscle]]
  }
  return ['side_steps', 'arm_swings']
}

export function buildSessionWarmup(exercises, extraCardio = false) {
  const movements = exercises.filter(exercise => exercise.category !== 'cardio').map(exerciseMoves)
  const [rehearsal, preparation] = movements[0] ?? ['side_steps', 'arm_swings']
  const finish = rehearsal === 'march' ? 'side_steps' : rehearsal
  const drills = [...new Set([preparation, ...movements.slice(1).map(([movement]) => movement)])]
    .filter(movement => movement !== finish && movement !== 'march')
    .slice(0, 3)
  const circuit = ['march', ...drills, finish]
  const seconds = circuit.length === 3 ? 40 : 45
  const steps = circuit.map(movement => ({ movement, seconds }))
  if (extraCardio) steps.splice(1, 0, { movement: 'brisk_march', seconds: 60 })
  return steps
}

export function warmupFinished(status) {
  return status === 'done' || status === 'skipped'
}

function warmupAttempt(session) {
  return `${session.id}:${session.started_at}`
}

export function loadSessionWarmup(session) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (saved?.attempt === warmupAttempt(session) &&
      ['ready', 'running', 'paused', 'done', 'skipped'].includes(saved.status) &&
      Number.isFinite(saved.elapsedMs) && saved.elapsedMs >= 0 &&
      (saved.status !== 'running' || Number.isFinite(saved.startedAt))) return saved
  } catch {
    // The timer is usable even when browser storage is unavailable.
  }
  return { status: 'ready', extraCardio: false, elapsedMs: 0, startedAt: null }
}

export function saveSessionWarmup(session, warmup) {
  try {
    if (warmup) localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...warmup, attempt: warmupAttempt(session) }))
    else if (loadSessionWarmup(session).attempt) localStorage.removeItem(STORAGE_KEY)
  } catch {
    // In-memory state still works when browser storage is unavailable.
  }
}
