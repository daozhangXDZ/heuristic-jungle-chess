// 三子及以下的完整逆推。只解本局仍在场的物种组合，其中也包含吃子后的子局面。
// 这里没有估值、哈希碰撞、深度上限或时间截断。所有合法后继都参与传播。
function createEndgame(R) {
  'use strict';
  const { team, rank, water, DEN, generate, play, undo } = R;
  const cache=new Map();
  // 将查询函数放在建图作用域外。缓存只保留胜负表和坐标映射，
  // 避免闭包把整张逆向图也一起保留在每个工作线程里。
  function indexer(ids,step) {
    return s=>{
      let x=s.side;
      for (let j=0;j<ids.length;j++) x+=step[ids[j]]*(s.pos[ids[j]]&63);
      return x;
    };
  }
  function lookup(result,index) {
    return s=>result[index(s)];
  }
  function build(st, history = []) {
    const ids = [];
    for (let p = 1; p <= 16; p++) if (st.pos[p] >= 0) ids.push(p);
    if (ids.length > 3 || !ids.some(p => p < 9) || !ids.some(p => p > 8)) {
      throw new RangeError('逆推需要双方都有棋子且总数最多为三。');
    }
    // 每枚棋子占 6 位，63 表示已被吃。最低位是走棋方，编码一一对应。
    const step = new Int32Array(17);
    let size = 2;
    for (const id of ids) { step[id] = size; size *= 64; }
    const index=indexer(ids,step);
    // 已经出现两次的局面再进入即和棋。单次出现不会改变胜负，因强制胜的
    // 策略可让剩余胜距严格递减，从而在必胜路径上从不重复任何局面。
    const seen = new Map();
    for (const h of [...history, st]) {
      const s = R.state(h.board, h.side);
      if (s.count !== ids.length || ids.some(p => s.pos[p] < 0)) continue;
      const x = index(s);
      seen.set(x, (seen.get(x) || 0) + 1);
    }
    const blocked = [...seen].filter(e => e[1] >= 2).map(e => e[0]).sort((a,b) => a-b);
    const key = ids.join(',') + '/' + blocked.join(',');
    if (cache.has(key)) return cache.get(key);
    const draw = new Uint8Array(size);
    for (const id of blocked) draw[id] = 1;

    // 邻接表方向为 子局面 -> 所有能走到这里的父局面。
    const head = new Int32Array(size).fill(-1);
    // 每个物种只枚举实际可站的格子，加一表示被吃。固定一组位置后，
    // 双方着法总数至多是棋子数的四倍，逆向边按这个上界分配。
    const squares=ids.map(p=>{
      const cells=[];
      for (let t=0;t<63;t++) {
        if (t!==DEN[0] && t!==DEN[1] && (!water[t] || rank[p]===1)) cells.push(t);
      }
      return cells;
    });
    const capacity=squares.reduce((n,a)=>n*(a.length+1),4*ids.length);
    const parent=new Int32Array(capacity), next=new Int32Array(capacity);
    const result = new Int16Array(size), left = new Uint8Array(size);
    const queue = new Int32Array(size);
    const work = R.state(new Uint8Array(63)), list = new Uint16Array(8);
    let edges = 0, n = 0, positions = 0;
    function visit(x, side, opponentCount) {
      positions++;
      if (draw[x]) return;
      work.side = side;
      const count = generate(work, list);
      if (!count) {
        result[x] = -1; // 当下已无棋可走
        queue[n++] = x;
        return;
      }
      left[x] = count;
      for (let j = 0; j < count; j++) {
        const src = list[j] >> 6, dst = list[j] & 63;
        const p = work.board[src], q = work.board[dst];
        if (dst === DEN[1-side] || (q && opponentCount === 1)) {
          result[x] = 2; // 一步进穴或吃光
          return;
        }
        const y = (x ^ 1) + (dst - src) * step[p] + (63 - dst) * step[q];
        parent[edges] = x;
        next[edges] = head[y];
        head[y] = edges++;
      }
    }
    function place(j, x, blue, red) {
      if (j === ids.length) {
        if (blue && red) {
          visit(x, 0, red);
          visit(x + 1, 1, blue);
        }
        return;
      }
      const p = ids[j], side = team[p];
      const cells=squares[j];
      for (let k=0;k<cells.length;k++) {
        const t=cells[k];
        if (work.board[t]) continue;
        work.board[t] = p;
        work.pos[p] = t;
        place(j+1, x+t*step[p], blue+1-side, red+side);
        work.board[t] = 0;
      }
      work.pos[p] = -1;
      place(j+1, x+63*step[p], blue, red);
    }
    place(0, 0, 0, 0);
    for (let x = 0; x < size; x++) if (result[x] === 2) queue[n++] = x;
    // 按距离从近到远传播。只要有一个后继必败，本节点就必胜。
    // 只有每个后继都必胜，本节点才必败。剩下的环都能保和。
    for (let j = 0; j < n; j++) {
      const y = queue[j], value = result[y];
      for (let e = head[y]; e !== -1; e = next[e]) {
        const x = parent[e];
        if (result[x]) continue;
        if (value < 0) result[x] = 1 - value;
        else if (--left[x] === 0) result[x] = -value - 1;
        else continue;
        queue[n++] = x;
      }
    }
    const db={ key, positions, solved:n, probe:lookup(result,index) };
    if (cache.size>=4) cache.delete(cache.keys().next().value);
    cache.set(key,db);
    return db;
  }
  function solve(st, history = []) {
    const db = build(st, history);
    let best = -Infinity, move = 0;
    for (const m of R.moves(st)) {
      const q = play(st, m);
      // 2 对 1 吃完最后一枚后，场上还剩两枚同色棋，不能只检查总数。
      const v = st.board[DEN[st.side]] || !generate(st) ? -1 : db.probe(st);
      // 正数取最快胜，负数取最慢败，0 能保和。
      const score = v === 0 ? 0 : v < 0 ? 30000 + v : -30000 + v;
      undo(st, m, q);
      if (score > best) { best = score; move = m; }
    }
    return { move, score: best, depth: best ? 30000 - Math.abs(best) : 0,
      nodes: db.positions, proof: 'tablebase' };
  }
  return { solve, build };
}
if (typeof module !== 'undefined') module.exports = createEndgame;
