import {toRecords} from './protocol.mjs';
const stable=v=>v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?'['+v.map(stable).join(',')+']':'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
const badKey=s=>['__proto__','constructor','prototype'].includes(s);
const label=s=>typeof s==='string'&&s.length>0&&s.length<=200&&!badKey(s);
const hex=s=>typeof s==='string'&&/^#[0-9A-Fa-f]{6}$/.test(s);
const safeId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,150}$/.test(s);
function checkKeys(o,depth=0){if(depth>15)throw Error('JSON nesting too deep');if(o&&typeof o==='object')for(const [k,v] of Object.entries(o)){if(badKey(k))throw Error('unsafe JSON key');checkKeys(v,depth+1);}}
export function parseBackup(text){
  const x=JSON.parse(text);
  const state=x?.format==='moneycal-json-v1'?x.state:x;
  checkKeys(state);toRecords(state);
  // Original renderers expect non-empty valid config arrays.
  if(!state.months.length||!state.categories.length||!state.investTypes.length||!state.paymentMethods.length||
    !state.months.every(m=>typeof m==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(m)))throw Error('invalid settings');
  for(const v of ['months','categories','investTypes','paymentMethods'])if(!Array.isArray(state[v]))throw Error('invalid settings');
  if(Array.isArray(state.settings)||Array.isArray(state.budgets))throw Error('invalid settings');
  for(const c of state.categories)if(!c||!label(c.key)||!['income','invest','spending'].includes(c.type)||['color','bg','text','border'].some(k=>k in c&&!hex(c[k])))throw Error('invalid category');
  for(const t of state.investTypes)if(!t||!label(t.key)||('color'in t&&!hex(t.color)))throw Error('invalid investment type');
  for(const m of state.paymentMethods)if(!m||!safeId(m.id)||!label(m.name)||!Number.isFinite(m.init))throw Error('invalid payment method');
  for(const e of state.entries)if(!safeId(e.id)||!label(e.category)||!safeId(e.method)||e.memo.length>10000||!state.months.includes(e.date.slice(0,7))||!Number.isFinite(Date.parse(e.date))||new Date(e.date).toISOString().slice(0,10)!==e.date)throw Error('invalid transaction');
  return structuredClone(state);
}
export function mergeBackup(current,incoming){
  toRecords(current);toRecords(incoming);
  if(!current.entries.length){
    return structuredClone(incoming); // UI explicitly confirms settings replacement
  }
  for(const k of Object.keys(current))if(k!=='entries'&&stable(current[k])!==stable(incoming[k]))throw Error('설정이 다른 백업은 비어 있는 테스트 계정에서만 가져올 수 있습니다.');
  const seen=new Map(current.entries.map(e=>[e.id,e])), entries=structuredClone(current.entries);
  for(const e of incoming.entries){
    if(seen.has(e.id)){
      if(stable(seen.get(e.id))!==stable(e))throw Error('같은 거래 ID의 내용이 달라 가져오기를 중단했습니다.');
    }else{entries.push(structuredClone(e));seen.set(e.id,e);}
  }
  return {...structuredClone(current),entries};
}
