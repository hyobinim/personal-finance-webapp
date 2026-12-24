// Only builds a separate development bundle from the public, blank HTML template.
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {build} from 'esbuild';
import {applyCardSettlement} from './card-settlement-build.mjs';
const here=path.dirname(fileURLToPath(import.meta.url)),out=path.resolve(here,'dist');
const src=process.argv[2]??path.resolve(here,'../blank.html');
let html=await readFile(src,'utf8');
function patch(from,to){if(html.split(from).length!==2)throw Error('unexpected template: '+from.slice(0,80));html=html.replace(from,to);}

// Month overrides live within the existing synced settings record.
// Missing month => default budgets; an empty override intentionally means zero.
patch('월별 생활비 예산 설정','기본 생활비 예산 설정');
patch('* 0원 또는 비워둔 카테고리는 생활비 카드에서 숨겨집니다','모든 달의 기본값입니다. 특정 달의 예산은 홈에서 별도로 변경할 수 있어요. 0원 항목은 숨겨집니다.');
patch('<!-- Add Month Modal -->', `<!-- Monthly budget modal -->
  <div id="monthly-budget-modal" class="fixed inset-0 z-50 hidden flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="monthly-budget-title">
    <div id="monthly-budget-backdrop" class="absolute inset-0 bg-[#2C2629]/35 backdrop-blur-[1px]"></div>
    <div class="relative bg-[#FFFFFF] rounded-2xl border border-[#E1DCDF] shadow-2xl w-full max-w-md overflow-hidden flex flex-col" style="max-height:85vh;max-height:85dvh">
      <div class="px-5 py-4 border-b border-[#E1DCDF] bg-[#F5F2F3]">
        <div class="flex items-center justify-between gap-2"><h3 id="monthly-budget-title" class="text-base font-bold text-[#2C2629]"></h3><button type="button" id="monthly-budget-close" aria-label="닫기" class="px-3 py-2 text-[#6E6368]">✕</button></div>
        <p class="text-xs text-[#6E6368] mt-1">선택한 달에만 적용됩니다. 기본 예산과 다른 달은 그대로 유지돼요.</p>
      </div>
      <form id="monthly-budget-form" class="p-5 space-y-4 overflow-y-auto">
        <div class="flex items-center justify-between gap-2"><span id="monthly-budget-source" class="text-xs font-semibold text-[#6E6368]"></span><span id="monthly-budget-total" class="text-sm font-bold text-[#5A4F54]"></span></div>
        <div id="monthly-budget-fields" class="space-y-2"></div>
        <button type="button" id="monthly-budget-default" class="w-full py-2 text-xs font-semibold text-[#5A4F54] underline">이 달을 기본 예산으로 되돌리기</button>
        <div class="flex justify-end gap-2"><button type="button" id="monthly-budget-cancel" class="px-4 py-2 rounded-xl border border-[#E1DCDF] text-sm">취소</button><button type="submit" class="px-4 py-2 rounded-xl bg-[#5A4F54] text-[#F5F2F3] text-sm font-semibold">이 달만 저장</button></div>
      </form>
    </div>
  </div>
  <!-- Add Month Modal -->`);
