// Prototype: backend-neutral sync protocol for synthetic MoneyCal states.
// MockAuthority is a test double, NOT authentication or a production backend.
const randomUUID = () => globalThis.crypto.randomUUID();

const copy = x => structuredClone(x);
const stable = v => v === null || typeof v !== 'object'
  ? JSON.stringify(v)
  : Array.isArray(v) ? '[' + v.map(stable).join(',') + ']'
  : '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
const equal = (a,b) => stable(a) === stable(b);
const configKeys = new Set(['months','categories','investTypes','paymentMethods','settings','budgets']);
const validKey = (key) => typeof key === 'string' && key.length <= 200 &&
  ((key.startsWith('entry:') && key.length > 6) ||
   (key.startsWith('config:') && configKeys.has(key.slice(7))));
const permitted = (key, value) => {
  if (!validKey(key)) return false;
  if (key.startsWith('entry:')) {
    return value && typeof value === 'object' && value.id === key.slice(6)
      && typeof value.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.date)
      && Number.isSafeInteger(value.amount) && typeof value.category === 'string'
      && typeof value.method === 'string' && typeof value.memo === 'string';
  }
  return value !== null && typeof value === 'object';
};
export const newEntryId = () => 'e_' + randomUUID();
export const newGroupId = (installment = false) => (installment ? 'inst_' : 'rg_') + randomUUID();

export function toRecords(state) {
  if (!state || !Array.isArray(state.entries) || !state.settings) throw new Error('invalid MoneyCal state');
  const m = new Map();
  for (const key of configKeys) {
    if (!(key in state) || !permitted('config:'+key,state[key])) throw new Error('missing/invalid config: '+key);
    m.set('config:' + key, copy(state[key]));
  }
  // Reject unknown fields rather than silently losing them during migration.
  for (const key of Object.keys(state)) if (key !== 'entries' && !configKeys.has(key)) throw new Error('unknown state field: '+key);
  for (const entry of state.entries) {
    const key = 'entry:' + entry.id;
    if (!permitted(key,entry) || m.has(key)) throw new Error('invalid or duplicate entry id: '+entry.id);
    m.set(key,copy(entry));
  }
  return m;
}
export function fromRecords(rows) {
  const obj = {entries: []};
  for (const row of rows) {
    if (row.deleted) continue;
    if (!permitted(row.key,row.value)) throw new Error('invalid remote record');
    if (row.key.startsWith('entry:')) obj.entries.push(copy(row.value));
    else obj[row.key.slice(7)] = copy(row.value);
  }
  for (const key of configKeys) if (!(key in obj)) throw new Error('incomplete configuration, must not load defaults');
  return obj;
}
export function makeBatch(remoteRows, newState, batchId=randomUUID()) {
  const desired=toRecords(newState), previous=new Map(remoteRows.map(r=>[r.key,r]));
  const ops=[];
  for (const [key,value] of desired) {
    const prior=previous.get(key);
    // Tombstones prevent accidental reuse/resurrection of IDs.
    if (prior?.deleted) throw new Error('cannot resurrect deleted record: '+key);
    if (!prior || !equal(value,prior.value)) ops.push({key, baseVersion:prior?.version??0, value, deleted:false});
  }
  for (const [key,prior] of previous) {
    if (!prior.deleted && !desired.has(key)) {
      if (key.startsWith('config:')) throw new Error('configuration removal not allowed');
      ops.push({key,baseVersion:prior.version,value:null,deleted:true});
    }
  }
  return {batchId,ops};
}

export class MockAuthority {
  #owners = new Map();
  // Test-only principal; actual server obtains UID from verified Supabase JWT.
  connect(principal) {
    if (!principal || typeof principal !== 'string') throw new Error('unauthenticated');
    if (!this.#owners.has(principal)) this.#owners.set(principal,{rows:new Map(), receipts:new Map(), revision:0});
    const store=this.#owners.get(principal);
    return {
      pull: () => copy([...store.rows.values()]),
      apply: batch => {
        if (!batch || typeof batch.batchId !== 'string' || !Array.isArray(batch.ops) || batch.ops.length>10000) throw new Error('invalid batch');
        const fingerprint=stable(batch.ops), prior=store.receipts.get(batch.batchId);
        if (prior) {
          if (prior.fingerprint !== fingerprint) throw new Error('batch id reused with different payload');
          return copy(prior.response);
        }
        const keys=new Set(), conflicts=[];
        for (const op of batch.ops) {
          if (!validKey(op.key) || keys.has(op.key) || !Number.isSafeInteger(op.baseVersion) || op.baseVersion<0 ||
              typeof op.deleted !== 'boolean' ||
              (op.deleted ? !op.key.startsWith('entry:') || op.value!==null : !permitted(op.key,op.value))) throw new Error('invalid change');
          keys.add(op.key);
          const current=store.rows.get(op.key);
          if ((current?.version??0)!==op.baseVersion || current?.deleted || (op.deleted && !current)) {
            conflicts.push({key:op.key,local:copy(op),remote:current?copy(current):null});
          }
        }
        if (conflicts.length) return {status:'conflict',conflicts}; // entire batch blocked
        const changed = batch.ops.map(op => ({key:op.key,version:op.baseVersion+1,deleted:op.deleted,value:copy(op.value)}));
        for (const row of changed) store.rows.set(row.key,row);
        if (changed.length) store.revision++;
        const response={status:'applied',revision:store.revision,changed};
        store.receipts.set(batch.batchId,{fingerprint,response:copy(response)});
        return copy(response);
      },
    };
  }
}
