// Separate consumption records from confirmed bank withdrawals. No automatic migration.
function cardRules() { return state.settings.cardCashRules || {}; }
function cardPayments() { return Object.values(state.settings.cardCashPayments || {}); }
function cardRule(e) {
  const r=cardRules()[e.method], m=PAYMENT_METHOD_MAP[e.method], a=PAYMENT_METHOD_MAP[r?.accountId];
  return m?.isCreditCard && a && !a.isCreditCard && e.date.slice(0,7)>=r.fromMonth && CATEGORY_MAP[e.category]?.type==='spending' ? r : null;
}
function cardPaid(e) { return cardPayments().some(p=>p.entryIds.includes(e.id)); }
function managedCardEntry(e) { return !!cardRule(e) || cardPaid(e); }
function localToday() { const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function cardDueDate(e,m) {
  if(e.cardInstallmentMode==='purchase') return generateInstallmentDates(e.date,1,m.billingDay)[0];
  const inst=String(e.repeatGroupId||'').startsWith('inst_');
  if(inst) { const [y,mo]=e.date.split('-').map(Number);return e.date.slice(0,7)+'-'+String(Math.min(clampBillingDay(m.billingDay),new Date(y,mo,0).getDate())).padStart(2,'0'); }
  return generateInstallmentDates(e.date,1,m.billingDay)[0];
}
function cardOutstanding(ym, includedOnly=false) {
  const cutoff=ym+'-31';
  return state.entries.filter(e=>cardRule(e) && (!includedOnly||PAYMENT_METHOD_MAP[cardRule(e).accountId]?.includeInTotal!==false) && (e.cardPurchaseDate||e.date)<=cutoff && !cardPayments().some(p=>p.entryIds.includes(e.id)&&p.date<=cutoff)).reduce((s,e)=>s+(Number(e.amount)||0),0);
}
function cardPendingBuckets() {
  const buckets={};
  for(const e of state.entries) {
    if(!cardRule(e)||cardPaid(e))continue;
    const m=PAYMENT_METHOD_MAP[e.method], date=cardDueDate(e,m),key=date+'__'+m.id;
    const b=buckets[key]||={key,payDate:date,methodId:m.id,methodName:m.name,items:[],total:0};
    b.items.push(e);b.total+=Number(e.amount)||0;
  }
  return Object.values(buckets).sort((a,b)=>a.payDate.localeCompare(b.payDate));
}
function cardCashMarkup(b) {
  if(b.paid) return '<p class="text-xs text-[#425454]">출금 확인 · '+escapeHtml(getMethodName(b.accountId))+'</p><button type="button" class="card-undo text-xs underline" data-card-payment="'+escapeHtml(b.paymentId)+'">출금 확인 취소</button>';
  if(!b.managed) return '<p class="text-xs text-[#6E6368]">기존 구매일 집계 방식 · 설정에서 출금 계좌를 연결할 수 있어요.</p>';
  return '<div class="space-y-2 pt-2"><p class="text-xs text-[#6E6368]">실제 통장 출금을 확인한 뒤 날짜와 금액을 저장하세요. '+escapeHtml(getMethodName(b.accountId))+'에서 한 번만 차감됩니다.</p><label class="block text-xs">실제 출금일 <input class="card-paid-date w-full p-2 rounded-lg border" type="date" max="'+localToday()+'" value="'+(b.payDate<=localToday()?b.payDate:localToday())+'"></label><label class="block text-xs">실제 출금액 <input class="card-paid-amount w-full p-2 rounded-lg border" type="number" step="1" value="'+b.total+'"></label><button type="button" data-card-bucket="'+escapeHtml(b.key)+'" class="card-confirm w-full rounded-xl p-2 bg-[#5A4F54] text-white text-xs font-bold">출금 확인</button></div>';
}
function bindCardCash(list) {
  list.querySelectorAll('.card-confirm').forEach(btn=>btn.onclick=()=>{
    const b=cardPendingBuckets().find(x=>x.key===btn.dataset.cardBucket); if(!b)return;
    const wrap=btn.parentElement,date=wrap.querySelector('.card-paid-date').value,amount=Number(wrap.querySelector('.card-paid-amount').value);
    if(!date||date>localToday()||!Number.isSafeInteger(amount)||wrap.querySelector('.card-paid-amount').value===''||b.items.some(e=>(e.cardPurchaseDate||e.date)>date)){alert('출금일과 금액을 확인해 주세요. 미래 거래는 정산할 수 없어요.');return;}
    if(!confirm('해당 청구 전체에 대해 실제 출금된 '+fmtWon(amount)+'을 기록할까요? 부분 납부라면 취소하세요. 기존 구매 내역은 유지됩니다.'))return;
    const p={id:crypto.randomUUID(),cardId:b.methodId,accountId:cardRule(b.items[0]).accountId,date,amount,entryIds:b.items.map(e=>e.id)};
    state.settings.cardCashPayments={...state.settings.cardCashPayments,[p.id]:p};ensureMonthExists(date.slice(0,7));saveState();renderAll();renderDrawerEntries();
  });
  list.querySelectorAll('.card-undo').forEach(btn=>btn.onclick=()=>{if(!confirm('출금 확인만 취소할까요? 구매 내역은 유지됩니다.'))return;delete state.settings.cardCashPayments[btn.dataset.cardPayment];saveState();renderAll();renderDrawerEntries();});
}
function cardEditAllowed(entries) {if(entries.some(cardPaid)){alert('출금 확인된 거래입니다. 먼저 결제일 상세에서 출금 확인을 취소해 주세요.');return false;}return true;}
function cardUpcomingMarkup() {
  const buckets=cardPendingBuckets().filter(b=>b.items.some(e=>(e.cardPurchaseDate||e.date)<=currentMonth+'-31'));
  if(!buckets.length)return '';
  return '<div class="mt-2 space-y-1">'+buckets.map(b=>'<button type="button" data-jump-date="'+b.payDate+'" class="btn-jump-billing block w-full text-left text-xs rounded-lg border border-dashed p-2">'+escapeHtml(b.methodName)+' · '+b.payDate+' · '+fmtWon(b.total)+' ›</button>').join('')+'</div>';
}
function cardSettingsMarkup(m,i) {
  if(!m.isCreditCard)return '';
  const opts=tempMethods.filter(a=>!a.isCreditCard && a.id!==m.id);
  return '<label class="block text-xs px-1">출금 계좌 <select class="pm-cash-account w-full rounded-lg border p-2" data-i="'+i+'"><option value="">기존 구매일 집계 유지</option>'+opts.map(a=>'<option value="'+escapeHtml(a.id)+'" '+(m.cashAccount===a.id?'selected':'')+'>'+escapeHtml(a.name)+'</option>').join('')+'</select></label>'+(m.cashAccount?'<label class="block text-xs px-1">출금 기준 적용 시작 월 <select class="pm-cash-from w-full rounded-lg border p-2" data-i="'+i+'">'+state.months.map(ym=>'<option '+(ym===m.cashFrom?'selected':'')+'>'+ym+'</option>').join('')+'</select></label><p class="text-[10px] px-1 text-[#6E6368]">이 달부터 구매 기록과 출금을 분리합니다. 이전 거래는 기존 방식 유지. 출금 확정은 직접 해야 합니다.</p>':'');
}
function bindCardSettings(c) {
  c.querySelectorAll('.pm-cash-account').forEach(x=>x.onchange=()=>{const m=tempMethods[x.dataset.i];m.cashAccount=x.value;m.cashFrom=m.cashFrom||currentMonth;renderTempMethods();});
  c.querySelectorAll('.pm-cash-from').forEach(x=>x.onchange=()=>{tempMethods[x.dataset.i].cashFrom=x.value;});
}
function saveCardRules(nextMethods) {
  const next={};
  for(const m of tempMethods)if(m.isCreditCard&&m.cashAccount&&nextMethods.some(a=>a.id===m.cashAccount&&!a.isCreditCard)&&nextMethods.some(a=>a.id===m.id))next[m.id]={accountId:m.cashAccount,fromMonth:m.cashFrom||currentMonth};
  for(const p of cardPayments())if(!next[p.cardId]||next[p.cardId].accountId!==p.accountId||next[p.cardId].fromMonth!==cardRules()[p.cardId]?.fromMonth||!nextMethods.some(a=>a.id===p.accountId&&!a.isCreditCard)){alert('확정 출금이 있는 카드·계좌 설정은 출금 확인을 취소한 뒤 변경해 주세요.');return false;}
  if(Object.keys(next).length)state.settings.cardCashRules=next;else delete state.settings.cardCashRules;
  return true;
}
