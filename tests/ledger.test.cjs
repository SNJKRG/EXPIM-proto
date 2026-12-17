const {test}=require('node:test');
const a=require('node:assert/strict');
const {seed,report,change,budget}=require('../src/ledger');
test('Один FIFO для двух площадок. Баланс и прибыль ТЗ',()=>{
  const r=report(seed());
  a.deepEqual(r.sales.map(s=>s.parts.map(p=>[p.id,p.qty])),[[[1,1],[2,1]],[[2,1]],[[3,2]]]);
  a.deepEqual(r.sales.map(s=>s.profit),[65000,20000,76000]);
  a.deepEqual([r.total.revenue,r.total.cost,r.total.expense,r.total.profit,r.left,r.stock],
    [690000,400000,129000,161000,4,280000]);
  a.equal(r.total.margin.toFixed(2),'23.33');
  a.deepEqual(budget(r.total,25),{limit:117500,gap:11500});
});
test('Фильтр дня не отбрасывает историю. Будущая цена не меняет прошлое',()=>{
  const input=seed(), date='2026-12-06', r=report(input,date,date);
  a.deepEqual([r.total.profit,r.total.cost,r.stock],[20000,100000,400000]);
  a.deepEqual(report([...input,{...input[0],id:7,date:'2026-12-08',price:999900}],date,date),r);
  a.equal(report(input,'2026-12-01','2026-12-04').total.margin,null);
  a.throws(()=>report(input,date,'2026-12-05'));
});
test('Ретроизменение, одинаковая дата, отрицательный остаток и точность копеек',()=>{
  const input=seed(), draft=change(input,{...input[1],price:110000});
  a.deepEqual(draft.affected.map(a=>a.id),[4,5]);
  a.deepEqual([draft.after.total.profit,draft.after.stock],[141000,290000]);
  const added=change(input,{...input[0],id:7,date:'2026-12-02',price:70000});
  a.deepEqual([added.after.total.profit,added.after.stock],[191000,380000]);
  a.throws(()=>change(input,{...input[3],qty:4}),/не хватает/);
  a.throws(()=>change(input,{...input[1],date:'2026-12-07'}),/не хватает/);
  a.throws(()=>report([...input,input[0]]),/Повторный/);
  const same=change(input,{...input[1],date:'2026-12-05',price:100001});
  a.equal(same.after.total.profit,160998);
  a.deepEqual(input,seed());
});
