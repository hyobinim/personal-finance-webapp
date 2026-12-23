// Separate consumption from date-based computed withdrawals; only corrections are stored.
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
  const cutoff=ym+'-31', payments=effectiveCardPayments();
  return state.entries.filter(e=>cardRule(e) && (!includedOnly||PAYMENT_METHOD_MAP[cardRule(e).accountId]?.includeInTotal!==false) && (e.cardPurchaseDate||e.date)<=cutoff && !payments.some(p=>p.entryIds.includes(e.id)&&p.date<=cutoff)).reduce((s,e)=>s+(Number(e.amount)||0),0);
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
// Derived scheduled payments are deliberately not written to the database.
// A persisted correction/legacy confirmation overrides the corresponding purchase IDs.
function effectiveCardPayments(today=localToday()) {
  const explicit=cardPayments().filter(p=>p.date<=today);
  const automatic=cardPendingBuckets().filter(b=>b.payDate<=today).map(b=>({
    cardId:b.methodId,accountId:cardRule(b.items[0]).accountId,date:b.payDate,amount:b.total,entryIds:b.items.map(e=>e.id)
  }));
  return [...explicit,...automatic];
}
function cardCashMarkup(b) {
  if(!b.managed) return '<p class="text-xs text-[#6E6368]">구매 즉시 자산 차감 · 설정에서 출금 계좌를 연결할 수 있어요.</p>';
  const status=b.paid?(b.payDate<=localToday()?'수정한 출금 반영':'변경한 날짜에 자동 차감'):b.payDate<=localToday()?'결제일 기준 자동 반영':'결제일에 자동 차감 예정';
  return '<div class="space-y-2 pt-2"><p class="text-xs text-[#6E6368]">'+status+' · '+escapeHtml(getMethodName(b.accountId))+'<br>은행 연동 없이 가계부에서 계산합니다. 실제 날짜나 금액이 다를 때만 수정하세요.</p><details><summary class="text-xs font-semibold cursor-pointer">출금 날짜 · 금액 수정</summary><div class="space-y-2 pt-2"><label class="block text-xs">출금일 (예정 또는 실제) <input class="card-paid-date w-full p-2 rounded-lg border" type="date" value="'+b.payDate+'"></label><label class="block text-xs">출금액 <input class="card-paid-amount w-full p-2 rounded-lg border" type="number" step="1" value="'+b.total+'"></label><button type="button" data-card-bucket="'+escapeHtml(b.key)+'" class="card-confirm w-full rounded-xl p-2 bg-[#5A4F54] text-white text-xs font-bold">변경 저장</button></div></details>'+(b.paid?'<button type="button" class="card-undo text-xs underline" data-card-payment="'+escapeHtml(b.paymentId)+'">자동 계산으로 되돌리기</button>':'')+'</div>';
}
function bindCardCash(list) {
  list.querySelectorAll('.card-confirm').forEach(btn=>btn.onclick=()=>{
    const old=cardPayments().find(p=>p.id===btn.dataset.cardBucket);
    const b=old?{methodId:old.cardId,accountId:old.accountId,items:state.entries.filter(e=>old.entryIds.includes(e.id))}:cardPendingBuckets().find(x=>x.key===btn.dataset.cardBucket);
    if(!b||!b.items.length)return;
    const wrap=btn.parentElement,date=wrap.querySelector('.card-paid-date').value,amount=Number(wrap.querySelector('.card-paid-amount').value);
    if(!date||!Number.isSafeInteger(amount)||wrap.querySelector('.card-paid-amount').value===''||b.items.some(e=>(e.cardPurchaseDate||e.date)>date)){alert('출금일과 금액을 확인해 주세요. 구매일 이전으로 변경할 수 없어요.');return;}
    if(!confirm('청구 전체의 출금일과 금액을 변경할까요? 구매 내역은 유지됩니다.'))return;
    const p={id:old?.id||crypto.randomUUID(),cardId:b.methodId,accountId:old?.accountId||cardRule(b.items[0]).accountId,date,amount,entryIds:b.items.map(e=>e.id)};
    const before=structuredClone(state);state.settings.cardCashPayments={...state.settings.cardCashPayments,[p.id]:p};ensureMonthExists(date.slice(0,7));if(saveState()===false){state=before;return;}renderAll();renderDrawerEntries();
  });
  list.querySelectorAll('.card-undo').forEach(btn=>btn.onclick=()=>{if(!confirm('수정한 출금을 취소하고 원래 결제일과 금액의 자동 계산으로 돌아갈까요? 구매 내역은 유지됩니다.'))return;const before=structuredClone(state);delete state.settings.cardCashPayments[btn.dataset.cardPayment];if(saveState()===false){state=before;return;}renderAll();renderDrawerEntries();});
}
function cardEditAllowed(entries) {if(entries.some(cardPaid)){alert('출금 날짜·금액이 확정 또는 수정된 거래입니다. 먼저 결제일 상세에서 자동 계산으로 되돌려 주세요.');return false;}return true;}
function cardUpcomingMarkup() {
  const buckets=cardPendingBuckets().filter(b=>b.items.some(e=>(e.cardPurchaseDate||e.date)<=currentMonth+'-31')&&(b.payDate>localToday()||b.payDate.startsWith(currentMonth)));
  for(const p of cardPayments())if(p.date>localToday()||p.date.startsWith(currentMonth))buckets.push({payDate:p.date,methodName:getMethodName(p.cardId),total:p.amount});
  buckets.sort((a,b)=>a.payDate.localeCompare(b.payDate));
  if(!buckets.length)return '';
  return '<div class="mt-2 space-y-1">'+buckets.map(b=>'<button type="button" data-jump-date="'+b.payDate+'" class="btn-jump-billing block w-full text-left text-xs rounded-lg border border-dashed p-2">'+escapeHtml(b.methodName)+' · '+b.payDate+' · '+fmtWon(b.total)+' · '+(b.payDate<=localToday()?'반영':'예정')+' ›</button>').join('')+'</div>';
}
function cardSettingsMarkup(m,i) {
  if(!m.isCreditCard)return '';
  const opts=tempMethods.filter(a=>!a.isCreditCard && a.id!==m.id);
  return '<label class="block text-xs px-1">출금 계좌 <select class="pm-cash-account w-full rounded-lg border p-2" data-i="'+i+'"><option value="">구매 즉시 자산 차감</option>'+opts.map(a=>'<option value="'+escapeHtml(a.id)+'" '+(m.cashAccount===a.id?'selected':'')+'>'+escapeHtml(a.name)+'</option>').join('')+'</select></label><div class="text-xs px-1 space-y-1 text-[#6E6368]"><p><b>구매 즉시 자산 차감</b> · 구매일에 카드 지출을 자산에서 차감합니다.</p><p><b>내 계좌</b> · 결제일에 선택한 내 계좌에서 자동 차감합니다.</p><p><b>다른 계좌</b> · 결제일에 선택한 다른 계좌에서 자동 차감합니다.</p><p>출금 계좌는 실제 카드 대금이 빠져나가는 계좌를 선택하세요. 소비 통계와 예산은 기존 기록 기준을 유지하며, 은행과 직접 연동하지 않습니다.</p></div>'+(m.cashAccount?'<label class="block text-xs px-1">출금 기준 적용 시작 월 <select class="pm-cash-from w-full rounded-lg border p-2" data-i="'+i+'">'+state.months.map(ym=>'<option '+(ym===m.cashFrom?'selected':'')+'>'+ym+'</option>').join('')+'</select></label><p class="text-[10px] px-1 text-[#6E6368]">이 달부터 구매 기록과 출금을 분리합니다. 이전 거래는 기존 방식 유지. 결제일에 자동 차감하며, 실제 출금과 다른 경우에만 수정하세요.</p>':'');
}
function bindCardSettings(c) {
  c.querySelectorAll('.pm-cash-account').forEach(x=>x.onchange=()=>{const m=tempMethods[x.dataset.i];m.cashAccount=x.value;m.cashFrom=m.cashFrom||currentMonth;renderTempMethods();});
  c.querySelectorAll('.pm-cash-from').forEach(x=>x.onchange=()=>{tempMethods[x.dataset.i].cashFrom=x.value;});
}
function saveCardRules(nextMethods) {
  const next={};
  for(const m of tempMethods)if(m.isCreditCard&&m.cashAccount&&nextMethods.some(a=>a.id===m.cashAccount&&!a.isCreditCard)&&nextMethods.some(a=>a.id===m.id))next[m.id]={accountId:m.cashAccount,fromMonth:m.cashFrom||currentMonth};
  for(const p of cardPayments())if(!next[p.cardId]||next[p.cardId].accountId!==p.accountId||next[p.cardId].fromMonth!==cardRules()[p.cardId]?.fromMonth||!nextMethods.some(a=>a.id===p.accountId&&!a.isCreditCard)){alert('출금일이나 금액을 수정한 카드·계좌는 자동 계산으로 되돌린 뒤 설정을 변경해 주세요.');return false;}
  if(Object.keys(next).length)state.settings.cardCashRules=next;else delete state.settings.cardCashRules;
  return true;
}
