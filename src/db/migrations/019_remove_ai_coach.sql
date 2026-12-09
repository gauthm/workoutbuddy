DROP TABLE IF EXISTS coach_message;
DROP TABLE IF EXISTS coach_conversation;
DROP TABLE IF EXISTS equipment_advice;

DELETE FROM settings WHERE key IN (
  'ai_base_url',
  'ai_model',
  'ai_api_key',
  'ai_api_key_set',
  'equipment_advice_cooldown_days',
  'equipment_advice_max_load_sessions',
  'equipment_advice_min_increment_pct',
  'equipment_advice_plateau_sessions'
);
