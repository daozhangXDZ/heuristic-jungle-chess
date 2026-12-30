// 同局面交换先后手，不用开局库。示例：node tools/duel.js ../old 12 64000 64000
// 参数依次为对手目录、开局数量、当前引擎预算、对手预算、并发数、跳过的开局数、每局手数上限。
// 预算为节点数或带 ms 的时间。到步数上限仍未结束的棋局单列。
'use strict';
const path = require('node:path');
const {isMainThread, Worker, parentPort, workerData} = require('node:worker_threads');
const R = require('../rules')();
const sides = [
  'G3G4 B2C2', 'B2C2 F2E2', 'A3B3 E3D3', 'E3D3 D3D4',
  'F2E2 G1F1', 'G1G2 E3D3', 'G3F3 F3F4', 'C3D3 A3B3',
  'A1A2 B2C2', 'A3A4 A4A5', 'B2B3 A1A2', 'C3B3 A1A2',
  'A1B1 B1C1', 'F2F3 G3G4', 'G1F1 F1E1', 'G3G4 G4G5',
  'B2A2 A1B1', 'E3F3 A3B3', 'F2G2 G1F1', 'G3G2 E3D3',
  'C3C2 B2B3', 'F2F1 G1G2', 'A3A2 E3D3', 'B2B1 G3G4'
];
const moveName = m => R.coord(m>>6)+R.coord(m&63);
function start(id) {
  const st=R.initial(), history=[];
  // 后 24 组留作独立检验，重新搭配双方起手，避免在调参时使用的同一局面上评分。
  const a=id%sides.length, b=id<sides.length ? (5*a+3)%sides.length : (5*a+19)%sides.length;
  const blue=sides[a].split(' '), red=sides[b].split(' ');
  for (let j=0;j<4;j++) {
    const ref=j&1 ? red[j>>1] : blue[j>>1];
    const m=R.moves(st).find(m=>(j&1 ? R.coord(62-(m>>6))+R.coord(62-(m&63)) : moveName(m))===ref);
    if (m===undefined) throw Error('非法开局 '+ref);
    history.push({...R.snapshot(st),m});
    R.play(st,m);
  }
  return {st,history};
}
function budget(arg) {
  const ms=arg.endsWith('ms'), n=Number(ms?arg.slice(0,-2):arg);
  if (!(n>0 && Number.isFinite(n))) throw Error('无效预算 '+arg);
  return ms ? {ms:n} : {ms:Infinity,maxNodes:n};
}
function play(round) {
  const {dir,options,limit}=workerData, side=round%2, {st,history}=start(round>>1);
  const engines=[path.join(__dirname,'..'),dir].map(base =>
    require(path.join(base,'engine'))(R, require(path.join(base,'endgame'))(R)));
  const depth=[0,0], turns=[0,0], time=[0,0];
  let outcome;
  for (let i=0;i<limit;i++) {
    const k=st.side^side, info=engines[k].choose(st,{...options[k],history});
    if (!info || !R.moves(st).includes(info.move)) throw Error('引擎走法非法');
    if (!info.proof && info.depth) {depth[k]+=info.depth; turns[k]++;}
    time[k]+=info.ms;
    history.push({...R.snapshot(st),m:info.move});
    R.play(st,info.move);
    outcome=R.outcome(st,history);
    if (outcome) break;
  }
  const result=!outcome?'未结束':outcome.winner===side?'胜':outcome.winner===null?'和':'负';
  return {round,result,depth,turns,time,reason:outcome?.reason,record:history.map(h=>moveName(h.m)).join(' ')};
}
if (!isMainThread) parentPort.on('message',r=>parentPort.postMessage(play(r)));
else {
  const [old,pairs='12',a='64000',b=a,workers='4',skip='0',cap='200']=process.argv.slice(2);
  const [count,n,offset,limit]=[pairs,workers,skip,cap].map(Number);
  if (!old) throw Error('请指定对手引擎目录');
  const data={dir:path.resolve(old),options:[budget(a),budget(b)],limit};
  const total={胜:0,和:0,负:0,未结束:0}, depth=[0,0], turns=[0,0], time=[0,0];
  if (![count,n,offset,limit].every(Number.isSafeInteger) ||
      n<1 || count<1 || limit<1 || offset<0 || offset+count>2*sides.length) throw Error('开局范围、并发数或手数上限无效');
  let next=2*offset, done=0;
  const end=next+2*count;
  for (let j=offset;j<end/2;j++) start(j);
  function run(w) {
    if (next===end) return w.terminate();
    w.once('message',g=>{
      total[g.result]++;
      for (const k of [0,1]) {depth[k]+=g.depth[k]; turns[k]+=g.turns[k]; time[k]+=g.time[k];}
      console.log(g.round,g.round%2?'后手':'先手',g.result,g.reason||'-',g.record);
      if (++done===2*count) console.log(a,b,total,'平均深度',depth.map((v,k)=>(v/turns[k]).toFixed(2)),
        '总耗时（秒）',time.map(v=>(v/1000).toFixed(2)));
      run(w);
    });
    w.postMessage(next++);
  }
  for(let i=0;i<Math.min(n,2*count);i++) run(new Worker(__filename,{workerData:data}));
}