patch("modeEl.textContent = excludeRec ? '고정지출 제외' : '전체 지출 기준';",
"modeEl.textContent = (excludeRec ? '고정지출 제외' : '전체 지출 기준') + ' · ' + (hasMonthlyBudget(currentMonth) ? '이 달 맞춤 예산' : '기본 예산');");
patch('const budgets = state.budgets || {};','const budgets = effectiveMonthlyBudget(currentMonth);');
patch("if (b) b.addEventListener('click', () => openSettingsModal(true));","if (b) b.addEventListener('click', openMonthlyBudget);");
patch('    let tempBudgets = {};',`    function monthBudgetMap() {
      const m = state.settings.monthlyBudgets;
      return m && typeof m === 'object' && !Array.isArray(m) ? m : {};
    }
    function hasMonthlyBudget(ym) { return Object.hasOwn(monthBudgetMap(), ym); }
    function effectiveMonthlyBudget(ym) { return hasMonthlyBudget(ym) ? monthBudgetMap()[ym] : state.budgets || {}; }
    let budgetEditMonth = null;
    function budgetAmount(value) { const n = Number(value); return Number.isSafeInteger(n) && n >= 0 ? n : 0; }
    function closeMonthlyBudget() { document.getElementById('monthly-budget-modal').classList.add('hidden'); budgetEditMonth = null; }
    function openMonthlyBudget() {
      budgetEditMonth = currentMonth;
      const current = effectiveMonthlyBudget(budgetEditMonth);
      document.getElementById('monthly-budget-title').textContent = fullMonthLabel(budgetEditMonth) + ' 예산 설정';
      document.getElementById('monthly-budget-source').textContent = hasMonthlyBudget(budgetEditMonth) ? '맞춤 예산 사용 중' : '기본 예산 사용 중';
      document.getElementById('monthly-budget-default').hidden = !hasMonthlyBudget(budgetEditMonth);
      const fields = document.getElementById('monthly-budget-fields');
      fields.innerHTML = SPENDING_CATEGORIES.map((cat,i) => '<label class="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-[#F5F2F3] border border-[#E1DCDF]"><span class="text-sm font-medium truncate">' + escapeHtml(cat) + '</span><span class="flex items-center gap-1"><input aria-label="' + escapeHtml(cat) + ' 예산" data-month-budget-index="' + i + '" type="number" inputmode="numeric" min="0" max="9007199254740991" step="1" value="' + (budgetAmount(current?.[cat]) || '') + '" placeholder="0" class="w-28 px-2 py-2 rounded-lg border border-[#E1DCDF] bg-white text-right text-base tabular-nums">원</span></label>').join('');
      const total = () => { document.getElementById('monthly-budget-total').textContent = '전체 ' + fmtWon([...fields.querySelectorAll('input')].reduce((sum,x)=>sum+budgetAmount(x.value),0)); };
      fields.oninput = total; total();
      document.getElementById('monthly-budget-modal').classList.remove('hidden');
    }
    function saveMonthlyBudget(useDefault = false) {
      if (!budgetEditMonth) return;
      const ym = budgetEditMonth, next = {...monthBudgetMap()};
      if (useDefault) delete next[ym];
      else {
        const fields = [...document.querySelectorAll('#monthly-budget-fields input')];
        if (fields.some(input => !input.validity.valid)) return;
        next[ym] = Object.fromEntries(fields.map(input => [SPENDING_CATEGORIES[Number(input.dataset.monthBudgetIndex)], budgetAmount(input.value)]));
      }
      if (Object.keys(next).length) state.settings.monthlyBudgets = next;
      else delete state.settings.monthlyBudgets;
      closeMonthlyBudget(); saveState(); renderAll();
    }
    let tempBudgets = {};`);
patch("document.getElementById('btn-open-budget-settings').addEventListener('click',()=>openSettingsModal(true));",
`document.getElementById('btn-open-budget-settings').addEventListener('click',openMonthlyBudget);
      ['monthly-budget-close','monthly-budget-cancel','monthly-budget-backdrop'].forEach(id=>document.getElementById(id).addEventListener('click',closeMonthlyBudget));
      document.getElementById('monthly-budget-form').addEventListener('submit',e=>{e.preventDefault();saveMonthlyBudget();});
      document.getElementById('monthly-budget-default').addEventListener('click',()=>saveMonthlyBudget(true));`);
patch('        state.budgets = nextBudgets;',`        state.budgets = nextBudgets;
        // Preserve historical overrides on category rename; remove deleted categories.
        if (state.settings.monthlyBudgets) {
          const remapped = {};
          for (const [ym, values] of Object.entries(monthBudgetMap())) {
            remapped[ym] = Object.fromEntries(Object.entries(values || {}).map(([key,val])=>[rm[key] || key,val]).filter(([key])=>SPENDING_CATEGORIES.includes(key)));
          }
          state.settings.monthlyBudgets = remapped;
        }`);

