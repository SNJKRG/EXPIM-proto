'use strict';
// Доменный модуль. Суммы в копейках, даты — календарные дни, интервалы включительные.
const Ledger = (() => {
  const products = {A:'Товар А', B:'Товар Б'};
  const channels = {Ozon:'Ozon', WB:'Wildberries'};
  const fees = ['commission','shipping','ads'];
  const day = n => '2026-12-0'+n;
  const receipt = (id,n,sku,qty,price) => ({id,date:day(n),kind:'in',sku,qty,price:price*100});
  const sale = (id,n,sku,qty,price,market,c,l,a) => ({
    ...receipt(id,n,sku,qty,price),kind:'out',market,commission:c*100,shipping:l*100,ads:a*100});
  function seed() {
    return [receipt(1,1,'A',1,800),receipt(2,3,'A',3,1000),receipt(3,4,'B',5,600),
      sale(4,5,'A',2,1500,'Ozon',300,100,150),sale(5,6,'A',1,1500,'WB',150,50,100),
      sale(6,7,'B',2,1200,'Ozon',240,120,80)];
  }
  const sum = (rows,key) => rows.reduce((s,r)=>s+r[key],0);
  function totals(rows) {
    const result = {};
    for(const k of ['qty','revenue','cost',...fees,'expense','profit']) {
      result[k]=sum(rows,k);
      if(!Number.isSafeInteger(result[k])) throw Error('Превышен предел точности сумм.');
    }
    result.margin=result.revenue ? 100*result.profit/result.revenue : null;
    return result;
  }
  function validDate(d) {
    return typeof d==='string' && /^[1-9]\d{3}-\d\d-\d\d$/.test(d) &&
      Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10)===d;
  }
  function validate(r) {
    if(!validDate(r.date)) throw Error('Проверьте дату операции.');
    if(!['in','out'].includes(r.kind)||typeof r.sku!=='string'||!Object.hasOwn(products,r.sku)||
       !Number.isSafeInteger(r.id)||r.id<1) throw Error('Проверьте тип, код операции и товар.');
    if(r.kind==='out' && (typeof r.market!=='string'||!Object.hasOwn(channels,r.market))) throw Error('Выберите площадку.');
    if(!Number.isInteger(r.qty)||r.qty<1||r.qty>100000) throw Error('Количество от 1 до 100 000 шт.');
    if(r.kind==='in' && r.market!==undefined)throw Error('У поступления нет площадки.');
    for(const k of r.kind==='out'?['price',...fees]:['price'])
      if(!Number.isInteger(r[k])||r[k]<(k==='price'?1:0)||r[k]>1e9)
        throw Error('Цена должна быть положительной, расходы от нуля. Лимит 10 млн ₽ на поле.');
  }
  // Порядок в один день фиксирован. Поступления, затем продажи, затем ID как разрешение равенства.
  const compare = (a,b) => a.date.localeCompare(b.date)||a.kind.localeCompare(b.kind)||a.id-b.id;
  function report(input,from='1000-01-01',to='9999-12-31') {
    if(!validDate(from)||!validDate(to)||from>to) throw Error('Проверьте границы периода.');
    const ids=new Set(), lots=[], sales=[], events=[],queues={}, heads={};
    let bought=0, spent=0, boughtQty=0, soldQty=0;
    for(const r of input) {
      validate(r);
      if(ids.has(r.id)) throw Error('Повторный ID операции.');
      ids.add(r.id);
    }
    for(const r of [...input].sort(compare)) {
      if(r.date>to) break;
      const key=r.sku, q=queues[key]??=[];
      heads[key]??=0;
      if(r.kind==='in') {
        const lot={...r,left:r.qty,uses:[]};
        q.push(lot);lots.push(lot);
        bought+=r.qty*r.price;boughtQty+=r.qty;
        if(!Number.isSafeInteger(bought)) throw Error('Слишком большая сумма закупок.');
        if(r.date>=from) events.push(lot);
        continue;
      }
      let need=r.qty,cost=0;
      const parts=[];
      while(need) {
        const lot=q[heads[key]];
        if(!lot) throw Object.assign(Error(products[key]+' · '+r.date.split('-').reverse().join('.')+
          ' · продажа №'+r.id+' — не хватает '+need+' шт. Проверьте более ранние операции.'),
          {shortage:{id:r.id,sku:key,date:r.date,qty:r.qty,need,have:r.qty-need}});
        const qty=Math.min(need,lot.left);
        const part={id:lot.id,date:lot.date,qty,price:lot.price,value:qty*lot.price};
        parts.push(part);lot.uses.push({id:r.id,qty,value:part.value,date:r.date,market:r.market});
        cost+=part.value;lot.left-=qty;need-=qty;
        if(!lot.left) heads[key]++;
      }
      spent+=cost;soldQty+=r.qty;
      const revenue=r.qty*r.price, expense=r.commission+r.shipping+r.ads;
      const line={...r,revenue,expense,cost,profit:revenue-cost-expense,parts};
      sales.push(line);
      if(r.date>=from) events.push(line);
    }
    for(const lot of lots) lot.balance=lot.left*lot.price;
    const stock=sum(lots,'balance'),left=sum(lots,'left');
    if(bought!==spent+stock||boughtQty!==soldQty+left) throw Error('Не сошёлся баланс склада.');
    const rows=sales.filter(s=>s.date>=from), total=totals(rows);
    totals(sales); // Защитить и накопленные итоги за всю историю.
    return {from,to,rows,sales,events,lots,total,bought,spent,stock,left};
  }
  function bounds(data){
    const days=data.map(r=>r.date).sort();
    return [days[0],days.at(-1)];
  }
  function change(data,row) {
    const next=data.filter(r=>r.id!==row.id).concat(row);
    const before=report(data), after=report(next);
    const old=new Map(before.sales.map(s=>[s.id,s]));
    const affected=after.sales.filter(s=>JSON.stringify(old.get(s.id))!==JSON.stringify(s))
      .map(s=>({id:s.id,market:s.market,sku:s.sku,old:old.get(s.id),now:s}));
    return {next,before,after,affected};
  }
  // Предельные расходы для достижения целого процента маржи. Округление вниз до копейки.
  function budget(t,goal){
    const limit=Number(BigInt(t.revenue)*BigInt(100-goal)/100n)-t.cost;
    return {limit,gap:t.expense-limit};
  }
  return {validate,seed,report,change,totals,products,channels,fees,bounds,budget,validDate};
})();
if(typeof module!=='undefined') module.exports=Ledger;
