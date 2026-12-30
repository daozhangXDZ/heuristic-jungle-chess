// 固定种子和节点预算，避免不同电脑的计时差异。不计时局面的截断单独报告。
const assert = require('node:assert/strict');
const R = require('../rules')();
const make = () => require('../engine')(R,require('../endgame')(R));
const runs = Number(process.argv[2] || 6), quick = process.argv[3] === 'quick';
const budget = Number(process.argv[3] || 64000);
const {openingReply,quickMs} = require('../planner');
const book = require('../book');
const names = ['随机合法着', '贪吃抢穴', '两层极小化极大', '三层极小化极大'];
let seed;
const random = () => (seed = (seed * 16807) % 2147483647)/2147483647;
const total = {};
function simulate(mode,num) {
  const cpu=make(), st=R.initial(num%2), history=[];
  seed = 101 + 197*num + 593*mode;
  // 基线 2 和 3 直接使用主程序的局面估值，穷举两层或三层；
  // 根节点加入小幅扰动以测试不同线路。
  function minimax(d, alpha, beta) {
    if (st.board[R.DEN[st.side]]) return -30000;
    const moves = R.moves(st);
    if (!moves.length) return -30000;
    if (!d) return cpu.evaluate(st);
    let best=-Infinity;
    for (const m of moves) {
      const q=R.play(st,m);
      const score=-minimax(d-1,-beta,-alpha);
      R.undo(st,m,q);
      if (score>best) best=score;
      if (score>alpha) alpha=score;
      if (alpha>=beta) break;
    }
    return best;
  }
  function challenger() {
    const moves=R.moves(st);
    if (!mode) return moves[Math.floor(random()*moves.length)];
    let best=-Infinity, move;
    for (const m of moves) {
      const q=R.play(st,m),t=m&63,p=st.board[t];
      let value;
      if (mode===1) {
        const replies=R.moves(st);
        const danger=replies.some(m2=>R.to(m2)===t);
        value=90*R.rank[q] - (danger?70*R.rank[p]:0) - 6*((t/7|0)+Math.abs(t%7-3)) + random()*7;
        if (t===3 || !replies.length) value=30000;
        else if (replies.some(m2=>R.to(m2)===59)) value=-30000;
      } else {
        value=-minimax(mode-1,-Infinity,Infinity)+random()*46;
      }
      R.undo(st,m,q);
      if(value>best){best=value;move=m;}
    }
    return move;
  }
  let end;
  // quick 模式只计落子之后可用的时间，不额外使用选子期间的提前搜索。
  function reply() {
    if (quick) return openingReply(R,book,st,history) || cpu.choose(st,{history,ms:quickMs});
    return cpu.choose(st,{history,ms:Infinity,maxNodes:budget});
  }
  for (let ply=0;ply<240;ply++) {
    const m=st.side===R.RED ? reply().move : challenger();
    assert.ok(R.moves(st).includes(m));
    history.push({...R.snapshot(st),m});
    R.play(st,m);
    end=R.outcome(st,history);
    if(end) break;
  }
  const outcome=!end?'未结束':end.winner===R.RED?'胜':end.winner===null?'和':'负';
  console.log(names[mode],num+1, num%2?'先手':'后手',history.length,outcome,end?.reason||'');
  if (outcome==='负') console.log(history.map(h=>R.coord(R.from(h.m))+R.coord(R.to(h.m))).join(' '));
  total[names[mode]][outcome]++;
}
for(let mode=0;mode<4;mode++) {
  total[names[mode]]={胜:0,和:0,负:0,未结束:0};
  for(let i=0;i<runs;i++) simulate(mode,i);
}
console.table(total);
