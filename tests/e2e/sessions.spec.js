import {test,expect} from './fixtures.js'
import {L,call,get,pending,planned,skipSessionWarmup,startThroughUI,trainThroughUI} from './helpers.js'

test('enter data → undo a set → resume after reload and real server restart',async({page,request,app})=>{
 const p=await planned(request)
 await startThroughUI(page,p)
 const workRows=page.locator('.exercise-block--active .set-row:not(.set-row--warmup)')
 const row=workRows.first()
 const nextValidation=workRows.nth(1).getByRole('button',{name:/Valider la série/})
 await expect(row.getByRole('button',{name:/Valider la série/})).toBeEnabled()
 await expect(nextValidation).toBeDisabled()
 await row.locator('input').nth(0).fill('10');await row.locator('input').nth(1).fill('12')
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 await expect(nextValidation).toBeEnabled()
 await row.getByRole('button',{name:/Annuler la série/}).click()
 await expect(row.getByRole('button',{name:/Valider la série/})).toBeVisible()
 await expect(nextValidation).toBeDisabled()
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 await page.reload()
 await expect(page.locator('.set-row input').first()).toHaveValue('10')
 await app.restart();await page.reload()
 await expect(page.getByRole('button',{name:/Annuler la série/}).first()).toBeVisible()
 await expect(nextValidation).toBeEnabled()
 const active=(await get(request,'/sessions?status=in_progress')).sessions
 expect(active).toHaveLength(1)
 const detail=await get(request,`/sessions/${active[0].id}`)
 expect(detail.exercises[0].sets.filter(s=>s.is_completed)).toHaveLength(1)
 expect((await get(request,'/export')).data.exercise_progressions).toEqual([])
})

test('complete all sets → progression preserved → next targets suggested during workout',async({page,request})=>{
 // Include today: on a Friday, a Mon/Thu program only has next week's slots,
 // and performing its first workout early legitimately occupies its original slot.
 const weekday=(new Date().getDay()+6)%7
 const p=await planned(request,{training_days:[weekday,(weekday+3)%7].sort((a,b)=>a-b)})
 const session=await trainThroughUI(page,request,p)
 const exported=(await get(request,'/export')).data
 expect(exported.exercise_progressions.length).toBeGreaterThan(0)
 const learned=exported.exercise_progressions.find(e=>e.exercise_id===session.exercises[0].exercise_id)
 expect(learned.current_weight_kg).toBe(11)
 const next=(await get(request,'/sessions?active_program=1')).sessions.find(s=>s.status==='planned' && s.workout_template_id===session.workout_template_id)
 expect(next).toBeTruthy()
 await page.goto('/#/calendar')
 await expect(page.locator('.calendar-grid')).toBeVisible()
 const day=page.getByRole('button',{name:next.scheduled_date,exact:true})
 if(!await day.count())await page.getByRole('button',{name:L('calendar.next_month'),exact:true}).click()
 await day.click()
 await page.locator('.calendar-day-session').filter({hasText:next.name}).getByRole('button',{name:L('calendar.start'),exact:true}).click()
 await skipSessionWarmup(page)
 const active=(await get(request,'/sessions?status=in_progress')).sessions[0]
 const detail=await get(request,`/sessions/${active.id}`)
 const target=await get(request,`/sessions/${active.id}/target/${detail.exercises[0].template_exercise_id}`)
 expect(target.weight_kg).toBe(learned.current_weight_kg)
 const current=page.locator('.exercise-block--active')
 await expect(current.locator('.set-row input').first()).toHaveValue(String(target.weight_kg))
 const previous=current.locator('.exercise-previous')
 await expect(previous.getByRole('columnheader',{name:'1RM',exact:true})).toBeVisible()
 await expect(previous.locator('tbody tr').first().locator('td').last()).toHaveText('14')
})

