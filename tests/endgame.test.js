const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../rules')();
const eg = require('../endgame')(R);
const position = (pieces, side=0) => R.state(Object.assign(new Uint8Array(63),pieces),side);

test('残局吃光最后一枚即胜，双方都适用',()=>{
  for (const side of [0,1]) {
    // 放在相邻的陆地，排除直接进穴。
    const p=side*8;
    const board=position({16:p+6,17:9-p,44:p+3},side);
    const result=eg.solve(board);
    assert.equal(result.move,16<<6|17);
    assert.equal(result.score,29999);
    assert.equal(result.proof,'tablebase');
  }
});

test('遇到历史中已经出现两次的局面，逆推将其视为和棋边界',()=>{
  const st=position({17:1,48:15});
  const before=eg.solve(st);
  assert.equal(before.score,29997);
  const next=R.state(st.board,st.side);
  R.play(next,before.move);
  const history=[R.snapshot(next),R.snapshot(next)];
  const after=eg.solve(st,history);
  assert.ok(after.score<before.score);
  if (after.move===before.move) assert.equal(after.score,0);
  assert.equal(eg.solve(st).score,before.score);
});

// 用逐局面走棋的正向递推式，复核反向图传播的每一个值和胜负距离。
// 对手有必败后继时取最短胜距，所有后继都必胜时取最长败距，否则必须为和。
function checkAll(ids) {
  const st=position({}), list=new Uint16Array(8);
  let db, count=0;
  function check() {
    if (!db) db=eg.build(st);
    const n=R.generate(st,list);
    let best=n?-32767:-1;
    for(let j=0;j<n;j++) {
      const m=list[j],q=R.play(st,m);
      const next=st.board[R.DEN[st.side]]||!R.generate(st,[]) ? -1 : db.probe(st);
      R.undo(st,m,q);
      const v=next===0?0:next<0?1-next:-1-next;
      if (v>0) {
        if(best<=0||v<best)best=v;
      } else if(best<=0) {
        if(v===0||best===0)best=0;
        else if(best===-32767||v<best)best=v;
      }
    }
    if (best!==db.probe(st)) assert.fail(JSON.stringify({ids,st,best,actual:db.probe(st)}));
    count++;
  }
  function place(j) {
    if (j===ids.length) {
      st.side=0; check();
      st.side=1; check();
      return;
    }
    const p=ids[j];
    for(let i=0;i<63;i++) {
      if (i===3||i===59||st.board[i]|| (R.water[i] && (p!==1 && p!==9)))continue;
      st.pos[p]=i;st.board[i]=p;st.count++;
      place(j+1);
      st.pos[p]=-1;st.board[i]=0;st.count--;
    }
  }
  place(0);
  return count;
}

test('穷举核对所有双子局面，含双鼠水战和双方行棋次序',t=>{
  let count=0;
  for(let p=1;p<=8;p++)for(let q=9;q<=16;q++)count+=checkAll([p,q]);
  t.diagnostic('核对双子局面 '+count+' 个');
});
test('三子局面抽取两组物种，逐个核对所有位置',t=>{
  t.diagnostic('核对三子局面 '+(checkAll([1,6,9])+checkAll([8,10,15]))+' 个');
});
if (process.env.ALL_ENDGAMES === '1') {
  test('完整核对所有 448 种三子组合',t=>{
    let count=0;
    for(let a=1;a<=7;a++) for(let b=a+1;b<=8;b++) for(let c=1;c<=8;c++){
      count+=checkAll([a,b,c+8]);
      count+=checkAll([c,a+8,b+8]);
    }
    t.diagnostic('核对三子局面 '+count+' 个');
  });
}
