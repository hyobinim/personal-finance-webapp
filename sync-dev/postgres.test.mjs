// Actual local PostgreSQL (PGlite/WASM) with synthetic auth.users and auth.uid shim.
// This checks SQL, RLS and role grants, but is NOT Supabase Auth/PostgREST testing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const u1='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',u2='bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb';
const entry={id:'e_test',date:'2026-12-23',memo:'가상',method:'m',category:'음식',amount:1000};
const batch=(ver=0,value=entry,deleted=false)=>[{key:'entry:e_test',baseVersion:ver,value,deleted}];
test('PostgreSQL migration syntax, RLS, grants, receipts, conflicts, atomicity, tombstones',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);insert into auth.users values ('${u1}'),('${u2}');create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;`);
  await db.exec(await readFile(new URL('./supabase.dev.sql',import.meta.url),'utf8'));
  async function role(r,uid=''){await db.exec('reset role; set role '+r);await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);}
  async function apply(id,ops){const r=await db.query('select public.mc_apply_batch($1::uuid,$2::jsonb) as x',[id,JSON.stringify(ops)]);return r.rows[0].x;}
  const pull=async()=> (await db.query('select public.mc_pull_snapshot() as x')).rows[0].x;
  const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
  await role('anon');await assert.rejects(pull,/permission denied/);
  await assert.rejects(()=>apply(id(1),batch()),/permission denied/);
  await role('authenticated',u1);
  const a=await apply(id(1),batch());assert.equal(a.status,'applied');assert.equal(a.revision,1);
  assert.deepEqual(await apply(id(1),batch()),a);
  await assert.rejects(()=>apply(id(1),batch(0,{...entry,amount:2})),/batch ID reused/);
  assert.equal((await pull()).rows.length,1);
  await assert.rejects(()=>db.exec('update public.mc_sync_records set payload=null'),/permission denied/);
  await assert.rejects(()=>db.exec('select * from moneycal_private.receipts'),/permission denied/);
  await role('authenticated',u2);
  assert.equal((await pull()).rows.length,0);
  assert.equal((await db.query('select * from public.mc_sync_records')).rows.length,0);
  assert.equal((await apply(id(1),batch(0,{...entry,amount:2000}))).status,'applied');
  await role('authenticated',u1);
  assert.equal((await pull()).rows[0].value.amount,1000);
  const stale=[...batch(0,{...entry,amount:3000}),{key:'config:budgets',baseVersion:0,value:{},deleted:false}];
  assert.equal((await apply(id(2),stale)).status,'conflict');
  assert.equal((await pull()).rows.length,1);
  assert.equal((await apply(id(3),batch(1,null,true))).status,'applied');
  assert.equal((await apply(id(4),batch(2,{...entry,amount:3000}))).status,'conflict');
  assert.equal((await pull()).rows[0].deleted,true);
 }finally{await db.close();}
});
