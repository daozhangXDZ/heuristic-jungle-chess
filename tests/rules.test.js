const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../rules')();
const position = (pieces, side=0) => R.state(Object.assign(new Uint8Array(63),pieces),side);
const can = (st,i,t) => R.moves(st).includes(i<<6|t);

test('初始布局与前四层完整走法计数', () => {
  const st = R.initial();
  assert.equal(st.count,16);
  for (let p=1; p<=8; p++) assert.equal(st.pos[p]+st.pos[p+8],62);
  function perft(depth) {
    if (!depth) return 1;
    let n=0;
    for (const m of R.moves(st)) {
      const q=R.play(st,m);
      n+=perft(depth-1);
      R.undo(st,m,q);
    }
    return n;
  }
  assert.deepEqual([1,2,3,4].map(perft),[24,576,12240,260099]);
  assert.deepEqual(st,R.initial());
});

test('各等级陆地吃子、陷阱、兽穴、禁止斜线与友军互吃',()=>{
  for (let a=1;a<=8;a++) for (let b=1;b<=8;b++) {
    const expected = a===1 ? b===8 || b===1 : a===8 ? b!==1 : a>=b;
    assert.equal(can(position({8:a,9:8+b}),8,9),expected);
    assert.equal(can(position({51:a,52:8+b}),51,52),true);
    assert.equal(can(position({51:a,52:b}),51,52),false);
    assert.equal(can(position({9:a,10:8+b}),9,10),expected);
  }
  assert.equal(can(position({52:3}),52,59),false);
  assert.equal(can(position({10:2}),10,3),true);
  assert.equal(can(position({10:2}),10,18),false);
  assert.equal(can(position({0:2}),0,1),true);
  assert.equal(can(position({6:2}),6,7),false);
  const s=position({10:2,16:15});
  R.play(s,10<<6|3);
  assert.deepEqual(R.outcome(s),{winner:0,reason:'den'});
});

test('水陆不能隔岸吃子，只有鼠能下水和在水中互吃',()=>{
  assert.ok(can(position({21:1}),21,22));
  assert.ok(can(position({22:1}),22,21));
  assert.ok(can(position({22:1,23:9}),22,23));
  assert.ok(!can(position({21:1,22:9}),21,22));
  assert.ok(!can(position({22:1,21:16}),22,21));
  assert.ok(!can(position({22:1,21:9}),22,21));
  for (let p=2;p<=8;p++) assert.ok(!can(position({21:p}),21,22));
});

test('狮虎横跳、竖跳、跳吃与任一方鼠阻跳',()=>{
  for (const p of [6,7]) {
    for (const [i,t,water] of [[15,43,[22,29,36]],[21,24,[22,23]],[34,31,[32,33]]]) {
      assert.ok(can(position({[i]:p,[t]:14}),i,t));
      assert.ok(!can(position({[i]:p,[t]:16}),i,t));
      for (const j of water) for (const q of [1,9]) {
        assert.ok(!can(position({[i]:p,[j]:q}),i,t));
      }
    }
  }
  assert.ok(!can(position({21:5}),21,24));
});

test('无子、封锁、三次重复、换手后不误判',()=>{
  assert.deepEqual(R.outcome(position({2:12})),{winner:1,reason:'captured'});
  assert.deepEqual(R.outcome(position({0:2,1:11,7:13})),{winner:1,reason:'blocked'});
  const st=position({0:2,62:12}), history=[];
  for (let i=0;i<2;i++) {
    for(const [a,b] of [[0,1],[62,61],[1,0],[61,62]]) {
      assert.equal(R.outcome(st,history),null);
      history.push(R.snapshot(st));
      R.play(st,a<<6|b);
    }
  }
  assert.deepEqual(R.outcome(st,history),{winner:null,reason:'repeat'});
  assert.equal(R.outcome(R.state(st.board,1),history),null);
});

// 不使用引擎邻接表，按格子坐标独立计算合法走法。
function reference(st) {
  const result=[];
  const river = (x,y) => (x===1||x===2||x===4||x===5) && y>=3 && y<=5;
  const b=st.board;
  for(let i=0;i<63;i++) {
    const p=b[i]-8*st.side;
    if(p<1||p>8) continue;
    for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]) {
      let x=i%7+dx,y=(i/7|0)+dy;
      if (x<0||y<0||x>6||y>8) continue;
      if (p===6 || p===7) {
        while (river(x,y) && b[y*7+x]===0) {x+=dx;y+=dy;}
      }
      if(p!==1 && river(x,y))continue;
      const t=y*7+x;
      if(t===(st.side?3:59))continue;
      if(b[t]) {
        const q=b[t]-8*(1-st.side);
        if(q<1||q>8||river(x,y)!==river(i%7,i/7|0))continue;
        if(!(st.side?[2,4,10]:[52,58,60]).includes(t)) {
          if (p===8 && q===1 || p<q && !(p===1 && q===8))continue;
        }
      }
      result.push(i*64+t);
    }
  }
  return result.sort((a,b)=>a-b);
}

test('随机合法对局逐步对照参考实现，检查落子、撤销和局面键',()=>{
  let seed=58;
  for(let game=0;game<60;game++) {
    const st=R.initial(game%2),undo=[];
    for(let ply=0;ply<150;ply++) {
      if(R.outcome(st)) break;
      const moves=R.moves(st).sort((a,b)=>a-b);
      assert.deepEqual(moves,reference(st));
      const m=moves[(seed=seed*16807%2147483647)%moves.length];
      undo.push([m,R.play(st,m)]);
      assert.deepEqual(st,R.state(st.board,st.side));
    }
    while(undo.length)R.undo(st,...undo.pop());
    assert.deepEqual(st,R.initial(game%2));
  }
});
