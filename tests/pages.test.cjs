'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..');
const read=file=>fs.readFileSync(path.join(root,file));
test('В публичном комплекте один файл. Демо в подпапке не требует корневых путей',()=>{
  assert.deepEqual(fs.readdirSync(path.join(root,'dist')),['index.html']);
  const html=read('dist/index.html').toString('utf8');
  assert.equal(html,read('EXPIM.html').toString('utf8'));
  assert.match(html,/<!doctype html>/i);
  assert.doesNotMatch(html,/<(?:script|link|img|iframe|base)\b[^>]*\s(?:src|href)=["'](?!data:)/i);
  assert.doesNotMatch(html,/\/Users\/|sandbox:\/|docs\.google\.com|\/\*(?:STYLE|DOMAIN|INSIGHTS|APP)\*\//);
  assert.match(html,/font-src data:/);
  assert.match(html,/SIL Open Font License/);
  for(const kind of ['Sans','Mono']){
    const binary=read('fonts/Medeo'+kind+'Variable.woff2');
    assert.equal(binary.toString('ascii',0,4),'wOF2');
    assert.ok(html.includes('data:font/woff2;base64,'+binary.toString('base64')));
  }
});