test('guided warm-up adds optional cardio and restores a paused interval after reload',async({page,request})=>{
 const p=await planned(request)
 await page.clock.install()
 const advanceWarmup=async milliseconds=>{
  const next=await page.evaluate(ms=>Date.now()+ms,milliseconds)
  await page.clock.setSystemTime(next)
  await page.clock.runFor(250)
 }
 await startThroughUI(page,p,{showWarmup:true})
 const panel=page.locator('.session-warmup')
 const toggle=panel.locator('.session-warmup__toggle')
 const firstExercise=page.locator('.exercise-block').first().locator('.exercise-block__toggle')
 await expect(toggle).toHaveAttribute('aria-expanded','true')
 await expect(firstExercise).toHaveAttribute('aria-expanded','false')
 const preview=panel.locator('.session-warmup__steps li')
 const count=await preview.count()
 await panel.getByRole('checkbox',{name:L('session.warmup_extra_cardio')}).check()
 await expect(preview).toHaveCount(count+1)
 await expect(preview.nth(1)).toContainText(L('session.warmup_move_brisk_march'))
 await panel.getByRole('button',{name:L('session.warmup_start'),exact:true}).click()
 await expect(panel.locator('.session-warmup__current strong')).toHaveText(L('session.warmup_move_march'))
 await expect(panel.locator('.session-warmup__interval p')).toContainText(L('session.warmup_move_brisk_march'))
 await advanceWarmup(46000)
 await expect(panel.locator('.session-warmup__current strong')).toHaveText(L('session.warmup_move_brisk_march'))
 await page.reload()
 await expect(panel.locator('.session-warmup__current strong')).toHaveText(L('session.warmup_move_brisk_march'))
 await panel.getByRole('button',{name:L('session.warmup_pause'),exact:true}).click()
 const countdown=panel.getByRole('timer')
 const pausedTime=await countdown.textContent()
 await advanceWarmup(100000)
 await page.reload()
 await expect(countdown).toHaveText(pausedTime)
 await expect(panel.locator('.session-warmup__current strong')).toHaveText(L('session.warmup_move_brisk_march'))
 await panel.getByRole('button',{name:L('session.warmup_resume'),exact:true}).click()
 await advanceWarmup(300000)
 await expect(toggle).toContainText(L('session.warmup_status_done'))
 await expect(toggle).toHaveAttribute('aria-expanded','false')
 await expect(firstExercise).toHaveAttribute('aria-expanded','true')
 await page.reload()
 await expect(firstExercise).toHaveAttribute('aria-expanded','true')
 await expect(toggle).toContainText(L('session.warmup_status_done'))
 const [active]=(await get(request,'/sessions?status=in_progress')).sessions
 expect((await get(request,`/sessions/${active.id}`)).exercises.flatMap(exercise=>exercise.sets)).toEqual([])
})

test('a skipped warm-up stays collapsed until a new workout attempt',async({page,request})=>{
 const p=await planned(request)
 await startThroughUI(page,p)
 const toggle=page.locator('.session-warmup__toggle')
 await page.reload()
 await expect(toggle).toHaveAttribute('aria-expanded','false')
 await expect(toggle).toContainText(L('session.warmup_status_skipped'))
 await expect(page.locator('.exercise-block--active .set-row').first()).toBeVisible()
 await page.getByRole('banner').getByRole('button',{name:L('session.complete'),exact:true}).click()
 await page.getByRole('dialog').getByRole('button',{name:L('session.discard_exit'),exact:true}).click()
 await page.waitForURL('**/#/')
 await startThroughUI(page,p,{showWarmup:true})
 await expect(toggle).toHaveAttribute('aria-expanded','true')
 await expect(page.getByRole('button',{name:L('session.warmup_start'),exact:true})).toBeVisible()
})

test('the 1RM in the set and record notice uses the saved formula and locale',async({page,request})=>{
 await call(request,'put','/settings',{rm_formula:'brzycki'})
 const p=await planned(request)
 await startThroughUI(page,p)
 const block=page.locator('.exercise-block--active')
 const row=block.locator('.set-row:not(.set-row--warmup)').first()
 const rm=row.locator('.set-row__1rm')
 await expect(block.locator('.set-row-header').getByText('1RM',{exact:true})).toBeVisible()
 await row.locator('input').nth(1).fill('8')
 await row.locator('input').nth(0).fill('0')
 await expect(rm).toHaveText('—')
 await row.locator('input').nth(0).fill('60')
 await expect(rm).toHaveText('74,48')
 await row.getByRole('button',{name:/Valider la série/}).click()
 const notice=L('session.pr_toast').replace('{{weight}}','60').replace('{{reps}}','8').replace('{{rm}}','74,48')
 await expect(page.locator('.toast--success')).toContainText(notice)
 await expect(rm).toHaveText('74,48')
 await page.reload()
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 await expect(rm).toHaveText('74,48')
})

