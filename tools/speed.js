// 固定十个局面，绕开界面、开局库与选子预计算。默认测八层，也可限时测深度。
// node tools/speed.js 旧版所在目录 180
const path = require('node:path');
const base = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname,'..');
const budget=Number(process.argv[3] || 0);
if (!Number.isFinite(budget) || budget<0) throw Error('请用毫秒指定时间预算');
const options=budget ? {ms:budget} : {depth:8,ms:Infinity,maxNodes:1e9};
const R = require(path.join(base,'rules.js'))();
const make = () => require(path.join(base,'engine.js'))(R,require(path.join(base,'endgame.js'))(R));
const line = ('G3G4 F8E8 B2C2 B8C8 F2E2 E7D7 E3D3 A7A6 G4G5 A6A5 A3B3 G7F7 G5G6 G9G8 '+
  'G1F1 A5A4 G6F6 A9B9 D3D4 G8G7 D4D5 G7G6 A1A2 G6G5 A2A3 A4B4 F6F5 G5G4 F5F4 G4G5 F4F5').split(' ');
const st=R.initial(), pathHistory=[], sample=[];
const name=m=>R.coord(m>>6)+R.coord(m&63);
for (const text of line) {
  const move=R.moves(st).find(m=>name(m)===text);
  if (move===undefined) throw Error('无法重放 '+text);
  pathHistory.push(R.snapshot(st));
  R.play(st,move);
  if ([1,3,5,7,9,11,13,19,25,31].includes(pathHistory.length)) {
    sample.push({position:R.snapshot(st),history:pathHistory.slice()});
  }
}
const ms=[], depths=[];
for (let rep=-1;rep<3;rep++) {
  const engine=make();
  let sum=0, depth=0;
  for(const {position,history} of rep<0 ? sample.slice(0,2) : sample) {
    const start=performance.now();
    const info=engine.choose(position,{history,...options});
    const elapsed=performance.now()-start;
    if (rep===0) console.log(history.length+' 手',name(info.move),'评分',info.score,'搜索节点',info.nodes,'深度',info.depth);
    sum+=elapsed;
    depth+=info.depth;
  }
  if (rep>=0) {
    ms.push(sum/sample.length);
    depths.push(depth/sample.length);
  }
}
console.log('每个局面平均毫秒',ms.map(t=>t.toFixed(1)).join(' / '));
console.log('三轮中位数',ms.sort((a,b)=>a-b)[1].toFixed(1));
if (budget) console.log('限时平均深度',depths.join(' / '),'中位数',depths.sort((a,b)=>a-b)[1]);
