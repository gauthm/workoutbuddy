import { message } from '../utils/messages.js'
import express from 'express'
import { getSettingRule, readSettings } from '../db/settings.js'
import { validateField as validateProfileField } from './userProfile.js'

const NETWORK_KEYS = new Set(['network_host','network_port'])

function validateValue(key, value) {
  const schema = getSettingRule(key)
  if (!schema) return { valid: false, error: message('validation.unknown_setting', { key: key }) }
  if (schema.type === 'enum_array') {
    if (!Array.isArray(value) || new Set(value).size !== value.length || value.some(v=>!schema.enum.includes(v))) return {valid:false,error:message('validation.invalid_list', { key: key })}
  } else if (schema.type === 'boolean') {
    if (typeof value !== 'boolean') return { valid: false, error: message('validation.boolean_required', { key: key }) }
  } else if (schema.type === 'number') {
    const n = value
    if (typeof n !== 'number' || !Number.isFinite(n)) return { valid: false, error: message('validation.number_required', { key: key }) }
    if (schema.min !== undefined && n < schema.min) return { valid: false, error: `${key} ≥ ${schema.min}.` }
    if (schema.max !== undefined && n > schema.max) return { valid: false, error: `${key} ≤ ${schema.max}.` }
  } else if (schema.type === 'enum') {
    if (!schema.enum.includes(value)) return { valid: false, error: message('validation.valid_values', { key: key, values: schema.enum.join(', ') }) }
  }
  return { valid: true }
}

export function createSettingsRouter(db) {
  const router = express.Router()

  // ── GET /settings ──────────────────────────────────────────────
  router.get('/', (req, res) => {
    try { res.json(readSettings(db)) }
    catch (err) { console.error('[GET /settings]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }) }
  })

  // ── PUT /settings ──────────────────────────────────────────────
  router.put('/', (req, res) => {
    try {
      const updates = req.body
      if (!updates || typeof updates !== 'object' || Array.isArray(updates)) return res.status(400).json({ error: 'INVALID_BODY' })
      const errors = []; const valid = []
      for (const [key, value] of Object.entries(updates)) {
        const r = validateValue(key, value)
        if (!r.valid) { errors.push(r.error); continue }
        valid.push({ key, value })
      }
      if (errors.length > 0) return res.status(400).json({ error: 'VALIDATION_ERRORS', details: errors })
      const stmt = db.prepare(
        "INSERT INTO settings (key,value,updated_at) VALUES (?,?,datetime('now')) " +
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at"
      )
      db.transaction(() => { for (const {key,value} of valid) stmt.run(key, JSON.stringify(value)) })()
      const response = readSettings(db)
      if (valid.some(v => NETWORK_KEYS.has(v.key))) response.restart_required = true
      res.json(response)
    } catch (err) { console.error('[PUT /settings]', err.message); res.status(500).json({ error: 'INTERNAL_ERROR' }) }
  })

  // Save the page in one transaction, so a rejected profile never partially saves settings.
  router.post('/save', (req,res) => {
    try {
      const body = req.body
      const isObject = value => value && typeof value === 'object' && !Array.isArray(value)
      if (!isObject(body) || Object.keys(body).some(key => !['settings','profile'].includes(key)) ||
          (body.settings !== undefined && !isObject(body.settings)) || (body.profile !== undefined && !isObject(body.profile))) {
        return res.status(400).json({ error:'INVALID_BODY' })
      }
      const settings = Object.entries(body.settings || {}), profile = Object.entries(body.profile || {})
      const errors = []
      for (const [key,value] of settings) { const check=validateValue(key,value); if (!check.valid) errors.push(check.error) }
      for (const [key,value] of profile) {
        if (!['display_name','sex','date_of_birth'].includes(key)) { errors.push('INVALID_PROFILE_FIELD'); continue }
        const check=validateProfileField(key,value); if (!check.valid) errors.push(check.error)
      }
      if (errors.length) return res.status(400).json({ error:'VALIDATION_ERRORS',details:errors })
      if (!settings.length && !profile.length) return res.status(400).json({ error:'NO_FIELDS_TO_UPDATE' })
      db.transaction(() => {
        const stmt=db.prepare("INSERT INTO settings (key,value,updated_at) VALUES (?,?,datetime('now')) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at")
        for (const [key,value] of settings) stmt.run(key,JSON.stringify(value))
        if (profile.length) {
          const current=db.prepare('SELECT display_name,sex,date_of_birth FROM user_profile WHERE id=1').get()
          const updated={...current,...Object.fromEntries(profile)}
          db.prepare("UPDATE user_profile SET display_name=?,sex=?,date_of_birth=?,updated_at=datetime('now') WHERE id=1").run(updated.display_name,updated.sex,updated.date_of_birth)
        }
      })()
      res.json({settings:readSettings(db),profile:db.prepare('SELECT display_name,sex,date_of_birth FROM user_profile WHERE id=1').get(),restart_required:settings.some(([key])=>NETWORK_KEYS.has(key))})
    } catch (err) { console.error('[POST /settings/save]',err.message);res.status(500).json({error:'INTERNAL_ERROR'}) }
  })

  return router
}
