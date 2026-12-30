// 游戏层的应手调度。选子后提前搜索所有合法落点，正式落子后才采用对应结果。
const QUICK_MS = 90;

function openingReply(R, book, st, history) {
  if (st.side !== R.RED || history.length > 4) return null;
  const row = book[history.map(h=>h.m).join(',')];
  if (!row) return null;
  // 开局库只接受从标准开局逐手走来的完整线路。自定义局面一律走实时搜索。
  const s = R.initial(history.length%2 ? R.BLUE : R.RED);
  const same = other => other.side===s.side && s.board.every((p,i)=>p===other.board[i]);
  for (const h of history) {
    if (!same(h) || !R.moves(s).includes(h.m)) return null;
    R.play(s,h.m);
  }
  if (!same(st)) return null;
  const [depth,nodes,score,...moves] = row;
  const variation=[];
  for (const m of moves) {
    if (!R.moves(s).includes(m)) return null;
    const p=s.board[m>>6];
    variation.push(R.names[R.rank[p]]+R.coord(m>>6)+'→'+R.coord(m&63));
    R.play(s,m);
  }
  return {move:moves[0], depth,nodes,score,variation,safe:6,source:'book',ms:0};
}

function createPlanner(R, book, config={}) {
  const cores = globalThis.navigator?.hardwareConcurrency || 2;
  const limit = config.limit ?? (cores>=8 ? 4 : cores>=4 ? 2 : 1);
  const slots=[], cache=new Map();
  let pending=[], current=null, workerURL, noWorkers=false, local, fallbackTimer;
  function newWorker() {
    if (config.makeWorker) return config.makeWorker();
    if (!workerURL) {
      // Blob 让直接双击 HTML 的 file:// 环境也能使用工作线程。
      const code = [createRules,createEndgame,createEngine].map(f=>f.toString()).join('\n')+
        '\nconst r=createRules(),engine=createEngine(r,createEndgame(r));'+
        'onmessage=({data})=>{ const {position,history,ms}=data;'+
        'const result=engine.choose(position,{ms,history,progress:info=>postMessage({info})});'+
        'postMessage({result}); };';
      workerURL=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    }
    return new Worker(workerURL);
  }

  // 相同棋盘也可能有不同的三次重复判定。缓存与局面、完整走法记录、预算绑定。
  function taskFor(st,history,ms) {
    const key = [ms,st.side,st.board.join('.'),history.map(h=>h.m).join('.')].join('/');
    // 吃子后不可能再回到之前的局面，无需把无关历史复制到线程。
    const start = history.findLastIndex(h=>h.q)+1;
    return { key, ms, position:R.snapshot(st), history:history.slice(start).map(R.snapshot) };
  }
  function remember(task,result) {
    if (!result) return;
    if (cache.size>=64) cache.delete(cache.keys().next().value);
    cache.set(task.key,result);
  }
  function deliver(task,result) {
    if (task!==current) return;
    current=null;
    clearTimeout(task.timer);
    task.delivered=true;
    remember(task,result);
    task.done(result);
  }
  function complete(slot,result) {
    const task=slot.task;
    slot.task=null;
    if (task.preview && result) result.source='preview';
    if (task===current) deliver(task,result);
    else if (!task.delivered) remember(task,result);
    pump();
  }
  function discard(slot) {
    slot.worker?.terminate();
    slot.worker=slot.task=null;
  }
  function runLocal(task) {
    fallbackTimer=setTimeout(()=>{
      if (task!==current) return;
      local ??= createEngine(R,createEndgame(R));
      deliver(task,local.choose(task.position,{history:task.history,ms:task.ms}));
    },0);
  }
  function launch(slot,task) {
    slot.task=task;
    task.start=performance.now();
    function failed() {
      if (slot.task!==task) return;
      noWorkers=true;
      pending=[];
      discard(slot);
      if (current===task) runLocal(task);
    }
    try {
      const worker=slot.worker ??= newWorker();
      worker.onerror=failed;
      worker.onmessage=({data})=>{
        if (slot.task!==task) return;
        if (data.info) {
          task.info=data.info;
          if (current===task) {
            task.progress?.(data.info);
            if (task.preview && performance.now()-task.start>=task.ms) useCompletedLayer(task);
          }
        } else complete(slot,data.result);
      };
      // 有思考余量时多搜几层。已实际落子时，最多等到极速档的正常预算。
      const ms=task.preview ? 480 : task.ms;
      worker.postMessage({position:task.position,history:task.history,ms});
    } catch { failed(); }
  }
  function idleSlot() {
    const free=slots.find(s=>!s.task);
    if (free || slots.length>=limit) return free;
    const slot={};
    slots.push(slot);
    return slot;
  }
  function pump() {
    while (pending.length && !noWorkers) {
      const slot=idleSlot();
      if (!slot) break;
      launch(slot,pending.shift());
    }
  }
  function useCompletedLayer(task) {
    // 只采用已经完整搜索过的层，线程后续的消息不能造成重复落子。
    if (current===task && task.info) deliver(task,{...task.info,source:'preview'});
  }
  function prepare(st,history,moves,ms) {
    if (noWorkers || current || ms!==QUICK_MS || st.side!==R.BLUE || st.count<=4) return;
    pending=[];
    const wanted=new Set();
    for (const m of moves) {
      const child=R.state(st.board,st.side);
      const q=R.play(child,m);
      const path=[...history,{...R.snapshot(st),m,q}];
      if (openingReply(R,book,child,path) || R.outcome(child,path)) continue;
      const task=taskFor(child,path,ms);
      wanted.add(task.key);
      if (cache.has(task.key) || slots.some(s=>s.task?.key===task.key)) continue;
      task.preview=true;
      pending.push(task);
    }
    pump();
    // 快速换棋子时，优先给新落点腾出线程。已有完整层的推演可以留作回选。
    for (const slot of slots) {
      if (!pending.length) break;
      const task=slot.task;
      if (!task?.preview || wanted.has(task.key)) continue;
      if (!task.delivered && task.info && task.info.ms>=ms) remember(task,{...task.info,source:'preview'});
      discard(slot);
      pump();
    }
  }
  function search(st,history,ms,progress,done) {
    pending=[];
    const bookHit=ms===QUICK_MS && openingReply(R,book,st,history);
    if (bookHit) return done(bookHit);
    const t=taskFor(st,history,ms), hit=cache.get(t.key);
    if (hit) return done({...hit,source:hit.source || 'cache'});
    const running=slots.find(s=>s.task?.key===t.key);
    const task=current=running ? running.task : t;
    task.progress=progress;
    task.done=done;
    if (running) {
      const remaining = ms-(performance.now()-task.start);
      if (remaining<=0 && task.info) useCompletedLayer(task);
      else task.timer=setTimeout(()=>useCompletedLayer(task),Math.max(0,remaining));
      return;
    }
    if (noWorkers) return runLocal(task);
    // 真正的落子始终优先，不能排在推测着法的后面等。
    const slot=idleSlot() || slots.at(-1);
    if (slot.task) discard(slot);
    launch(slot,task);
  }
  function cancel() {
    clearTimeout(fallbackTimer);
    clearTimeout(current?.timer);
    pending=[];
    current=null;
    for (const slot of slots) if (slot.task) discard(slot);
  }
  return { prepare,search,cancel };
}

if (typeof module !== 'undefined') module.exports={quickMs:QUICK_MS,createPlanner,openingReply};
