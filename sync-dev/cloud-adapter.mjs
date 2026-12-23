// DEV adapter. Wiring to a real Supabase project and the existing MoneyCal UI is pending.
// Import createClient from @supabase/supabase-js during integration; injected here for tests.
export function createCloudAdapter(createClient,{url,publishableKey,persistSession=true}) {
  const endpoint=new URL(url);
  if(endpoint.protocol!=='https:' || !endpoint.hostname.endsWith('.supabase.co') ||
    endpoint.username || endpoint.password || endpoint.pathname!=='/' || endpoint.search || endpoint.hash ||
    typeof publishableKey!=='string' || !publishableKey.startsWith('sb_publishable_')) {
    throw new Error('Use a separate Supabase project HTTPS URL and publishable key only');
  }
  const client=createClient(endpoint.origin,publishableKey,{auth:{persistSession,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'moneycal-sync-dev-auth-v1'}});
  function check(result) {if(result.error) throw new Error(result.error.message||'request failed');return result.data;}
  return {
    async signIn(email,password) {
      const data=check(await client.auth.signInWithPassword({email,password}));
      if(!data?.user?.id) throw new Error('authentication failed');
      return data.user.id;
    },
    async verifyUser() {
      const data=check(await client.auth.getUser());
      if(!data?.user?.id) throw new Error('authentication required');
      return data.user.id;
    },
    async pull() {
      const data=check(await client.rpc('mc_pull_snapshot'));
      if(data?.status!=='ok'||!Array.isArray(data.rows)) throw new Error('snapshot unavailable; never overwrite local state');
      return data.rows;
    },
    async apply(batch) {
      if(!batch||typeof batch.batchId!=='string'||!Array.isArray(batch.ops)) throw new Error('invalid pending batch');
      const data=check(await client.rpc('mc_apply_batch',{p_batch_id:batch.batchId,p_ops:batch.ops}));
      if(!['applied','conflict'].includes(data?.status)) throw new Error('unknown response; keep original batch for retry');
      return data;
    },
    async signOut() {check(await client.auth.signOut({scope:"local"}));},
  };
}

// No default use: caller must explicitly opt in to storage on a trusted device.
// This IndexedDB database is NEW and separate from the current app's localStorage.
export function openDevOutbox() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('moneycal-cloud-sync-dev-v1',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('outbox',{keyPath:'accountId'});
    request.onerror=()=>reject(request.error||new Error('IndexedDB unavailable'));
    request.onblocked=()=>reject(new Error('IndexedDB upgrade blocked'));
    request.onsuccess=()=>{
      const db=request.result;
      function tx(mode,action) {return new Promise((ok,fail)=>{
        const transaction=db.transaction('outbox',mode);
        let result;const req=action(transaction.objectStore('outbox'));
        req.onsuccess=()=>{result=req.result};
        transaction.oncomplete=()=>ok(result);
        transaction.onerror=()=>fail(transaction.error||req.error||new Error('storage error'));
        transaction.onabort=()=>fail(transaction.error||new Error('storage aborted'));
      });}
      const assertId=id=>{if(typeof id!=='string'||!id)throw new Error('account identity required')};
      resolve({
        async get(accountId){assertId(accountId);return tx('readonly',s=>s.get(accountId));},
        async put(accountId,data){assertId(accountId);return tx('readwrite',s=>s.put({...structuredClone(data),accountId}));},
        async removeClean(accountId){
          assertId(accountId);
          // Check and delete in the same read/write transaction; fail closed on unknown state.
          return new Promise((resolve,reject)=>{
            const t=db.transaction('outbox','readwrite'),s=t.objectStore('outbox');
            let reason;
            const request=s.get(accountId);
            request.onsuccess=()=>{
              const row=request.result;
              if(!row) return;
              if(row.dirty!==false || row.pendingBatch!=null){
                reason=new Error('unsynced or unknown local state: backup or sync before clearing');
                t.abort();return;
              }
              s.delete(accountId);
            };
            t.oncomplete=()=>resolve();
            t.onabort=()=>reject(reason||t.error||new Error('clear aborted'));
            t.onerror=()=>reject(t.error||new Error('clear failed'));
          });
        },
        close(){db.close()}
      });
    };
  });
}
