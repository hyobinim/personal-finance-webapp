import {test} from 'node:test';import assert from 'node:assert/strict';
import {makeGoogleWorker} from './google-worker.mjs';import {googleCloud} from './google-client.mjs';
const origin='https://pennymap-sync-dev.example.invalid',uid='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',other='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const env={SUPABASE_PUBLISHABLE_KEY:'sb_publishable_SYNTHETIC',ASSETS:{fetch:()=>new Response('static')}};
const calls=[];const mock=async(url,opts)=>{calls.push({url,opts});if(url.endsWith('/auth/v1/user'))return Response.json({id:uid,role:'authenticated',identities:[{provider:'google'}]});if(url.includes('/auth/v1/token'))return Response.json({access_token:'test-access',refresh_token:'test-refresh',expires_in:3600});if(url.endsWith('mc_pull_snapshot'))return Response.json({status:'ok',rows:[]});if(url.endsWith('mc_apply_batch'))return Response.json({status:'applied'});if(url.includes('/logout'))return new Response(null,{status:204});throw Error('unexpected');};
const handle=makeGoogleWorker(mock);
const req=(path,method='GET',headers={},body)=>new Request(origin+path,{method,headers,...(body?{body:JSON.stringify(body)}:{})});
const auth={'cookie':'__Host-pm_access=test-access','x-pennymap-account':uid};
test('cross-site login rejected, OAuth redirect uses PKCE and narrow scopes',async()=>{
 assert.equal((await handle(req('/api/auth/login','POST',{origin:'https://attacker.invalid'}),env)).status,403);
 const r=await handle(req('/api/auth/login','POST',{origin}),env);assert.equal(r.status,303);const url=new URL(r.headers.get('location'));
 assert.equal(url.hostname,'okcmjirxahzoedkkmgzc.supabase.co');assert.equal(url.searchParams.get('provider'),'google');assert.equal(url.searchParams.get('code_challenge_method'),'s256');assert.equal(url.searchParams.get('redirect_to'),origin+'/api/auth/callback');assert.equal(url.searchParams.get('scopes'),'openid email profile');assert.match(r.headers.get('set-cookie'),/Secure; HttpOnly; SameSite=Lax/);
});
test('callback without verifier denied; valid callback sets secure cookies and strips code',async()=>{
 assert.equal((await handle(req('/api/auth/callback?code=x'),env)).headers.get('location'),'/?auth=failed');
 const good=await handle(req('/api/auth/callback?code=synthetic','GET',{cookie:'__Host-pm_pkce=verifier'}),env);assert.equal(good.status,303);assert.equal(good.headers.get('location'),'/');assert.match(good.headers.get('set-cookie'),/__Host-pm_access=test-access; Path=\/; Secure; HttpOnly/);assert.equal(good.headers.get('cache-control'),'no-store');
});
test('anonymous and non-Google identities denied',async()=>{
 assert.equal((await handle(req('/api/session'),env)).status,401);
 const bad=makeGoogleWorker(async()=>Response.json({id:uid,role:'authenticated',identities:[{provider:'email'}]}));
 assert.equal((await bad(req('/api/session','GET',auth),env)).status,401);
});
test('account continuity: reject wrong account; valid pull uses authenticated token',async()=>{
 const before=calls.length;assert.equal((await handle(req('/api/sync/pull','GET',{...auth,'x-pennymap-account':other}),env)).status,409);assert.ok(calls.slice(before).every(c=>!c.url.includes('mc_pull_snapshot')));
 const r=await handle(req('/api/sync/pull','GET',auth),env);assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:'ok',rows:[]});assert.equal(calls.at(-1).opts.headers.authorization,'Bearer test-access');
});
test('apply enforces origin, valid batch and account; returns no token',async()=>{
 const data={batchId:uid,ops:[]}, headers={...auth,origin,'content-type':'application/json'};
 assert.equal((await handle(req('/api/sync/apply','POST',{...headers,origin:'https://evil.invalid'},data),env)).status,403);
 assert.equal((await handle(req('/api/sync/apply','POST',headers,{batchId:'bad',ops:[]}),env)).status,400);
 assert.deepEqual(await (await handle(req('/api/sync/apply','POST',headers,data),env)).json(),{status:'applied'});
 assert.deepEqual(JSON.parse(calls.at(-1).opts.body),{p_batch_id:uid,p_ops:[]});
});
test('client session, pull, apply and logout use same-origin and expected ID',async()=>{
 const observed=[];const client=googleCloud(async(p,o)=>{observed.push([p,o]);return handle(req(p,o.method,{...auth,origin,...o.headers},o.body?JSON.parse(o.body):undefined),env)});
 assert.equal((await client.connect()).uid,uid);assert.deepEqual(await client.pull(),[]);assert.equal((await client.apply({batchId:uid,ops:[]})).status,'applied');await client.signOut();assert.ok(observed.every(x=>x[1].credentials==='same-origin'));assert.equal(observed.at(-1)[1].headers['x-pennymap-account'],uid);
});
