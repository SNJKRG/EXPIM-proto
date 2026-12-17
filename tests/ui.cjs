// Optional DOM integration check. Requires jsdom 26 (no network at runtime).
const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict');
const url=process.env.DEMO_URL||'https://expim.test/';
const scope=new URL(url).pathname.replace(/index[.]html$/,'');
const storageKey='expim.local.v1'+(scope==='/'?'':scope);
const html=require('node:fs').readFileSync(__dirname+'/../'+(process.env.DEMO_URL?'dist/index.html':'EXPIM.html'),'utf8');
const errors=[];
function boot(stored){
  const dom=new JSDOM(html,{url,runScripts:'dangerously',beforeParse(w){
    w.addEventListener('error',e=>errors.push(e.message));
    w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
    w.HTMLDialogElement.prototype.close=function(){this.open=false};
    if(stored)w.localStorage.setItem(storageKey,stored);
  }});
  const d=dom.window.document;
  const get=q=>{const el=d.querySelector(q);assert.ok(el,q);return el};
  const click=act=>get('button[data-act="'+act+'"]').click();
  const input=(q,v)=>{const f=get(q);f.value=v;f.dispatchEvent(new dom.window.Event('input',{bubbles:true}))};
  const check=(q,t)=>assert.ok(get(q).textContent.replace(/\s/g,'').includes(t),get(q).textContent);
  return {dom,get,click,input,check};
}
const {dom,get,click,input,check}=boot();
check('.big','1610₽');check('.goal','115₽');check('.stock','2800₽');
click('groupBy:market');check('tbody','Wildberries');click('metric:profit');click('op:4');check('dialog','1800₽');click('op:1');check('dialog','Кудаушлиединицы');click('back');check('#dialog-title','Продажа');click('close');
click('goal');input('#target',30);check('#estimate','460₽');get('#goalForm .primary').click();check('.goal','30%');
click('period');input('#from','2026-12-06');input('#to','2026-12-06');get('#periodForm .primary').click();
check('.big','200₽');check('.stock','4000₽');click('all');
click('add');input('[name=date]','2026-12-02');input('[name=price]','700');
check('#preview','1910₽');get('#save').click();check('.big','1910₽');check('.stock','3800₽');
click('page:3');click('version:0');check('.big','1610₽');assert.ok(get('[data-act=add]').disabled);click('version:1');
click('page:1');click('kind:in');click('op:7');click('edit:7');input('[name=price]','800');get('#save').click();
click('page:0');check('.big','1810₽');
click('add');input('[name=kind]','out');input('[name=qty]',55);input('[name=price]','1500,50');
assert.ok(get('#save').disabled);check('#error','нехватает');input('[name=qty]',1);input('[name=commission]','100,50');get('#save').click();check('.big','2210₽');
const fresh=boot(dom.window.localStorage.getItem(storageKey));fresh.check('.big','2210₽');
click('page:2');check('#content','На конец'.replace(' ',''));
click('reset');click('confirm');check('.big','1610₽');
assert.deepEqual(errors,[]);fresh.dom.window.close();dom.window.close();
console.log('DOM scenarios passed');

// Проверка цены партии: примерка, отмена без записи, подтверждение и прошлая версия.
const trial=boot();
const version=()=>trial.get('#status').textContent;
trial.click('metric:profit');trial.check('dialog','Партиивэтомрасчёте');
trial.click('check:2');trial.check('#dialog-title','Проверитьценупартии');
assert.ok(trial.get('#save').disabled,'без изменений запись недоступна');
trial.check('#preview','Измененийпоканет');
trial.click('try');assert.equal(trial.get('[name=price]').value,'1100');
trial.check('.chain','закупка+300₽');trial.check('.chain','2шт.ужепродано');trial.check('.chain','прибыль−200₽');
trial.check('.chain','1шт.наскладе');trial.check('.chain','запас+100₽');
trial.check('#preview','Безизменений:№6');trial.check('#preview','1610₽→1410₽');
const before=version();trial.click('cancel');
trial.check('#dialog-title','Прибыль');assert.equal(version(),before);
assert.equal(trial.dom.window.localStorage.getItem(storageKey),null,'отмена ничего не пишет');
trial.click('check:2');trial.click('try');trial.get('#save').click();
trial.check('.big','1410₽');trial.check('#toast','1610₽→1410₽');trial.check('#status','v1');
trial.click('page:3');trial.click('version:0');trial.check('.big','1610₽');trial.check('#notice','толькочтение');
trial.click('version:1');trial.click('reset');trial.click('confirm');

