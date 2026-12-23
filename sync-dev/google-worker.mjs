// Separate development origin. Inspired by daycirclet's server-side PKCE + HttpOnly cookies.
// MoneyCal's tested owner-scoped RPCs remain unchanged.
const PROJECT='okcmjirxahzoedkkmgzc', BASE='https://'+PROJECT+'.supabase.co';
const enc=new TextEncoder(), MAX=2_000_000;
const b64=x=>btoa(String.fromCharCode(...x)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const cookie=(name,value,age)=>'__Host-pm_'+name+'='+value+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+age;
const clear=name=>cookie(name,'',0);
function reply(body,status=200,cookies=[],headers={}){
 const h=new Headers({'cache-control':'no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff',...headers});for(const c of cookies)h.append('set-cookie',c);return new Response(body,{status,headers:h});
}
const json=(v,s=200,c=[])=>reply(JSON.stringify(v),s,c,{'content-type':'application/json; charset=utf-8'});
const redirect=(to,c=[])=>reply(null,303,c,{location:to});
const parseCookie=req=>Object.fromEntries((req.headers.get('cookie')||'').split(/;\s*/).filter(x=>x.includes('=')).map(x=>[x.slice(0,x.indexOf('=')),x.slice(x.indexOf('=')+1)]));
const validToken=x=>typeof x==='string'&&x.length<=3800&&/^[-_.A-Za-z0-9]+$/.test(x);
const validID=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
class AuthError extends Error{}
function sessionCookies(t){if(!validToken(t.access_token)||!validToken(t.refresh_token))throw new AuthError();return [cookie('access',t.access_token,Math.max(1,Math.min(3600,Number(t.expires_in)||3600))),cookie('refresh',t.refresh_token,30*86400)];}
async function bounded(req){const reader=req.body?.getReader();if(!reader)throw Error('body');let n=0,parts=[];while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>MAX){await reader.cancel();throw Error('size');}parts.push(value);}const bytes=new Uint8Array(n);let pos=0;for(const p of parts){bytes.set(p,pos);pos+=p.length;}return JSON.parse(new TextDecoder().decode(bytes));}
export function makeGoogleWorker(upstream=fetch){
 return async(req,env)=>{
  const url=new URL(req.url),p=url.pathname,cs=parseCookie(req), key=env.SUPABASE_PUBLISHABLE_KEY;
  if(!p.startsWith('/api/'))return env.ASSETS.fetch(req); // static shell, no financial data
  if(!key?.startsWith('sb_publishable_'))return json({error:'Development auth not configured'},503);
  const call=(path,method='GET',token,body)=>upstream(BASE+path,{method,redirect:'error',headers:{apikey:key,accept:'application/json',...(token?{authorization:'Bearer '+token}:{}),...(body!==undefined?{'content-type':'application/json'}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const exchange=async(grant,body)=>{const r=await call('/auth/v1/token?grant_type='+grant,'POST',null,body);if([400,401,403].includes(r.status))throw new AuthError();if(!r.ok)throw Error('Auth unavailable');const t=await r.json();sessionCookies(t);return t;};
  const user=async token=>{if(!validToken(token))return null;const r=await call('/auth/v1/user','GET',token);if([401,403].includes(r.status))return null;if(!r.ok)throw Error('Auth unavailable');const u=await r.json();if(!validID(u.id)||u.role!=='authenticated'||u.is_anonymous===true||!u.identities?.some(i=>i.provider==='google'))throw new AuthError();return u;};
  const session=async()=>{let token=cs['__Host-pm_access'],u=await user(token),cookies=[];if(!u){if(!validToken(cs['__Host-pm_refresh']))throw new AuthError();const t=await exchange('refresh_token',{refresh_token:cs['__Host-pm_refresh']});token=t.access_token;u=await user(token);cookies=sessionCookies(t);}if(!u)throw new AuthError();return {u,token,cookies};};
  let active;
  try{
   if(p==='/api/auth/login'&&req.method==='POST'){
    if(req.headers.get('origin')!==url.origin)return json({error:'Forbidden'},403);
    const verifier=b64(crypto.getRandomValues(new Uint8Array(32))), challenge=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(verifier))));
    const target=new URL(BASE+'/auth/v1/authorize');target.search=new URLSearchParams({provider:'google',redirect_to:url.origin+'/api/auth/callback',code_challenge:challenge,code_challenge_method:'s256',scopes:'openid email profile',prompt:'select_account'});
    return redirect(target.href,[cookie('pkce',verifier,600)]);
   }
   if(p==='/api/auth/callback'&&req.method==='GET'){
    const code=url.searchParams.get('code'), verifier=cs['__Host-pm_pkce'];
    if(!code||code.length>2048||!validToken(verifier))return redirect('/?auth=failed',[clear('pkce')]);
    try{const t=await exchange('pkce',{auth_code:code,code_verifier:verifier});if(!await user(t.access_token))throw new AuthError();return redirect('/',[clear('pkce'),...sessionCookies(t)]);}catch{return redirect('/?auth=failed',[clear('pkce')]);}
   }
   if(p==='/api/auth/logout'&&req.method==='POST'){
    if(req.headers.get('origin')!==url.origin)return json({error:'Forbidden'},403);
    active=await session();if(req.headers.get('x-pennymap-account')!==active.u.id)return json({error:'Account changed'},409,active.cookies);
    const r=await call('/auth/v1/logout?scope=local','POST',active.token);if(!r.ok)throw Error('Logout failed');
    return json({ok:true},200,[clear('access'),clear('refresh'),clear('pkce')]);
   }
   if(!['/api/session','/api/sync/pull','/api/sync/apply'].includes(p))return json({error:'Not found'},404);
   if((p==='/api/sync/apply'?req.method!=='POST':req.method!=='GET'))return json({error:'Method not allowed'},405);
   if(p==='/api/sync/apply'&&(req.headers.get('origin')!==url.origin||!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||'')))return json({error:'Forbidden'},403);
   active=await session();
   if(p==='/api/session')return json({uid:active.u.id,project:PROJECT},200,active.cookies);
   if(req.headers.get('x-pennymap-account')!==active.u.id)return json({error:'Account changed'},409,active.cookies);
   let path='/rest/v1/rpc/mc_pull_snapshot',body={};
   if(p==='/api/sync/apply'){
    let batch;try{batch=await bounded(req);if(!validID(batch.batchId)||!Array.isArray(batch.ops))throw Error();}catch{return json({error:'Invalid batch'},400,active.cookies);}
    path='/rest/v1/rpc/mc_apply_batch';body={p_batch_id:batch.batchId,p_ops:batch.ops};
   }
   const r=await call(path,'POST',active.token,body);if(!r.ok)return json({error:'Sync request failed'},r.status===401?401:503,active.cookies);
   return json(await r.json(),200,active.cookies);
  }catch(e){return e instanceof AuthError?json({error:'Authentication required'},401,[clear('access'),clear('refresh')]):json({error:'Temporary service failure'},503,active?.cookies||[]);}
 };
}
export default {fetch:makeGoogleWorker()};
