// Local Chromium QA, using intercepted synthetic Supabase responses. No live service requests.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {MockAuthority} from './protocol.mjs';
import assert from 'node:assert/strict';
const server=createServer(async(req,res)=>{
 try{const p=new URL(req.url,'http://localhost').pathname, name=p==='/'?'index.html':p.slice(1);
 if(!['index.html','cloud-ui.bundle.js','sw.js'].includes(name)) {res.writeHead(404).end();return;}
 const data=await readFile(new URL('./dist/'+name,import.meta.url));res.writeHead(200,{'Content-Type':name.endsWith('.html')?'text/html':'text/javascript'}).end(data);
 }catch{res.writeHead(500).end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
const authority=new MockAuthority(), uid='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa', raw=authority.connect(uid);
const email='qa@example.invalid', now=Math.floor(Date.now()/1000);
const user={id:uid,email,aud:'authenticated',role:'authenticated',app_metadata:{provider:'email'},user_metadata:{},created_at:new Date().toISOString()};
const jwt=[{alg:'HS256',typ:'JWT'},{sub:uid,role:'authenticated',aud:'authenticated',iat:now,exp:now+3600}].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.')+'.synthetic';
const token={access_token:jwt,token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:'synthetic-only-refresh',user};
let down=false;
const contexts=[];
try{
 async function setup(){
   const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});contexts.push(context);
   await context.route('https://abcdefghijklmnopqrst.supabase.co/**',async route=>{
     const url=new URL(route.request().url());const respond=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(data)});
     if(down)return route.abort();
     if(url.pathname==='/auth/v1/token')return respond(token);
     if(url.pathname==='/auth/v1/user')return respond(user);
     if(url.pathname==='/auth/v1/logout')return respond({});
     if(url.pathname==='/rest/v1/rpc/mc_pull_snapshot')return respond({status:'ok',rows:raw.pull()});
     if(url.pathname==='/rest/v1/rpc/mc_apply_batch'){const body=route.request().postDataJSON();return respond(raw.apply({batchId:body.p_batch_id,ops:body.p_ops}));}
     return respond({message:'unexpected request '+url.pathname},400);
   });
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('PAGEERROR',e.message)});
   await page.goto(origin);await page.waitForFunction(()=>window.__moneycalApp&&document.querySelector('#mc-config-open'),{},{timeout:8000}).catch(async e=>{console.error(await page.evaluate(()=>({ready:document.readyState,app:!!window.__moneycalApp,host:!!document.querySelector('#mc-cloud-ui'),scripts:[...document.scripts].map(s=>s.src||'inline')})));throw e});
   await page.evaluate(()=>localStorage.setItem('expense_asset_calendar_mauve_blank_flow_v1','ORIGINAL-MUST-REMAIN'));
   await page.click('#mc-config-open');await page.fill('#mc-project','https://abcdefghijklmnopqrst.supabase.co');await page.fill('#mc-key','sb_publishable_SYNTHETIC_ONLY');await page.fill('#mc-email',email);await page.fill('#mc-password','synthetic-password');
   await page.click('#mc-signin');await page.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료',{},{timeout:20000});
   assert.deepEqual(errors,[]);return page;
 }
 const p1=await setup();
 const initial=await p1.evaluate(()=>window.__moneycalApp.initial());
 const entry={id:'e_qa-1',date:initial.months[0]+'-23',memo:'가상 QA',category:'음식',method:initial.paymentMethods[0].id,amount:1500};
 const backup={...initial,entries:[entry]};
 await p1.evaluate(()=>{window.confirm=()=>true;});
 await p1.setInputFiles('#mc-file',{name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료'&&window.__moneycalApp.snapshot().entries.length===1);
 assert.equal(raw.pull().find(r=>r.key==='entry:e_qa-1').value.amount,1500);
 const p2=await setup();
 assert.equal(await p2.evaluate(()=>window.__moneycalApp.snapshot().entries[0].amount),1500);
 // Existing tabs and chart still render on mobile.
 await p2.locator('.bottom-tab-btn[data-tab="ledger"]').click();
 assert.ok(await p2.locator('#calendar-grid').isVisible());
 await p2.locator('.view-mode-btn[data-view="list"]').click();
 assert.ok(await p2.locator('#monthly-feed-view').isVisible());
 await p2.locator('.view-mode-btn[data-view="calendar"]').click();
 assert.ok(await p2.locator('#calendar-grid').isVisible());
 await p2.locator('.bottom-tab-btn').last().click();
 assert.ok(await p2.locator('#tab-panel-stats').isVisible());
 // Retry an offline edit (a unique new entry; import does not replace the existing one).
 down=true;
 await p1.locator('.bottom-tab-btn[data-tab="ledger"]').click();
 await p1.click('#btn-mobile-add-entry');
 await p1.fill('#entry-memo','오프라인 가상 거래');await p1.fill('#entry-amount','1500');
 await p1.click('#btn-submit-entry');await p1.click('#btn-close-drawer');
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent.includes('연결/인증 확인'),{},{timeout:15000});
 assert.equal(raw.pull().filter(r=>r.key.startsWith('entry:')).length,1);
 down=false;await p1.click('#mc-now');
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료');
 await p2.click('#mc-now');await p2.waitForFunction(()=>window.__moneycalApp.snapshot().entries.length===2);
 assert.equal(await p1.evaluate(()=>localStorage.getItem('expense_asset_calendar_mauve_blank_flow_v1')),'ORIGINAL-MUST-REMAIN');
 await p1.screenshot({path:'/tmp/moneycal-sync-mobile.png',fullPage:false});
 console.log('PASS: mobile guest shell, two independently authenticated synthetic contexts, JSON import, cross-device pull, offline retry, calendar/list/statistics tabs, actual offline entry form and original storage sentinel.');
}finally{for(const c of contexts)await c.close();await browser.close();server.close();}