patch("const STORAGE_KEY = 'expense_asset_calendar_mauve_blank_flow_v1';","const STORAGE_KEY = 'moneycal-sync-dev-guest-v2';");
patch('function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {} }',
'function saveState() { if(window.__moneycalCloudCapture)return window.__moneycalCloudCapture(state); try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return true; } catch (e) { alert("기기 저장 실패. JSON 백업이 필요합니다."); return false; } }');
patch("const g = 'inst_' + Date.now();","const g = 'inst_' + crypto.randomUUID();");
patch("id: 'e_' + Date.now() + '_' + i,","id: 'e_' + crypto.randomUUID(),");
patch("const g=ds.length>1?'rg_'+Date.now():null;","const g=ds.length>1?'rg_'+crypto.randomUUID():null;");
patch("id:'e_'+Date.now()+'_'+i,","id:'e_'+crypto.randomUUID(),");
patch("const id='pm_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);","const id='pm_'+crypto.randomUUID();");
patch('<title>MoneyCal</title>','<title>pennymap</title><link rel="icon" href="./pennymap-icon.png"><link rel="apple-touch-icon" href="./pennymap-icon.png"><meta name="apple-mobile-web-app-title" content="pennymap"><link rel="manifest" href="./manifest.webmanifest">');
patch('</header>','</header>\n<section id="mc-cloud-ui"></section>');
patch("      setActiveTab('home');\n      populateSelectOptions(); renderAll();",
"      setActiveTab('home');\n      populateSelectOptions(); renderAll();\n      window.__moneycalApp = {snapshot:()=>structuredClone(state), initial:()=>{const s=getDefaultState();s.settings.excludeRecurringFromBudget=true;const ym=getCurrentYearMonth();if(!s.months.includes(ym)){s.months.push(ym);s.months.sort();}return flowApplyPalette(s);}, replace:(next)=>{state=structuredClone(next);syncPaymentMethodsFromState();syncCategoriesFromState();syncInvestTypesFromState();if(!state.months.includes(currentMonth))currentMonth=state.months.includes(getCurrentYearMonth())?getCurrentYearMonth():state.months[0];selectedDate=null;closeDrawer();populateSelectOptions();renderAll();}};");
patch('</body>','<script defer src="./cloud-ui.bundle.js"></script>\n</body>');
// Entry UX: prevent touch-device focus zoom without disabling pinch zoom.
patch('</head>',`<style id="pennymap-entry-ux">
@media (any-pointer: coarse), (max-width: 640px) {
  #entry-form input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]),
  #entry-form select, #entry-form textarea { font-size:16px !important; }
}
#calendar-grid .day-cell[aria-current="date"] {
  outline: 1px solid #a7a5a8;
  outline-offset: -1px;
  box-shadow: none; /* keep today thin when it is also selected */
}
</style></head>`);
patch('      const cells = [];\n      for (let i = 0; i < startWd;', '      const cells = [];\n      const today = new Date(), todayKey = getCurrentYearMonth() + "-" + String(today.getDate()).padStart(2,"0");\n      for (let i = 0; i < startWd;');
patch('data-date="${ds}" class="day-cell', 'data-date="${ds}" ${ds===todayKey ? \'aria-current="date"\' : \'\'} class="day-cell');
patch('    function openDrawer(ds) {\n      selectedDate', '    let drawerCloseTimer;\n    function openDrawer(ds) {\n      clearTimeout(drawerCloseTimer);\n      selectedDate');
patch("      setTimeout(() => document.getElementById('day-drawer').classList.add('hidden'), 220);", "      clearTimeout(drawerCloseTimer);\n      drawerCloseTimer = setTimeout(() => document.getElementById('day-drawer').classList.add('hidden'), 220);");
patch('if(!memo||!td||Number.isNaN(amount)) return; ensureMonthExists(td.slice(0,7));','if(!memo||!td||Number.isNaN(amount)) return; const beforeAdd = id ? null : structuredClone(state); ensureMonthExists(td.slice(0,7));');
patch('        saveState();resetEntryForm();renderDrawerEntries();renderAll();\n      });', `        const saved = saveState();
        if (!id && saved === false) { state = beforeAdd; renderAll(); return; }
        if (!id) {
          if(document.getElementById('entry-form').contains(document.activeElement)) document.activeElement.blur();
          if(td.startsWith(currentMonth)) mobileSelectedDate = td;
          closeDrawer();
        }
        resetEntryForm();renderDrawerEntries();renderAll();
      });`);
