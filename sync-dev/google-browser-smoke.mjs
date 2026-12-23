// Local Chromium QA, using intercepted synthetic Supabase responses. No live service requests.
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {MockAuthority,makeBatch,fromRecords} from './protocol.mjs';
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
 async function setup(loggedIn=true,account=raw,accountUid=uid){
   let signedIn=loggedIn;
   const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});contexts.push(context);
   await context.route(origin+'/api/**',async route=>{
     const url=new URL(route.request().url());const respond=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
     if(down)return route.abort();
     if(url.pathname==='/api/auth/login'){signedIn=true;return route.fulfill({status:303,headers:{location:origin+'/'}});}
     if(url.pathname==='/api/session')return signedIn?respond({uid:accountUid,project:'okcmjirxahzoedkkmgzc'}):respond({error:'Authentication required'},401);
     if(url.pathname==='/api/sync/pull')return respond({status:'ok',rows:account.pull()});
     if(url.pathname==='/api/sync/apply')return respond(account.apply(route.request().postDataJSON()));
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
 const expectedTypes=['국내주식','해외주식','ETF·펀드','채권','CMA·MMF','가상자산','기타 투자'];
 assert.deepEqual(initial.investTypes.map(t=>t.key),expectedTypes);
 assert.deepEqual(fromRecords(raw.pull()).investTypes,initial.investTypes);
 assert.deepEqual(Object.keys(initial.settings.investInitByType),expectedTypes);
 // A previously initialized account with custom types and old investment entries must not be migrated.
 const legacyUid='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb', legacyAccount=authority.connect(legacyUid);
 const legacy=structuredClone(initial);
 legacy.investTypes=[{key:'MMF',color:'#a281a3'},{key:'ISA',color:'#c4aac8'},{key:'기존 맞춤 투자',color:'#123456'}];
 legacy.settings.investInitByType={MMF:100000,ISA:200000,'기존 맞춤 투자':300000};
 legacy.entries=[{id:'legacy-invest',date:legacy.months[0]+'-01',memo:'기존 가상 투자',category:'투자',method:legacy.paymentMethods[0].id,amount:4000,investType:'ISA'}];
 legacyAccount.apply(makeBatch([],legacy));
 const legacyBefore=legacyAccount.pull();
 const legacyPage=await setup(false,legacyAccount,legacyUid);
 assert.deepEqual(await legacyPage.evaluate(()=>window.__moneycalApp.snapshot()),legacy);
 assert.deepEqual(legacyAccount.pull(),legacyBefore);
 await legacyPage.context().close();
 console.log('PASS new account seven investment defaults, existing account settings/entries and remote versions untouched');
 const entry={id:'e_qa-1',date:initial.months[0]+'-23',memo:'가상 QA',category:'음식',method:initial.paymentMethods[0].id,amount:1500};
 const backup={...initial,entries:[entry]};
 await p1.evaluate(()=>{window.confirm=()=>true;});
 await p1.setInputFiles('#mc-file',{name:'synthetic.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료'&&window.__moneycalApp.snapshot().entries.length===1);
 assert.equal(raw.pull().find(r=>r.key==='entry:e_qa-1').value.amount,1500);
 const p2=await setup(false);
 await p2.setViewportSize({width:1280,height:900});
 assert.equal(await p2.locator('footer #mc-cloud-ui').count(),1);
 assert.equal(await p2.locator('#mc-cloud-ui').evaluate(e=>e.scrollWidth<=e.clientWidth),true);
 await p2.setViewportSize({width:390,height:844});
 assert.equal(await p2.evaluate(()=>window.__moneycalApp.snapshot().entries[0].amount),1500);
 // Monthly budget feature: default, per-month override, cross-device, reset.
 await p1.locator('#btn-open-settings').click();
 await p1.locator('.bud-i[data-bcat="음식"]').fill('300000');
 await p1.locator('#settings-form button[type=submit]').click();
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료');
 await p1.locator('#btn-open-budget-settings').click();
 const editMonth=await p1.locator('#monthly-budget-title').textContent();
 const currentYM=await p1.evaluate(()=>document.querySelector('.month-pill[aria-current=true]')?.dataset.month||document.getElementById('monthly-budget-title').textContent.match(/(\d{4})년 (\d+)월/).slice(1).map((v,i)=>i?v.padStart(2,'0'):v).join('-'));
 await p1.getByRole('spinbutton',{name:'음식 예산'}).fill('400000');
 await p1.locator('#monthly-budget-form button[type=submit]').click();
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료');
 assert.equal(await p1.evaluate(ym=>window.__moneycalApp.snapshot().settings.monthlyBudgets[ym]['음식'],currentYM),400000);
 assert.equal(await p1.evaluate(()=>window.__moneycalApp.snapshot().budgets['음식']),300000);
 await p2.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await p2.waitForFunction(ym=>window.__moneycalApp.snapshot().settings.monthlyBudgets?.[ym]?.['음식']===400000,currentYM);
 const nextYM=await p1.evaluate(ym=>window.__moneycalApp.snapshot().months.find(m=>m!==ym),currentYM);
 await p1.locator('#btn-toggle-month-menu').click();
 await p1.locator('.month-pill[data-month="'+nextYM+'"]').click();
 await p1.locator('#btn-open-budget-settings').click();
 assert.equal(await p1.getByRole('spinbutton',{name:'음식 예산'}).inputValue(),'300000');
 await p1.locator('#monthly-budget-cancel').click();
 await p1.locator('#btn-toggle-month-menu').click();
 await p1.locator('.month-pill[data-month="'+currentYM+'"]').click();
 await p1.locator('#btn-open-budget-settings').click();
 assert.equal(await p1.locator('#monthly-budget-title').textContent(),editMonth);
 assert.equal(await p1.getByRole('spinbutton',{name:'음식 예산'}).inputValue(),'400000');
 await p1.locator('#monthly-budget-default').click();
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료');
 assert.equal(await p1.evaluate(()=>window.__moneycalApp.snapshot().settings.monthlyBudgets),undefined);
 await p1.locator('#btn-open-budget-settings').click();
 assert.equal(await p1.getByRole('spinbutton',{name:'음식 예산'}).inputValue(),'300000');
 await p1.locator('#monthly-budget-cancel').click();
 console.log('PASS: month-specific budget override, default isolation, cross-device sync and restore.');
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
 await p1.click('#btn-submit-entry');await p1.locator('#day-drawer').waitFor({state:'hidden'});
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent.includes('연결/인증 확인'),{},{timeout:15000});
 assert.equal(raw.pull().filter(r=>r.key.startsWith('entry:')).length,1);
 down=false;await p1.evaluate(()=>window.dispatchEvent(new Event('online')));
 await p1.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료');
 await p2.evaluate(()=>window.dispatchEvent(new Event('focus')));await p2.waitForFunction(()=>window.__moneycalApp.snapshot().entries.length===2);
 assert.equal(await p1.evaluate(()=>localStorage.getItem('expense_asset_calendar_mauve_blank_flow_v1')),'ORIGINAL-MUST-REMAIN');
 await p2.locator('#mc-logout').click();await p2.locator('#mc-login-gate').waitFor({state:'visible'});assert.ok(await p2.locator('#mc-gate-google').isEnabled());await p2.locator('#mc-gate-google').click();await p2.waitForFunction(()=>document.querySelector('#mc-sync-status').textContent==='동기화 완료'&&window.__moneycalApp.snapshot().entries.length===2);await p1.screenshot({path:'/tmp/moneycal-sync-mobile.png',fullPage:false});
 console.log('PASS: mobile branded shell, two synthetic cookie session contexts, JSON import, cross-device pull, offline retry, calendar/list/statistics tabs, actual offline entry form and original storage sentinel.');
}finally{for(const c of contexts)await c.close();await browser.close();server.close();}
