import express from 'express'
import { EQUIPMENT_FAMILIES } from '../../public/js/components/equipment/inventoryCatalog.js'
import { calculateAchievableLoads } from '../services/equipmentCalc.js'
import { bestDailySets } from '../services/rmCalculator.js'

const searchText = value => String(value || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase()

function exerciseSummary(row) {
  return {
    id: row.id,
    name_fr: row.name_fr,
    name_en: row.name_en,
    primary_muscles: JSON.parse(row.primary_muscles || '[]'),
    secondary_muscles: JSON.parse(row.secondary_muscles || '[]'),
    equipment_required: JSON.parse(row.equipment_required || '[]'),
    is_custom: row.is_custom === 1,
    is_unilateral: row.is_unilateral === 1,
    is_excluded: row.is_excluded === 1,
    exclusion_reason: row.exclusion_reason || null,
  }
}

function parseExercise(row) {
  if (!row) return null
  return {
    ...row,
    ...exerciseSummary(row),
    instructions_fr:    JSON.parse(row.instructions_fr    || '[]'),
    instructions_en:    JSON.parse(row.instructions_en    || '[]'),
    image_paths:        JSON.parse(row.image_paths        || '[]'),
  }
}

export function createExercisesRouter(db) {
  const router = express.Router()

  router.get('/', (req, res) => {
    try {
      const family = EQUIPMENT_FAMILIES.find(f => f.id === req.query.equipment_family)
      if (req.query.equipment_family && !family && req.query.equipment_family !== 'bodyweight') {
        return res.status(400).json({ error: 'INVALID_EQUIPMENT_FAMILY' })
      }
      if (req.query.available !== undefined && !['0','1'].includes(req.query.available)) {
        return res.status(400).json({ error: 'INVALID_AVAILABLE_FILTER' })
      }
      const summary = req.query.summary === '1'
      let sql = summary
        ? `SELECT id, name_fr, name_en, primary_muscles, secondary_muscles,
            equipment_required, is_custom, is_unilateral, is_excluded, exclusion_reason
          FROM exercise WHERE is_custom=0`
        : 'SELECT * FROM exercise WHERE is_custom=0'
      const params = []

      if (req.query.movement) {
        sql += ' AND movement_pattern = ?'
        params.push(req.query.movement)
      }
      if (req.query.custom !== undefined) {
        sql += ' AND is_custom = ?'
        params.push(parseInt(req.query.custom))
      }
      if (req.query.excluded !== undefined) {
        // No parameter → all (including excluded); excluded=0 → available; excluded=1 → excluded
        sql += ' AND is_excluded = ?'
        params.push(parseInt(req.query.excluded))
      }
      if (req.query.muscle) {
        // JSON filter: primary_muscles is '["chest","triceps"]'
        // Find the exact quoted value
        sql += ' AND primary_muscles LIKE ?'
        params.push(`%"${req.query.muscle}"%`)
      }
      if (req.query.equipment) {
        sql += ' AND equipment_required LIKE ?'
        params.push(`%"${req.query.equipment}"%`)
      }
      sql += ' ORDER BY name_fr ASC'

      // SQLite LIKE does not handle case folding for accented letters.
      const term = searchText(req.query.q).trim()
      const rows = db.prepare(sql).all(...params).filter(ex => !term || searchText(ex.name_fr).includes(term) || searchText(ex.name_en).includes(term))
      let exercises = rows.map(summary ? exerciseSummary : parseExercise)
      if (family) exercises = exercises.filter(ex => ex.equipment_required.some(c => family.categories.includes(c)))
      else if (req.query.equipment_family === 'bodyweight') exercises = exercises.filter(ex => !ex.equipment_required.length)
      if (req.query.available === '1') {
        const inventory = db.prepare('SELECT * FROM equipment_item WHERE count > 0').all()
        const cache = new Map()
        exercises = exercises.filter(ex => {
          const key = JSON.stringify([ex.equipment_required, ex.is_unilateral])
          if (!cache.has(key)) cache.set(key, calculateAchievableLoads(inventory, ex).loads_kg.length > 0)
          return cache.get(key)
        })
      }
      res.json({ exercises })
    } catch (err) {
      console.error('[GET /exercises]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  // The catalogue is supplied by free-exercise-db; user exclusions remain editable.
  router.post('/', (_req,res) => res.status(403).json({error:'EXERCISE_CATALOG_READ_ONLY'}))

  // Order matters: specific routes BEFORE /:id
  router.get('/:id/history', (req, res) => {
    try {
      const exercise = db.prepare('SELECT id FROM exercise WHERE id = ?').get(req.params.id)
      if (!exercise) return res.status(404).json({ error: 'EXERCISE_NOT_FOUND' })

      const limit = Math.min(parseInt(req.query.limit) || 20, 100)

      let sql = `
        SELECT
          s.id        AS session_id,
          s.name      AS session_name,
          s.scheduled_date,
          s.completed_at,
          sl.id       AS set_id,
          sl.set_number,
          sl.weight_kg,
          sl.reps,
          sl.rpe,
          sl.rir,
          sl.is_completed
        FROM session s
        JOIN session_exercise se ON se.session_id = s.id
        JOIN set_log sl ON sl.session_exercise_id = se.id
        WHERE se.exercise_id = ?
          AND s.status = 'completed'
          AND sl.is_warmup = 0
      `
      const params = [req.params.id]

      if (req.query.program_id) {
        sql += ' AND s.program_id = ?'
        params.push(parseInt(req.query.program_id))
      }

      sql += ' ORDER BY s.completed_at DESC, sl.set_number ASC'

      const rows = db.prepare(sql).all(...params)

      // Group by session
      const sessionsMap = new Map()
      for (const row of rows) {
        if (!sessionsMap.has(row.session_id)) {
          sessionsMap.set(row.session_id, {
            session_id:    row.session_id,
            session_name:  row.session_name,
            scheduled_date: row.scheduled_date,
            completed_at:  row.completed_at,
            sets: []
          })
        }
        sessionsMap.get(row.session_id).sets.push({
          set_id:       row.set_id,
          set_number:   row.set_number,
          weight_kg:    row.weight_kg,
          reps:         row.reps,
          rpe:          row.rpe,
          rir:          row.rir,
          is_completed: row.is_completed === 1
        })
      }

      const history = Array.from(sessionsMap.values()).slice(0, limit)

      res.json({ exercise_id: req.params.id, history })
    } catch (err) {
      console.error('[GET /exercises/:id/history]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  router.get('/:id/rm-history', (req, res) => {
    try {
      const exercise = db.prepare('SELECT id FROM exercise WHERE id = ?').get(req.params.id)
      if (!exercise) return res.status(404).json({ error: 'EXERCISE_NOT_FOUND' })

      const days = parseInt(req.query.days) || 90

      // Fetch the RM formula setting
      const formulaRow = db.prepare("SELECT value FROM settings WHERE key = 'rm_formula'").get()
      const formula = formulaRow ? JSON.parse(formulaRow.value) : 'epley'

      const rows = db.prepare(`
        SELECT
          date(s.completed_at) AS date,
          sl.weight_kg, sl.reps
        FROM session s
        JOIN session_exercise se ON se.session_id = s.id
        JOIN set_log sl ON sl.session_exercise_id = se.id
        WHERE se.exercise_id = ?
          AND s.status = 'completed'
          AND sl.is_warmup = 0
          AND sl.is_completed = 1
          AND sl.reps > 0
          AND sl.weight_kg > 0
          AND date(s.completed_at) >= date('now', ? || ' days')
        ORDER BY date ASC, sl.id ASC
      `).all(req.params.id, `-${days}`)

      const history = bestDailySets(rows, formula).map(row => ({
        date: row.date,
        estimated_1rm_kg: row.estimated_1rm_kg,
        formula
      }))

      res.json({ exercise_id: req.params.id, history })
    } catch (err) {
      console.error('[GET /exercises/:id/rm-history]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  // Declared BEFORE /:id to prevent Express from treating "toggle-exclusion" as an :id
  router.put('/:id/toggle-exclusion', (req, res) => {
    try {
      const exercise = db.prepare('SELECT * FROM exercise WHERE id = ?').get(req.params.id)
      if (!exercise) return res.status(404).json({ error: 'EXERCISE_NOT_FOUND' })

      const { is_excluded, exclusion_reason } = req.body
      if (is_excluded === undefined || is_excluded === null) {
        return res.status(400).json({ error: 'MISSING_IS_EXCLUDED' })
      }

      const newValue = (is_excluded === true || is_excluded === 1) ? 1 : 0

      db.prepare(`
        UPDATE exercise
        SET is_excluded      = ?,
            exclusion_reason = ?
        WHERE id = ?
      `).run(
        newValue,
        newValue === 1 ? (exclusion_reason || null) : null,
        req.params.id
      )

      const updated = db.prepare('SELECT * FROM exercise WHERE id = ?').get(req.params.id)
      res.json(parseExercise(updated))
    } catch (err) {
      console.error('[PUT /exercises/:id/toggle-exclusion]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  router.get('/:id', (req, res) => {
    try {
      const row = db.prepare('SELECT * FROM exercise WHERE id = ?').get(req.params.id)
      if (!row) return res.status(404).json({ error: 'EXERCISE_NOT_FOUND' })
      res.json(parseExercise(row))
    } catch (err) {
      console.error('[GET /exercises/:id]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  router.put('/:id', (_req,res) => res.status(403).json({error:'EXERCISE_CATALOG_READ_ONLY'}))
  router.delete('/:id', (_req,res) => res.status(403).json({error:'CANNOT_DELETE_BUILTIN_EXERCISE'}))

  return router
}