await applyCardSettlement(patch);
// Direct transaction editing from calendar chips and the two ledger lists.
// Keep date-only and billing-summary navigation distinct from actual transactions.
patch('cells.push(`<button type="button" data-date="${ds}"', 'cells.push(`<div data-date="${ds}"');
patch('        </button>`);\n      }\n      while (cells.length % 7)', '        </div>`);\n      }\n      while (cells.length % 7)');
patch('<span class="sm:hidden text-[11px] font-bold ${sel?\'text-[#5A4F54]\':dc}">${d}</span>', '<button type="button" aria-label="${ds} 날짜 선택" class="day-date-trigger sm:hidden text-[11px] font-bold ${sel?\'text-[#5A4F54]\':dc}">${d}</button>');
patch('<span class="text-xs font-bold ${dc}">${d}</span>', '<button type="button" aria-label="${ds} 날짜 열기" class="day-date-trigger text-xs font-bold ${dc}">${d}</button>');
patch('return `<div class="flex items-center justify-between gap-1 px-1.5 py-0.5 rounded-md text-[11px] border truncate" style="background:${c.bg};color:${c.text};border-color:${c.border}"><span class="truncate font-medium">${escapeHtml(e.memo)}</span><span class="shrink-0 font-semibold tabular-nums">${c.type===\'income\'?\'+\':c.type===\'invest\'?\'\':\'-\'}${fmt(e.amount)}</span></div>`;', 'return `<button type="button" data-edit-id="${escapeHtml(e.id)}" aria-label="${escapeHtml(e.memo)} 수정" class="calendar-entry-edit w-full flex items-center justify-between gap-1 px-1.5 py-0.5 rounded-md text-[11px] border truncate" style="background:${c.bg};color:${c.text};border-color:${c.border}"><span class="truncate font-medium">${escapeHtml(e.memo)}</span><span class="shrink-0 font-semibold tabular-nums">${c.type===\'income\'?\'+\':c.type===\'invest\'?\'\':\'-\'}${fmt(e.amount)}</span></button>`;');
patch("grid.querySelectorAll('.day-cell').forEach(b => b.addEventListener('click', () => {", "grid.querySelectorAll('.day-cell').forEach(b => b.addEventListener('click', (event) => {\n        const entry = event.target.closest('.calendar-entry-edit');\n        if(entry) { openEntryEditor(entry.dataset.editId); return; }");
patch('data-open-date="${ds}" class="mobile-day-entry w-full bg-[#FFFFFF]', 'data-open-date="${ds}" data-edit-id="${escapeHtml(e.id)}" class="mobile-day-entry w-full bg-[#FFFFFF]');
patch('data-open-date="${ds}" class="feed-entry-btn w-full px-3.5', 'data-open-date="${ds}" data-edit-id="${escapeHtml(e.id)}" class="feed-entry-btn w-full px-3.5');
patch("p.querySelectorAll('.mobile-day-entry').forEach(b => b.addEventListener('click', () => openDrawer(b.dataset.openDate)));", "p.querySelectorAll('.mobile-day-entry').forEach(b => b.addEventListener('click', () => b.dataset.editId ? openEntryEditor(b.dataset.editId) : openDrawer(b.dataset.openDate)));");
patch("f.querySelectorAll('.feed-entry-btn').forEach(b => b.addEventListener('click', () => openDrawer(b.dataset.openDate)));", "f.querySelectorAll('.feed-entry-btn').forEach(b => b.addEventListener('click', () => b.dataset.editId ? openEntryEditor(b.dataset.editId) : openDrawer(b.dataset.openDate)));");
patch('data-edit="${e.id}" class="btn-edit-entry', 'data-edit="${escapeHtml(e.id)}" class="btn-edit-entry');
patch('    function renderDrawerEntries() {', `    function openEntryEditor(id) {
      const entry = state.entries.find(e => e.id === id);
      if (!entry) return;
      openDrawer(entry.date);
      // Reuse the existing editor, including confirmed-card protection and repeat scopes.
      const editButton = [...document.querySelectorAll('#drawer-entries-list .btn-edit-entry')].find(b => b.dataset.edit === id);
      if (editButton) {
        const single = document.querySelector('input[name="edit-scope"][value="single"]');
        if (single) single.checked = true;
        editButton.click();
        document.getElementById('entry-form-fields').scrollTop = 0;
      }
    }
    function renderDrawerEntries() {`);
patch('</head>', '<style id="pennymap-direct-edit">.day-cell{cursor:pointer}.calendar-entry-edit{min-width:0;text-align:left}.calendar-entry-edit:focus-visible,.day-date-trigger:focus-visible{outline:2px solid #8e8490;outline-offset:1px}</style></head>');

