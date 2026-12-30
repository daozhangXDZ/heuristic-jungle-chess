const {test}=require('node:test');
const assert=require('node:assert/strict');
const R=require('../rules')();
const book=require('../book');
const {createPlanner,quickMs,openingReply}=require('../planner');

function state() {return {st:R.initial(),history:[]};}
function play({st,history},m) {
  assert.ok(R.moves(st).includes(m));
  const h={...R.snapshot(st),m};
  h.q=R.play(st,m);
  history.push(h);
}
function fixture(limit=2) {
  const workers=[];
  function makeWorker() {
    const fake={
      postMessage(data) { this.data=data; },
      emit(data) { this.onmessage({data}); },
      terminate() { this.stopped=true; }
    };
    workers.push(fake);
    return fake;
  }
  return {workers,planner:createPlanner(R,{}, {makeWorker,limit})};
}

test('开局库的每条路径、首选着及后续主线都能逐手重放',()=>{
  for (const [key,row] of Object.entries(book)) {
    const path=key ? key.split(',').map(Number) : [];
    const game={st:R.initial(path.length%2?0:1),history:[]};
    for (const m of path) play(game,m);
    const info=openingReply(R,book,game.st,game.history);
    assert.ok(info);
    assert.equal(info.move,row[3]);
    assert.ok(info.depth>=(path.length<2 ? 14 : 13));
    assert.equal(info.safe,6);
    for (const m of row.slice(3)) play(game,m);
  }
  const wrong=R.initial(R.RED);
  R.play(wrong,R.moves(wrong)[0]);
  R.play(wrong,R.moves(wrong)[0]);
  assert.equal(openingReply(R,book,wrong,[]),null);
});

test('无论哪方先行，覆盖玩家前两手的所有合法走法',()=>{
  const keys=new Set();
  function visit({st,history},played) {
    if (st.side===R.RED) {
      const info=openingReply(R,book,st,history);
      assert.ok(info);
      keys.add(history.map(h=>h.m).join(','));
      if (played===2) return;
      play({st,history},info.move);
    }
    for (const m of R.moves(st)) {
      const child={st:R.state(st.board,st.side),history:history.slice()};
      play(child,m);
      visit(child,played+1);
    }
  }
  for (const side of [R.RED,R.BLUE]) visit({st:R.initial(side),history:[]},0);
  assert.equal(keys.size,Object.keys(book).length);
});

test('先手、后手均可命中开局库，且不启动搜索线程',()=>{
  const planner=createPlanner(R,book,{makeWorker(){throw Error('不应启动');}});
  for (const first of [R.RED,R.BLUE]) {
    const game={st:R.initial(first),history:[]};
    const reply=()=>{
      let result;
      planner.search(game.st,game.history,quickMs,null,r=>{result=r;});
      assert.equal(result?.source,'book');
      play(game,result.move);
    };
    if (first===R.RED) reply();
    for(let i=0;i<2;i++){
      const moves=R.moves(game.st);
      play(game,moves[0]);
      reply();
    }
  }
});

test('同时算多个落点，只交付实际落点的结果一次',()=>{
  const {planner,workers}=fixture(),game=state(),{st,history}=game;
  const options=R.moves(st).slice(0,3), seen=[];
  planner.prepare(st,history,options,quickMs);
  assert.equal(workers.length,2);
  play(game,options[1]);
  planner.search(st,history,quickMs,null,info=>seen.push(info));
  assert.deepEqual(workers[1].data.position,R.snapshot(st));
  workers[0].emit({result:{move:1}});
  assert.deepEqual(seen,[]);
  workers[1].emit({result:{move:2}});
  assert.deepEqual(seen,[{move:2,source:'preview'}]);
  assert.ok(workers.every(w=>!w.stopped));
});

