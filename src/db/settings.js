import { ALL_MUSCLES } from '../../public/js/utils/muscles.js'

const SETTINGS_SCHEMA = {
  painful_muscles: { type:'enum_array', enum:ALL_MUSCLES },
  unit:                               { type: 'enum',   enum: ['kg','lb'] },
  rm_formula:                         { type: 'enum',   enum: ['epley','brzycki','lander','oconner','lombardi'] },
  default_rest_seconds:               { type: 'number', min: 10,  max: 600 },
  theme:                              { type: 'enum',   enum: ['dark','light'] },
  language:                           { type: 'enum',   enum: ['fr','en'] },
  keep_screen_awake:                  { type: 'boolean' },
  network_host:                       { type: 'enum',   enum: ['127.0.0.1','0.0.0.0'] },
  network_port:                       { type: 'number', min: 1024, max: 65535 },
  progression_failure_threshold:      { type: 'number', min: 1,  max: 5 },
  progression_weight_reduction_pct:   { type: 'number', min: 5,  max: 30 },
  plateau_detection_sessions:         { type: 'number', min: 3,  max: 8 },
  deload_auto_enabled:                { type: 'boolean' },
  deload_frequency_weeks:             { type: 'number', min: 2,  max: 16 },
  deload_load_reduction_pct:          { type: 'number', min: 10, max: 40 },
  deload_volume_reduction_pct:        { type: 'number', min: 20, max: 60 },
  deload_min_sets:                    { type: 'number', min: 1,  max: 4 },
  linear_increment_kg:                { type: 'number', min: 0.5, max: 10 },
  linear_dumbbell_increment_kg:       { type: 'number', min: 0.5, max: 5 },
  bodyweight_display_days:            { type: 'number', min: 30, max: 730 },
  timer_sound_enabled:                { type: 'boolean' },
  timer_vibration_enabled:            { type: 'boolean' },
  show_rpe_field:                     { type: 'boolean' },
  show_rir_field:                     { type: 'boolean' },
  warmup_sets_count:                  { type: 'number', min: 0, max: 3 },
  auto_next_exercise:                 { type: 'boolean' },
}

export function getSettingRule(key) {
  return Object.hasOwn(SETTINGS_SCHEMA, key) ? SETTINGS_SCHEMA[key] : undefined
}

export function readSettings(db) {
  const rows = db.prepare('SELECT key, value FROM settings').all()
  const settings = {}
  for (const { key, value } of rows) {
    if (getSettingRule(key)) settings[key] = JSON.parse(value)
  }
  return settings
}
