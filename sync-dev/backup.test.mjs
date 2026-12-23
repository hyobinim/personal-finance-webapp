import test from 'node:test';
import assert from 'node:assert/strict';
import {parseBackup,mergeBackup} from './backup.mjs';
const sample={months:['2026-12'],categories:[{key:'음식',type:'spending'}],investTypes:[{key:'ETF'}],paymentMethods:[{id:'m',name:'가상계좌',init:0}],settings:{},budgets:{},entries:[{id:'e_1',date:'2026-12-23',amount:1000,memo:'가상 거래',category:'음식',method:'m'}]};
test('exact reimport does not duplicate, new IDs added',()=>{
  const b=parseBackup(JSON.stringify({format:'moneycal-json-v1',state:sample}));assert.deepEqual(mergeBackup(sample,b),sample);
  b.entries.push({...b.entries[0],id:'e_2'});assert.equal(mergeBackup(sample,b).entries.length,2);
});
test('conflicting same ID or settings are rejected without overwriting',()=>{
 const b=structuredClone(sample);b.entries[0].amount=2000;assert.throws(()=>mergeBackup(sample,b),/ID/);
 b.entries[0].amount=1000;b.settings={x:1};assert.throws(()=>mergeBackup(sample,b),/설정/);
});
test('malicious style and attribute values blocked before rendering imported data',()=>{
 const b=structuredClone(sample);b.categories[0].color='red" onclick="alert(1)';
 assert.throws(()=>parseBackup(JSON.stringify(b)),/invalid category/);
 const c=structuredClone(sample);c.entries[0].id='id" onclick="alert(1)';
 assert.throws(()=>parseBackup(JSON.stringify(c)),/invalid transaction/);
});