// Сигнал убытка с переходом к продаже и смена знака.
trial.click('page:1');trial.click('op:4');trial.click('edit:4');trial.input('[name=price]','900');trial.get('#save').click();
trial.click('page:0');trial.check('.insight.alert','Однапродажавубытке·−550₽');trial.check('.big','410₽');
trial.get('.insight.alert [data-act="op:4"]').click();trial.check('#dialog-title','Продажа№4');trial.click('close');
trial.click('page:1');trial.click('op:4');trial.click('edit:4');trial.input('[name=price]','500');trial.get('#save').click();
trial.click('page:0');trial.check('.big','−390₽');trial.check('.pill','−7,96%');
let exported;
trial.dom.window.Blob=class{constructor(parts){exported=parts.join('')}};
trial.dom.window.URL.createObjectURL=()=>'blob:test';trial.dom.window.URL.revokeObjectURL=()=>{};
trial.dom.window.HTMLAnchorElement.prototype.click=()=>{};
trial.click('export');
const snap=JSON.parse(exported), loss=snap.insights.items.find(i=>i.type==='loss');
assert.deepEqual([loss.effect.amount,loss.sources],[135000,[4]]);
assert.equal(snap.report.total.profit,-39000);
trial.dom.window.close();
assert.deepEqual(errors,[]);
console.log('Price check, cancel, version, loss signal and insights JSON passed');

// Отдельный проход по сценарию из инструкции для проверяющего.
const demo=boot();
demo.click('metric:profit');demo.click('op:4');demo.click('op:2');demo.click('edit:2');
demo.input('[name=price]','1100');
demo.check('#preview','1410₽');demo.check('#preview','2900₽');
demo.check('#preview','№4');demo.check('#preview','№5');
demo.get('#save').click();demo.check('.big','1410₽');
demo.click('page:3');demo.click('version:0');demo.check('.big','1610₽');
demo.click('version:1');demo.check('.big','1410₽');
demo.click('period');demo.input('#from','2026-12-06');demo.input('#to','2026-12-06');
demo.get('#periodForm .primary').click();demo.check('.big','100₽');
demo.check('.stock','4100₽');
let exportBlob,exportName;
const win=demo.dom.window;
win.Blob=class {constructor(parts){this.content=parts.join('')}};
win.URL.revokeObjectURL=()=>{};
win.URL.createObjectURL=b=>{exportBlob=b;return 'blob:test'};
win.HTMLAnchorElement.prototype.click=function(){exportName=this.download};
demo.click('export');assert.equal(exportName,'expim-v1.json');
{
  const snap=JSON.parse(exportBlob.content);
  const result=require('../report.cjs')(snap.operations,snap.from,snap.to);
  assert.equal(result.rows.length,1);assert.equal(result.rows[0].profit,10000);
  assert.equal(result.stock,snap.report.stock);
  demo.click('all');demo.click('reset');demo.click('confirm');
  demo.click('period');demo.input('#from','2026-12-04');demo.input('#to','2026-12-03');
  demo.get('#periodForm .primary').click();demo.check('#error','границы');
  demo.input('#from','2026-12-01');demo.get('#periodForm .primary').click();
  demo.check('#content','нетпродаж');demo.check('.stock','3800₽');
  demo.click('all');demo.click('metric:profit');demo.click('op:4');demo.click('edit:4');
  demo.input('[name=price]','1375');demo.get('#save').click();
  demo.check('.insight','одинакова');
  demo.dom.window.close();
  console.log('Correction, history, empty period, margin parity and JSON → SQLite passed');
};
assert.deepEqual(errors,[]);

// Сценарии 17–18: изменение в другой вкладке и повреждённое сохранение.
{
  const tab=boot();
  tab.dom.window.dispatchEvent(new tab.dom.window.StorageEvent('storage',{key:storageKey,newValue:'[]'}));
  tab.check('#notice','другойвкладке');
  tab.dom.window.localStorage.setItem(storageKey,JSON.stringify([{time:Date.now(),row:{id:7,kind:'in',date:'2026-12-02',sku:'A',qty:1,price:70000}}]));
  tab.click('add');tab.input('[name=price]','500');tab.get('#save').click();
  tab.check('#error','другойвкладке');
  tab.dom.window.close();
  const broken=boot('{not json');
  broken.check('#notice','повреждено');broken.check('.big','1610₽');
  assert.equal(broken.dom.window.localStorage.getItem(storageKey),'{not json','повреждённые данные не затёрты');
  broken.click('page:1');broken.click('op:4');broken.click('edit:4');broken.input('[name=price]','1375');broken.get('#save').click();
  broken.check('#status','впамяти');
  assert.equal(broken.dom.window.localStorage.getItem(storageKey),'{not json','без подтверждения сброса старое не перезаписано');
  broken.dom.window.close();
  assert.deepEqual(errors,[]);
  console.log('Other-tab conflict and corrupted storage passed');
}
