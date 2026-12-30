const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../rules')();
const engine = require('../engine')(R,require('../endgame')(R));
const position = (pieces,side=1) => R.state(Object.assign(new Uint8Array(63),pieces),side);
const choose = (st,args={}) => engine.choose(st,{ms:Infinity,maxNodes:44000,depth:8,...args});

test('有机会进穴时直接赢，即使自己也正被围攻',()=>{
  const s=position({52:10,10:8,5:14,43:4,40:9});
  const result=choose(s);
  assert.equal(result.move,52<<6|59);
  assert.equal(result.score,29999);
});
test('象进陷阱时用最弱的鼠解围，不能为跳吃狮子而丢穴',()=>{
  const s=position({10:8,11:9,15:15,43:7,41:1});
  assert.equal(choose(s).move,11<<6|10);
});
test('不能通过吃子解围时可选择立即三次重复保和',()=>{
  const s=position({10:8,0:11,14:10,34:1,46:7});
  const next=R.state(s.board,s.side), m=0<<6|1;
  R.play(next,m);
  const result=choose(s,{history:[R.snapshot(next),R.snapshot(next)]});
  assert.equal(result.move,m);
  assert.equal(Math.abs(result.score),0);
});
test('四子残局能看清吃成三子后的后果，原局面保持不变',()=>{
  const s=position({43:14,15:6,38:1,41:16});
  const old=R.state(s.board,s.side);
  const result=choose(s);
  assert.ok(R.moves(s).includes(result.move));
  assert.deepEqual(s,old);
  const a=position({8:2,9:16,35:15,41:12});
  const finish=choose(a);
  assert.equal(finish.move,9<<6|8);
});
test('优先攻入兽穴和吃光最后一子，终局不再给走法',()=>{
  const s=position({42:8,43:9,0:15});
  const result=choose(s);
  assert.equal(result.proof,'tablebase');
  assert.equal(result.move,43<<6|42);
  R.play(s,result.move);
  assert.equal(choose(s),null);
});
test('迭代只提交完整层，极短预算下仍有合法落子，输入不变',()=>{
  const s=R.initial(), history=[R.snapshot(R.initial(1))], layers=[];
  const result=choose(s,{ms:0,history,progress:info=>layers.push(info)});
  assert.ok(R.moves(s).includes(result.move));
  assert.deepEqual(s,R.initial());
  assert.equal(result.move,layers.at(-1).move);
  assert.equal(result.depth,layers.length);
  assert.ok(result.variation.length);
  assert.ok(result.safe>=4);
});

test('棋谱保留主线，所列每一手都实际合法',()=>{
  const s=R.initial(1);
  const info=choose(s,{depth:5});
  assert.equal(info.depth,5);
  assert.equal(info.variation.length,5);
  for(const line of info.variation){
    const m=R.moves(s).find(m=>R.names[R.rank[s.board[m>>6]]]+R.coord(m>>6)+'→'+R.coord(m&63)===line);
    assert.ok(m);
    R.play(s,m);
  }
});

test('独立枚举核对防守检查，在有解时不会选中四手内的必败着',()=>{
  const cases=[
    {1:3,8:13,17:8,14:1,34:15,56:7},
    {9:3,8:13,17:8,14:1,34:15,56:7},
    {17:3,8:13,20:8,14:1,34:15,56:7},
    {20:3,9:13,18:8,14:1,34:15,56:7},
    {2:8,1:9,15:6,43:14,34:1,44:5},
    {10:8,1:9,15:6,43:14,34:1,44:5}
  ];
  let critical=0;
  for(const pieces of cases){
    const s=position(pieces);
    function attackerCanWin(d) {
      const outcome=R.outcome(s);
      if(outcome) return outcome.winner===0;
      if(!d) return false;
      const challenge=m=>{
        const q=R.play(s,m);
        const forced=attackerCanWin(d-1);
        R.undo(s,m,q);
        return forced;
      };
      return s.side===R.BLUE?R.moves(s).some(challenge):R.moves(s).every(challenge);
    }
    const moves=R.moves(s);
    const safe=moves.filter(m=>{
      const q=R.play(s,m);
      const good=!attackerCanWin(3);
      R.undo(s,m,q);
      return good;
    });
    const result=choose(s,{ms:0});
    if(safe.length){
      assert.ok(safe.includes(result.move));
      if(safe.length<moves.length)critical++;
    } else assert.equal(result.safe,0);
  }
  assert.ok(critical>=2);
});

test('双兽可以轮番冲击同一陷阱，浅层也能看到强制进穴',()=>{
  const s=position({45:11,53:10,21:9,51:1,61:8,35:7});
  const info=choose(s,{depth:1});
  assert.equal(info.score,29995);
  assert.equal(info.move&63,52);
  R.play(s,info.move);
  // 只有吃掉第一枚才能挡住下一步进穴。
  const defence=51<<6|52;
  for (const m of R.moves(s)) {
    if (m===defence) continue;
    const q=R.play(s,m);
    assert.ok(R.moves(s).includes(52<<6|59));
    R.undo(s,m,q);
  }
  assert.ok(R.moves(s).includes(defence));
  R.play(s,defence);
  const recapture=choose(s,{depth:1});
  assert.equal(recapture.move,((info.move>>6)===45?53:45)<<6|52);
  assert.equal(recapture.score,29997);
});

test('双兽逼穴时先吃进攻子，避免陷阱旁的守军被逐个引开',()=>{
  const s=position({17:3,9:2,41:1,11:9,1:16,27:15,8:12});
  assert.equal(choose(s,{depth:6}).move,8<<6|9);
});

test('棋盘旋转并互换阵营后，攻守估值保持一致',()=>{
  const s=R.initial();
  let seed=27219;
  for (let i=0;i<150;i++) {
    const mirror=R.state(s.board.slice().reverse().map(p=>!p ? 0 : p>8 ? p-8 : p+8),1-s.side);
    assert.equal(engine.evaluate(s),engine.evaluate(mirror));
    const moves=R.moves(s);
    if (!moves.length) break;
    seed=seed*16807%2147483647;
    R.play(s,moves[seed%moves.length]);
    if (R.outcome(s)) break;
  }
});
