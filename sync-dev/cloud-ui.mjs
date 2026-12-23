import {createClient} from '@supabase/supabase-js';
import {createCloudAdapter} from './cloud-adapter.mjs';
import {SyncSession,scopedJournal} from './session.mjs';
import {parseBackup,mergeBackup} from './backup.mjs';
const labels={ready:'동기화 완료',pending:'기기 저장 · 동기화 대기',syncing:'동기화 중…',offline:'동기화 대기 · 연결/인증 확인',conflict:'충돌 발견 · 내 변경 보존'};
function boot(){
 const app=window.__moneycalApp, host=document.querySelector('#mc-cloud-ui');
 if(!app||!host)return;
 const guest=app.snapshot();let session=null,api=null,journal=null,unlock=null,accountEmail='',timer=null,fatal=false,loginBusy=false;
 host.innerHTML=`<style>
 #mc-cloud-ui{max-width:1440px;margin:0 auto;width:100%;padding:8px 16px;color:#58445e}
 #mc-cloud-ui .mc-sync{background:#fff;border:1px solid #e3dbe5;border-radius:18px;padding:12px 14px}
 #mc-cloud-ui .mc-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
 #mc-cloud-ui button{background:#f5eff6;border:1px solid #dacbdf;color:#604468;border-radius:12px;font-weight:700;font-size:12px;min-height:36px;padding:7px 11px}
 #mc-cloud-ui button.primary{background:#6e5076;color:white;border-color:#6e5076}
 #mc-cloud-ui button:disabled{opacity:.45}
 #mc-cloud-ui label{font-size:12px;font-weight:700;display:block;margin-top:9px}
 #mc-cloud-ui input:not([type=file]){background:#f9f6fa;border:1px solid #ddd1df;border-radius:10px;padding:10px;width:100%;font-size:16px;box-sizing:border-box;color:#34273a}
 #mc-cloud-ui .mc-status{font-size:13px;font-weight:750;flex:1;min-width:150px}
 #mc-cloud-ui .mc-description{font-size:12px;color:#776a7c;margin-top:7px}
 #mc-cloud-ui .mc-error{color:#964659;font-size:13px;margin-top:6px}
 #mc-cloud-ui [hidden]{display:none!important}
 #mc-cloud-ui .mc-account{font-size:12px;margin:8px 0;overflow-wrap:anywhere}
 #mc-cloud-ui .mc-form{max-width:520px;margin-top:10px}
 </style><div class="mc-sync">
 <div class="mc-row"><span class="mc-status" id="mc-sync-status" role="status" aria-live="polite">개발판 · 기기에만 저장</span><button id="mc-config-open">클라우드 로그인</button><button id="mc-now" hidden>동기화</button><button id="mc-logout" hidden>로그아웃</button></div>
 <div class="mc-description">가상 데이터 전용 테스트입니다. 기존 가계부 저장 공간을 사용하지 않습니다.</div>
 <div class="mc-account" id="mc-account" hidden></div>
 <form class="mc-form" id="mc-login" hidden>
 <label>개발 프로젝트 URL<input id="mc-project" type="url" placeholder="https://프로젝트.supabase.co" required></label>
 <label>Publishable key<input id="mc-key" placeholder="sb_publishable_…" required autocomplete="off"></label>
 <label>테스트 계정 이메일<input id="mc-email" type="email" required autocomplete="username"></label>
 <label>비밀번호<input id="mc-password" type="password" required autocomplete="current-password"></label>
 <div class="mc-description">비밀번호·비밀 키는 백업이나 공개 저장소에 저장하지 않습니다. 이 기기에 테스트 변경 내용이 저장됩니다. 새로 열면 온라인 로그인이 필요합니다.</div>
 <div class="mc-row" style="margin-top:10px"><button class="primary" id="mc-signin" type="submit">로그인</button><button type="button" id="mc-config-close">닫기</button></div>
 </form>
 <div id="mc-conflict" hidden><p class="mc-error">다른 기기와 같은 기록을 수정했어요. 서버에 덮어쓰지 않고 내 내용을 보존했습니다. JSON 백업 후 서버 기록을 선택하거나 확인해 주세요.</p><button id="mc-accept-remote">내 백업 다운로드 후 서버 내용 사용</button></div>
 <div class="mc-row" style="margin-top:9px"><button id="mc-export">JSON 백업</button><button id="mc-import">JSON 가져오기</button><input id="mc-file" type="file" accept="application/json,.json" hidden></div>
 <div class="mc-error" id="mc-error" role="alert" hidden></div>
 </div>`;
 const $=id=>document.getElementById(id),show=(id,v)=>{$(id).hidden=!v};
 const err=message=>{$('mc-error').textContent=message;show('mc-error',Boolean(message));};
 const status=(key)=>{$('mc-sync-status').textContent=labels[key]??key;show('mc-conflict',key==='conflict');};
 const exportJSON=()=>{const blob=new Blob([JSON.stringify({format:'moneycal-json-v1',state:app.snapshot()},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='MoneyCal-dev-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);};
 const canRefresh=()=>!document.querySelector('[id$="-modal"]:not(.hidden),#day-drawer:not(.hidden)')&&!fatal;
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!fatal)session?.run();},650);};
 function onCapture(next){try{session.capture(next);schedule();}catch(e){fatal=true;status('기기 저장 오류 · 동기화 중지');err('기기 저장 실패. 현재 화면을 닫기 전에 반드시 JSON 백업을 해 주세요. 동기화를 중지했습니다.');}}
 // A single account workspace per origin/tab set prevents journal races.
 const acquire=key=>new Promise((resolve,reject)=>{
   if(!navigator.locks){reject(Error('이 브라우저에서는 개발판 계정 잠금을 지원하지 않습니다.'));return;}
   navigator.locks.request(key,{ifAvailable:true},lock=>{
     if(!lock){reject(Error('다른 탭에서 같은 테스트 계정이 열려 있습니다.'));return;}
     return new Promise(release=>resolve(release));
   }).catch(reject);
 });
 $('mc-config-open').onclick=()=>{show('mc-login',true);err('');$('mc-project').focus();};
 $('mc-config-close').onclick=()=>show('mc-login',false);
 $('mc-login').onsubmit=async e=>{
   e.preventDefault();if(loginBusy||session)return;loginBusy=true;$('mc-signin').disabled=true;err('');
   let fresh,release;
   try{
     const url=$('mc-project').value.trim(),key=$('mc-key').value.trim(),email=$('mc-email').value.trim();
     fresh=createCloudAdapter(createClient,{url,publishableKey:key,persistSession:false});
     const uid=await fresh.signIn(email,$('mc-password').value);
     $('mc-password').value='';
     if(await fresh.verifyUser()!==uid)throw Error('계정 검증 실패');
     const project=new URL(url).hostname.split('.')[0];
     release=await acquire('moneycal-sync-dev:'+project+':'+uid);
     journal=scopedJournal(localStorage,uid,project);
     const guestBeforeLogin=app.snapshot();
     const candidate=new SyncSession({cloud:fresh,journal,canRefresh,onState:s=>app.replace(parseBackup(JSON.stringify(s))),onStatus:(s,e)=>{status(s);if(s==='offline')err('서버 연결이 지연되었어요. 기기에 저장된 변경은 유지됩니다. 연결 및 인증 상태를 확인해 주세요.');else err('');}});
     try{await candidate.start(app.initial());}catch(e){app.replace(guestBeforeLogin);throw e;}
     session=candidate;api=fresh;unlock=release;accountEmail=email;window.__moneycalCloudCapture=onCapture;
     // The guest data is intentionally not transferred automatically.
     guest.entries=guestBeforeLogin.entries;Object.assign(guest,guestBeforeLogin);
     $('mc-account').textContent=accountEmail+' · 테스트 계정';
     show('mc-account',true);show('mc-login',false);show('mc-config-open',false);show('mc-now',true);show('mc-logout',true);
     $('mc-key').value='';await session.run();
   }catch(e){$('mc-password').value='';if(release)release();if(fresh)try{await fresh.signOut()}catch{};err('로그인/연결에 실패했어요. 테스트 계정, URL, Publishable key, 서버 권한을 확인해 주세요.');status('개발판 · 기기에만 저장');}
   finally{loginBusy=false;$('mc-signin').disabled=false;}
 };
 $('mc-now').onclick=()=>{if(!fatal)session?.run();};
 $('mc-logout').onclick=async()=>{
   if(!session||fatal){err('저장 오류가 있으면 먼저 JSON 백업 후 페이지를 닫아 주세요.');return;}
   if(session.hasUnsynced){err('아직 동기화되지 않은 변경이 있어 로그아웃을 중단했습니다. 동기화 또는 JSON 백업 후 충돌을 해결해 주세요.');return;}
   $('mc-logout').disabled=true;
   try{
     await api.signOut();session.stop();const retained=session.hasUnsynced;if(!retained)journal.remove();delete window.__moneycalCloudCapture;app.replace(guest);if(retained)err('로그아웃 중 새 변경이 발생해 기기에 보존했습니다. 같은 계정으로 다시 로그인하면 이어서 동기화됩니다.');
     session=null;api=null;unlock?.();unlock=null;show('mc-now',false);show('mc-logout',false);show('mc-config-open',true);show('mc-account',false);status('개발판 · 기기에만 저장');
   }catch{err('로그아웃 처리가 완료되지 않았어요. 다시 시도해 주세요.');}
   finally{$('mc-logout').disabled=false;}
 };
 $('mc-export').onclick=exportJSON;
 $('mc-import').onclick=()=>$('mc-file').click();
 $('mc-file').onchange=async e=>{
   const f=e.target.files[0];e.target.value='';if(!f)return;
   try{if(f.size>2_000_000)throw Error('2MB 이하의 테스트용 JSON만 지원합니다.');
     const incoming=parseBackup(await f.text()),current=app.snapshot(),merged=mergeBackup(current,incoming);
     if(!confirm('가상 데이터 '+incoming.entries.length+'건을 가져옵니다. 현재 데이터를 먼저 JSON으로 백업했고 실제 금융정보가 없는 파일인지 확인했나요?'))return;
     if(session){session.capture(merged);app.replace(merged);schedule();}
     else{localStorage.setItem('moneycal-sync-dev-guest-v2',JSON.stringify(merged));app.replace(merged)}
     err('');
   }catch(ex){err('가져오기 중단: '+(ex.message||'올바른 JSON 백업인지 확인해 주세요.'));}
 };
 $('mc-accept-remote').onclick=async()=>{
   if(!session||fatal)return;exportJSON();
   if(!confirm('JSON 백업이 다운로드되었는지 확인했나요? 서버 기록을 불러오면 현재 기기의 충돌 변경은 가계부에 적용되지 않습니다.'))return;
   try{await session.acceptRemote();}catch{err('서버 기록을 가져오지 못했습니다. 기존 변경은 유지됩니다.');}
 };
 window.addEventListener('online',()=>{if(!fatal)session?.run();});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!fatal)session?.run();});
 setInterval(()=>{if(!document.hidden&&!fatal)session?.run();},15000);
 window.addEventListener('beforeunload',e=>{if(fatal){e.preventDefault();e.returnValue='';}});
 if('serviceWorker'in navigator && location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
if(!window.__moneycalApp)document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
