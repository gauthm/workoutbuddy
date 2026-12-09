export function resetProfile(db) {
  db.prepare(`
    UPDATE user_profile SET
      display_name = NULL, age = NULL, date_of_birth = NULL, sex = NULL, weight_kg = NULL, height_cm = NULL,
      fitness_level = NULL, primary_goal = NULL, secondary_goals = '[]',
      target_weight_kg = NULL, sport_practiced = NULL,
      sessions_per_week = NULL, session_duration_min = NULL,
      prefers_exercise_variation = 1,
      injury_notes = NULL, medical_notes = NULL,
      onboarding_completed = 0, onboarding_step = 'not_started',
      updated_at = datetime('now')
    WHERE id = 1
  `).run()
}