// Calendar selection, second tap to add, and explicit entry creation in list mode.
patch('    function renderCalendar(s) {','    let calendarArmedDate = null, directEditor = false;\n    function selectedLedgerDate() { return mobileSelectedDate?.startsWith(currentMonth + "-") ? mobileSelectedDate : currentMonth + "-01"; }\n    function renderCalendar(s) {');
patch('        if (window.innerWidth < 640) { mobileSelectedDate = b.dataset.date; renderCalendar(s); renderMobileSelectedDayPanel(s); }\n        else openDrawer(b.dataset.date);','        const ds = b.dataset.date;\n        if (event.target.closest("[data-calendar-billing]")) { openDrawer(ds); return; }\n        if (calendarArmedDate === ds) { openDrawer(ds); return; }\n        calendarArmedDate = ds; mobileSelectedDate = ds; renderCalendar(s); renderMobileSelectedDayPanel(s);');
patch("ring-[#5A4F54]/60 sm:bg-[#FFFFFF] sm:ring-0","ring-[#5A4F54]/60");
patch('aria-label="${ds} 날짜 선택"','aria-label="${ds} ${calendarArmedDate===ds ? "내역 추가" : "날짜 선택"}"');
patch('aria-label="${ds} 날짜 열기"','aria-label="${ds} ${calendarArmedDate===ds ? "내역 추가" : "날짜 선택"}"');
patch('billList.map(b=>`<div class="flex items-center justify-between gap-1 px-1.5', 'billList.map(b=>`<div data-calendar-billing class="flex items-center justify-between gap-1 px-1.5');
patch('while (cells.length % 7) cells.push(`<div class="h-14 sm:h-auto sm:min-h-[116px] bg-[#F5F2F3]/80 opacity-40"></div>`);','while (cells.length % 7) cells.push(`<button type="button" aria-label="선택한 날짜에 내역 추가" class="calendar-blank-add h-14 sm:h-auto sm:min-h-[116px] bg-[#F5F2F3]/80 opacity-40"></button>`);');
patch("      grid.innerHTML = cells.join('');","      grid.innerHTML = cells.join('');\n      grid.querySelectorAll('.calendar-blank-add').forEach(b=>b.addEventListener('click',()=>openDrawer(selectedLedgerDate())));");
patch('날짜를 클릭해 내역을 추가 · 수정 · 삭제할 수 있습니다','날짜를 두 번 눌러 추가 · 거래를 눌러 수정');
patch('<div id="monthly-feed-view"','<div id="monthly-feed-actions" class="hidden px-4 sm:px-5 py-3 bg-[#FFFFFF] border-b border-[#E1DCDF] flex justify-end"><button type="button" id="btn-feed-add-entry" class="px-3.5 py-2 rounded-xl bg-[#5A4F54] text-[#F5F2F3] text-xs font-semibold">+ 내역 추가</button></div>\n        <div id="monthly-feed-view"');
patch('<div id="mobile-selected-day-panel" class="sm:hidden p-3.5 bg-[#F5F2F3] border-t border-[#E1DCDF] space-y-2.5"></div>','<div id="mobile-selected-day-panel" class="sm:hidden p-3.5 bg-[#F5F2F3] border-t border-[#E1DCDF] space-y-2.5"></div>\n          <button type="button" id="calendar-bottom-add" class="w-full py-3 text-xs text-[#6E6368] border-t border-[#E1DCDF] hover:bg-[#F5F2F3]">+ 선택한 날짜에 내역 추가</button>');
patch('<div class="py-5 text-center text-xs text-[#6E6368] bg-[#FFFFFF] rounded-xl border border-dashed border-[#E1DCDF]">이 날짜에 등록된 내역이 없습니다.</div>', '<button type="button" id="calendar-empty-add" class="w-full py-5 text-center text-xs text-[#6E6368] bg-[#FFFFFF] rounded-xl border border-dashed border-[#E1DCDF]">이 날짜에 등록된 내역이 없습니다. + 추가</button>');
patch("      document.getElementById('btn-mobile-add-entry')?.addEventListener('click', () => openDrawer(ds));","      document.getElementById('btn-mobile-add-entry')?.addEventListener('click', () => openDrawer(ds));\n      document.getElementById('calendar-empty-add')?.addEventListener('click',()=>openDrawer(ds));");
patch('    function updateViewModeUI() {','    function updateViewModeUI() {\n      calendarArmedDate = null;\n      document.getElementById("monthly-feed-actions").classList.toggle("hidden", calendarViewMode !== "list");');
patch('    function setActiveTab(tab) {','    function setActiveTab(tab) {\n      calendarArmedDate = null;');
patch('      clearTimeout(drawerCloseTimer);\n      selectedDate','      clearTimeout(drawerCloseTimer);\n      calendarArmedDate = null; directEditor = false;\n      document.getElementById("entry-form").classList.remove("hidden");\n      selectedDate');
patch('      if (!entry) return;\n      openDrawer(entry.date);','      if (!entry || !cardEditAllowed([entry])) return;\n      openDrawer(entry.date);\n      directEditor = true;');
patch("      f.querySelectorAll('.feed-entry-btn').forEach(b => b.addEventListener('click', () => b.dataset.editId ? openEntryEditor(b.dataset.editId) : openDrawer(b.dataset.openDate)));","      f.querySelectorAll('.feed-entry-btn').forEach(b => b.addEventListener('click', () => { if(b.dataset.editId) openEntryEditor(b.dataset.editId); else { openDrawer(b.dataset.openDate); document.getElementById('entry-form').classList.add('hidden'); } }));");
patch("      document.getElementById('btn-cancel-edit').addEventListener('click',resetEntryForm);","      document.getElementById('btn-cancel-edit').addEventListener('click',()=>{if(directEditor)closeDrawer();else resetEntryForm();});\n      document.getElementById('btn-feed-add-entry').addEventListener('click',()=>openDrawer(selectedLedgerDate()));\n      document.getElementById('calendar-bottom-add').addEventListener('click',()=>openDrawer(selectedLedgerDate()));");
patch('        if (!id) {\n          if(document.getElementById(\'entry-form\')','        if (id && directEditor && saved === false) return;\n        if (!id || directEditor) {\n          if(document.getElementById(\'entry-form\')');
patch('</head>', '<style id="pennymap-calendar-add-ux">.day-cell,.day-date-trigger,.calendar-blank-add{touch-action:manipulation}.calendar-blank-add:hover{opacity:.8}</style></head>');

