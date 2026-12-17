'use strict';
const {seed,report,totals,change,products,channels,bounds,budget,fees}=Ledger;
const $=id=>document.getElementById(id);
const fmt=new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2});
const MINUS='−', NBSP=' ', TRIAL_STEP=10000, LONG_SUM=11, ENTER_MS=1000;
const sign=v=>v<0?MINUS:'';
const money=v=>sign(v)+fmt.format(Math.abs(v)/100)+NBSP+'₽';
const delta=v=>(v>0?'+':'')+money(v);
const pct=v=>v==null?'—':sign(v)+fmt.format(Math.abs(v))+'%';
const dt=d=>d.split('-').reverse().join('.');
const tone=v=>v<0?'neg':v>0?'pos':'';
const label={revenue:'Выручка',cost:'Себестоимость',expense:'Расходы',profit:'Прибыль',commission:'Комиссия',shipping:'Логистика',ads:'Реклама'};
const tabs=['Сводка','Операции','Остатки','История'];
const names=['Финансовый результат','Журнал операций','Остатки товаров','История изменений'];
const short={A:'А',B:'Б',WB:'W',Ozon:'O'};
const scope=location.protocol==='file:'?'':location.pathname.replace(/index[.]html$/,'');
const storageKey='expim.local.v1'+(scope==='/'?'':scope), dialog=$('dialog');
const SHEETS=new Set(['metric','compare','market','group','op','edit','check','add','goal','period','reset','costs']);
let log=[], data=seed(), version=0, page=0, group='sku', kind='all', goal=25, focusSku=null;
let from,to,R,A,memory=false,warning='',timer,baseline=null,shown='',trail=[],returnTo=null,returnEl=null,settle;
function replay(history){
  const map=new Map(seed().map(r=>[r.id,r]));
  for(const item of history) {
    Ledger.validate(item.row);
    if(!Number.isSafeInteger(item.time)||!Number.isFinite(new Date(item.time).valueOf()))throw Error();
    map.set(item.row.id,item.row);
  }
  const result=[...map.values()];report(result);return result;
}
try{
  baseline=localStorage.getItem(storageKey);
  const history=JSON.parse(baseline||'[]');
  if(!Array.isArray(history))throw Error();
  data=replay(history);log=history;version=log.length;
}catch{memory=true;warning='Хранилище недоступно или повреждено. Изменения останутся только в этой вкладке, сохранённые ранее данные не тронуты.'}
[from,to]=bounds(data);
const historical=()=>version!==log.length;
function persist(next){
  if(!memory)try{
    if(localStorage.getItem(storageKey)!==baseline)throw Error('conflict');
    const raw=JSON.stringify(next);
    localStorage.setItem(storageKey,raw);baseline=raw;
  }catch(e){
    if(e.message==='conflict')throw Error('Данные изменены в другой вкладке. Обновите страницу, чтобы не перезаписать чужую версию.');
    memory=true;warning='Сохранить в браузере не удалось. Скачайте JSON до закрытия вкладки.';
  }
  log=next;version=next.length;
}
function toast(s){clearTimeout(timer);$('toast').textContent=s;timer=setTimeout(()=>$('toast').textContent='',5200)}
function btn(act,text,cls='link',extra=''){return `<button class="${cls}" data-act="${act}" ${extra}>${text}</button>`}
function context(){return `${dt(from)} — ${dt(to)} · <span class="data-id">v${version}</span>${historical()?' · только чтение':''}`}
/** Показывает уровень детализации в боковой панели. Путь назад хранится в trail. */
function modal(title,body){
  const level=trail.at(-1), back=trail.length>1?trail.at(-2):null;
  if(level)level.title=title;
  dialog.innerHTML=`<div class="sheetHead">${back?btn('back','<span aria-hidden="true">←</span> '+back.title,'back'):''}
  <div class="row"><h2 id="dialog-title">${title}</h2>${btn('close','<span aria-hidden="true">×</span>','close','aria-label="Закрыть"')}</div>
  <p class="context">${context()}</p></div><div class="dialogBody">${body}</div>`;
  if(!dialog.open)dialog.showModal();
  dialog.scrollTop=0;
  dialog.querySelector(back?'.back':'.close').focus();
}
function closeSheet(){if(dialog.open)dialog.close();trail=[]}
dialog.addEventListener('close',()=>{
  trail=[];
  const target=returnEl?.isConnected?returnEl:returnTo&&[...document.querySelectorAll('[data-act="'+returnTo+'"]')].find(el=>!dialog.contains(el));
  returnTo=returnEl=null;
  if(target)target.focus();
});
function segments(options,active,action,name){
  return `<div class="tabs" role="group" aria-label="${name}">`+Object.entries(options).map(([k,v])=>btn(action+':'+k,v,active===k?'selected':'','aria-pressed="'+(active===k)+'"')).join('')+'</div>';
}
function fieldLine(name,value,cls=''){return `<div class="line ${cls}"><span>${name}</span><b>${value}</b></div>`}
function compact(v){
  const a=Math.abs(v);
  if(a>=1e8)return sign(v)+fmt.format(a/1e8)+NBSP+'млн'+NBSP+'₽';
  if(a>=1e6)return sign(v)+fmt.format(a/1e5)+NBSP+'тыс.'+NBSP+'₽';
  return money(v);
}
function flow(t){
  if(!t.revenue)return '<div class="empty">За этот период нет продаж. Маржа не определена, остатки рассчитаны на конец периода.</div>';
  const levels=[0,t.revenue,t.revenue-t.cost,t.profit,0];
  const lo=Math.min(0,t.profit), hi=t.revenue;
  const y=v=>67*(hi-v)/(hi-lo)+17;
  const steps=['revenue','cost','expense','profit'];
  const chart=`<div class="flow" role="group" aria-label="Каскад прибыли"><i class="axis" style="top:${y(0)}%"></i>`+
    steps.map((k,i)=>{
      const top=y(Math.max(levels[i],levels[i+1])), height=Math.abs(y(levels[i])-y(levels[i+1]));
      const amount=(i===1||i===2)?-t[k]:t[k];
      const origin=i===0||(i===3&&amount>=0)?'bottom':'top';
      return btn('metric:'+k,`<span class="number" style="top:calc(${top}% - 24px)">${compact(amount)}</span>
        <span class="rect col${i} ${amount<0?'negative':''}" style="top:${top}%;height:${height}%;transform-origin:${origin}"></span>
        ${i<3?' <i class="dashed" style="top:'+y(levels[i+1])+'%"></i>':''}
        <span class="caption">${k==='cost'?'Себест. FIFO':label[k]}</span>`,'column','style="--i:'+i+'" aria-label="'+label[k]+' '+money(amount)+'"');
    }).join('')+'</div>';
  const formula='<div class="formula">'+steps.map((k,i)=>btn('metric:'+k,
    `<span>${['','− ','− ','= '][i]}${k==='cost'?'Себестоимость FIFO':label[k]}</span><b class="${i===3?tone(t.profit):''}">${money(t[k])}</b>`,'line'+(i===3?' end':''))).join('')+'</div>';
  return chart+formula;
}
function scenario(n){
  const t=R.total, {limit,gap}=budget(t,n);
  if(!t.revenue)return 'Для расчёта нужны продажи.';
  if(limit<0)return 'Даже при нулевых расходах до цели не хватает '+money(-limit)+'.';
  return gap>0?'Сократить расходы на '+money(gap):'Запас по расходам '+money(-gap);
}
function goalDialog(){
  modal('Целевая маржа',`<form id="goalForm"><label>Доля прибыли в выручке, %<input id="target" type="number" min="0" max="100" step="1" required value="${goal}"></label><div id="estimate" aria-live="polite"></div><p class="muted end">Сценарий сохраняет выручку, объём и себестоимость. Журнал операций не меняется. Как сокращение рекламы скажется на продажах, здесь не моделируется.</p><div class="action"><button class="primary">Показать цель на сводке</button></div></form>`);
  const calc=()=>{
    if(!$('target').checkValidity()){$('estimate').textContent='Укажите целое число от 0 до 100.';return}
    const n=+$('target').value,{limit}=budget(R.total,n);
    $('estimate').innerHTML='<div class="ledger">'+fieldLine('Выручка',money(R.total.revenue))+fieldLine('− Себестоимость FIFO',money(R.total.cost))+fieldLine('Текущие расходы',money(R.total.expense))+(limit>=0?fieldLine('Предел расходов при '+n+'%',money(limit),'end'):'')+'</div>'+`<div class="note"><b>${scenario(n)}</b><p class="muted">Предел = выручка × (100 − цель) / 100 − себестоимость, с округлением вниз до копейки.</p></div>`;
  };
  calc();$('target').oninput=calc;
  $('goalForm').onsubmit=e=>{e.preventDefault();if(!$('target').checkValidity())return;goal=Number($('target').value);closeSheet();render()};
}
const partName={price:'цена продажи',fifo:'себестоимость партий',expense:'расходы площадки'};
/** Текст вывода. Числа приходят из модуля Insights, здесь только слова и форматирование. */
function insightCard(item){
  const d=item.data;
  if(item.type==='loss')return `<div class="insight alert"><h3>${d.count===1?'Одна продажа':'Продаж: '+d.count} в убытке · ${money(-item.effect.amount)}</h3>
    <p>Выручка не покрыла себестоимость и расходы. Откройте продажу, чтобы увидеть партии и статьи.</p>
    <div class="chips">${item.sources.map(id=>btn('op:'+id,'Продажа №'+id+' →')).join('')}</div></div>`;
  if(item.type==='stockout')return `<div class="insight"><h3>${products[d.sku]} закончился к ${dt(item.scope.on)}</h3>
    <p>Все поступившие единицы списаны в продажи. Следующая продажа потребует нового поступления. Дату поставки система не прогнозирует.</p>${btn('page:2','Остатки →')}</div>`;
  if(item.type==='sku'){
    const [a,b]=d.sides, name=products[item.scope.sku];
    const choose=A.items.filter(i=>i.type==='sku').length>1?segments(Object.fromEntries(A.items.filter(i=>i.type==='sku').map(i=>[i.scope.sku,products[i.scope.sku]])),item.scope.sku,'focus','Товар для сравнения'):'';
    const head=d.winner?`На ${channels[d.winner]} остаётся на ${money(item.effect.amount)} больше с каждой единицы ${short[item.scope.sku]}`:`${name}: прибыль на единицу одинакова · ${money(a.profit)}`;
    const reasons=Object.entries(d.parts).filter(([,v])=>Math.abs(v)>=0.5).sort((x,y)=>Math.abs(y[1])-Math.abs(x[1]));
    const why=d.winner?reasons.filter(([,v])=>Math.sign(v)===Math.sign(d.gap)).map(([k,v],i)=>i?'ещё '+money(Math.abs(v))+' — '+partName[k]:money(Math.abs(v))+' объясняет '+partName[k]).join(', '):'';
    return `<div class="insight">${choose}<h3>${head}</h3>
    ${why?'<p>Из них '+why+'.</p>':''}
    <div class="calc" aria-label="Разница ${channels[a.market]} минус ${channels[b.market]} за штуку">${Object.entries(d.parts).map(([k,v])=>`<span><small>${k==='price'?'Цена':k==='fifo'?'FIFO':'Расходы'}</small><b>${delta(v)}</b></span>`).join('<i>+</i>')}<i>=</i><span><small>${a.market} − ${b.market}</small><b class="${tone(d.gap)}">${delta(d.gap)}</b></span></div>
    <p class="muted">${a.qty} шт. на ${channels[a.market]} в ${a.sales} ${a.sales===1?'продаже':'продажах'}, ${b.qty} шт. на ${channels[b.market]} в ${b.sales} ${b.sales===1?'продаже':'продажах'}. Это наблюдение, а не правило выбора площадки.</p>
    ${btn('compare:'+item.scope.sku,'Сравнить продажи →')}</div>`;
  }
  if(item.type==='expense'){
    const by=m=>channels[m];
    const head=d.byAmount&&d.byAmount===d.byShare?`${by(d.byAmount)}: самые высокие расходы и в рублях, и в доле выручки`:
      `Больше расходов в рублях у ${d.byAmount?by(d.byAmount):'площадок поровну'}, в доле выручки — у ${d.byShare?by(d.byShare):'обеих одинаково'}`;
    return `<div class="insight"><h3>${head}</h3>
    <p>${d.sides.map(s=>`${channels[s.market]} <b>${money(s.expense)}</b> · ${pct(s.share==null?null:100*s.share)} выручки`).join('<br>')}</p>
    <p class="muted">Рубли растут с объёмом продаж. Доля показывает, сколько уходит с каждого рубля выручки.</p>${btn('costs','Статьи по площадкам →')}</div>`;
  }
  return '';
}
function table(head,body,foot=''){
  return `<div class="tableBox" tabindex="0"><table><thead><tr>${head.map(h=>'<th scope="col">'+h+'</th>').join('')}</tr></thead><tbody>${body}</tbody>${foot?'<tfoot>'+foot+'</tfoot>':''}</table></div>`;
}
function breakdown(){
  const dict=group==='sku'?products:channels;
  const line=(name,t,action='')=>`<tr ${action?'data-act="'+action+'"':''}><td>${name}</td><td>${t.qty}</td><td>${money(t.revenue)}</td><td>${money(t.cost)}</td><td>${money(t.expense)}</td><td class="${tone(t.profit)}"><b>${money(t.profit)}</b></td><td>${pct(t.margin)}</td></tr>`;
  const body=Object.keys(dict).map(k=>{
    const t=totals(R.rows.filter(r=>r[group]===k));
    const act='group:'+k;
    return !t.qty?'':line(btn(act,`<span class="tag ${k}">${short[k]}</span>${dict[k]} ›`,''),t,act);
  }).join('');
  const notes=Insights.highlight(A,2,focusSku).map(insightCard).join('');
  return `<section class="card breakdown"><div class="row flex"><h2>Рентабельность</h2>${segments({sku:'По товарам',market:'По площадкам'},group,'groupBy','Разрез')}</div>`+
    (body?table([group==='sku'?'Товар':'Площадка','Шт.','Выручка','FIFO','Расходы','Прибыль','Маржа'],body,line('Итого',R.total))+'<p class="mobileNote muted">Выручка, FIFO и расходы — по нажатию на строку.</p>'+(notes?'<div class="insights">'+notes+'</div>':''):'<p class="empty">Нет продаж за период</p>')+'</section>';
}
function expenses(){
  const t=R.total, colors=['#206957','#79bca4','#e6ad62'];
  const cost=A.items.find(i=>i.type==='expense');
  const marks=m=>cost?(cost.data.byAmount===m?'<span class="flag">макс. ₽</span>':'')+(cost.data.byShare===m?'<span class="flag">макс. доля</span>':''):'';
  const byMarket=Object.keys(channels).map(k=>({k,...totals(R.rows.filter(s=>s.market===k))})).filter(r=>r.qty).sort((a,b)=>b.expense-a.expense);
  return `<section class="card"><div class="row"><h2>Расходы</h2>${btn('metric:expense',money(t.expense)+' ↗')}</div>
  ${t.expense?'<div class="strip" aria-hidden="true">'+fees.map((k,i)=>'<i style="flex:'+t[k]+';background:'+colors[i]+'"></i>').join('')+'</div>':''}
  ${fees.map((k,i)=>btn('metric:'+k,`<span><i class="dot" style="background:${colors[i]}"></i>${label[k]}</span><span><b>${money(t[k])}</b> <span class="muted">${pct(t.expense?100*t[k]/t.expense:null)}</span></span>`,'line')).join('')}
  ${byMarket.length?'<p class="muted end">По площадкам · сумма и доля выручки</p>':''}
  ${byMarket.map(r=>btn('market:'+r.k,`<span>${channels[r.k]} ${marks(r.k)}</span><span><b>${money(r.expense)}</b> <span class="muted">${pct(100*r.expense/r.revenue)}</span></span>`,'line')).join('')}</section>`;
}
function summary(){
  const t=R.total;
  return `<div class="hero">
  <section class="heroMain"><div><div class="row"><h2>Прибыль за период</h2>${btn('metric:profit','Расчёт ↗')}</div>
  ${btn('metric:profit',money(t.profit),'big'+(t.profit<0?' loss':'')+(money(t.profit).length>LONG_SUM?' long':''))}
  <div class="chips"><span class="pill ${t.profit<0?'loss':''}">${pct(t.margin)}</span> маржа <span aria-hidden="true">·</span> ${t.qty} шт. продано</div></div>
  <div class="goal"><div class="row">${btn('goal','Цель по марже · '+goal+'% ↗','link',t.qty?'':'disabled')}</div>${scenario(goal)}</div></section>
  <section class="card chart"><div class="row flex"><h2>Из чего сложилась прибыль</h2>${btn('metric:profit','Все продажи →')}</div>${flow(t)}</section></div>
  <div class="below">${breakdown()}<div class="stack">
  ${btn('page:2',`<span class="row"><b>Деньги в остатках</b><span class="link">На склад →</span></span><span class="row fold"><strong>${money(R.stock)}</strong><span class="muted">${R.left} шт. на ${dt(to)}</span></span>`,'stock card')}
  ${expenses()}</div></div>`;
}
function operations(){
  const rows=R.events.filter(r=>kind==='all'||r.kind===kind).reverse();
  return `<section class="card"><div class="row flex"><h2>Операций за период · ${rows.length}</h2>${segments({all:'Все',in:'Поступления',out:'Продажи'},kind,'kind','Тип операции')}</div>`+
  (rows.length?'<p class="mobileNote muted">Таблица прокручивается вбок →</p>'+table(['Операция','Дата','Товар','Канал','Шт.','Цена / шт.','Сумма','Расходы','Прибыль'],rows.map(r=>{
    const out=r.kind==='out';
    return `<tr data-act="op:${r.id}"><td>${btn('op:'+r.id,(out?'Продажа':'Поступление')+' <span class="data-id">№'+r.id+'</span> ›','')}</td><td>${dt(r.date)}</td><td>${products[r.sku]}</td><td>${r.market||'—'}</td><td>${r.qty}</td><td>${money(r.price)}</td><td>${money(r.price*r.qty)}</td><td>${out?money(r.expense):'—'}</td><td class="${tone(r.profit)}">${out?money(r.profit):'—'}</td></tr>`;
  }).join('')):'<p class="empty">По выбранным условиям операций нет</p>')+'</section>';
}
function stock(){
  return `<div class="stack"><section class="card"><div class="row flex"><h2>${money(R.stock)} в запасах · ${R.left} шт.</h2><span class="muted">На конец ${dt(to)} · с начала учёта</span></div>
  ${table(['Товар','Поступило','Продано','Осталось','Стоимость'],Object.entries(products).map(([sku,n])=>{
    const lots=R.lots.filter(l=>l.sku===sku);
    const sum=k=>lots.reduce((v,l)=>v+l[k],0);
    return `<tr><td>${n}</td><td>${sum('qty')}</td><td>${sum('qty')-sum('left')}</td><td>${sum('left')}</td><td><b>${money(sum('balance'))}</b></td></tr>`;
  }).join(''))}
  <div class="note">Закупки ${money(R.bought)} = списано по FIFO ${money(R.spent)} + остатки ${money(R.stock)}</div></section>
  <section class="card"><h2>Партии FIFO</h2>${R.lots.length?table(['Поступление','Товар','Цена / шт.','Осталось','Стоимость'],R.lots.map(l=>`<tr data-act="op:${l.id}"><td>${btn('op:'+l.id,'№'+l.id+' · '+dt(l.date)+' ›','')}</td><td>${products[l.sku]}</td><td>${money(l.price)}</td><td>${l.left} из ${l.qty}</td><td>${money(l.balance)}</td></tr>`).join('')):'<p class="empty">К этой дате поступлений нет</p>'}</section></div>`;
}
function historyView(){
  const versions=[{time:0},...log].map((entry,i)=>{
    const rows=replay(log.slice(0,i)), now=report(rows),r=entry.row;
    return `<tr><td>${btn('version:'+i,version===i?'● <span class="data-id">v'+i+'</span> открыта':'<span class="data-id">v'+i+'</span> открыть →')}</td><td>${i?new Date(entry.time).toLocaleString('ru-RU'):'Исходное ТЗ'}</td><td>${i?(r.kind==='in'?'Поступление':'Продажа')+' №'+r.id+' · '+dt(r.date):'6 операций'}</td><td>${money(now.total.profit)}</td><td>${money(now.stock)}</td></tr>`;
  });
  return `<section class="card"><h2>Опубликованные версии</h2><p class="muted">Итоги за всю историю. Старая версия открывается только для чтения и не перезаписывает текущую.</p>${table(['Срез','Записано','Операция','Прибыль','Остатки'],versions.reverse().join(''))}</section>`;
}
function render(){
  R=report(data,from,to);
  A=Insights.analyze(R,{goal,version});
  $('nav').innerHTML=tabs.map((n,i)=>btn('page:'+i,n,'',page===i?'aria-current="page"':'')).join('');
  $('title').textContent=names[page];
  const full=bounds(data);
  $('tools').innerHTML=page===3?'':(from!==full[0]||to!==full[1]?btn('all','Весь период'):'')+
    btn('period','<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true"><rect x="1" y="3" width="14" height="12" rx="2"/><path d="M1 7h14M5 1v4m6-4v4"/></svg>'+
    (page===2?'На '+dt(to):dt(from)+' — '+dt(to))+' <span aria-hidden="true">⌄</span>','period','aria-label="Период отчёта"');
  $('notice').textContent=warning;
  if(historical())$('notice').insertAdjacentHTML('beforeend',(warning?' ':'')+'Просмотр версии <span class="data-id">v'+version+'</span>, только чтение. '+btn('version:'+log.length,'К текущим данным →'));
  document.querySelector('[data-act=add]').disabled=historical();
  const view=[page,version,from,to].join('|'), entering=view!==shown;
  shown=view;
  clearTimeout(settle);
  $('content').classList.toggle('enter',entering);
  if(entering)settle=setTimeout(()=>$('content').classList.remove('enter'),ENTER_MS);
  $('content').innerHTML=[summary,operations,stock,historyView][page]();
  $('status').textContent='Демо · '+(memory?'в памяти':'локально')+' · v'+version+' · ₽ без налогов и накладных расходов';
}
function detail(title,rows,k='profit'){
  const t=totals(rows);
  const lots=[...new Map(rows.flatMap(r=>r.parts).map(p=>[p.id,p])).values()];
  modal(title,`<div class="ledger">
  ${fieldLine('Выручка',money(t.revenue))}${fieldLine('− Себестоимость FIFO',money(t.cost))}
  ${fees.map(f=>fieldLine('− '+label[f],money(t[f]))).join('')}
  ${fieldLine('= Прибыль · маржа '+pct(t.margin),'<span class="'+tone(t.profit)+'">'+money(t.profit)+'</span>','end')}</div>
  <h3 class="end">${label[k]} по продажам</h3>
  ${rows.map(r=>btn('op:'+r.id,`<span>№${r.id} · ${r.market} · ${products[r.sku]} · ${dt(r.date)}</span><b class="${k==='profit'?tone(r.profit):''}">${money(r[k])} ›</b>`,'line')).join('')||'<p class="empty">Нет продаж</p>'}
  ${lots.length&&!historical()?'<h3 class="end">Партии в этом расчёте</h3><p class="muted">Что будет, если цена закупки была другой? Проверка ничего не записывает до подтверждения.</p>'+lots.map(l=>btn('check:'+l.id,`<span>Партия №${l.id} · ${dt(l.date)} · ${money(l.price)} за шт.</span><b>Проверить цену ›</b>`,'line')).join(''):''}`);
}
function skuDetail(sku){
  const item=A.items.find(i=>i.type==='sku'&&i.scope.sku===sku);
  const rows=R.rows.filter(r=>r.sku===sku);
  if(!item)return detail(products[sku],rows);
  const [a,b]=item.data.sides, d=item.data;
  const row=(name,k,diff)=>`<tr><td>${name}</td><td>${money(a[k])}</td><td>${money(b[k])}</td><td class="${diff==null?'':tone(diff)}">${diff==null?'':delta(diff)}</td></tr>`;
  modal(products[sku]+' · Ozon и WB',`<p class="muted">Средние значения на одну проданную единицу.</p>
  ${table(['На 1 шт.',channels[a.market],channels[b.market],'Вклад в разницу'],
    row('Цена продажи','price',d.parts.price)+row('− Себестоимость FIFO','cost',d.parts.fifo)+row('− Расходы','expense',d.parts.expense),
    `<tr><td>= Прибыль</td><td>${money(a.profit)}</td><td>${money(b.profit)}</td><td class="${tone(d.gap)}">${delta(d.gap)}</td></tr>`)}
  <p class="note">${item.formula.replace('Δприбыль/шт','Разница прибыли')}. Выборка: ${a.qty} и ${b.qty} шт. ${d.winner?'':'Победителя нет — прибыль на единицу равна.'}</p>
  <h3 class="end">Продажи</h3>
  ${rows.map(r=>btn('op:'+r.id,`<span>№${r.id} · ${r.market} · ${r.qty} шт. · ${dt(r.date)}</span><b class="${tone(r.profit)}">${money(r.profit)} ›</b>`,'line')).join('')}`);
}
function costsDetail(){
  const item=A.items.find(i=>i.type==='expense');
  if(!item)return detail('Расходы',R.rows,'expense');
  const sides=item.data.sides;
  modal('Расходы по площадкам',table(['Статья',...sides.map(s=>channels[s.market])],
    fees.map(f=>`<tr><td>${label[f]}</td>${sides.map(s=>'<td>'+money(s.items[f])+'</td>').join('')}</tr>`).join('')+
    `<tr><td>Выручка</td>${sides.map(s=>'<td>'+money(s.revenue)+'</td>').join('')}</tr>`,
    `<tr><td>Расходы · доля</td>${sides.map(s=>'<td>'+money(s.expense)+'<br><span class="muted">'+pct(s.share==null?null:100*s.share)+'</span></td>').join('')}</tr>`)+
    `<p class="note">${item.formula}. Наибольшая сумма и наибольшая доля — разные вопросы, и ответ на них может различаться.</p>`+
    '<h3 class="end">Продажи</h3>'+R.rows.map(r=>btn('op:'+r.id,`<span>№${r.id} · ${r.market} · ${products[r.sku]}</span><b>${money(r.expense)} ›</b>`,'line')).join(''));
}
function operation(id){
  const r=[...R.sales,...R.lots].find(r=>r.id===id);
  if(!r)return modal('Операция №'+id,'<p class="empty">Операция находится за пределами выбранного периода. Выберите «Весь период».</p>');
  const sale=r.kind==='out';
  modal((sale?'Продажа':'Поступление')+' <span class="data-id">№'+id+'</span>',`<p class="muted">${dt(r.date)} · ${products[r.sku]} ${sale?'· '+r.market:''}</p>`+
    fieldLine(r.qty+NBSP+'шт.'+NBSP+'×'+NBSP+money(r.price),money(r.qty*r.price),'end')+
    (sale?`<div class="note ledger"><h3>Себестоимость FIFO · ${money(r.cost)}</h3>${r.parts.map(p=>btn('op:'+p.id,`<span>Партия №${p.id} · ${dt(p.date)} · ${p.qty}${NBSP}×${NBSP}${money(p.price)}</span><b>${money(p.value)} ›</b>`,'line')).join('')}</div>`+
    fees.map(k=>fieldLine(label[k],money(r[k]))).join('')+fieldLine('Прибыль · маржа '+pct(r.profit*100/r.revenue),'<span class="'+tone(r.profit)+'">'+money(r.profit)+'</span>','end')+
    `<p class="muted">${money(r.revenue)} − ${money(r.cost)} − ${money(r.expense)}</p>`:
    fieldLine('На '+dt(to)+' осталось '+r.left+' шт.',money(r.balance))+
    '<h3 class="end">Куда ушли единицы партии</h3>'+
    (r.uses.map(u=>btn('op:'+u.id,`<span>Продажа №${u.id} · ${dt(u.date)} · ${u.market} · ${u.qty} шт.</span><b>${money(u.value)} ›</b>`,'line')).join('')||'<p class="muted">Ещё не списывали</p>'))+
    (historical()?'':'<div class="action">'+btn('edit:'+id,'Исправить операцию','ghost')+(sale?'':btn('check:'+id,'Проверить изменение цены','primary'))+'</div>'));
}
function period(){
  modal('Период отчёта',`<form id="periodForm"><div class="split"><label>С<input id="from" type="date" required value="${from}"></label><label>По<input id="to" type="date" required value="${to}"></label></div><p class="muted end">Включая обе даты. Для оценки остатков и FIFO используются все движения до конца периода.</p><p class="error" id="error" role="alert"></p><div class="action">${btn('all','Весь период','ghost','type="button"')}<button class="primary">Применить</button></div></form>`);
  $('periodForm').onsubmit=e=>{
    e.preventDefault();
    const start=$('from').value,end=$('to').value;
    try{report(data,start,end);from=start;to=end;closeSheet();render()}
    catch(err){$('error').textContent=err.message}
  };
}
function parseMoney(value){
  const text=value.trim().replace(',','.');
  if(!/^\d{1,8}(\.\d{1,2})?$/.test(text))throw Error('Укажите сумму в рублях, до двух знаков после запятой.');
  const [whole,part='']=text.split('.');
  return 100*Number(whole)+Number(part.padEnd(2,'0'));
}
const asInput=v=>v%100?(v/100).toFixed(2).replace('.',','):String(v/100);
const sameRow=(x,y)=>Object.keys({...x,...y}).every(k=>x[k]===y[k]);
/** Предпросмотр последствий правки. Все суммы — из общего ядра Ledger.change. */
function impact(current,candidate,{before,after,affected}){
  const step=(name,x,y)=>`<div class="step"><span>${name}</span><b>${money(x)} → ${money(y)}</b><em class="${tone(y-x)}">${delta(y-x)}</em></div>`;
  const dBought=after.bought-before.bought, dSpent=after.spent-before.spent, dStock=after.stock-before.stock;
  const lot=candidate.kind==='in'?after.lots.find(l=>l.id===candidate.id):null;
  const sold=lot?lot.uses.reduce((s,u)=>s+u.qty,0):0;
  const chain=lot&&dBought?`<div class="chain"><p><b>Партия №${lot.id}: закупка ${delta(dBought)}</b></p>
    <div class="branch"><span>${sold} шт. уже продано · себестоимость продаж ${delta(dSpent)}</span><b class="${tone(-dSpent)}">прибыль ${delta(-dSpent)}</b></div>
    <div class="branch"><span>${lot.left} шт. на складе</span><b>запас ${delta(dStock)}</b></div></div>`:'';
  const untouched=after.sales.filter(s=>!affected.some(a=>a.id===s.id));
  return `<div class="preview"><h3>Что изменится · за всю историю</h3><p class="muted">Пока это предпросмотр: журнал и версия не меняются до записи.</p>${chain}
    ${step('Прибыль',before.total.profit,after.total.profit)}${step('Запас',before.stock,after.stock)}${dBought?step('Закупки',before.bought,after.bought):''}
    ${affected.length?'<h3 class="end">Затронутые продажи</h3>':''}
    ${affected.map(x=>`<div class="sale"><span>№${x.id} · ${x.market} · ${products[x.sku]}</span><b>${x.old?money(x.old.profit)+' → ':''}${money(x.now.profit)}</b><em class="${tone(x.now.profit-(x.old?.profit||0))}">${delta(x.now.profit-(x.old?.profit||0))}</em></div>`).join('')}
    ${untouched.length?`<p class="muted">Без изменений: ${untouched.map(s=>'№'+s.id+' · '+products[s.sku]).join(', ')}</p>`:''}
    ${candidate.date<from||candidate.date>to?'<p>Период расширится до даты операции.</p>':''}</div>`;
}
function editor(id,trial=false){
  if(historical())return;
  const current=data.find(r=>r.id===id);
  const row=current||{id:Math.max(...data.map(r=>r.id))+1,kind:'in',date:to,sku:'A',qty:1,market:'Ozon'};
  const choices=(dict,value)=>Object.entries(dict).map(([k,n])=>`<option value="${k}" ${k===value?'selected':''}>${n}</option>`).join('');
  const amount=(key,name)=>`<label>${name}, ₽<input name="${key}" inputmode="decimal" required autocomplete="off" placeholder="0,00" value="${row[key]==null?(key==='price'?'':0):asInput(row[key])}"></label>`;
  const suggest=current&&current.kind==='in'?`<div class="trial"><span>Сейчас ${money(current.price)} за шт.</span>${btn('try','Примерить +'+money(TRIAL_STEP),'light','type="button"')}</div>`:'';
  modal(trial?'Проверить цену партии <span class="data-id">№'+id+'</span>':current?'Исправление <span class="data-id">№'+id+'</span>':'Новая операция',`<form id="editor" novalidate>
    ${suggest}
    <div class="split">
    <label>Тип<select name="kind" ${current?'disabled':''}>${choices({in:'Поступление',out:'Продажа'},row.kind)}</select></label>
    <label>Дата<input type="date" name="date" required value="${row.date}"></label>
    <label>Товар<select name="sku">${choices(products,row.sku)}</select></label>
    <label>Количество, шт.<input name="qty" type="number" min="1" max="100000" step="1" required value="${row.qty}"></label>
    ${amount('price','Цена за штуку')}
    <label id="marketLabel">Площадка<select name="market">${choices(channels,row.market)}</select></label></div>
    <div id="spending"><p class="muted end">Расходы на всю продажу</p><div class="split">${fees.map(k=>amount(k,label[k])).join('')}</div></div>
    <div id="preview" aria-live="polite"></div><p class="error" role="alert" id="error"></p>
    <div class="action">${btn('cancel','Отмена','ghost','type="button"')}<button id="save" class="primary">Записать изменение</button></div></form>`);
  const form=$('editor'), f=form.elements;
  function calculate(){
    const sale=f.kind.value==='out';
    $('spending').hidden=$('marketLabel').hidden=!sale;
    for(const k of fees)f[k].disabled=!sale;
    $('save').disabled=true;$('error').textContent='';$('preview').innerHTML='';
    if(!f.price.value)return;
    try{
      const candidate={id:row.id,kind:f.kind.value,date:f.date.value,sku:f.sku.value,qty:+f.qty.value,price:parseMoney(f.price.value)};
      if(sale){
        candidate.market=f.market.value;
        for(const k of fees)candidate[k]=parseMoney(f[k].value);
      }
      if(current&&sameRow(current,candidate)){
        $('preview').innerHTML='<div class="preview quiet">Изменений пока нет. Укажите новое значение'+(suggest?' или нажмите «Примерить»':'')+'. Последствия появятся здесь до записи.</div>';
        return;
      }
      const result=change(data,candidate);
      $('preview').innerHTML=impact(current,candidate,result);
      $('save').disabled=false;
      return {candidate,next:result.next,before:result.before,after:result.after};
    }catch(err){$('error').textContent=err.message}
  }
  form.oninput=calculate;form.onchange=calculate;
  form.onsubmit=e=>{
    e.preventDefault();
    const valid=calculate();if(!valid)return;
    try{
      const {candidate,next,before,after}=valid;
      persist([...log,{time:Date.now(),row:candidate}]);
      data=next;if(candidate.date<from)from=candidate.date;if(candidate.date>to)to=candidate.date;
      if(page===3)page=0;
      kind='all';closeSheet();render();
      toast(`Версия v${version}: №${candidate.id} записана. Прибыль ${money(before.total.profit)} → ${money(after.total.profit)}, запас ${money(before.stock)} → ${money(after.stock)}. Прошлая версия — в «Истории».`);
    }catch(err){$('error').textContent=err.message}
  };
  calculate();
  if(trial)f.price.focus();
}
/** Открывает уровень детализации. Вложенный переход добавляет шаг в путь назад. */
function open(action,nested){
  if(!nested)trail=[];
  trail.push({act:action,title:''});
  const [act,key]=action.split(':');
  switch(act){
    case 'metric':return detail(label[key],R.rows,key);
    case 'compare':return skuDetail(key);
    case 'market':return detail(channels[key],R.rows.filter(r=>r.market===key),'expense');
    case 'group':return group==='sku'&&A.items.some(i=>i.type==='sku'&&i.scope.sku===key)?skuDetail(key):detail((group==='sku'?products:channels)[key],R.rows.filter(r=>r[group]===key));
    case 'costs':return costsDetail();
    case 'op':return operation(+key);
    case 'edit':return editor(+key);
    case 'check':return editor(+key,true);
    case 'add':return editor();
    case 'goal':return goalDialog();
    case 'period':return period();
    case 'reset':return modal('Вернуть исходные данные?',`<p>Все локальные изменения и история версий будут удалены. В отчёте останутся шесть операций из ТЗ.</p><div class="action">${btn('cancel','Отмена','ghost')}${btn('confirm','Вернуть данные','primary')}</div>`);
  }
}
document.addEventListener('click',e=>{
  const trigger=e.target.closest('[data-act]');
  if(!trigger)return;
  e.preventDefault();
  const action=trigger.dataset.act, [act,key]=action.split(':');
  const inside=dialog.open&&dialog.contains(trigger);
  if(SHEETS.has(act)){
    if(!inside){returnTo=action;returnEl=trigger}
    return open(action,inside);
  }
  switch(act){
    case 'close':return closeSheet();
    case 'back':{trail.pop();const prev=trail.pop();return prev?open(prev.act,true):closeSheet()}
    case 'cancel':{if(trail.length<2)return closeSheet();trail.pop();const prev=trail.pop();return open(prev.act,true)}
    case 'try':{
      const field=document.querySelector('#editor [name=price]'), base=data.find(r=>r.id===trail.at(-1)?.act.split(':').map(Number)[1]);
      if(!field||!base)return;
      field.value=asInput(base.price+TRIAL_STEP);
      return field.dispatchEvent(new Event('input',{bubbles:true}));
    }
    case 'page':page=+key;closeSheet();break;
    case 'all':[from,to]=bounds(data);closeSheet();break;
    case 'groupBy':group=key;break;
    case 'kind':kind=key;break;
    case 'focus':focusSku=key;break;
    case 'version':version=+key;data=replay(log.slice(0,version));[from,to]=bounds(data);page=0;kind='all';break;
    case 'export':{
      const a=document.createElement('a');
      a.href=URL.createObjectURL(new Blob([JSON.stringify({version,from,to,goal,operations:data,history:log.slice(0,version),report:R,insights:A},null,2)],{type:'application/json'}));
      a.download='expim-v'+version+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);return;
    }
    case 'confirm':
      try{persist([])}catch(err){return modal('Не удалось сбросить данные','<p class="error">'+err.message+'</p>')}
      data=seed();[from,to]=bounds(data);page=0;group='sku';kind='all';goal=25;focusSku=null;closeSheet();break;
    default:return;
  }
  render();
});
window.addEventListener('storage',e=>{
  if(e.key!==storageKey||e.newValue===baseline)return;
  warning='Данные изменены в другой вкладке. Эта вкладка показывает устаревшую версию. Обновите страницу перед новой записью.';
  render();
});
render();
