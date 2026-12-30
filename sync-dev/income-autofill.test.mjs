import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../blank.html',import.meta.url),'utf8');
const start=html.indexOf('      let lastAutofillAmt = 0;');
const end=html.indexOf("      document.getElementById('entry-date').addEventListener('change',updateInstallmentUI);",start);
assert.ok(start>=0&&end>start);
const code=html.slice(start,end);
test('built income suggestion matches only selected type and applies amount on explicit click',()=>{
 const elements=new Map();
 function el(id){if(!elements.has(id)){const classes=new Set();elements.set(id,{value:'',textContent:'',handlers:{},classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)},addEventListener(type,fn){this.handlers[type]=fn}})}return elements.get(id);}
 const state={entries:[
  {memo:'월급 입금',category:'수입',incomeType:'월급',method:'account2',amount:2500000},
  {memo:'월급 관련 지출',category:'음식',method:'account1',amount:1000},
  {memo:'월급 입금',category:'수입',incomeType:'월급',method:'account1',amount:2600000},
  {memo:'월급 관련 투자',category:'투자',investType:'ETF',method:'account2',amount:30000},
 ]};
 const context=vm.createContext({document:{getElementById:el},state,currentEntryType:'income',CATEGORY_MAP:{수입:{type:'income'},음식:{type:'spending'},투자:{type:'invest'}},SPENDING_CATEGORIES:['음식'],INCOME_TYPES:['월급','용돈','기타'],INVEST_TYPE_KEYS:['ETF'],PAYMENT_METHOD_MAP:{account1:{name:'가상계좌'},account2:{name:'가상계좌2'}},fmtWon:n=>n.toLocaleString('en-US')+'원',formatAmountInputValue:n=>n.toLocaleString('en-US'),updateInstallmentUI:()=>{}});
 vm.runInContext(code,context);
 const initial=JSON.stringify(state);
 const memo=el('entry-memo'),hint=el('memo-autofill-hint'),label=el('memo-autofill-text'),amt=el('entry-amount'),apply=el('btn-apply-autofill-amt');
 memo.value='월급';memo.handlers.input();
 assert.equal(hint.classList.contains('hidden'),false);assert.equal(label.textContent,'최근: 월급 · 가상계좌 · 2,600,000원');
 assert.equal(el('entry-income-type').value,'월급');assert.equal(el('entry-method').value,'account1');assert.equal(amt.value,'');
 apply.handlers.click();assert.equal(amt.value,'2,600,000');
 context.currentEntryType='spending';memo.handlers.input();assert.match(label.textContent,/1,000원/);
 context.currentEntryType='invest';memo.handlers.input();assert.match(label.textContent,/30,000원/);
 context.currentEntryType='income';memo.value='없는 내용';memo.handlers.input();assert.equal(hint.classList.contains('hidden'),true);apply.handlers.click();assert.equal(amt.value,'2,600,000');
 memo.value='월급';el('entry-id').value='existing-entry';memo.handlers.input();assert.equal(hint.classList.contains('hidden'),true);
 assert.equal(JSON.stringify(state),initial);
});
