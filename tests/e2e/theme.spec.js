import {test,expect} from './fixtures.js'
import {L,pending,call,planned,startThroughUI} from './helpers.js'

async function contrast(page,selectors) {
  return page.evaluate(selectors=>{
    const rgba=value=>{const n=value.match(/[\d.]+/g).map(Number);return [...n.slice(0,3),n[3] ?? 1]}
    const blend=(fg,bg)=>fg.slice(0,3).map((v,i)=>v*fg[3]+bg[i]*(1-fg[3]))
    const background=element=>{
      const parents=[];for(let e=element;e;e=e.parentElement)parents.unshift(e)
      return parents.reduce((bg,e)=>blend(rgba(getComputedStyle(e).backgroundColor),bg),[255,255,255])
    }
    const luminance=rgb=>rgb.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0)
    const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
    return selectors.flatMap(selector=>Array.from(document.querySelectorAll(selector)).filter(e=>e.getClientRects().length).map(e=>{
      const style=getComputedStyle(e),bg=background(e)
      return {selector,contrast:ratio(blend(rgba(style.color),bg),bg),border:ratio(rgba(style.borderTopColor).slice(0,3),bg)}
    }))
  },selectors)
}

test('light theme: text, action, alert and field contrast, visible focus and persisted preference',async({page,request},info)=>{
 await page.goto('/#/settings')
 await page.getByText(L('settings.section_general'),{exact:true}).click()
 await page.locator('#SettingsView-state-settings-theme').selectOption('light')
 await pending(page).getByRole('button',{name:L('common.save'),exact:true}).click()
 await expect(page.locator('html')).toHaveAttribute('data-theme','light')
 await page.getByText(L('settings.section_profile'),{exact:true}).click()
 const input=page.getByLabel(L('settings.profile_display_name'),{exact:true})
 await input.focus()
 await expect(input).toHaveCSS('outline-style','solid')
 await expect(input).toHaveCSS('outline-width','2px')
 await page.getByText(L('settings.section_advanced'),{exact:true}).click()
 const results=await contrast(page,['.setting-row__label','.form-label','.form-select','.form-input','.btn:not(:disabled)','.bottom-nav__tab','.settings-section__title','.export-import__label','.export-import__hint'])
 expect(results.length).toBeGreaterThan(20)
 for(const row of results)expect(row.contrast,`${row.selector} text`).toBeGreaterThanOrEqual(4.5)
 for(const row of results.filter(row=>['.form-select','.form-input'].includes(row.selector)))expect(row.border,`${row.selector} boundary`).toBeGreaterThanOrEqual(3)
 await page.screenshot({path:info.outputPath('settings-light.png'),fullPage:true})
 await page.reload()
 await expect(page.locator('html')).toHaveAttribute('data-theme','light')
 await page.goto('/#/')
 for(const row of await contrast(page,['.btn--primary','.btn--secondary','.calendar-legend','.calendar-cell--other-month','.bottom-nav__tab']))expect(row.contrast,row.selector).toBeGreaterThanOrEqual(4.5)
 await expect(page.locator('.calendar-cell--other-month').first()).toHaveCSS('opacity','1')
 await page.screenshot({path:info.outputPath('home-light.png'),fullPage:true})
})

test('light theme: completed workout values remain readable',async({page,request},info)=>{
 await call(request,'put','/settings',{theme:'light'})
 const program=await planned(request)
 await startThroughUI(page,program)
 const block=page.locator('.exercise-block').first()
 if(!await block.locator('.set-row').first().isVisible())await block.locator('.exercise-block__toggle').click()
 const row=block.locator('.set-row:not(.set-row--warmup)').first()
 await row.locator('input').nth(0).fill('10')
 await row.locator('input').nth(1).fill('10')
 await row.getByRole('button',{name:/Valider la série/}).click()
 await expect(row.getByRole('button',{name:/Annuler la série/})).toBeVisible()
 await expect(row.locator('input').first()).toHaveCSS('opacity','1')
 for(const value of await contrast(page,['.set-row--done .set-row__input','.set-row__1rm','.exercise-block__subtitle']))expect(value.contrast,value.selector).toBeGreaterThanOrEqual(4.5)
 await page.screenshot({path:info.outputPath('session-light.png'),fullPage:true})
})

test('warm-up visuals: readable in both themes with fitting controls',async({page,request},info)=>{
 if(info.project.name==='mobile')await page.setViewportSize({width:320,height:740})
 await startThroughUI(page,await planned(request),{showWarmup:true})
 const panel=page.locator('.session-warmup')
 const check=async(stage,selectors)=>{
  for(const theme of ['dark','light']){
   await page.locator('html').evaluate((element,value)=>element.dataset.theme=value,theme)
   const text=await contrast(page,selectors)
   expect(text.length).toBeGreaterThan(0)
   for(const entry of text)expect(entry.contrast,`${stage} ${theme} ${entry.selector}`).toBeGreaterThanOrEqual(4.5)
   expect(await panel.evaluate(element=>{
    const bounds=element.getBoundingClientRect()
    return document.documentElement.scrollWidth<=innerWidth &&
     element.scrollWidth<=element.clientWidth &&
     Array.from(element.querySelectorAll('button')).filter(button=>button.getClientRects().length).every(button=>{
      const rect=button.getBoundingClientRect()
      return rect.left>=bounds.left && rect.right<=bounds.right && rect.height>=44
     })
   })).toBe(true)
   await panel.screenshot({path:info.outputPath(`warmup-${stage}-${theme}.png`)})
  }
 }
 await check('preview',['.session-warmup__hint','.session-warmup__steps li span','.session-warmup__option','.session-warmup__actions button'])
 await panel.getByRole('button',{name:L('session.warmup_start'),exact:true}).click()
 await panel.getByRole('button',{name:L('session.warmup_pause'),exact:true}).click()
 await expect(panel.getByRole('timer')).toBeVisible()
 await check('timer',['.session-warmup__current strong','.session-warmup__current span','.session-warmup__clock','.session-warmup__actions button'])
})
