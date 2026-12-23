import {googleCloud} from './google-client.mjs';
import {SyncSession,scopedJournal} from './session.mjs';
import {parseBackup,mergeBackup} from './backup.mjs';
const labels={ready:'동기화 완료',pending:'기기 저장 · 동기화 대기',syncing:'동기화 중…',offline:'동기화 대기 · 연결/인증 확인',conflict:'충돌 발견 · 내 변경 보존'};
function boot(){
 const app=window.__moneycalApp, host=document.querySelector('#mc-cloud-ui');
 if(!app||!host)return;
 const footer=document.querySelector('footer');
 if(footer){footer.replaceChildren(host);}
 const guest=app.snapshot();let session=null,api=null,journal=null,unlock=null,accountEmail='',timer=null,fatal=false,loginBusy=false;
 host.innerHTML=`<style>
 #mc-cloud-ui{max-width:1440px;margin:0 auto;width:100%;padding:0!important;color:#74677a!important}
 #mc-cloud-ui .mc-sync{background:transparent!important;border:0!important;border-radius:0!important;padding:0!important;box-shadow:none!important}
 #mc-cloud-ui .mc-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px}
 #mc-cloud-ui button{background:#f5eff6;border:1px solid #dacbdf;color:#604468;border-radius:12px;font-weight:700;font-size:12px;min-height:36px;padding:7px 11px}
 #mc-cloud-ui button.primary{background:#6e5076;color:white;border-color:#6e5076}
 #mc-cloud-ui button:disabled{opacity:.45}
 #mc-cloud-ui label{font-size:12px;font-weight:700;display:block;margin-top:9px}
 #mc-cloud-ui input:not([type=file]){background:#f9f6fa;border:1px solid #ddd1df;border-radius:10px;padding:10px;width:100%;font-size:16px;box-sizing:border-box;color:#34273a}
 #mc-cloud-ui .mc-footer-state{display:flex;align-items:center;justify-content:center;margin:0 0 6px}
 #mc-cloud-ui .mc-status{flex:none!important;min-width:0!important;font-size:12px!important;font-weight:650!important;display:inline-flex!important;align-items:center;gap:6px;color:#74677a!important}
 #mc-cloud-ui .mc-status::before{content:'';height:6px;width:6px;background:#9b809f;border-radius:50%;flex:none}
 #mc-cloud-ui .mc-status[data-state=offline]::before,#mc-cloud-ui .mc-status[data-state=conflict]::before{background:#964659}
 #mc-cloud-ui .mc-footer-menu{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:0}
 #mc-cloud-ui .mc-footer-menu button{background:transparent!important;border:0!important;padding:0 10px!important;color:#73647a!important;font-size:12px!important;font-weight:550!important;min-height:44px;border-radius:0!important;box-shadow:none!important;white-space:nowrap;position:relative}
 #mc-cloud-ui .mc-footer-menu button:not([hidden])~button:not([hidden])::before{content:'';position:absolute;left:0;top:17px;height:10px;width:1px;background:#ded3e0}
 #mc-cloud-ui .mc-footer-menu button:hover{text-decoration:underline}
 #mc-cloud-ui .mc-footer-menu button:focus-visible{outline:2px solid #96739e;outline-offset:-3px}
 #mc-cloud-ui .mc-account{display:none!important}
 #mc-cloud-ui .mc-form{margin-inline:auto}
 #mc-cloud-ui .mc-row{justify-content:center}
 #mc-cloud-ui .mc-description{font-size:12px;color:#776a7c;margin-top:7px}
 #mc-cloud-ui .mc-error{color:#964659;font-size:13px;margin-top:6px}
 #mc-cloud-ui [hidden]{display:none!important}
 #mc-cloud-ui .mc-account{font-size:12px;margin:8px 0;overflow-wrap:anywhere}
 #mc-cloud-ui .mc-form{max-width:520px;margin-top:10px}
 </style><div class="mc-sync">
 <div class="mc-footer-state"><span class="mc-status" id="mc-sync-status" role="status" aria-live="polite">기기에만 저장</span></div>
 <div class="mc-footer-menu"><button id="mc-config-open">Google 로그인</button><button id="mc-now" hidden>지금 동기화</button><button id="mc-logout" hidden>로그아웃</button><button id="mc-export">JSON 백업</button><button id="mc-import">JSON 가져오기</button></div>
 <input id="mc-file" type="file" accept="application/json,.json" hidden>
 <div class="mc-account" id="mc-account" hidden></div>
 <form class="mc-form" id="mc-login" method="post" action="/api/auth/login" hidden>
 <div class="mc-description">Google 계정으로 로그인하면 여러 기기에서 같은 가계부를 사용할 수 있습니다. 로그인 전 기기에 저장한 기록은 자동으로 옮겨지지 않습니다.</div>
 <div class="mc-row" style="margin-top:10px"><button class="primary" id="mc-signin" type="submit">Google 계정으로 시작하기</button><button type="button" id="mc-config-close">닫기</button></div>
 </form>
 <div id="mc-conflict" hidden><p class="mc-error">다른 기기와 같은 기록을 수정했어요. 서버에 덮어쓰지 않고 내 내용을 보존했습니다. JSON 백업 후 서버 기록을 선택하거나 확인해 주세요.</p><button id="mc-accept-remote">내 백업 다운로드 후 서버 내용 사용</button></div>
 <div class="mc-error" id="mc-error" role="alert" hidden></div>
 </div>`;
 const $=id=>document.getElementById(id),show=(id,v)=>{$(id).hidden=!v};
 const gate=document.createElement('section');
 gate.id='mc-login-gate';gate.setAttribute('aria-label','pennymap 로그인');
 gate.innerHTML=`<style>
 #mc-login-gate{position:fixed;inset:0;z-index:2147483647;display:grid;place-items:center;overflow:auto;padding:24px;box-sizing:border-box;background:radial-gradient(ellipse at 12% 8%,#e7dae9 0,transparent 55%),radial-gradient(ellipse at 90% 85%,#eedde1 0,transparent 45%),#f9f6fa;color:#35283c;font-family:inherit}
 #mc-login-gate[hidden]{display:none!important}
 #mc-login-gate .mc-gate-card{width:min(100%,420px);box-sizing:border-box;border-radius:32px;background:#fff;padding:36px 26px;text-align:center;border:1px solid #e3d8e7;box-shadow:0 20px 64px #6e50761c}
 #mc-login-gate img{display:block;width:76px;height:76px;object-fit:contain;border-radius:18px;margin:0 auto 16px}
 #mc-login-gate h1{font-size:32px;font-weight:800;letter-spacing:-1.5px;line-height:1.2;margin:0 0 18px}
 #mc-login-gate p{font-size:15px;line-height:1.7;margin:0 0 22px;color:#6d6171;word-break:keep-all}
 #mc-login-gate button{width:100%;min-height:52px;border-radius:14px;font-size:15px;font-weight:750;cursor:pointer}
 #mc-login-gate .mc-google{display:flex;align-items:center;justify-content:center;gap:12px;background:#fff;border:1px solid #d8cddc;color:#35283c}
 #mc-login-gate .mc-google:disabled{opacity:.6;cursor:wait}
 #mc-login-gate .mc-guest{background:transparent;border:0;color:#796782;font-size:13px;margin-top:8px}
 #mc-login-gate .mc-gate-status{min-height:22px;margin:0 0 12px;color:#775e80;font-size:13px}
 #mc-login-gate small{display:block;text-align:left;color:#66566c;background:#f6eff7;border:1px solid #e3d8e7;border-radius:12px;padding:12px 14px;font-size:12px;margin-top:8px;line-height:1.65;word-break:keep-all} #mc-login-gate small strong{color:#624367;font-size:13px}
 </style><div class="mc-gate-card">
 <img src="./pennymap-icon.png" alt=""><h1>pennymap</h1>
 <p>내 돈의 흐름을 한곳에.<br>Google 계정으로 로그인하면 모든 기기에서 같은 가계부를 사용할 수 있어요.</p>
 <div class="mc-gate-status" id="mc-gate-status" role="status" aria-live="polite">계정 확인 중…</div>
 <form method="post" action="/api/auth/login"><button class="mc-google" id="mc-gate-google" type="submit" disabled><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.5-.1-3-.4-4.5H24v8.5h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.8 6.1-15.2Z"/><path fill="#34A853" d="M24 44c5.5 0 10-1.8 13.5-4.9l-6.6-5a12.5 12.5 0 0 1-18.6-7.2H5.5v5.2A20 20 0 0 0 24 44Z"/><path fill="#FBBC05" d="M12.3 27a12 12 0 0 1 0-6V16H5.5a20 20 0 0 0 0 16l6.8-5Z"/><path fill="#EA4335" d="M24 12c3 0 5.7 1 7.8 3.1l5.8-5.8A20 20 0 0 0 5.5 16l6.8 5A12 12 0 0 1 24 12Z"/></svg>Google 계정으로 시작하기</button></form>
 <button class="mc-guest" id="mc-gate-guest" type="button" disabled>회원가입 없이 체험하기</button>
 <small><strong>체험 기록은 서버에 저장되지 않습니다.</strong><br>이 브라우저에만 임시 보관되며 브라우저 데이터 삭제·기기 변경 등에 따라 사라질 수 있어요. 다른 기기와 동기화되지 않으니 중요한 기록은 JSON으로 백업하거나 Google 계정으로 시작하세요.</small>
 </div>`;
 document.body.appendChild(gate);
 let inertBefore=new Map(),overflowBefore='',gateOpen=false;
 function setGate(open,message='',busy=false){
   if(open&&!gateOpen){overflowBefore=document.body.style.overflow;inertBefore=new Map();for(const el of document.body.children){if(el===gate||el.tagName==='SCRIPT'||el.tagName==='STYLE')continue;inertBefore.set(el,el.inert);el.inert=true;}document.body.style.overflow='hidden';}
   if(!open&&gateOpen){for(const [el,was] of inertBefore)el.inert=was;inertBefore.clear();document.body.style.overflow=overflowBefore;}
   gateOpen=open;gate.hidden=!open;$('mc-gate-status').textContent=message;$('mc-gate-google').disabled=busy;$('mc-gate-guest').disabled=busy;
 }
 setGate(true,'계정 확인 중…',true);
 $('mc-gate-guest').onclick=()=>setGate(false);
 $('mc-gate-google').form.addEventListener('submit',()=>{$('mc-gate-google').disabled=true;$('mc-gate-guest').disabled=true;$('mc-gate-status').textContent='Google 로그인으로 이동 중…';});

 const err=message=>{$('mc-error').textContent=message;show('mc-error',Boolean(message));};
 const status=(key)=>{$('mc-sync-status').textContent=labels[key]??key;$('mc-sync-status').dataset.state=key;show('mc-conflict',key==='conflict');};
 const exportJSON=()=>{const blob=new Blob([JSON.stringify({format:'moneycal-json-v1',state:app.snapshot()},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='pennymap-backup-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);};
 const canRefresh=()=>!document.querySelector('[id$="-modal"]:not(.hidden),#day-drawer:not(.hidden)')&&!fatal;
 const schedule=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!fatal)session?.run();},650);};
 function onCapture(next){try{session.capture(next);schedule();return true;}catch(e){fatal=true;status('기기 저장 오류 · 동기화 중지');err('기기 저장 실패. 현재 화면을 닫기 전에 반드시 JSON 백업을 해 주세요. 동기화를 중지했습니다.');return false;}}
 // A single account workspace per origin/tab set prevents journal races.
 const acquire=key=>new Promise((resolve,reject)=>{
   if(!navigator.locks){reject(Error('이 브라우저에서는 계정 잠금을 지원하지 않습니다.'));return;}
   navigator.locks.request(key,{ifAvailable:true},lock=>{
     if(!lock){reject(Error('다른 탭에서 같은 계정이 열려 있습니다.'));return;}
     return new Promise(release=>resolve(release));
   }).catch(reject);
 });
 $('mc-config-open').onclick=()=>{err('');$('mc-login').requestSubmit();};
 $('mc-config-close').onclick=()=>show('mc-login',false);
 async function reconnect(){
   if(loginBusy||session)return;loginBusy=true;
   const fresh=googleCloud();let release;
   try{
     const {uid,project}=await fresh.connect();
     release=await acquire('pennymap-google-dev:'+project+':'+uid);
     journal=scopedJournal(localStorage,uid,project);
     const guestBeforeLogin=app.snapshot();
     const candidate=new SyncSession({cloud:fresh,journal,canRefresh,onState:s=>app.replace(parseBackup(JSON.stringify(s))),onStatus:(s,e)=>{status(s);if(s==='offline')err('서버 연결이 지연되었어요. 기기에 저장된 변경은 유지됩니다. 연결 및 인증 상태를 확인해 주세요.');else err('');}});
     try{await candidate.start(app.initial());}catch(e){app.replace(guestBeforeLogin);throw e;}
     session=candidate;api=fresh;unlock=release;window.__moneycalCloudCapture=onCapture;
     Object.assign(guest,guestBeforeLogin);
     $('mc-account').textContent='Google 계정 연결';
     show('mc-account',true);show('mc-login',false);show('mc-config-open',false);show('mc-now',true);show('mc-logout',true);
     await session.run();
     setGate(false);
   }catch(e){if(release)release();if(e.status!==401)err('계정 연결을 확인할 수 없어요. 기존 데이터는 유지됩니다.');status('기기에만 저장');if(gateOpen)setGate(true,e.status===401?(authFailed?'로그인을 완료하지 못했어요. 다시 시도해 주세요.':''):'연결을 확인한 뒤 다시 시도해 주세요.');}
   finally{loginBusy=false;}
 }
 const authFailed=new URL(location.href).searchParams.get('auth')==='failed';
 if(authFailed){err('Google 로그인을 완료하지 못했어요. 다시 시도해 주세요.');history.replaceState(null,'',location.pathname);}
 reconnect();
 $('mc-now').onclick=()=>{if(!fatal)session?.run();};
 $('mc-logout').onclick=async()=>{
   if(!session||fatal){err('저장 오류가 있으면 먼저 JSON 백업 후 페이지를 닫아 주세요.');return;}
   if(session.hasUnsynced){err('아직 동기화되지 않은 변경이 있어 로그아웃을 중단했습니다. 동기화 또는 JSON 백업 후 충돌을 해결해 주세요.');return;}
   $('mc-logout').disabled=true;
   try{
     await api.signOut();session.stop();const retained=session.hasUnsynced;if(!retained)journal.remove();delete window.__moneycalCloudCapture;app.replace(guest);if(retained)err('로그아웃 중 새 변경이 발생해 기기에 보존했습니다. 같은 계정으로 다시 로그인하면 이어서 동기화됩니다.');
     session=null;api=null;unlock?.();unlock=null;show('mc-now',false);show('mc-logout',false);show('mc-config-open',true);show('mc-account',false);status('기기에만 저장');setGate(true,'로그아웃되었습니다.');
   }catch{err('로그아웃 처리가 완료되지 않았어요. 다시 시도해 주세요.');}
   finally{$('mc-logout').disabled=false;}
 };
 $('mc-export').onclick=exportJSON;
 $('mc-import').onclick=()=>$('mc-file').click();
 $('mc-file').onchange=async e=>{
   const f=e.target.files[0];e.target.value='';if(!f)return;
   try{if(f.size>2_000_000)throw Error('2MB 이하의 JSON만 지원합니다.');
     const incoming=parseBackup(await f.text()),current=app.snapshot(),merged=mergeBackup(current,incoming);
     if(!confirm('백업 데이터 '+incoming.entries.length+'건을 가져옵니다. 현재 데이터를 먼저 JSON으로 백업했고 본인의 파일인지 확인했나요?'))return;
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
 window.addEventListener('online',()=>{if(!fatal){if(session)session.run();else reconnect();}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!fatal){if(session)session.run();else if(gateOpen)reconnect();}});
 window.addEventListener('focus',()=>{if(!fatal&&session)session.run();});
 setInterval(()=>{if(!document.hidden&&!fatal)session?.run();},15000);
 window.addEventListener('beforeunload',e=>{if(fatal){e.preventDefault();e.returnValue='';}});
 if('serviceWorker'in navigator && location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
if(!window.__moneycalApp)document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
