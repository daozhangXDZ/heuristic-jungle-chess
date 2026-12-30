// 离线重建开局库。覆盖任一方先行时，玩家头两手的所有走法。每条线路独立搜索。
// 仅存合法着法序列和搜索结果，无模型权重。运行游戏不需要 Node.js。
'use strict';
const {isMainThread, parentPort, Worker} = require('node:worker_threads');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../rules')();
const createEngine = require('../engine');
const createEndgame = require('../endgame');

function replay(path) {
  const st=R.initial(path.length%2 ? R.BLUE : R.RED), history=[];
  for (const m of path) {
    if (!R.moves(st).includes(m)) throw Error('开局路径不合法');
    history.push(R.snapshot(st));
    R.play(st,m);
  }
  if (st.side!==R.RED) throw Error('开局轮次错误');
  return {st, history};
}
function analyze(moves) {
  const {st,history}=replay(moves);
  const engine=createEngine(R,createEndgame(R));
  const r=engine.choose(st,{ms:Infinity, history, depth:moves.length<2 ? 14 : 13});
  const pv=[];
  for (const step of r.variation) {
    const m=R.moves(st).find(m=>R.names[R.rank[st.board[m>>6]]]+R.coord(m>>6)+'→'+R.coord(m&63)===step);
    if (m===undefined) throw Error('主线不合法');
    pv.push(m);
    R.play(st,m);
  }
  if (pv[0]!==r.move || r.safe!==6) throw Error('开局防守校验失败');
  return [r.depth,r.nodes,r.score,...pv];
}

if (!isMainThread) {
  parentPort.on('message',moves=>parentPort.postMessage(analyze(moves)));
} else {
  const jobs=[[], ...R.moves(R.initial()).map(m=>[m])], answers={};
  let next=0;
  function run(worker) {
    if (next===jobs.length) { worker.terminate(); return; }
    const moves=jobs[next++];
    worker.once('message',answer=>{
      answers[moves.join(',')]=answer;
      if (moves.length<3) {
        const {st}=replay(moves);
        R.play(st,answer[3]);
        for (const m of R.moves(st)) jobs.push([...moves,answer[3],m]);
      }
      const count=Object.keys(answers).length;
      if (count%25===0 || count===jobs.length) console.log(count,'/',jobs.length);
      if (count===jobs.length) {
        const rows=Object.keys(answers).sort().map(k=>'  '+JSON.stringify(k)+':'+JSON.stringify(answers[k]));
        const code='// 由 node tools/openings.js 生成。历史走法 → [搜索深度, 节点数, 分值, 主线着法…]\n'+
          'const openingBook = {\n'+rows.join(',\n')+'\n};\n'+
          "if (typeof module !== 'undefined') module.exports = openingBook;\n";
        fs.writeFileSync(path.join(__dirname,'../book.js'),code);
      }
      run(worker);
    });
    worker.postMessage(moves);
  }
  const workers=Math.min(6, Math.max(1, Math.floor(require('node:os').availableParallelism()/2)));
  for(let i=0;i<workers;i++) run(new Worker(__filename));
}
