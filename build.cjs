'use strict';
const fs=require('node:fs');
const path=require('node:path');
const local=file=>path.join(__dirname,file);
const read=file=>fs.readFileSync(local(file),'utf8');
const fonts=['Sans','Mono'].map(family=>{
  const data=fs.readFileSync(local('fonts/Medeo'+family+'Variable.woff2'));
  if(data.toString('ascii',0,4)!=='wOF2')throw Error('Invalid WOFF2: '+family);
  return "@font-face{font-family:'Medeo "+family+"';font-style:normal;font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,"+data.toString('base64')+") format('woff2')}";
}).join('\n');
const license=read('fonts/OFL.txt');
if(license.includes('*/'))throw Error('Unsafe font notice');
let html=read('src/shell.html');
for(const [key,content] of Object.entries({
  STYLE:'/*\n'+license+'\n*/\n'+fonts+'\n'+read('src/style.css'),
  DOMAIN:read('src/ledger.js'),INSIGHTS:read('src/insights.js'),APP:read('src/app.js')
})){
  const mark='/*'+key+'*/';
  if(!html.includes(mark))throw Error('Shell marker missing: '+key);
  html=html.replace(mark,()=>content);
}
fs.mkdirSync(local('dist'),{recursive:true});
for(const target of ['EXPIM.html','dist/index.html'])fs.writeFileSync(local(target),html);
console.log('Built EXPIM.html and dist/index.html, '+Buffer.byteLength(html)+' bytes each');
