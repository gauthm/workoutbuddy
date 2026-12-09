const RETIRED_SETTINGS = new Set([
  'ai_base_url',
  'ai_model',
  'ai_api_key',
  'ai_api_key_set',
  'equipment_advice_cooldown_days',
  'equipment_advice_max_load_sessions',
  'equipment_advice_min_increment_pct',
  'equipment_advice_plateau_sessions',
])

export function isRetiredSetting(key) {
  return RETIRED_SETTINGS.has(key)
}

export function readSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  const settings = {}
  for (const { key, value } of rows) {
    if (!isRetiredSetting(key)) settings[key] = JSON.parse(value)
  }
  return settings
}
