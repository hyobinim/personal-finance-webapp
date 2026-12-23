import {readFile} from 'node:fs/promises';
export async function applyCardSettlement(patch) {
  const code=await readFile(new URL('./card-settlement.inline.js',import.meta.url),'utf8');
  patch('    function computeAllMonths() {',code+'\n    function computeAllMonths() {');
  patch('      for (const ym of state.months) {','      const cashPayments=effectiveCardPayments();\n      const cashMonths=[...new Set([...state.months,...cashPayments.map(p=>p.date.slice(0,7))])].sort();\n      for (const ym of cashMonths) {');
  patch('let totalIncome = 0, totalSpend = 0, totalInvest = 0;', 'let totalIncome = 0, totalSpend = 0, totalInvest = 0, cashSpend = 0;');
  patch('spdByMethod[mid] = (spdByMethod[mid] || 0) + amt;', 'if (!managedCardEntry(e)) { spdByMethod[mid] = (spdByMethod[mid] || 0) + amt; cashSpend += amt; }');
  patch('        const methodSummaries = PAYMENT_METHODS.map(m => {','        for(const p of cashPayments) if(p.date.startsWith(ym)) { spdByMethod[p.accountId]=(spdByMethod[p.accountId]||0)+p.amount;cashSpend+=p.amount; }\n        const methodSummaries = PAYMENT_METHODS.map(m => {');
  patch('totalIncome, totalSpend, totalInvest, catSpend','totalIncome, totalSpend, totalInvest, catSpend, cashSpend');
  patch('>총 자산</span>','>총 자산 · 출금 기준</span>');
  patch('>지출</div>','>출금 지출</div>');
  patch('fmtWon(s.totalSpend)}</div>','fmtWon(s.cashSpend)}</div>');
  patch("s.totalSpend, '-', '원', 580","s.cashSpend, '-', '원', 580");
  patch('현금 ${fmtWon(cashTotal)} · 투자 ${fmtWon(s.endInv)}</div>','현금 ${fmtWon(cashTotal)} · 투자 ${fmtWon(s.endInv)}</div>${Object.keys(cardRules()).length ? `<div class="mt-3 pt-2 border-t border-[#EEE9EC] text-xs space-y-1"><div class="flex justify-between"><span>미정산 카드 대금</span><b id="mc-card-pending">${fmtWon(cardOutstanding(s.ym))}</b></div><div class="flex justify-between"><span>대금 차감 후 자산</span><b id="mc-card-available">${fmtWon(s.endTotal-cardOutstanding(s.ym,true))}</b></div><p class="text-[10px] text-[#6E6368]">결제일 기준 자동 계산 · 총자산 포함 계좌의 대금만 차감</p></div>` : `<p class="text-[10px] text-[#6E6368] mt-2">신용카드는 출금 계좌 연결 전 기존 구매일 기준으로 집계됩니다.</p>`}');
  patch('          <div class="divide-y divide-[#EEE9EC]">${methodRows}</div>','          <div class="divide-y divide-[#EEE9EC]">${methodRows}</div><div class="px-3">${cardUpcomingMarkup()}</div>');
  patch('          if (e.method !== m.id) return;', '          if (e.method !== m.id || managedCardEntry(e)) return;');
  patch('      return { byDate, byMethodMonth };', '      for(const b of cardPendingBuckets()) { b.managed=true;b.automatic=b.payDate<=localToday();b.accountId=cardRule(b.items[0]).accountId;(byDate[b.payDate]||=[]).push(b); }\n      for(const p of cardPayments()) { const items=state.entries.filter(e=>p.entryIds.includes(e.id));const b={key:p.id,payDate:p.date,methodId:p.cardId,methodName:getMethodName(p.cardId),items,total:p.amount,paid:true,managed:true,accountId:p.accountId,paymentId:p.id};(byDate[p.date]||=[]).push(b); }\n      for(const b of cardPendingBuckets().filter(b=>b.payDate>localToday())){ const ym=b.payDate.slice(0,7), mm=byMethodMonth[b.methodId]||={};const v=mm[ym]||={payDate:b.payDate,total:0,count:0};v.total+=b.total;v.count+=b.items.length; }\n      return { byDate, byMethodMonth };');
  patch('대금 예정 · 참고용</span>','${b.paid ? (b.payDate<=localToday()?"출금 반영":"변경 예정") : b.automatic ? "자동 반영" : b.managed ? "자동 출금 예정" : "대금 예정 · 참고용"}</span>');
  patch('<p class="text-[10px] text-[#6E6368]">* 구매일에 이미 자산에서 차감되었으므로 총 자산/예산에는 이중 반영되지 않습니다.</p>','${cardCashMarkup(b)}');
  patch('      list.querySelectorAll(\'.btn-edit-entry\')','      bindCardCash(list);\n      list.querySelectorAll(\'.btn-edit-entry\')');
  patch('if (!it) return;\n        const ct', 'if (!it || !cardEditAllowed([it])) return;\n        const ct');
  patch('state.entries = state.entries.filter(x => x.id !== b.dataset.del);','if(!cardEditAllowed(state.entries.filter(x=>x.id===b.dataset.del)))return; state.entries = state.entries.filter(x => x.id !== b.dataset.del);');
  patch('state.entries = state.entries.filter(x => !(x.repeatGroupId===b.dataset.dfG && x.date>=b.dataset.dfD));','if(!cardEditAllowed(state.entries.filter(x=>x.repeatGroupId===b.dataset.dfG&&x.date>=b.dataset.dfD)))return; state.entries = state.entries.filter(x => !(x.repeatGroupId===b.dataset.dfG && x.date>=b.dataset.dfD));');
  patch('state.entries = state.entries.filter(x => x.repeatGroupId !== b.dataset.ds);','if(!cardEditAllowed(state.entries.filter(x=>x.repeatGroupId===b.dataset.ds)))return; state.entries = state.entries.filter(x => x.repeatGroupId !== b.dataset.ds);');
  patch("if(sc==='future'&&g){", "if(!cardEditAllowed(state.entries.filter(x=>x.id===id||(g&&x.repeatGroupId===g&&(sc==='all'||(sc==='future'&&x.date>=od))))))return;\n            if(sc==='future'&&g){");
  patch('repeatGroupId: g\n', 'repeatGroupId: g, cardInstallmentMode: dateMode, cardPurchaseDate: td\n');
  patch('      c.querySelectorAll(\'.pm-n\')', '      bindCardSettings(c);\n      c.querySelectorAll(\'.pm-n\')');
  patch("      tempCats = state.categories.filter", "      tempMethods.forEach(m=>{m.cashAccount=cardRules()[m.id]?.accountId||'';m.cashFrom=cardRules()[m.id]?.fromMonth||currentMonth;});\n      tempCats = state.categories.filter");
  patch('        </div>\n      </div>`).join(\'\');\n      bindCardSettings(c);','        </div>${cardSettingsMarkup(m,i)}\n      </div>`).join(\'\');\n      bindCardSettings(c);');
  patch('        state.paymentMethods=nextMethods;', '        if(!saveCardRules(nextMethods))return;\n        state.paymentMethods=nextMethods;');
  patch('${escapeHtml(b.methodName)} 예정</span>','${escapeHtml(b.methodName)} ${b.paid||b.automatic?(b.payDate<=localToday()?"반영":"예정"):"예정"}</span>');
  // Both mobile selected date and list share the same label.
  patch('${escapeHtml(b.methodName)} 대금 예정 (${b.items.length}건)</div><div class="text-[10px] text-[#6E6368]">전월 일시불·할부 합산 · 이중 차감 없음','${escapeHtml(b.methodName)} ${b.paid||b.automatic?(b.payDate<=localToday()?"출금 반영":"변경 예정"):"대금 예정"} (${b.items.length}건)</div><div class="text-[10px] text-[#6E6368]">${b.managed?"결제일 자동 계산 · 수정 가능":"기존 구매일 집계"}');
  patch('${escapeHtml(b.methodName)} 대금 예정 (${b.items.length}건)</div><div class="text-[10px] text-[#6E6368]">참고용 합계 · 이중 차감 없음','${escapeHtml(b.methodName)} ${b.paid||b.automatic?(b.payDate<=localToday()?"출금 반영":"변경 예정"):"대금 예정"} (${b.items.length}건)</div><div class="text-[10px] text-[#6E6368]">${b.managed?"결제일 자동 계산 · 수정 가능":"기존 구매일 집계"}');
}