test('the next-set suggestion preserves drafts and applies only when accepted',async({page,request})=>{
 const p=await planned(request)
 await startThroughUI(page,p)
 const [active]=(await get(request,'/sessions?status=in_progress')).sessions
 const [exercise]=(await get(request,`/sessions/${active.id}`)).exercises
 const target=await get(request,`/sessions/${active.id}/target/${exercise.template_exercise_id}`)
 const block=page.locator('.exercise-block--active')
 const rows=block.locator('.set-row:not(.set-row--warmup)')
 const first=rows.first(), second=rows.nth(1)
 const nextWeight=second.locator('input').nth(0), nextReps=second.locator('input').nth(1)
 const card=block.locator('.set-adjustment')
 const validate=first.getByRole('button',{name:/Valider la série/})
 await nextWeight.fill('29')
 await nextReps.fill('11')
 await first.locator('input').nth(0).fill(String(target.weight_kg))
 await first.locator('input').nth(1).fill(String(target.reps_min-2))
 await validate.click()
 await expect(card).toContainText(L('session.set_adjustment_title').replace('{{n}}','2'))
 await expect(nextWeight).toHaveValue('29')
 await expect(nextReps).toHaveValue('11')
 await card.getByRole('button',{name:L('session.set_adjustment_keep'),exact:true}).click()
 await expect(card).toHaveCount(0)
 await expect(nextWeight).toHaveValue('29')
 await expect(nextReps).toHaveValue('11')

 await first.getByRole('button',{name:/Annuler la série/}).click()
 await expect(card).toHaveCount(0)
 await validate.click()
 await expect(card).toBeVisible()
 const upperLoad=target.weight_kg*(1+(target.reps_min-2)/30)/(1+(target.reps_min+2)/30)
 const proposedWeight=Math.max(...target.achievable_loads_kg.filter(load=>load>0&&load<=upperLoad+0.001))
 await expect(card).toContainText(`${proposedWeight} kg × ${target.reps_min}`)
 await card.getByRole('button',{name:L('session.set_adjustment_apply'),exact:true}).click()
 await expect(card).toHaveCount(0)
 await expect(nextWeight).toHaveValue(String(proposedWeight))
 await expect(nextReps).toHaveValue(String(target.reps_min))
 expect((await get(request,`/sessions/${active.id}`)).exercises[0].sets).toHaveLength(1)

 await second.getByRole('button',{name:/Valider la série/}).click()
 await expect(second.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 await expect(card).toHaveCount(0)
})

test('an interrupted set save leaves input retryable without duplicates',async({page,request})=>{
 const p=await planned(request);await startThroughUI(page,p)
 const row=page.locator('.exercise-block--active .set-row').first()
 await row.locator('input').nth(0).fill('10');await row.locator('input').nth(1).fill('12')
 await page.route('**/api/v1/session-exercises/*/sets',route=>route.abort('connectionfailed'),{times:1})
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(page.locator('.toast--error')).toBeVisible()
 await expect(row.locator('input').first()).toHaveValue('10')
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 const active=(await get(request,'/sessions?status=in_progress')).sessions[0]
 const detail=await get(request,`/sessions/${active.id}`)
 expect(detail.exercises[0].sets).toHaveLength(1)
})

test('finishing offers continue or leave without saving, returning to an empty workout',async({page,request,app})=>{
 const p=await planned(request);await startThroughUI(page,p)
 const active=(await get(request,'/sessions?status=in_progress')).sessions[0]
 const row=page.locator('.exercise-block--active .set-row').first()
 await row.locator('input').nth(0).fill('10');await row.locator('input').nth(1).fill('12')
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 await page.getByRole('banner').getByRole('button',{name:L('session.complete'),exact:true}).click()
 const dialog=page.getByRole('dialog')
 await dialog.getByRole('button',{name:L('session.continue_workout'),exact:true}).click()
 await expect(dialog).toHaveCount(0)
 expect((await get(request,`/sessions/${active.id}`)).status).toBe('in_progress')
 await page.getByRole('banner').getByRole('button',{name:L('session.complete'),exact:true}).click()
 await dialog.getByRole('button',{name:L('session.discard_exit'),exact:true}).click()
 await page.waitForURL('**/#/')
 await app.restart();await page.reload()
 const reset=await get(request,`/sessions/${active.id}`)
 expect(reset.status).toBe('planned');expect(reset.started_at).toBeNull()
 expect(reset.exercises.every(ex=>!ex.sets.length)).toBe(true)
 expect((await get(request,'/export')).data.personal_records).toEqual([])
 expect((await get(request,'/sessions?status=in_progress')).sessions).toHaveLength(0)
})

test('set response lost after write: retry retains one set',async({page,request})=>{
 const p=await planned(request);await startThroughUI(page,p)
 const row=page.locator('.exercise-block--active .set-row').first()
 await row.locator('input').nth(0).fill('10');await row.locator('input').nth(1).fill('12')
 await page.route('**/api/v1/session-exercises/*/sets',async route=>{await route.fetch();await route.abort('connectionfailed')},{times:1})
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(page.locator('.toast--error')).toBeVisible()
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 const s=(await get(request,'/sessions?status=in_progress')).sessions[0],detail=await get(request,`/sessions/${s.id}`)
 expect(detail.exercises[0].sets).toHaveLength(1)
})

test('cannot finish during a set save, then recover lost completion response',async({page,request})=>{
 const p=await planned(request);await startThroughUI(page,p)
 const row=page.locator('.exercise-block--active .set-row').first()
 await row.locator('input').nth(0).fill('10');await row.locator('input').nth(1).fill('12')
 let release;const gate=new Promise(resolve=>{release=resolve})
 await page.route('**/api/v1/session-exercises/*/sets',async route=>{await gate;await route.continue()},{times:1})
 await row.getByRole('button',{name:/Valider la série/}).click()
 const finish=page.getByRole('banner').getByRole('button',{name:L('session.complete'),exact:true})
 try {await expect(finish).toBeDisabled()} finally {release()}
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 await expect(finish).toBeEnabled()
 await page.route('**/api/v1/sessions/*/complete',async route=>{await route.fetch();await route.abort('connectionfailed')},{times:1})
 await finish.click()
 await page.getByRole('dialog').getByRole('button',{name:L('session.save_exit'),exact:true}).click()
 await page.waitForURL('**/#/session/history')
 expect((await get(request,'/sessions?status=completed')).sessions).toHaveLength(1)
 const saved=(await get(request,'/export')).data
 expect(saved.set_logs).toHaveLength(1)
 expect(saved.exercise_progression_events).toHaveLength(1)
})

test('abrupt shutdown after completion: workout and set recovered without duplicates',async({page,request,app})=>{
 const p=await planned(request);await startThroughUI(page,p)
 const row=page.locator('.exercise-block--active .set-row').first()
 await row.locator('input').nth(0).fill('10');await row.locator('input').nth(1).fill('12')
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 const before=(await get(request,'/sessions?status=in_progress')).sessions[0]
 await app.restart({abrupt:true});await page.reload()
 await expect(page.locator('.exercise-block--active .set-row--done')).toHaveCount(1)
 const after=(await get(request,'/sessions?status=in_progress')).sessions
 expect(after).toHaveLength(1);expect(after[0].id).toBe(before.id);expect(after[0].started_at).toBe(before.started_at)
 const detail=await get(request,`/sessions/${before.id}`)
 expect(detail.exercises[0].sets).toHaveLength(1)
 expect(detail.exercises[0].sets[0].weight_kg).toBe(10)
})

test('retry with a different value after lost response: explicit conflict and no silent write',async({page,request})=>{
 const p=await planned(request);await startThroughUI(page,p)
 const row=page.locator('.exercise-block--active .set-row').first()
 await row.locator('input').nth(0).fill('10');await row.locator('input').nth(1).fill('12')
 await page.route('**/api/v1/session-exercises/*/sets',async route=>{await route.fetch();await route.abort('connectionfailed')},{times:1})
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(page.locator('.toast--error')).toBeVisible()
 await row.locator('input').nth(0).fill('20')
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(page.locator('.toast--error').filter({hasText:L('session.set_conflict')})).toBeVisible()
 await page.reload()
 await expect(page.locator('.exercise-block--active .set-row--done input').first()).toHaveValue('10')
 const active=(await get(request,'/sessions?status=in_progress')).sessions[0]
 expect((await get(request,`/sessions/${active.id}`)).exercises[0].sets).toHaveLength(1)
})

test('leave without saving recovers a lost response after reset',async({page,request})=>{
 const p=await planned(request);await startThroughUI(page,p)
 const active=(await get(request,'/sessions?status=in_progress')).sessions[0]
 const row=page.locator('.exercise-block--active .set-row').first()
 await row.locator('input').nth(0).fill('10');await row.locator('input').nth(1).fill('12')
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 await page.route('**/api/v1/sessions/*/reset',async route=>{await route.fetch();await route.abort('connectionfailed')},{times:1})
 await page.getByRole('banner').getByRole('button',{name:L('session.complete'),exact:true}).click()
 await page.getByRole('dialog').getByRole('button',{name:L('session.discard_exit'),exact:true}).click()
 await page.waitForURL('**/#/')
 const reset=await get(request,`/sessions/${active.id}`)
 expect(reset.status).toBe('planned');expect(reset.started_at).toBeNull()
 expect(reset.exercises.every(ex=>!ex.sets.length)).toBe(true)
 expect((await get(request,'/sessions?status=in_progress')).sessions).toHaveLength(0)
})

test('rest runs between exercises and ends with the workout',async({page,request})=>{
 const p=await planned(request)
 for(const template of p.templates)for(const ex of template.exercises)await call(request,'put',`/template-exercises/${ex.id}`,{rest_seconds:2})
 await startThroughUI(page,p)
 const block=page.locator('.exercise-block--active')
 const rows=block.locator('.set-row:not(.set-row--warmup)')
 await rows.first().getByRole('button',{name:/Valider la série/}).click()
 const dock=page.locator('.session-rest-dock')
 await expect(dock).toBeVisible()
 await expect(dock.locator('.rest-timer__complete')).toContainText(L('session.rest_done'))
 await expect(dock).toHaveClass(/session-rest-dock--complete/)
 await page.screenshot({path:test.info().outputPath('rest-complete.png')})
 await expect(dock).toHaveCount(0,{timeout:8000})
 const count=await rows.count()
 for(let i=1;i<count;i++){
  await rows.nth(i).getByRole('button',{name:/Valider la série/}).click()
  await expect(dock).toBeVisible()
  if(i<count-1){
   await dock.getByRole('button',{name:L('session.rest_skip'),exact:true}).click()
   await expect(dock).toHaveCount(0)
  }
 }
 await expect(block).toHaveClass(/exercise-block--complete/)
 await block.locator('.exercise-block__next').click()
 await expect(block).not.toHaveClass(/exercise-block--complete/)
 await expect(dock).toBeVisible()
 const blocks=page.locator('.exercise-block')
 const exerciseCount=await blocks.count()
 expect(exerciseCount).toBeGreaterThan(1)
 for(let i=1;i<exerciseCount;i++){
  const exercise=blocks.nth(i)
  if(i>1)await exercise.locator('.exercise-block__toggle').click()
  const sets=exercise.locator('.set-row:not(.set-row--warmup)')
  for(const set of await sets.all()){
   await set.getByRole('button',{name:/Valider la série/}).click()
   await expect(set.getByRole('button',{name:/Annuler la série/})).toBeVisible()
  }
  await expect(exercise).toHaveClass(/exercise-block--complete/)
 }
 await expect(dock).toHaveCount(0)
 const finalSet=block.locator('.set-row:not(.set-row--warmup)').last()
 await finalSet.getByRole('button',{name:/Annuler la série/}).click()
 await finalSet.getByRole('button',{name:/Valider la série/}).click()
 await expect(finalSet.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 await expect(dock).toHaveCount(0)
})

test('the previous rest notice cannot dismiss a new rest timer',async({page,request})=>{
 const p=await planned(request)
 for(const template of p.templates)for(const ex of template.exercises)await call(request,'put',`/template-exercises/${ex.id}`,{rest_seconds:30})
 await page.clock.install()
 await startThroughUI(page,p)
 const rows=page.locator('.exercise-block--active .set-row:not(.set-row--warmup)')
 const dock=page.locator('.session-rest-dock')
 await rows.first().getByRole('button',{name:/Valider la série/}).click()
 const shorten=dock.getByRole('button',{name:L('session.rest_less'),exact:true})
 await shorten.click()
 await shorten.click()
 await expect(dock).toHaveClass(/session-rest-dock--complete/)
 await rows.nth(1).getByRole('button',{name:/Valider la série/}).click()
 const skip=dock.getByRole('button',{name:L('session.rest_skip'),exact:true})
 await expect(skip).toBeVisible()
 await page.clock.fastForward(5000)
 await expect(skip).toBeVisible()
 await skip.click()
 await expect(dock).toHaveCount(0)
})

for(const soundEnabled of [true,false]){
 test(`rest completion uses the saved ${soundEnabled?'sound':'vibration'} preference independently`,async({page,request})=>{
  await page.addInitScript(()=>{
   const signals=window.restSignals={resumes:0,media:0,tones:0,vibrations:0}
   HTMLMediaElement.prototype.play=async()=>{
    signals.media++
    throw new DOMException('Autoplay blocked','NotAllowedError')
   }
   window.AudioContext=class{
    state='suspended'
    currentTime=0
    async resume(){
     if(!navigator.userActivation.isActive)throw new DOMException('User activation required','NotAllowedError')
     this.state='running'
     signals.resumes++
    }
    createOscillator(){
     return {frequency:{},connect(){},start(){signals.tones++},stop(){}}
    }
    createGain(){
     return {connect(){},gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}}}
    }
   }
   Object.defineProperty(navigator,'vibrate',{value:()=>{signals.vibrations++;return true}})
  })
  const p=await planned(request)
  for(const template of p.templates)for(const ex of template.exercises)await call(request,'put',`/template-exercises/${ex.id}`,{rest_seconds:10})
  const disabledLabel=L(soundEnabled?'settings.timer_vibration':'settings.timer_sound')
  const enabledLabel=L(soundEnabled?'settings.timer_sound':'settings.timer_vibration')
  const settingSection=page.locator('.settings-view').getByRole('button',{name:L('settings.section_session'),exact:true})
  const disabledOption=page.getByRole('checkbox',{name:disabledLabel,exact:true})
  const enabledOption=page.getByRole('checkbox',{name:enabledLabel,exact:true})
  await page.goto('/#/settings')
  await settingSection.click()
  await expect(disabledOption).toBeChecked()
  await disabledOption.uncheck()
  await pending(page).getByRole('button',{name:L('common.save'),exact:true}).click()
  await expect(pending(page)).toHaveCount(0)
  await page.reload()
  await settingSection.click()
  await expect(disabledOption).not.toBeChecked()
  await expect(enabledOption).toBeChecked()

  await startThroughUI(page,p)
  const rows=page.locator('.exercise-block--active .set-row:not(.set-row--warmup)')
  const dock=page.locator('.session-rest-dock')
  const readSignals=()=>page.evaluate(()=>window.restSignals)
  await rows.first().getByRole('button',{name:/Valider la série/}).click()
  const shorten=dock.getByRole('button',{name:L('session.rest_less'),exact:true})
  await expect(shorten).toBeVisible()
  expect(await readSignals()).toEqual({resumes:soundEnabled?1:0,media:0,tones:0,vibrations:0})
  await shorten.click()
  await expect(dock).toHaveClass(/session-rest-dock--complete/)
  const expected=soundEnabled?{resumes:1,media:1,tones:1,vibrations:0}:{resumes:0,media:0,tones:0,vibrations:1}
  await expect.poll(readSignals).toEqual(expected)

  await rows.nth(1).getByRole('button',{name:/Valider la série/}).click()
  await dock.getByRole('button',{name:L('session.rest_skip'),exact:true}).click()
  await expect(dock).toHaveCount(0)
  expect(await readSignals()).toEqual(expected)
 })
}

test('starting another workout explains the active session conflict in French and English',async({page,request})=>{
 const p=await planned(request);await startThroughUI(page,p)
 const sessions=(await get(request,'/sessions?active_program=1')).sessions
 const next=sessions.find(s=>s.status==='planned')
 for(const language of ['fr','en']){
  await request.put('/api/v1/settings',{data:{language}})
  await page.goto('/#/calendar');await page.reload()
  await expect(page.locator('.calendar-grid')).toBeVisible()
  const day=page.getByRole('button',{name:next.scheduled_date,exact:true})
  if(!await day.count())await page.locator('.calendar-nav button').last().click()
  await day.click()
  const startLabel=language==='fr'?L('calendar.start'):'Start'
  await page.locator('.calendar-day-session').filter({hasText:next.name}).getByRole('button',{name:startLabel,exact:true}).click()
  await expect(page.locator('.toast--error')).toContainText(language==='fr'?'Une séance est déjà en cours.':'A workout is already in progress.')
  await expect(page.locator('.toast--error')).not.toContainText('SESSION_ALREADY_IN_PROGRESS')
 }
})