// Horizontal touch gestures use the same navigation and slide motion as the arrow buttons.
patch('</head>',`<style id="pennymap-calendar-swipe">
#calendar-grid, #calendar-grid .day-cell, #calendar-grid .day-date-trigger,
#calendar-grid .calendar-entry-edit, #calendar-grid .calendar-blank-add {
  touch-action: pan-y pinch-zoom;
}
</style></head>`);
patch("      document.getElementById('calendar-bottom-add').addEventListener('click',()=>openDrawer(selectedLedgerDate()));", `      document.getElementById('calendar-bottom-add').addEventListener('click',()=>openDrawer(selectedLedgerDate()));
      const swipeGrid = document.getElementById('calendar-grid');
      let calendarTouch = null;
      swipeGrid.addEventListener('touchstart', e => {
        if (e.touches.length !== 1) { calendarTouch = null; return; }
        const t = e.touches[0];
        calendarTouch = {id:t.identifier, x:t.clientX, y:t.clientY, vertical:false};
      }, {passive:true});
      swipeGrid.addEventListener('touchmove', e => {
        if (e.touches.length !== 1) { calendarTouch = null; return; }
        if (!calendarTouch) return;
        const t = e.touches[0];
        if (t.identifier !== calendarTouch.id) { calendarTouch = null; return; }
        const dx = Math.abs(t.clientX-calendarTouch.x), dy = Math.abs(t.clientY-calendarTouch.y);
        if (dy > 12 && dy > dx) calendarTouch.vertical = true;
      }, {passive:true});
      swipeGrid.addEventListener('touchcancel', () => { calendarTouch = null; }, {passive:true});
      swipeGrid.addEventListener('touchend', e => {
        const start = calendarTouch;
        calendarTouch = null;
        if (!start || start.vertical || e.touches.length) return;
        const t = Array.from(e.changedTouches).find(t => t.identifier === start.id);
        if (!t) return;
        const dx = t.clientX-start.x, dy = t.clientY-start.y;
        if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy)*1.5) return;
        // Prevent a swipe from becoming a date tap or opening a transaction.
        if (e.cancelable) e.preventDefault();
        calendarArmedDate = null;
        const button = document.getElementById(dx < 0 ? 'btn-next-month' : 'btn-prev-month');
        if (!button.disabled) button.click();
      }, {passive:false});`);

// Rank the visual lists and doughnut segments from highest share to lowest.
// Use raw ratios rather than rounded or visually capped percentages.
patch('      const rowsHtml = activeItems.map(item => {', `      activeItems.sort((a,b) => (spendByCat[b.key] || 0)/b.limit - (spendByCat[a.key] || 0)/a.limit);
      const rowsHtml = activeItems.map(item => {`);
patch('const items = INVEST_TYPES.map(t => ({ key: t.key, color: t.color, amount: Number(invBy[t.key]) || 0 }));',
      'const items = INVEST_TYPES.map(t => ({ key: t.key, color: t.color, amount: Number(invBy[t.key]) || 0 })).sort((a,b)=>Math.max(0,b.amount)-Math.max(0,a.amount));');
// Spending analytics already sorts its shared chart/list items by amount, descending.

// Selecting a day should be still: no scale press or mobile detail-panel bounce.
patch('.mc-press:active, #calendar-grid > div[data-date]:active, #calendar-grid button[data-date]:active {', '.mc-press:active {');
patch("      const mobPanel = document.getElementById('mobile-selected-day-panel');\n      if (mobPanel && !mcReducedMotion()) {\n        mobPanel.classList.remove('mc-panel-up');\n        void mobPanel.offsetWidth;\n        mobPanel.classList.add('mc-panel-up');\n      }", '');

// Use unpadded percentages and center the total budget label in the entire track.
patch("const fmtPct = (p) => (p < 10 ? '0' + p : String(p)) + '%';", "const fmtPct = (p) => String(p) + '%';");
patch('<span class="absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums" style="color:', '<span id="budget-total-percent" class="absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums" style="color:');
patch('</head>', '<style id="pennymap-budget-percent">#budget-total-percent{position:absolute;inset:0;display:grid;place-items:center;text-align:center;line-height:1;margin:0;padding:0;pointer-events:none;white-space:nowrap}</style></head>');

// Keep the full-width summary row but inset the first and last columns consistently.
patch('<table class="w-full text-xs sm:text-[13px] text-left">','<table id="asset-flow-table" class="w-full text-xs sm:text-[13px] text-left">');
patch('</head>', '<style id="pennymap-asset-flow-padding">#asset-flow-table tr > :first-child{padding-left:clamp(8px,1.2vw,14px)}#asset-flow-table tr > :last-child{padding-right:clamp(8px,1.2vw,14px)}</style></head>');

