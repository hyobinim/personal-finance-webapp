// Local Chromium QA, using intercepted synthetic Supabase responses. No live service requests.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {MockAuthority} from './protocol.mjs';
import assert from 'node:assert/strict';
const server=createServer(async(req,res)=>{
 try{const p=new URL(req.url,'http://localhost').pathname, name=p==='/'?'index.html':p.slice(1);
 if(!['index.html','cloud-ui.bundle.js','sw.js','pennymap-icon.png','manifest.webmanifest'].includes(name)) {res.writeHead(404).end();return;}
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
 async function setup(loggedIn=true){
   let signedIn=loggedIn;
   const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});contexts.push(context);
   await context.route(origin+'/api/**',async route=>{
     const url=new URL(route.request().url());const respond=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
     if(down)return route.abort();
     if(url.pathname==='/api/auth/login'){signedIn=true;return route.fulfill({status:303,headers:{location:origin+'/'}});}
     if(url.pathname==='/api/session')return signedIn?respond({uid,project:'okcmjirxahzoedkkmgzc'}):respond({error:'Authentication required'},401);
     if(url.pathname==='/api/sync/pull')return respond({status:'ok',rows:raw.pull()});
     if(url.pathname==='/api/sync/apply')return respond(raw.apply(route.request().postDataJSON()));
     if(url.pathname==='/api/auth/logout'){signedIn=false;return respond({ok:true});}
     return respond({message:'unexpected request'},400);
   });
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.error('PAGEERROR',e.message)});
   await page.goto(origin);await page.waitForFunction(()=>window.__moneycalApp&&document.querySelector('#mc-config-open'),{},{timeout:8000}).catch(async e=>{console.error(await page.evaluate(()=>({ready:document.readyState,app:!!window.__moneycalApp,host:!!document.querySelector('#mc-cloud-ui'),scripts:[...document.scripts].map(s=>s.src||'inline')})));throw e});
   await page.evaluate(()=>localStorage.setItem('expense_asset_calendar_mauve_blank_flow_v1','ORIGINAL-MUST-REMAIN'));
   if(!loggedIn){await page.locator('#mc-gate-google').waitFor({state:'visible'});await page.waitForFunction(()=>!document.querySelector('#mc-gate-google').disabled);assert.ok(await page.locator('#mc-login-gate').isVisible());assert.equal(await page.locator('#mc-gate-guest').textContent(),'회원가입 없이 체험하기');await page.locator('#mc-gate-google').click();}
   await page.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료',{},{timeout:20000});
   assert.equal(await page.locator('footer #mc-cloud-ui').count(),1);
   assert.equal(await page.locator('#mc-cloud-ui .mc-sync').evaluate(e=>getComputedStyle(e).backgroundColor),'rgba(0, 0, 0, 0)');
   assert.equal(await page.locator('#mc-cloud-ui .mc-sync').evaluate(e=>getComputedStyle(e).borderTopWidth),'0px');
   for(const id of ['mc-now','mc-logout','mc-export','mc-import']){assert.ok(await page.locator('footer #'+id).isVisible());assert.ok(await page.locator('#'+id).evaluate(e=>e.getBoundingClientRect().height>=44));}
   assert.equal(await page.locator('#mc-cloud-ui').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
   assert.equal(await page.title(),'pennymap');
   assert.equal(await page.locator('link[rel=apple-touch-icon]').getAttribute('href'),'./pennymap-icon.png');
   assert.deepEqual(errors,[]);return page;
 }

 const p1=await setup(false);
 const initial=await p1.evaluate(()=>window.__moneycalApp.initial());
 const ym=await p1.evaluate(()=>new Date().getFullYear()+'-'+String(new Date().getMonth()+1).padStart(2,'0'));
 const prior=await p1.evaluate(()=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')});
 const data={...initial,months:[...new Set([...initial.months,prior,ym])].sort(),paymentMethods:[{id:'bank',name:'QA 통장',init:1000000,includeInTotal:true,isCreditCard:false,billingDay:null},{id:'card',name:'QA 신용',init:0,includeInTotal:true,isCreditCard:true,billingDay:1}],entries:[{id:'e_card',date:prior+'-02',memo:'가상 카드',category:'음식',method:'card',amount:120000}]};
 await p1.evaluate(()=>window.confirm=()=>true);
 await p1.setInputFiles('#mc-file',{name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료'&&window.__moneycalApp.snapshot().entries.length===1);
 await p1.locator('#btn-open-settings').click();
 await p1.locator('.pm-cash-account').selectOption('bank');
 await p1.locator('.pm-cash-from').selectOption(prior);
 await p1.locator('#settings-form button[type=submit]').click();
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료');
 const value=async id=>Number((await p1.locator('#'+id).textContent()).replace(/[^0-9]/g,''));
 await p1.waitForTimeout(800);
 assert.equal(await value('mc-kpi-total'),880000);assert.equal(await value('mc-card-pending'),0);assert.equal(await value('mc-kpi-spend'),120000);assert.equal(await value('mc-card-available'),880000);
 await p1.locator('.btn-jump-billing').first().click();
 await p1.locator('summary').filter({hasText:'출금 날짜 · 금액 수정'}).click();
 await p1.locator('.card-paid-amount').fill('125000');
 await p1.locator('.card-confirm').waitFor({state:'visible'});
 await p1.locator('.card-confirm').click();
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료');
 await p1.locator('#btn-close-drawer').click();
 await p1.locator('.bottom-tab-btn[data-tab="home"]').click();
 await p1.waitForTimeout(800);
 assert.equal(await value('mc-kpi-total'),875000);assert.equal(await value('mc-kpi-spend'),125000);assert.equal(await value('mc-card-pending'),0);
 assert.equal(raw.pull().filter(r=>r.key.startsWith('entry:')).length,1);
 const p2=await setup(false);
 await p2.waitForFunction(()=>Object.keys(window.__moneycalApp.snapshot().settings.cardCashPayments||{}).length===1);
 await p1.locator('.bottom-tab-btn[data-tab="ledger"]').click();
 await p1.locator('.view-mode-btn[data-view="list"]').click();
 await p1.locator('.feed-entry-btn').filter({hasText:'출금 반영'}).click();
 await p1.locator('.card-undo').click();
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료');
 await p1.locator('#btn-close-drawer').click();await p1.locator('.bottom-tab-btn[data-tab="home"]').click();await p1.waitForTimeout(800);
 assert.equal(await value('mc-kpi-total'),880000);assert.equal(await value('mc-card-pending'),0);
 console.log('PASS: manual mapping, cash vs consumption, one automatic withdrawal plus correction, two-session sync, undo, source entry preserved');
}finally{for(const c of contexts)await c.close();await browser.close();server.close();}
