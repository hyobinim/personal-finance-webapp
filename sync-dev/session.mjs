// Synthetic-only beta coordinator. Browser journal must offer atomic replace or throw.
import {toRecords,fromRecords,makeBatch} from './protocol.mjs';
const copy=structuredClone;
function changed(rows,state) { return makeBatch(rows,state,'00000000-0000-4000-8000-000000000000').ops.length>0; }
function expectedRows(rows,ops) {
  const next=new Map(rows.map(r=>[r.key,copy(r)]));
  for(const o of ops) next.set(o.key,{key:o.key,version:o.baseVersion+1,deleted:o.deleted,value:copy(o.value)});
  return [...next.values()];
}
export class SyncSession {
  constructor({cloud,journal,onState=()=>{},onStatus=()=>{},canRefresh=()=>true}) {
    Object.assign(this,{cloud,journal,onState,onStatus,canRefresh,record:null,running:null,stopped:false});
  }
  persist(next){this.journal.write(copy(next));this.record=next;}
  async start(initial){
    const saved=this.journal.read();
    if(saved){
      toRecords(saved.desired); if(!Array.isArray(saved.baseRows)) throw Error('invalid journal');
      this.record=saved;
    }else{
      const remote=await this.cloud.pull();
      const desired=remote.length?fromRecords(remote):copy(initial);
      toRecords(desired);
      this.persist({baseRows:remote,desired,pending:null,conflict:null,dirty:changed(remote,desired)});
    }
    this.onState(copy(this.record.desired));
    this.onStatus(this.record.conflict?'conflict':this.record.dirty||this.record.pending?'pending':'ready');
    return this;
  }
  capture(state){
    if(this.stopped || !this.record) throw Error('session unavailable');
    toRecords(state);
    // Save whole local snapshot synchronously before sending or acknowledging changes.
    this.persist({...this.record,desired:copy(state),dirty:changed(this.record.baseRows,state)||!!this.record.pending});
    this.onStatus(this.record.conflict?'conflict':'pending');
  }
  async run(){
    if(this.stopped||!this.record)return;
    if(this.running)return this.running;
    this.running=this.#run().finally(()=>{this.running=null;});
    return this.running;
  }
  async #run(){
    try {
      if(this.record.conflict){this.onStatus('conflict');return;}
      for(let n=0;n<8 && !this.stopped;n++){
        if(!this.record.pending){
          const batch=makeBatch(this.record.baseRows,this.record.desired);
          if(!batch.ops.length){
            if(!this.canRefresh()){this.onStatus('ready');return;}
            const prior=this.record;
            this.onStatus('syncing');
            const remote=await this.cloud.pull();
            if(this.stopped)return;
            if(this.record!==prior)continue; // input happened during fetch; never overwrite it
            if(!this.canRefresh()){this.onStatus('ready');return;}
            if(!remote.length) throw Error('empty remote after setup');
            const desired=fromRecords(remote);
            this.persist({baseRows:remote,desired,pending:null,conflict:null,dirty:false});
            if(JSON.stringify(prior.desired)!==JSON.stringify(desired))this.onState(copy(desired));
            this.onStatus('ready');return;
          }
          this.persist({...this.record,pending:batch,dirty:true});
        }
        this.onStatus('syncing');
        const batch=this.record.pending;
        const result=await this.cloud.apply(batch);
        if(this.stopped)return;
        if(result.status==='conflict'){
          this.persist({...this.record,conflict:copy(result.conflicts),dirty:true});
          this.onStatus('conflict');return;
        }
        if(result.status!=='applied')throw Error('unknown acknowledgement');
        const baseRows=expectedRows(this.record.baseRows,batch.ops);
        this.persist({...this.record,baseRows,pending:null,dirty:changed(baseRows,this.record.desired)});
      }
      this.onStatus('pending');
    }catch(e){this.onStatus('offline',e);return;}
  }
  async acceptRemote(){
    if(this.running)await this.running;
    if(!this.record?.conflict)throw Error('no conflict');
    const prior=this.record;
    const remote=await this.cloud.pull();
    if(this.record!==prior)throw Error('local state changed; back up again');
    const desired=fromRecords(remote);
    this.persist({baseRows:remote,desired,pending:null,conflict:null,dirty:false});
    this.onState(copy(desired));this.onStatus('ready');
  }
  get hasUnsynced(){return !!(this.record?.dirty||this.record?.pending||this.record?.conflict);}
  stop(){this.stopped=true;}
}
export function scopedJournal(storage,uid,project){
  if(!/^[0-9a-f-]{36}$/i.test(uid)||!/^[a-z0-9]{20}$/.test(project))throw Error('invalid account/project');
  const key='moneycal-sync-dev-journal-v2:'+project+':'+uid;
  return {
    read(){const s=storage.getItem(key);return s?JSON.parse(s):null;},
    write(value){storage.setItem(key,JSON.stringify(value));},
    remove(){storage.removeItem(key);}
  };
}
