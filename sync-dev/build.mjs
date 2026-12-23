// Only builds a separate development bundle from the public, blank HTML template.
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {build} from 'esbuild';
const here=path.dirname(fileURLToPath(import.meta.url)),out=path.resolve(here,'dist');
const src=process.argv[2]??path.resolve(here,'../blank.html');
let html=await readFile(src,'utf8');
function patch(from,to){if(html.split(from).length!==2)throw Error('unexpected template: '+from.slice(0,80));html=html.replace(from,to);}
patch("const STORAGE_KEY = 'expense_asset_calendar_mauve_blank_flow_v1';","const STORAGE_KEY = 'moneycal-sync-dev-guest-v2';");
patch('function saveState() { try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {} }',
'function saveState() { if(window.__moneycalCloudCapture){window.__moneycalCloudCapture(state);return;} try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) { alert("개발판 로컬 저장 실패. JSON 백업이 필요합니다."); } }');
patch("const g = 'inst_' + Date.now();","const g = 'inst_' + crypto.randomUUID();");
patch("id: 'e_' + Date.now() + '_' + i,","id: 'e_' + crypto.randomUUID(),");
patch("const g=ds.length>1?'rg_'+Date.now():null;","const g=ds.length>1?'rg_'+crypto.randomUUID():null;");
patch("id:'e_'+Date.now()+'_'+i,","id:'e_'+crypto.randomUUID(),");
patch("const id='pm_'+Date.now()+'_'+Math.random().toString(36).slice(2,6);","const id='pm_'+crypto.randomUUID();");
patch('<title>MoneyCal</title>','<title>pennymap</title><link rel="icon" href="./pennymap-icon.png"><link rel="apple-touch-icon" href="./pennymap-icon.png"><meta name="apple-mobile-web-app-title" content="pennymap"><link rel="manifest" href="./manifest.webmanifest">');
patch('</header>','</header>\n<section id="mc-cloud-ui"></section>');
patch("      setActiveTab('home');\n      populateSelectOptions(); renderAll();",
"      setActiveTab('home');\n      populateSelectOptions(); renderAll();\n      window.__moneycalApp = {snapshot:()=>structuredClone(state), initial:()=>{const s=getDefaultState();s.settings.excludeRecurringFromBudget=true;const ym=getCurrentYearMonth();if(!s.months.includes(ym)){s.months.push(ym);s.months.sort();}return flowApplyPalette(s);}, replace:(next)=>{state=structuredClone(next);syncPaymentMethodsFromState();syncCategoriesFromState();syncInvestTypesFromState();if(!state.months.includes(currentMonth))currentMonth=state.months[0];selectedDate=null;mobileSelectedDate=null;closeDrawer();populateSelectOptions();renderAll();}};");
patch('</body>','<script defer src="./cloud-ui.bundle.js"></script>\n</body>');
await mkdir(out,{recursive:true});
await writeFile(path.join(out,'index.html'),html);
await build({entryPoints:[path.join(here,'cloud-ui.mjs')],bundle:true,minify:true,platform:'browser',format:'iife',outfile:path.join(out,'cloud-ui.bundle.js')});
await copyFile(path.join(here,'sw.js'),path.join(out,'sw.js'));
for(const name of ['pennymap-icon.png','manifest.webmanifest']) await copyFile(path.join(here,name),path.join(out,name));
console.log('Development bundle built; no release/production paths modified.');
