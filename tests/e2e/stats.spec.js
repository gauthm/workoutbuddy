import {test,expect} from './fixtures.js'
import {L,call,get,planned,trainThroughUI} from './helpers.js'
test('a completed workout populates counters and chart, then muscle grouping',async({page,request})=>{
 const program=await planned(request);await trainThroughUI(page,request,program)
 await page.goto('/#/stats')
 const overview=await get(request,'/stats/overview')
 await expect(page.locator('.stats-metric').filter({hasText:L('stats.sessions_total')}).locator('strong')).toHaveText(String(overview.total_sessions))
 await expect(page.locator('canvas')).toBeVisible()
 await page.getByRole('combobox',{name:L('stats.grouping'),exact:true}).selectOption('muscle')
 await expect(page.locator('canvas')).toBeVisible()
 await page.reload()
 await expect(page.locator('.stats-metric').first().locator('strong')).toHaveText('1')
})
test('empty statistics: zero counters and empty state without chart errors',async({page})=>{
 await page.goto('/#/stats')
 await expect(page.locator('.stats-metric').first().locator('strong')).toHaveText('0')
 await expect(page.getByText(L('stats.no_data'),{exact:true})).toBeVisible()
 await expect(page.locator('canvas')).toHaveCount(0)
 await expect(page.locator('.stats-dashboard')).not.toContainText('NaN')
})

test('changing the 1RM formula chooses the best set and updates the plot', async ({ page, request }) => {
  const exerciseId = 'barbell_bench_press_medium_grip'
  const { id } = await call(request, 'post', '/sessions', {
    name: 'Progress test', scheduled_date: new Date().toISOString().slice(0, 10),
  }, 201)
  const exercise = await call(request, 'post', '/session-exercises', {
    session_id: id, exercise_id: exerciseId,
  }, 201)
  await call(request, 'post', `/sessions/${id}/start`)
  for (const [index, [weight_kg, reps]] of [[100, 1], [70, 12]].entries()) {
    await call(request, 'post', `/session-exercises/${exercise.id}/sets`, {
      set_number: index + 1, weight_kg, reps, is_completed: true,
    }, 201)
  }
  await call(request, 'post', `/sessions/${id}/complete`)

  await page.goto(`/#/stats/exercise/${exerciseId}`)
  await expect(page.locator('.progress-row__weight')).toHaveText('100 kg × 1')
  const formula = page.locator('.formula-selector select')
  await formula.selectOption('brzycki')
  await expect(page.locator('.progress-row__weight')).toHaveText('70 kg × 12')
  await expect(page.locator('.progress-row__rm')).toHaveText('100.8 kg')
  await expect(page.locator('canvas')).toBeVisible()
  await formula.selectOption('epley')
  await expect(page.locator('.progress-row__weight')).toHaveText('100 kg × 1')
  await expect(page.locator('canvas')).toBeVisible()
})

test('creation weight is visible then deletable without losing program reference, even after restart',async({page,request,app})=>{
 const program=await planned(request,{weight_kg:75,height_cm:175})
 await page.goto('/#/stats/bodyweight')
 await expect(page.locator('.bw-list-row')).toHaveCount(1)
 await expect(page.locator('.bw-list-row__weight')).toContainText('75')
 await page.locator('.bw-list-row .icon-btn--danger').click()
 await page.getByRole('dialog').getByRole('button',{name:L('common.confirm'),exact:true}).click()
 await expect(page.locator('.bw-list-row')).toHaveCount(0)
 expect((await get(request,`/programs/${program.id}`)).plan.parameters.weight_kg).toBe(75)
 await app.restart();await page.reload()
 await expect(page.getByText(L('bodyweight.no_entries'),{exact:true})).toBeVisible()
 expect((await get(request,'/bodyweight')).entries).toEqual([])
 const after=await get(request,`/programs/${program.id}`)
 expect(after.plan.parameters.weight_kg).toBe(75)
 expect(after.plan.parameters.height_cm).toBe(175)
})
