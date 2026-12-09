import { rebuildExerciseProgression } from './exerciseProgression.js'
import { localIsoDateFromTimestamp } from './date.js'

// A cached review must not keep describing evidence which was edited or removed.
export function invalidateSessionReview(db, session) {
  if (!session?.program_id) return
  const completedOn = localIsoDateFromTimestamp(session.completed_at)
  if (!completedOn) return
  db.prepare(`DELETE FROM program_weekly_review
    WHERE program_id=? AND week_start<=?
      AND date(week_start,'+7 days')>?`)
    .run(session.program_id,completedOn,completedOn)
}

export function refreshHistoricalProgression(db, sessionId, exerciseIds) {
  const session=db.prepare('SELECT * FROM session WHERE id=?').get(sessionId)
  if (session?.status !== 'completed') return
  if (!session.is_deload) for (const id of new Set(exerciseIds)) rebuildExerciseProgression(db,id)
  invalidateSessionReview(db,session)
}
