export const retiredSettings = {
  ai_base_url: 'https://provider.invalid/v1',
  ai_model: 'legacy-model',
  ai_api_key: 'synthetic-legacy-key',
  ai_api_key_set: true,
  equipment_advice_cooldown_days: 14,
  equipment_advice_max_load_sessions: 3,
  equipment_advice_min_increment_pct: 5,
  equipment_advice_plateau_sessions: 6,
}

export const retiredExportFields = {
  coach_conversations: [{ id: 1, title: 'Legacy conversation' }],
  coach_messages: [{ id: 1, conversation_id: 1, role: 'user', content: 'Legacy message' }],
  equipment_advice: [{ id: 1, signal_type: 'no_exercise_available', signal_data: {} }],
}
