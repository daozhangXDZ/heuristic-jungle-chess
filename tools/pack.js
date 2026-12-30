// 不需要打包依赖。把 CSS、脚本和所有图片内嵌为一个可离线打开的 HTML。
const fs = require('node:fs');
const path = require('node:path');
const base = path.join(__dirname,'..');
const text = file => fs.readFileSync(path.join(base,file),'utf8');
const image = name => 'data:image/webp;base64,'+fs.readFileSync(path.join(base,'assets',name+'.webp')).toString('base64');
const replace = html => html.replace(/assets\/([a-z0-9-]+)\.webp/g,(_,name)=>image(name));
const scripts=[];
let html = text('index.html')
  .replace('<link rel="stylesheet" href="style.css">',()=>'<style>\n'+text('style.css')+'</style>')
  .replace(/<script defer src="(\w+\.js)"><\/script>/g,(_,file)=>{scripts.push(text(file));return '';});
html=replace(html);
const pictures=Object.fromEntries([1,2,3,4,5,6,7,8].map(r=>[r,image(r)]));
const code = scripts.join('\n').replace("const asset = name => 'assets/'+name+'.webp';",()=>
  'const assets = '+JSON.stringify(pictures)+';\n'+
  "  const asset = name => assets[name] || document.querySelector('#'+(name==='robot'?'red':'blue')+' .portrait img').src;");
if (code.includes('assets/')) throw new Error('有未打包的资源');
html=html.replace('</body>',()=>'<script>\n'+code+'\n</script>\n</body>');
const out=path.join(base,'斗兽棋.html');
fs.writeFileSync(out,html);
console.log(out,Math.ceil(Buffer.byteLength(html)/1024)+' KiB');
