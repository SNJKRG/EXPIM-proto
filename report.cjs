'use strict';
const {DatabaseSync}=require('node:sqlite');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const L=require('./src/ledger');
const sql=name=>fs.readFileSync(__dirname+'/sql/'+name+'.sql','utf8');
const schema=sql('schema'),allocate=sql('allocate'),query=sql('report');
function audit(data,from,to){
  const db=new DatabaseSync(':memory:');
  try{
    db.exec(schema);
    const insert=(name,fields)=>db.prepare('INSERT INTO '+name+' VALUES('+Array(fields).fill('?').join(',')+')');
    for(const [sku,n] of Object.entries(L.products))insert('product',2).run(sku,n);
    for(const m of Object.keys(L.channels)){
      insert('account',3).run(m,m,'demo');
      for(const sku of Object.keys(L.products))insert('listing',4).run(m,'demo_id',m+'-'+sku,sku);
    }
    const receipt=insert('receipt',5),sale=insert('sale',6),fee=insert('fee',4);
    for(const r of data){
      L.validate(r);
      if(r.kind==='in')receipt.run(r.id,r.sku,r.date,r.qty,r.price);
      else{
        sale.run(r.id,r.sku,r.market,r.date,r.qty,r.price);
        for(const k of L.fees)fee.run(null,r.id,k,r[k]);
      }
    }
    db.exec(allocate);
    const shortages=db.prepare('SELECT id FROM sale s WHERE qty<>COALESCE((SELECT SUM(qty) FROM allocation WHERE sale_id=s.id),0)').all();
    assert.equal(shortages.length,0,'SQL: неполное покрытие продажи');
    const rows=db.prepare(query).all({':lo':from,':hi':to});
    const ref=L.report(data,from,to);
    const pairs=db.prepare('SELECT a.sale_id,a.receipt_id,a.qty FROM allocation a JOIN sale s ON a.sale_id=s.id WHERE s.day<=? ORDER BY 1,2').all(to);
    const expected=ref.sales.flatMap(s=>s.parts.map(p=>[s.id,p.id,p.qty])).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    assert.deepEqual(pairs.map(p=>Object.values(p)),expected);
    for(const r of rows){
      const t=L.totals(ref.rows.filter(s=>s.sku===r.sku&&s.market===r.market));
      for(const k of ['cost','qty','expense','revenue','profit'])assert.equal(r[k],t[k]);
    }
    const stock=db.prepare(`SELECT COALESCE(SUM(unit_cost*(r.qty-COALESCE(
      (SELECT SUM(a.qty) FROM allocation a JOIN sale s ON s.id=a.sale_id
       WHERE a.receipt_id=r.id AND s.day<=?),0))),0) AS total FROM receipt r WHERE r.day<=?`).get(to,to);
    assert.equal(stock.total,ref.stock);
    for(const k of ['cost','qty','expense','revenue','profit'])
      assert.equal(rows.reduce((v,r)=>v+r[k],0),ref.total[k]);
    return {rows,stock:stock.total};
  }finally{db.close()}
}
module.exports=audit;
if(require.main===module){
  const file=process.argv[2], snap=file?JSON.parse(fs.readFileSync(file,'utf8')):{operations:L.seed()};
  const [lo,hi]=L.bounds(snap.operations);
  const result=audit(snap.operations,snap.from||lo,snap.to||hi);
  console.table(result.rows);console.log('Остатки, коп.',result.stock,'· SQL и JS совпадают');
}
