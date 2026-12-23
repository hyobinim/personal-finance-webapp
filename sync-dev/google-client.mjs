// Browser sends only account continuity marker, never a service key or auth token.
export function googleCloud(fetcher=fetch){
 let account=null;
 async function request(path,method='GET',body){
  const res=await fetcher(path,{method,credentials:'same-origin',cache:'no-store',headers:{...(account?{'x-pennymap-account':account.uid}:{}),...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{})});
  if(!res.ok)throw Object.assign(Error('Connection or account check failed'),{status:res.status});
  return res.json();
 }
 return {
  async connect(){const a=await request('/api/session');if(!/^[0-9a-f-]{36}$/i.test(a.uid)||a.project!=='okcmjirxahzoedkkmgzc')throw Error('invalid session');account=a;return a;},
  async pull(){const r=await request('/api/sync/pull');if(r.status!=='ok'||!Array.isArray(r.rows))throw Error('snapshot unavailable');return r.rows;},
  async apply(batch){const r=await request('/api/sync/apply','POST',batch);if(!['applied','conflict'].includes(r.status))throw Error('unknown response');return r;},
  async signOut(){await request('/api/auth/logout','POST');}
 };
}
