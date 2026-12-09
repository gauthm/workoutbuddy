import fs from 'node:fs'
import { computeNextState } from '../../src/services/progressionEngine.js'
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import Database from 'better-sqlite3'
import { migrate } from '../../src/db/migrate.js'
import { calculateAchievableLoads } from '../../src/services/equipmentCalc.js'
import { isEquipmentAvailable } from '../../src/services/rotationEngine.js'
import { SIMPLE_CATEGORIES } from '../../public/js/components/equipment/inventoryCatalog.js'

const calc=(items,requirements)=>calculateAchievableLoads(items,{equipment_required:requirements,is_unilateral:1})
describe('Consistent inventory',()=>{
 it('automatic progression does not treat a band as a stack of plates',()=>{
  const result=computeNextState({current_weight_kg:10,consecutive_failures:0},[{reps:12,weight_kg:10}],{progression_model:'linear',target_sets:1,target_reps:12},null,[5,16],{resistance_is_approximate:true})
  assert.equal(result.current_weight_kg,10)
 })
 it('migration preserves existing inventory',()=>{
  const db=new Database(':memory:');try{
   for(const name of fs.readdirSync('src/db/migrations').filter(n=>parseInt(n)<=6&&n.endsWith('.sql')).sort()) db.exec(fs.readFileSync('src/db/migrations/'+name,'utf8'))
   db.exec('CREATE TABLE IF NOT EXISTS schema_version(version INTEGER PRIMARY KEY,applied_at TEXT DEFAULT (datetime(\'now\'))); INSERT INTO schema_version(version) VALUES(1),(2),(3),(4),(5),(6)')
   db.prepare("INSERT INTO equipment_item(category,name,count,weight_kg) VALUES('kettlebell','Avant',2,16)").run()
   const equipment=db.prepare('SELECT * FROM equipment_item').all()
   migrate(db);assert.deepEqual(db.prepare('SELECT * FROM equipment_item').all(),equipment)
  }finally{db.close()}
 })

 it('kettlebells use actual owned weights',()=>{
  const result=calc([{category:'kettlebell',count:1,weight_kg:12},{category:'kettlebell',count:2,weight_kg:16}],['kettlebell'])
  assert.deepEqual(result.loads_kg,[12,16]);assert.equal(result.min_increment_kg,4);assert.equal(result.max_load_kg,16)
 })
 it('bands expose ranges, never a fictitious progression increment',()=>{
  const result=calc([{category:'resistance_band',count:2,resistance_min_kg:5,resistance_max_kg:16},{category:'resistance_band',count:1,resistance_min_kg:10,resistance_max_kg:25}],['resistance_band'])
  assert.equal(result.max_load_kg,25);assert.equal(result.min_increment_kg,0);assert.equal(result.resistance_is_approximate,true);assert.equal(result.resistance_ranges.length,2)
 })
 it('an invalid band does not create an achievable load',()=>assert.deepEqual(calc([{category:'resistance_band',count:1,resistance_min_kg:16,resistance_max_kg:5}],['resistance_band']).loads_kg,[]))
 it('required additional equipment remains necessary',()=>assert.deepEqual(calc([{category:'kettlebell',count:1,weight_kg:16}],['kettlebell','bench']).loads_kg,[]))
 it('a power tower supports pull-ups and dips',()=>{
  assert.equal(isEquipmentAvailable(['pullup_bar'],[{category:'roman_chair'}]),true)
  assert.equal(isEquipmentAvailable(['dip_station'],[{category:'roman_chair'}]),true)
  assert.deepEqual(calc([{category:'roman_chair',count:1}],['roman_chair']).loads_kg,[0])
 })
 it('every shared list entry has a category accepted by SQLite',()=>{
  const db=new Database(':memory:');try{migrate(db);for(const category of SIMPLE_CATEGORIES)db.prepare('INSERT INTO equipment_item(category,name) VALUES(?,?)').run(category,category)}finally{db.close()}
 })
})