// Preserve the existing type scale; only reduce values that exceed their actual available width.
patch('</head>', `<style id="pennymap-adaptive-amounts">
#kpi-assets .grid-cols-3 > div {min-width:0}
#kpi-assets .tabular-nums, #kpi-flow .tabular-nums, #budget-summary-body .tabular-nums,
#monthly-feed-view .tabular-nums, #mobile-selected-day-panel .tabular-nums,
#drawer-entries-list .tabular-nums, #category-breakdown-list .tabular-nums, #invest-breakdown-list .tabular-nums,
#analytics-total-spend, #analytics-total-invest {overflow-wrap:anywhere;max-width:100%}
#kpi-flow .flex.tabular-nums {flex-wrap:wrap;justify-content:flex-end;max-width:100%}
#kpi-flow .flex.tabular-nums > span {max-width:100%}
#kpi-flow .flex.items-center.justify-between:has(> .flex.tabular-nums) {flex-wrap:wrap}
#budget-summary-body .flex.items-center.justify-between,
#category-breakdown-list .flex.justify-between, #invest-breakdown-list .flex.justify-between {flex-wrap:wrap}
#asset-flow-table td,#asset-flow-table th {overflow-wrap:anywhere}
#asset-flow-table td:not(:first-child),#asset-flow-table th:not(:first-child) {font-variant-numeric:tabular-nums}
</style></head>`);
patch('    function renderAll() {', `    let moneyFitFrame = 0;
    function scheduleMoneyFit() {
      if (moneyFitFrame) return;
      moneyFitFrame = requestAnimationFrame(() => {
        moneyFitFrame = 0;
        for (const id of ['mc-kpi-total','mc-kpi-income','mc-kpi-spend','mc-kpi-invest']) {
          const el = document.getElementById(id);
          if (!el || !el.clientWidth) continue;
          el.style.fontSize = ''; el.style.whiteSpace = '';
          // Measure the actual formatted value, preserving the normal size unless it needs space.
          const normal = parseFloat(getComputedStyle(el).fontSize);
          el.style.whiteSpace = 'nowrap';
          for(let size=normal;el.scrollWidth>el.clientWidth && size>10;){
            size=Math.max(10,size-1);el.style.fontSize=size+'px';
          }
          if(el.scrollWidth>el.clientWidth)el.style.whiteSpace='normal';
        }
        const table = document.getElementById('asset-flow-table');
        if (table && table.clientWidth && table.parentElement.clientWidth) {
          table.style.fontSize='';
          const normal=parseFloat(getComputedStyle(table).fontSize);
          for(let size=normal;table.scrollWidth>table.parentElement.clientWidth+1&&size>10;){
            size=Math.max(10,size-1);table.style.fontSize=size+'px';
          }
        }
      });
    }
    function renderAll() {
      scheduleMoneyFit();`);
patch("      const swipeGrid = document.getElementById('calendar-grid');", `      const moneyObserver = new MutationObserver(scheduleMoneyFit);
      moneyObserver.observe(document.getElementById('kpi-assets'),{childList:true,subtree:true,characterData:true});
      window.addEventListener('resize',scheduleMoneyFit,{passive:true});
      const swipeGrid = document.getElementById('calendar-grid');`);
patch("    function setActiveTab(tab) {\n      calendarArmedDate = null;", "    function setActiveTab(tab) {\n      calendarArmedDate = null; scheduleMoneyFit();");

// New-account initialization only. Keep the legacy fallback and explicit reset logic unchanged.
patch('    function getCurrentYearMonth() {', `    const NEW_USER_INVEST_TYPES = [
      {key:'국내주식',color:'#9E7B98'},
      {key:'해외주식',color:'#694969'},
      {key:'ETF·펀드',color:'#BCA6C4'},
      {key:'채권',color:'#BBA78E'},
      {key:'CMA·MMF',color:'#9B829F'},
      {key:'가상자산',color:'#DFB7A7'},
      {key:'기타 투자',color:'#C7A0AF'}
    ];
    function getNewUserDefaultState() {
      const s = flowApplyPalette(getDefaultState());
      s.investTypes = NEW_USER_INVEST_TYPES.map(t=>({...t}));
      s.settings.investInitByType = Object.fromEntries(s.investTypes.map(t=>[t.key,0]));
      return s;
    }
    function getCurrentYearMonth() {`);
patch('if (!raw) return getDefaultState();','if (!raw) return getNewUserDefaultState();');
// The guest shell used to auto-save an empty legacy default before the login gate.
// Upgrade only an untouched legacy guest snapshot, never an account or a customized guest.


patch('initial:()=>{const s=getDefaultState();','initial:()=>{const s=getNewUserDefaultState();');
patch('return flowApplyPalette(s);}, replace:', 'return s;}, replace:');
// Respect stored colors on guest reload, including custom and old categories.
patch('        return flowApplyPalette(p);', `        const savedInvestColors = p.investTypes.map(t=>t.color);
        flowApplyPalette(p);
        p.investTypes.forEach((t,i)=>{ if(/^#[0-9a-f]{6}$/i.test(savedInvestColors[i] || '')) t.color=savedInvestColors[i]; });
        // Only the exact, untouched pre-upgrade guest defaults are eligible.
        const legacy = flowApplyPalette(getDefaultState());
        legacy.settings.excludeRecurringFromBudget = true;
        const canonical = x => x && typeof x==='object' ? Array.isArray(x) ? x.map(canonical) : Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])) : x;
        const comparable = x => { const {months,...rest}=x; return JSON.stringify(canonical(rest)); };
        if (comparable(p)===comparable(legacy)) {
          const fresh=getNewUserDefaultState();
          p.investTypes=fresh.investTypes;
          p.settings.investInitByType=fresh.settings.investInitByType;
        }
        return p;`);

