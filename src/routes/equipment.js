import { message } from '../utils/messages.js'
import express from 'express'
import { calculateAchievableLoads } from '../services/equipmentCalc.js'
import { isFiniteNumber } from '../services/validation.js'

export { ALL_EQUIPMENT_CATEGORIES as VALID_CATEGORIES } from '../../public/js/components/equipment/inventoryCatalog.js'
import { ALL_EQUIPMENT_CATEGORIES as VALID_CATEGORIES } from '../../public/js/components/equipment/inventoryCatalog.js'

export function validEquipment(item) {
  if (!VALID_CATEGORIES.includes(item.category) || typeof item.name !== 'string' || !item.name.trim()) return false
  if (item.count !== undefined && !isFiniteNumber(item.count, { min: 1, integer: true })) return false
  if (item.category === 'plate' && (!item.count || item.count % 2 !== 0)) return false
  for (const key of ['weight_kg','weight_min_kg','weight_max_kg','weight_step_kg','resistance_min_kg','resistance_max_kg']) {
    if (item[key] === undefined || item[key] === null) continue
    if (!isFiniteNumber(item[key], { min: key === 'weight_step_kg' ? 0.01 : 0 })) return false
  }
  if (item.category === 'resistance_band' && (![item.resistance_min_kg,item.resistance_max_kg].every(Number.isFinite) || item.resistance_min_kg <= 0 || item.resistance_min_kg >= item.resistance_max_kg)) return false
  if (item.category === 'kettlebell' && (!Number.isFinite(item.weight_kg) || item.weight_kg <= 0)) return false
  if (item.category === 'dumbbell_adjustable' && (![item.weight_min_kg,item.weight_max_kg,item.weight_step_kg].every(Number.isFinite) || item.weight_min_kg >= item.weight_max_kg || item.weight_step_kg <= 0)) return false
  return item.notes === undefined || item.notes === null || typeof item.notes === 'string'
}