test('新落点无需在推演队列中排队，过时消息会丢弃',()=>{
  const {planner,workers}=fixture(1), game=state(),{st,history}=game;
  const options=R.moves(st).slice(0,3), seen=[];
  planner.prepare(st,history,options,quickMs);
  play(game,options[2]);
  planner.search(st,history,quickMs,null,info=>seen.push(info));
  assert.ok(workers[0].stopped);
  assert.deepEqual(workers[1].data.position,R.snapshot(st));
  workers[0].emit({result:{move:1}});
  workers[1].emit({result:{move:3}});
  assert.deepEqual(seen,[{move:3}]);
});

test('悔棋和重开会撤销认领的后台搜索，迟到的结果不会落子',()=>{
  const {planner,workers}=fixture(),game=state(),{st,history}=game;
  const m=R.moves(st)[0], seen=[];
  planner.prepare(st,history,[m],quickMs);
  play(game,m);
  planner.search(st,history,quickMs,null,r=>seen.push(r));
  planner.cancel();
  workers[0].emit({result:{move:2}});
  assert.deepEqual(seen,[]);
  assert.ok(workers[0].stopped);
});

test('同一局面可复用已算好的应手，换档和不同重复历史要重算',()=>{
  const {planner,workers}=fixture(),game=state(),{st,history}=game;
  const m=R.moves(st)[0], seen=[];
  planner.prepare(st,history,[m],quickMs);
  workers[0].emit({result:{move:1}});
  play(game,m);
  planner.search(st,history,quickMs,null,r=>seen.push(r));
  assert.equal(seen.length,1);
  planner.search(st,history,1000,null,r=>seen.push(r));
  assert.equal(seen.length,1);
  assert.equal(workers[0].data.ms,1000);
  workers[0].emit({result:{move:2}});
  const actual=R.snapshot(st);
  for(const [i,t] of [[0,1],[42,35],[1,0],[35,42]])play(game,i<<6|t);
  assert.deepEqual(R.snapshot(st),actual);
  planner.search(st,history,quickMs,null,r=>seen.push(r));
  assert.equal(seen.length,2);
  workers[0].emit({result:{move:3}});
  assert.equal(seen.at(-1).move,3);
});

test('吃子后仅发送不可逆走法之后的局面历史',()=>{
  const {planner,workers}=fixture(1);
  const game={st:R.state(Object.assign(new Uint8Array(63),{21:3,28:10,35:15})),history:[]};
  play(game,21<<6|28);
  planner.search(game.st,game.history,quickMs,null,()=>{});
  assert.equal(workers[0].data.history.length,0);
  planner.cancel();
});

test('换选棋子后，旧推演及时让出线程，过期消息不能覆盖新应手',()=>{
  const {planner,workers}=fixture(1),game=state(),{st,history}=game;
  const a=R.moves(st)[0], b=R.moves(st).find(m=>m>>6!==a>>6);
  const seen=[];
  planner.prepare(st,history,[a],quickMs);
  planner.prepare(st,history,[b],quickMs);
  assert.equal(workers.length,2);
  assert.ok(workers[0].stopped);
  play(game,b);
  planner.search(st,history,quickMs,null,result=>seen.push(result.move));
  workers[0].emit({result:{move:100}});
  assert.deepEqual(seen,[]);
  workers[1].emit({result:{move:200}});
  assert.deepEqual(seen,[200]);
});

test('已经有足够深的完整层时，回选原棋子可立即使用原来的推演',()=>{
  const {planner,workers}=fixture(1),game=state(),{st,history}=game;
  const [a,b]=R.moves(st);
  planner.prepare(st,history,[a],quickMs);
  workers[0].emit({info:{move:111,depth:9,ms:quickMs+1}});
  planner.prepare(st,history,[b],quickMs);
  assert.ok(workers[0].stopped);
  play(game,a);
  let hit;
  planner.search(st,history,quickMs,null,result=>hit=result);
  assert.equal(hit?.source,'preview');
  assert.equal(hit.move,111);
  assert.equal(hit.depth,9);
});
