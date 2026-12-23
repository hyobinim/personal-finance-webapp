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
  await p.locator('.bottom-tab-btn[data-tab="ledger"]').click();
  const date=await p.evaluate(()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')});
  const today=p.locator('.day-cell[aria-current="date"]');
  assert.equal(await today.count(),1);assert.equal(await today.getAttribute('data-date'),date);
  assert.equal(await today.evaluate(e=>getComputedStyle(e).outlineWidth),'1px');
  assert.equal(await today.evaluate(e=>getComputedStyle(e).outlineColor),'rgb(167, 165, 168)');
  async function open(){await today.click();if(await p.locator('#btn-mobile-add-entry').isVisible())await p.locator('#btn-mobile-add-entry').click();await p.locator('#entry-memo').waitFor({state:'visible'});}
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
  assert.deepEqual(errors,[]);await p.reload();await p.locator('#mc-gate-guest').click();
  assert.equal(await p.evaluate(()=>window.__moneycalApp.snapshot().entries.length),2);
  console.log('PASS',name,'touch-safe fonts, today border, valid auto-close, invalid stays open, persistence');
  await ctx.close();
 }
}finally{await browser.close();server.close();}
