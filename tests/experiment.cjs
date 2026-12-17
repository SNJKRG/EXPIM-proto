// Детерминированная сверка JS-очереди с оконными функциями SQLite.
const audit=require('../report.cjs');
const assert=require('node:assert/strict');
const L=require('../src/ledger');
let state=12739;
function rand(n){
  state=(Math.imul(1664525,state)+1013904223)>>>0;
  return Math.floor(state/4294967296*n);
}
const date=n=>'2026-12-'+String(n).padStart(2,'0');
let operations=0,sales=0,losses=0;
for(let j=0;j<1000;j++){
  const available={A:0,B:0}, data=[];
  for(let i=0;i<40;i++){
    const sku=rand(2)?'A':'B', sell=available[sku]&&rand(100)<60;
    const qty=1+rand(sell?Math.min(available[sku],6):6);
    const r={id:i+1,kind:sell?'out':'in',date:date(1+Math.floor(i/2)),sku,qty,price:1+rand(200000)};
    available[sku]+=sell?-qty:qty;
    if(sell)Object.assign(r,{market:rand(2)?'WB':'Ozon',commission:rand(25001),ads:rand(4000),shipping:rand(8001)});
    data.push(r);
  }
  data.push({...data.find(r=>r.kind==='in'),id:41,date:date(1+rand(10)),price:1+rand(90000)});
  for(let i=data.length-1;i>0;i--){const k=rand(i+1);[data[k],data[i]]=[data[i],data[k]]}
  const lo=1+rand(20),hi=lo+rand(21-lo);
  const r=L.report(data,date(lo),date(hi));
  audit(data,date(lo),date(hi));
  operations+=data.length;sales+=r.sales.length;
  if(r.total.profit<0)losses++;
}
console.log({scenarios:1000,operations,salesThroughCutoff:sales,negativePeriods:losses});
const sample=L.seed(),d='2026-12-06';
assert.throws(()=>audit([...sample,{...sample[3],id:8,date:'2026-12-02'}],d,d),/неполное/);
const r=L.report(sample),broken=r.sales.flatMap(s=>s.parts.flatMap(p=>L.fees.map(f=>[s.revenue,p.value,s[f]])));
console.log('Ошибочный JOIN [выручка, FIFO, расходы] в копейках', [0,1,2].map(i=>broken.reduce((v,line)=>v+line[i],0)));
console.log('Верный результат',r.total.revenue,r.total.cost,r.total.expense);
