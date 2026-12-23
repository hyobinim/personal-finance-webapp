import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudAdapter} from './cloud-adapter.mjs';

const config={url:'https://synthetic-test.supabase.co',publishableKey:'sb_publishable_TEST_ONLY'};
const setup=()=>{
 const calls=[], client={auth:{
  signInWithPassword:async x=>{calls.push(['login',x.email]);return {data:{user:{id:'synthetic-uid'}},error:null}},
  getUser:async()=>({data:{user:{id:'synthetic-uid'}},error:null}),
  signOut:async()=>({error:null})
 },rpc:async (name,args)=>{calls.push([name,args]);return name==='mc_pull_snapshot'?{data:{status:'ok',rows:[]},error:null}:{data:{status:'applied',revision:1},error:null}}};
 const api=createCloudAdapter((url,key,opts)=>{assert.equal(opts.auth.storageKey,'moneycal-sync-dev-auth-v1');return client},config);
 return {api,calls,client};
};
test('email/password authentication and RPC calls use provider UID, not a user ID payload',async()=>{
 const {api,calls}=setup();assert.equal(await api.signIn('fake@example.invalid','not-a-real-password'),'synthetic-uid');
 assert.equal(await api.verifyUser(),'synthetic-uid');assert.deepEqual(await api.pull(),[]);
 await api.apply({batchId:'fake-batch',ops:[]});
 assert.deepEqual(calls.at(-1),['mc_apply_batch',{p_batch_id:'fake-batch',p_ops:[]}]);
 await api.signOut();
});
test('secret key or insecure/malformed project URL not accepted',()=>{
 assert.throws(()=>createCloudAdapter(()=>{}, {...config,publishableKey:'sb_secret_TEST_ONLY'}),/publishable/);
 assert.throws(()=>createCloudAdapter(()=>{}, {...config,url:'http://synthetic-test.supabase.co'}),/https/i);
 assert.throws(()=>createCloudAdapter(()=>{}, {...config,url:'https://supabase.co.evil.invalid'}),/https/i);
});
test('truncated/oversize snapshot blocks loading fallback data',async()=>{
 const {api,client}=setup();client.rpc=async()=>({data:{status:'too_large'},error:null});
 await assert.rejects(api.pull(),/never overwrite/);
});
test('unknown acknowledgement keeps pending batch for retry',async()=>{
 const {api,client}=setup();client.rpc=async()=>({data:{status:'unknown'},error:null});
 await assert.rejects(api.apply({batchId:'fake-batch',ops:[]}),/keep original batch/);
});
