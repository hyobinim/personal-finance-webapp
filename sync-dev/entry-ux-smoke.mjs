// Synthetic guest data only; exercise phone/tablet/desktop Chromium layout.
import {chromium,devices} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const server=createServer(async(req,res)=>{
 try{const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
 if(!['index.html','cloud-ui.bundle.js','sw.js','pennymap-icon.png','manifest.webmanifest'].includes(name)){res.writeHead(404).end();return;}
 res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':'text/javascript'}).end(await readFile(new URL('./dist/'+name,import.meta.url)));
 }catch{res.writeHead(500).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
try{
 for(const [name,opts] of [['phone',devices['iPhone 13']],['tablet',devices['iPad (gen 7)']],['desktop',{viewport:{width:1440,height:900}}]]){
  const ctx=await browser.newContext({...opts,timezoneId:'Asia/Seoul',serviceWorkers:'block'});
  await ctx.route(origin+'/api/**',r=>r.fulfill({status:401,contentType:'application/json',body:'{"error":"Authentication required"}'}));
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(origin);await p.locator('#mc-gate-guest').click();
  const insets=await p.locator('#asset-flow-table').evaluate(table=>Array.from(table.rows).map(row=>[parseFloat(getComputedStyle(row.cells[0]).paddingLeft),parseFloat(getComputedStyle(row.cells[row.cells.length-1]).paddingRight)]));
  assert.ok(insets.length>1&&insets.every(([left,right])=>left>=8&&left===right&&left===insets[0][0]));

  const regular=await p.evaluate(()=>window.__moneycalApp.snapshot());
  assert.deepEqual(regular.investTypes.map(t=>t.key),['국내주식','해외주식','ETF·펀드','채권','CMA·MMF','가상자산','기타 투자']);
  assert.deepEqual(Object.keys(regular.settings.investInitByType),regular.investTypes.map(t=>t.key));
  assert.ok(Object.values(regular.settings.investInitByType).every(v=>v===0));
  await p.waitForTimeout(800);
  const normalFont=await p.locator('#mc-kpi-income').evaluate(el=>getComputedStyle(el).fontSize);
  await p.evaluate(()=>{
    const s=window.__moneycalApp.snapshot(), date=document.querySelector('.day-cell[aria-current="date"]').dataset.date, method=s.paymentMethods[0].id;
    s.paymentMethods[0].init=900000000;
    s.entries=[
      {id:'large-income',date,memo:'가상 입금',category:'수입',method,amount:1234567890,incomeType:'월급'},
      {id:'large-spend',date,memo:'가상 지출',category:'음식',method,amount:876543210},
      {id:'large-invest',date,memo:'가상 투자',category:'투자',method,amount:123456789,investType:'국내주식'}
    ];
    s.budgets={음식:999999999};window.__moneycalApp.replace(s);
  });
  await p.waitForTimeout(900);
  assert.equal(await p.locator('#mc-kpi-income').textContent(),'+1,234,567,890원');
  const fit=await p.locator('#mc-kpi-income,#mc-kpi-spend,#mc-kpi-invest,#mc-kpi-total').evaluateAll(es=>es.map(e=>({width:e.clientWidth,scroll:e.scrollWidth,size:parseFloat(getComputedStyle(e).fontSize)})));
  assert.ok(fit.every(x=>x.scroll<=x.width+1&&x.size>=10),JSON.stringify(fit));
  assert.ok(await p.locator('#asset-flow-table').evaluate(e=>e.scrollWidth<=e.parentElement.clientWidth+1),'large amount table overflows');
  await p.evaluate(s=>window.__moneycalApp.replace(s),regular);
  await p.waitForTimeout(300);
  assert.equal(await p.locator('#mc-kpi-income').evaluate(el=>getComputedStyle(el).fontSize),normalFont);
  console.log('PASS',name,'large amounts fit and retain full digits; normal font restored');
  await p.locator('.bottom-tab-btn[data-tab="ledger"]').click();
  const date=await p.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')});
  const today=p.locator('.day-cell[aria-current="date"]');
  assert.equal(await today.count(),1);assert.equal(await today.getAttribute('data-date'),date);
  assert.equal(await today.evaluate(e=>getComputedStyle(e).outlineWidth),'1px');
  assert.equal(await today.evaluate(e=>getComputedStyle(e).outlineColor),'rgb(167, 165, 168)');
  if(name==='desktop'){
    const rect=await today.boundingBox();
    await p.mouse.move(rect.x+rect.width/2,rect.y+rect.height/2);
    await p.mouse.down();
    await p.waitForTimeout(200);
    assert.equal(await today.evaluate(e=>getComputedStyle(e).transform),'none');
    // Cancel the pointer without arming the date.
    await p.mouse.move(0,0);await p.mouse.up();
  }
  assert.equal(await p.locator('#mobile-selected-day-panel').evaluate(e=>getComputedStyle(e).animationName),'none');
  async function open(){const trigger=today.locator(".day-date-trigger:visible");await trigger.click();assert.ok(await p.locator('#day-drawer').isHidden());await trigger.click();await p.locator('#entry-memo').waitFor({state:'visible'});assert.equal(await p.locator('#entry-id').inputValue(),'');}
  await open();
  assert.equal(await today.evaluate(e=>getComputedStyle(e).boxShadow),"none");
  const fontSizes=await p.locator('#entry-form input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]),#entry-form select,#entry-form textarea').evaluateAll(es=>es.map(e=>parseFloat(getComputedStyle(e).fontSize)));
  if(name!=='desktop')assert.ok(fontSizes.every(n=>n>=16),JSON.stringify(fontSizes));
  else assert.equal(await p.locator('#entry-memo').evaluate(e=>getComputedStyle(e).fontSize),'14px');
  await p.locator('#entry-memo').fill('QA '+name+' 첫 거래');
  await p.locator('#entry-amount').fill('1000');
  await p.locator('#btn-submit-entry').click();await p.locator('#day-drawer').waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>window.__moneycalApp.snapshot().entries.length),1);
  await open();await p.locator('#btn-submit-entry').click();assert.ok(await p.locator('#day-drawer').isVisible()); // invalid draft stays open
  await p.locator('#entry-memo').fill('QA '+name+' 두 번째 거래');await p.locator('#entry-amount').fill('2000');
  await p.locator('#btn-submit-entry').click();await p.locator('#day-drawer').waitFor({state:'hidden'});
  assert.equal(await p.evaluate(()=>window.__moneycalApp.snapshot().entries.length),2);
  const entries=await p.evaluate(()=>window.__moneycalApp.snapshot().entries);
  const first=entries.find(e=>e.memo.includes('첫 거래')),second=entries.find(e=>e.memo.includes('두 번째 거래'));
  const directCalendar=name==='phone'?p.locator('#mobile-selected-day-panel .mobile-day-entry').filter({hasText:'두 번째 거래'}):today.locator('.calendar-entry-edit').filter({hasText:'두 번째 거래'});
  if(name==='phone')await today.locator('.day-date-trigger:visible').click();
  await directCalendar.click();
  assert.equal(await p.locator('#entry-id').inputValue(),second.id);
  assert.equal(await p.locator('#entry-amount').inputValue(),'2,000');
  assert.equal(await p.locator('#btn-submit-entry').textContent(),'수정 내용 저장');
  await p.locator('#entry-amount').fill('2500');
  await p.locator('#btn-submit-entry').click();
  await p.locator('#day-drawer').waitFor({state:'hidden'});
  await p.locator('.view-mode-btn[data-view="list"]').click();
  await p.locator('.feed-entry-btn').filter({hasText:'첫 거래'}).click();
  assert.equal(await p.locator('#entry-id').inputValue(),first.id);
  assert.equal(await p.locator('#entry-amount').inputValue(),'1,000');
  await p.locator('#entry-amount').fill('1500');await p.locator('#btn-submit-entry').click();
  await p.locator('#day-drawer').waitFor({state:'hidden'});
  // List has an explicit create button; direct editing never resets into a new entry form.
  await p.locator('#btn-feed-add-entry').click();
  assert.equal(await p.locator('#entry-id').inputValue(),'');
  assert.equal(await p.locator('#entry-date').inputValue(),date);
  await p.locator('#btn-close-drawer').click();await p.locator('#day-drawer').waitFor({state:'hidden'});
  await p.locator('.view-mode-btn[data-view="calendar"]').click();
  assert.ok(await p.locator('#btn-feed-add-entry').isHidden());
  await p.locator('#calendar-bottom-add').click();assert.equal(await p.locator('#entry-date').inputValue(),date);
  await p.locator('#btn-close-drawer').click();await p.locator('#day-drawer').waitFor({state:'hidden'});
  if(await p.locator('.calendar-blank-add').count()){
    await p.locator('.calendar-blank-add').first().click();assert.equal(await p.locator('#entry-date').inputValue(),date);
    await p.locator('#btn-close-drawer').click();await p.locator('#day-drawer').waitFor({state:'hidden'});
  }
  if(name!=='desktop'){
    const cdp=await ctx.newCDPSession(p);
    const grid=p.locator('#calendar-grid'), title=p.locator('#calendar-title');
    async function swipe(dx,dy){
      await grid.scrollIntoViewIfNeeded();
      const r=await grid.boundingBox(), v=p.viewportSize();
      const x=Math.round(Math.min(r.x+r.width-20,Math.max(r.x+20,r.x+r.width/2-dx/2)));
      const y=Math.round(Math.min(v.height-150,Math.max(150,r.y+Math.min(r.height/2,200)-dy/2)));
      assert.ok(x>=r.x&&x<=r.x+r.width&&y>=r.y&&y<=r.y+r.height);
      await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y,id:1}]});
      for(let i=1;i<=8;i++)await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x+dx*i/8,y:y+dy*i/8,id:1}]});
      await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await p.waitForTimeout(400);
      assert.ok(await p.locator('#day-drawer').isHidden());
    }
    const original=await title.textContent(), snapshot=await p.evaluate(()=>window.__moneycalApp.snapshot());
    const advance=!(await p.locator('#btn-next-month').isDisabled());
    if(advance){
      await swipe(-130,0);assert.notEqual(await title.textContent(),original);
      await swipe(130,0);assert.equal(await title.textContent(),original);
    }else{
      assert.ok(!(await p.locator('#btn-prev-month').isDisabled()));
      await swipe(130,0);assert.notEqual(await title.textContent(),original);
      await swipe(-130,0);assert.equal(await title.textContent(),original);
    }
    await swipe(0,-95);assert.equal(await title.textContent(),original);
    assert.deepEqual(await p.evaluate(()=>window.__moneycalApp.snapshot()),snapshot);
    console.log('PASS',name,'horizontal touch gestures both directions, vertical gesture unchanged, no drawer activation or data changes');
    await cdp.detach();
  }
  const after=await p.evaluate(()=>window.__moneycalApp.snapshot().entries);
  assert.equal(after.length,2);assert.equal(after.find(e=>e.id===first.id).amount,1500);assert.equal(after.find(e=>e.id===second.id).amount,2500);
  assert.deepEqual(errors,[]);await p.reload();await p.locator('#mc-gate-guest').click();
  assert.equal(await p.evaluate(()=>window.__moneycalApp.snapshot().entries.length),2);
  if(name==='desktop'){
    // A changing transaction/remote snapshot must update both the ranks and chart data.
    await p.evaluate(()=>{
      const s=window.__moneycalApp.snapshot();
      const date=document.querySelector('.day-cell[aria-current="date"]').dataset.date;
      const method=s.paymentMethods[0].id;
      s.budgets={교통:10000,카페:100000,음식:20000};
      s.entries=[
        {id:'rank-a',date,memo:'교통 QA',category:'교통',method,amount:9000},
        {id:'rank-b',date,memo:'카페 QA',category:'카페',method,amount:30000},
        {id:'rank-c',date,memo:'음식 QA',category:'음식',method,amount:25000},
      ];
      s.settings.investInitByType={국내주식:100,해외주식:300,'ETF·펀드':200};
      window.__moneycalApp.replace(s);
    });
    const budgetLabels=()=>p.locator('#budget-summary-body [data-target-width]').evaluateAll(bars=>bars.slice(1).map(bar=>bar.parentElement.previousElementSibling.firstElementChild.textContent));
    assert.deepEqual(await budgetLabels(),['음식','교통','카페']);
    const label=p.locator('#budget-total-percent');
    assert.equal(await label.textContent(),'49%');
    const alignment=await label.evaluate(e=>{
      const range=document.createRange();range.selectNodeContents(e);
      const text=range.getBoundingClientRect(), track=e.parentElement.getBoundingClientRect();
      return {x:Math.abs((text.left+text.right-track.left-track.right)/2),y:Math.abs((text.top+text.bottom-track.top-track.bottom)/2)};
    });
    assert.ok(alignment.x<2 && alignment.y<3,JSON.stringify(alignment));
    const originalBudget=await p.evaluate(()=>window.__moneycalApp.snapshot());
    await p.evaluate(()=>{
      const s=window.__moneycalApp.snapshot();
      s.budgets={교통:10000,카페:10000,음식:10000};
      s.entries=s.entries.filter(e=>e.id==='rank-a');s.entries[0].amount=700;
      window.__moneycalApp.replace(s);
    });
    assert.equal(await label.textContent(),'2%');
    const percentLabels=await p.locator('#budget-summary-body [data-target-width]').evaluateAll(bars=>bars.map(b=>b.nextElementSibling.textContent));
    assert.deepEqual(percentLabels,['2%','7%','0%','0%']);
    await p.evaluate(s=>window.__moneycalApp.replace(s),originalBudget);

    await p.locator('.bottom-tab-btn[data-tab="stats"]').click();
    await p.waitForFunction(()=>Chart.getChart('category-chart')&&Chart.getChart('invest-chart'));
    const chartLabels=id=>p.evaluate(id=>Array.from(Chart.getChart(id).data.labels),id);
    const listLabels=id=>p.locator('#'+id+' > div > div:first-child > div:first-child > span:last-child').allTextContents();
    assert.deepEqual(await chartLabels('category-chart'),['카페','음식','교통']);
    assert.deepEqual((await listLabels('category-breakdown-list')).slice(0,3),['카페','음식','교통']);
    assert.deepEqual(await chartLabels('invest-chart'),['해외주식','ETF·펀드','국내주식']);
    assert.deepEqual((await listLabels('invest-breakdown-list')).slice(0,3),['해외주식','ETF·펀드','국내주식']);
    await p.evaluate(()=>{
      const s=window.__moneycalApp.snapshot();
      s.entries.find(e=>e.id==='rank-a').amount=40000;
      s.settings.investInitByType.국내주식=500;
      window.__moneycalApp.replace(s);
    });
    assert.deepEqual(await budgetLabels(),['교통','음식','카페']);
    assert.deepEqual(await chartLabels('category-chart'),['교통','카페','음식']);
    assert.deepEqual(await chartLabels('invest-chart'),['국내주식','해외주식','ETF·펀드']);
    assert.deepEqual((await listLabels('invest-breakdown-list')).slice(0,3),['국내주식','해외주식','ETF·펀드']);
    console.log('PASS budget usage above 100%, spend/invest descending chart and list, automatic reordering after state replacement');
  }
  console.log('PASS',name,'touch-safe fonts, today border, valid auto-close, invalid stays open, two-tap add, blank add, explicit list add, direct editing without duplicates, persistence');
  if(name==='desktop'){
    const legacy=await p.evaluate(()=>{
      const s=window.__moneycalApp.snapshot();
      s.investTypes=[{key:'MMF',color:'#a281a3'},{key:'ISA',color:'#c4aac8'},{key:'맞춤 투자',color:'#123456'}];
      s.settings.investInitByType={MMF:111,ISA:222,'맞춤 투자':333};
      s.entries=[{id:'legacy-invest',date:s.months[0]+'-01',memo:'기존 투자',category:'투자',method:s.paymentMethods[0].id,amount:1000,investType:'맞춤 투자'}];
      localStorage.setItem('moneycal-sync-dev-guest-v2',JSON.stringify(s));return s;
    });
    await p.reload();await p.locator('#mc-gate-guest').click();
    const afterLegacy=await p.evaluate(()=>window.__moneycalApp.snapshot());
    for(const key of ['investTypes','settings','entries'])assert.deepEqual(afterLegacy[key],legacy[key]);
    console.log('PASS existing guest investment names, colors, settings, and entries unchanged');
  }
  await ctx.close();
 }
}finally{await browser.close();server.close();}