export function createEquipmentRouter(db) {
  const router = express.Router()

  // Save the whole editor atomically: additions, edits and removals stay drafts until here.
  router.put('/inventory', (req,res) => {
    try {
      const items=req.body?.items
      if (!Array.isArray(items)) return res.status(400).json({error:'INVALID_EQUIPMENT_VALUES'})
      const current=db.prepare('SELECT * FROM equipment_item ORDER BY id').all()
      if (req.body.expected!==undefined) {
        if (!Array.isArray(req.body.expected) || req.body.expected.some(item=>!item || typeof item!=='object')) return res.status(400).json({error:'INVALID_EQUIPMENT_VALUES'})
        const keys=['id','category','name','count','weight_kg','weight_min_kg','weight_max_kg','weight_step_kg','resistance_min_kg','resistance_max_kg','notes']
        const compare=rows=>JSON.stringify([...rows].sort((a,b)=>a.id-b.id).map(item=>keys.map(key=>item[key]??null)))
        if (compare(current)!==compare(req.body.expected)) return res.status(409).json({error:'INVENTORY_CHANGED'})
      }
      const existing=new Set(current.map(item=>item.id))
      const ids=new Set(), weighted=['barbell','ez_bar','plate','dumbbell_fixed','dumbbell_loadable','dumbbell_plate','kettlebell']
      for (const item of items) {
        if (!item || typeof item!=='object' || !validEquipment(item) ||
          !Number.isSafeInteger(item.count) || item.count<1 ||
          (weighted.includes(item.category) && (!Number.isFinite(item.weight_kg) || item.weight_kg<=0))) {
          return res.status(400).json({error:'INVALID_EQUIPMENT_VALUES'})
        }
        if (item.id!==undefined) {
          if (!Number.isSafeInteger(item.id) || ids.has(item.id) || !existing.has(item.id)) return res.status(409).json({error:'INVENTORY_CHANGED'})
          ids.add(item.id)
        }
      }
      db.transaction(() => {
        for (const id of existing) if (!ids.has(id)) db.prepare('DELETE FROM equipment_item WHERE id=?').run(id)
        const insert=db.prepare(`INSERT INTO equipment_item(category,name,weight_kg,count,weight_min_kg,weight_max_kg,
          weight_step_kg,resistance_min_kg,resistance_max_kg,notes) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        const update=db.prepare(`UPDATE equipment_item SET category=?,name=?,weight_kg=?,count=?,weight_min_kg=?,weight_max_kg=?,
          weight_step_kg=?,resistance_min_kg=?,resistance_max_kg=?,notes=? WHERE id=?`)
        for (const item of items) {
          const values=[item.category,item.name.trim(),item.weight_kg??null,item.count,item.weight_min_kg??null,
            item.weight_max_kg??null,item.weight_step_kg??null,item.resistance_min_kg??null,item.resistance_max_kg??null,item.notes??null]
          if (item.id!==undefined) update.run(...values,item.id)
          else insert.run(...values)
        }
      })()
      res.json({items:db.prepare('SELECT * FROM equipment_item ORDER BY id').all()})
    } catch (error) { console.error('[PUT /equipment/inventory]',error.message);res.status(500).json({error:'INTERNAL_ERROR'}) }
  })

  // Declared BEFORE parameterized routes: otherwise 'achievable-loads' would match :id
  router.get('/achievable-loads', (req, res) => {
    try {
      const exerciseId = req.query.exercise_id
      if (!exerciseId) return res.status(400).json({ error: 'MISSING_EXERCISE_ID' })

      const exercise = db.prepare('SELECT * FROM exercise WHERE id = ?').get(exerciseId)
      if (!exercise) return res.status(404).json({ error: 'EXERCISE_NOT_FOUND' })

      const items = db.prepare('SELECT * FROM equipment_item').all()

      const result = calculateAchievableLoads(items, {
        equipment_required: JSON.parse(exercise.equipment_required || '[]'),
        is_unilateral: exercise.is_unilateral
      })

      res.json({
        exercise_id: exerciseId,
        is_unilateral: exercise.is_unilateral === 1,
        ...result
      })
    } catch (err) {
      console.error('[GET /equipment/achievable-loads]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  router.get('/', (req, res) => {
    try {
      const items = db.prepare('SELECT * FROM equipment_item ORDER BY id ASC').all()
      res.json({ items })
    } catch (err) {
      console.error('[GET /equipment]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  router.post('/', (req, res) => {
    try {
      const {
        category, name, weight_kg, count,
        weight_min_kg, weight_max_kg, weight_step_kg,
        resistance_min_kg, resistance_max_kg, notes
      } = req.body

      // Validate category
      if (!VALID_CATEGORIES.includes(category)) {
        return res.status(400).json({
          error:  'INVALID_CATEGORY',
          detail: message('validation.valid_categories', { categories: VALID_CATEGORIES.join(', ') }),
        })
      }

      // Validate name
      if (typeof name !== 'string' || !name.trim()) {
        return res.status(400).json({ error: 'MISSING_NAME' })
      }

      // Validate even count for plate and dumbbell_plate
      if (category === 'plate') {
        const n = parseInt(count) || 1
        if (n < 2 || n % 2 !== 0) {
          return res.status(400).json({
            error:  'PLATE_COUNT_MUST_BE_EVEN',
            detail: message('validation.even_plate_count'),
          })
        }
      }

      // Count represents the actual number of handles or dumbbells.
      const effectiveCount = count ?? (category === 'dumbbell_loadable' ? 2 : 1)

      // Validate adjustable dumbbell fields
      if (category === 'dumbbell_adjustable') {
        if (!weight_min_kg || !weight_max_kg || !weight_step_kg) {
          return res.status(400).json({
            error:  'MISSING_ADJUSTABLE_FIELDS',
            detail: message('validation.adjustable_dumbbell_fields'),
          })
        }
        if (parseFloat(weight_min_kg) >= parseFloat(weight_max_kg)) {
          return res.status(400).json({ error: 'INVALID_WEIGHT_RANGE' })
        }
      }

      if (!validEquipment(req.body)) return res.status(400).json({ error: 'INVALID_EQUIPMENT_VALUES' })
      const result = db.prepare(`
        INSERT INTO equipment_item
          (category, name, weight_kg, count, weight_min_kg, weight_max_kg,
           weight_step_kg, resistance_min_kg, resistance_max_kg, notes)
        VALUES (?,?,?,?,?,?,?,?,?,?)
      `).run(
        category, name.trim(),
        weight_kg   ? parseFloat(weight_kg)   : null,
        effectiveCount,
        weight_min_kg       ? parseFloat(weight_min_kg)       : null,
        weight_max_kg       ? parseFloat(weight_max_kg)       : null,
        weight_step_kg      ? parseFloat(weight_step_kg)      : null,
        resistance_min_kg   ? parseFloat(resistance_min_kg)   : null,
        resistance_max_kg   ? parseFloat(resistance_max_kg)   : null,
        notes || null,
      )

      res.status(201).json(
        db.prepare('SELECT * FROM equipment_item WHERE id = ?').get(result.lastInsertRowid)
      )
    } catch (err) {
      console.error('[POST /equipment]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  router.put('/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT * FROM equipment_item WHERE id = ?').get(req.params.id)
      if (!existing) return res.status(404).json({ error: 'EQUIPMENT_NOT_FOUND' })

      const merged = { ...existing, ...req.body }
      if (!validEquipment(merged)) return res.status(400).json({ error: 'INVALID_EQUIPMENT_VALUES' })

      const fields = [
        'category', 'name', 'weight_kg', 'count',
        'weight_min_kg', 'weight_max_kg', 'weight_step_kg',
        'resistance_min_kg', 'resistance_max_kg', 'notes'
      ]

      const updates = []
      const values = []
      for (const f of fields) {
        if (req.body[f] !== undefined) {
          updates.push(`${f} = ?`)
          values.push(req.body[f])
        }
      }

      if (updates.length === 0) {
        return res.status(400).json({ error: 'NO_FIELDS_TO_UPDATE' })
      }

      values.push(req.params.id)
      db.prepare(`UPDATE equipment_item SET ${updates.join(', ')} WHERE id = ?`).run(...values)

      const updated = db.prepare('SELECT * FROM equipment_item WHERE id = ?').get(req.params.id)
      res.json(updated)
    } catch (err) {
      console.error('[PUT /equipment/:id]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  router.delete('/:id', (req, res) => {
    try {
      const existing = db.prepare('SELECT * FROM equipment_item WHERE id = ?').get(req.params.id)
      if (!existing) return res.status(404).json({ error: 'EQUIPMENT_NOT_FOUND' })

      db.prepare('DELETE FROM equipment_item WHERE id = ?').run(req.params.id)
      res.status(204).end()
    } catch (err) {
      console.error('[DELETE /equipment/:id]', err.message)
      res.status(500).json({ error: 'INTERNAL_ERROR' })
    }
  })

  return router
}
