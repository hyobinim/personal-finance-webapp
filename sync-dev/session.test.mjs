import test from 'node:test';
import assert from 'node:assert/strict';
import {MockAuthority} from './protocol.mjs';
import {SyncSession,scopedJournal} from './session.mjs';
const initial=()=>({months:['2026-12'],categories:[],investTypes:[],paymentMethods:[],settings:{},budgets:{},entries:[]});
const entry=(id,amount=1000)=>({id,date:'2026-12-23',memo:'가상 거래',method:'m',category:'식비',amount});
const journal=()=>{let value=null;return {read:()=>structuredClone(value),write:v=>{value=structuredClone(v)}}};
async function connect(authority,principal='a',j=journal(),cloud){
  const s=new SyncSession({cloud:cloud??authority.connect(principal),journal:j});await s.start(initial());await s.run();return s;
}
test('lost response retries original batch, then writes later edit',async()=>{
  const a=new MockAuthority(), raw=a.connect('a'), j=journal();
  let drop=false;
  const cloud={pull:async()=>raw.pull(),apply:async b=>{const r=raw.apply(b);if(drop){drop=false;throw Error('network')};return r}};
  const s=await connect(a,'a',j,cloud);
  s.capture({...initial(),entries:[entry('e_1')]});drop=true;await s.run();
  const batch=s.record.pending.batchId;assert.ok(batch);
  s.capture({...initial(),entries:[entry('e_1',2000),entry('e_2')]});
  assert.equal(s.record.pending.batchId,batch);await s.run();
  assert.equal(s.hasUnsynced,false);assert.equal(raw.pull().find(r=>r.key==='entry:e_1').value.amount,2000);
  assert.equal(raw.pull().filter(r=>r.key.startsWith('entry:')).length,2);
});
test('offline journal reopen preserves pending write and disjoint remote data',async()=>{
  const a=new MockAuthority(), j=journal(), s=await connect(a,'a',j), other=await connect(a);
  s.capture({...initial(),entries:[entry('e_1')]});
  other.capture({...initial(),entries:[entry('e_2')]});await other.run();
  s.stop();const recovered=await connect(a,'a',j);
  assert.deepEqual(recovered.record.desired.entries.map(e=>e.id).sort(),['e_1','e_2']);
});
test('same transaction conflict preserves local edit until explicit remote choice',async()=>{
  const a=new MockAuthority(), s=await connect(a);
  s.capture({...initial(),entries:[entry('e_1')]});await s.run();
  const b=await connect(a);
  s.capture({...initial(),entries:[entry('e_1',3000)]});await s.run();
  b.capture({...initial(),entries:[entry('e_1',4000)]});await b.run();
  assert.equal(b.hasUnsynced,true);assert.equal(b.record.desired.entries[0].amount,4000);
  assert.ok(b.record.conflict.length);await b.acceptRemote();
  assert.equal(b.record.desired.entries[0].amount,3000);
});
test('editing while pull pending never overwrites local snapshot',async()=>{
  const a=new MockAuthority(), raw=a.connect('a');let release;
  const s=await connect(a);const cloud={pull:()=>new Promise(r=>release=()=>r(raw.pull())),apply:async b=>raw.apply(b)};
  s.cloud=cloud;const p=s.run();await new Promise(r=>setImmediate(r));
  s.capture({...initial(),entries:[entry('e_1')]});s.cloud=raw;release();await p;
  assert.equal(s.record.desired.entries[0].id,'e_1');assert.equal(s.hasUnsynced,false);
});
test('journal is scoped by project and user, never touches legacy keys',()=>{
  const data=new Map(), storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
  data.set('expense_asset_calendar_mauve_blank_flow_v1','legacy');
  const p='abcdefghijklmnopqrst',a=scopedJournal(storage,'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',p),b=scopedJournal(storage,'bbbbbbbb-bbbb-4bbb-bbbb-bbbbbbbbbbbb',p);
  a.write({test:1});assert.equal(b.read(),null);assert.equal(a.read().test,1);a.remove();assert.equal(data.get('expense_asset_calendar_mauve_blank_flow_v1'),'legacy');
});