// A date rollover updates calculated balances, without writing synthetic transactions.
patch("      setActiveTab('home');\n      populateSelectOptions(); renderAll();", `      setActiveTab('home');
      populateSelectOptions(); renderAll();
      let cardRenderedDate=localToday();
      const refreshCardDate=()=>{if(cardRenderedDate===localToday()||document.hidden||document.querySelector('[id$="-modal"]:not(.hidden),#day-drawer:not(.hidden)'))return;cardRenderedDate=localToday();renderAll();};
      window.addEventListener('focus',refreshCardDate);
      document.addEventListener('visibilitychange',refreshCardDate);
      setInterval(refreshCardDate,30000);`);
// Calendar default follows the device's real local day, not a future transaction.
patch('        const latest = [...s.entries].sort((a,b)=>b.date.localeCompare(a.date))[0];\n        mobileSelectedDate = latest ? latest.date : `${currentMonth}-01`;', 
      '        mobileSelectedDate = currentMonth === getCurrentYearMonth() ? localToday() : currentMonth + "-01";');
patch('    function selectedLedgerDate() { return mobileSelectedDate?.startsWith(currentMonth + "-") ? mobileSelectedDate : currentMonth + "-01"; }',
      '    function selectedLedgerDate() { return mobileSelectedDate?.startsWith(currentMonth + "-") ? mobileSelectedDate : currentMonth === getCurrentYearMonth() ? localToday() : currentMonth + "-01"; }');

// Keep the existing form semantics; only its fields scroll, never the submit button.
patch('<form id="entry-form" class="p-5 border-b border-[#E1DCDF] space-y-3 bg-[#FFFFFF] overflow-y-auto max-h-[65vh]">',
      '<form id="entry-form" class="border-b border-[#E1DCDF] bg-[#FFFFFF]"><div id="entry-form-fields" class="p-5 space-y-3">');
patch('        <button type="submit" id="btn-submit-entry"', '        </div><div id="entry-save-area"><button type="submit" id="btn-submit-entry"');
patch('내역 저장</button>\n      </form>', '내역 저장</button></div>\n      </form>');
patch('      selectedDate = ds; populateSelectOptions(); resetEntryForm(); updateInstallmentUI(); renderDrawerEntries();',
      '      selectedDate = ds; populateSelectOptions(); resetEntryForm(); updateInstallmentUI(); renderDrawerEntries(); document.getElementById("entry-form-fields").scrollTop=0;');
patch('</head>', `<style id="pennymap-calendar-entry-fix">
#day-drawer-panel {overflow:hidden;}
#entry-form:not(.hidden){display:flex;flex-direction:column;min-height:0;max-height:65vh;max-height:65dvh;flex:0 1 auto;overflow:hidden;}
#entry-form-fields{flex:1 1 auto;min-height:0;min-width:0;overflow-y:auto;overflow-x:hidden;padding-bottom:8px;}
#entry-save-area{flex:0 0 auto;min-width:0;padding:4px 20px 12px;background:#fff;}
#entry-form-fields > div,#entry-form-fields .grid > div{min-width:0;}
#entry-date{display:block;min-width:0;max-width:100%;box-sizing:border-box;-webkit-appearance:none;appearance:none;}
#entry-date::-webkit-date-and-time-value{text-align:center;max-width:100%;min-width:0;}
#repeat-settings-wrapper{padding:4px 10px;}
#entry-repeat{min-height:32px;padding:3px 8px;max-width:60%;}
#drawer-entries-list{min-height:0;}
@media(max-width:640px){
  #entry-form-fields{padding:12px 15px 6px;}
  #entry-form-fields > :not([hidden]) ~ :not([hidden]){margin-top:8px;margin-bottom:0;}
  #entry-save-area{padding:4px 15px 10px;}
  #repeat-settings-wrapper{padding:4px 10px;}
}
</style></head>`);
await mkdir(out,{recursive:true});
await writeFile(path.join(out,'index.html'),html);
await build({entryPoints:[path.join(here,'cloud-ui.mjs')],bundle:true,minify:true,platform:'browser',format:'iife',outfile:path.join(out,'cloud-ui.bundle.js')});
await copyFile(path.join(here,'sw.js'),path.join(out,'sw.js'));
for(const name of ['pennymap-icon.png','manifest.webmanifest']) await copyFile(path.join(here,name),path.join(out,name));
console.log('Development bundle built; no release/production paths modified.');
