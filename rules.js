// 蓝方 1..8，红方 9..16。空格为 0，棋盘按左上到右下编号为 0..62。
// 一步棋只需 12 位，高 6 位是起点，低 6 位是终点。界面、搜索与残局库共用规则。
function createRules() {
  'use strict';
  const BLUE = 0, RED = 1, DEN = [59, 3], TRAPS = [[52, 58, 60], [10, 2, 4]];
  const names = ' 鼠猫狗狼豹虎狮象';
  const team = new Int8Array(17).fill(-1), rank = new Uint8Array(17);
  const water = new Uint8Array(63), trap = new Int8Array(63).fill(-1);
  const targets = new Int8Array(17 * 256).fill(-1);
  const jump = new Int8Array(targets.length);
  const end = new Uint16Array(17 * 64);
  const edible = new Uint8Array(17 * 17);
  const from = m => m >> 6, to = m => m & 63;
  const coord = i => 'ABCDEFG'[i % 7] + (9 - Math.floor(i / 7));
  for (const side of [BLUE, RED]) for (const i of TRAPS[side]) trap[i] = side;
  for (let i = 21; i < 42; i++) water[i] = +(i % 7 % 3 !== 0);

  // 把格子的邻接关系（包括跳河后的落点）预先展开。实战只需再检查河中是否有鼠。
  for (let p = 1; p <= 16; p++) {
    const s = team[p] = (p - 1) >> 3;
    const r = rank[p] = p - 8 * s;
    for (let i = 0; i < 63; i++) {
      if (water[i] && r !== 1) continue;
      let k = p * 256 + i * 4;
      for (const step of [-7, 7, -1, 1]) {
        if ((i % 7 === 6 && step === 1) || (i % 7 === 0 && step === -1)) continue;
        let t = i + step, skip = 0;
        if (t < 0 || t > 62 || t === DEN[s]) continue;
        if (water[t] && r !== 1) {
          if (r !== 6 && r !== 7) continue;
          skip = step;
          while (water[t]) t += step;
        }
        targets[k] = t;
        jump[k++] = skip;
      }
      end[p*64+i] = k;
    }
  }
  for (let p = 1; p <= 16; p++) {
    for (let q = 1; q <= 16; q++) {
      const a = rank[p], b = rank[q];
      edible[p * 17 + q] = +(team[p] !== team[q] &&
        (a === 1 && b === 8 || a >= b && !(a === 8 && b === 1)));
    }
  }

  // k 已编码物种、出发格、方向。预先算好落点上 17 种占用情况，
  // 实战只需查表，再对确实跳河的边检查河中是否有鼠。
  const landing = new Uint8Array(targets.length * 17);
  for (let k=256; k<targets.length; k++) {
    const t=targets[k], i=(k>>2)&63, p=k>>8;
    if (t<0) continue;
    landing[k*17]=1;
    if (water[t] !== water[i]) continue;
    for (let q=1; q<=16; q++) {
      landing[k*17+q] = +(team[p] !== team[q] && (trap[t] === team[p] || edible[p*17+q]));
    }
  }
  function blocked(board,i,step) {
    // 横跳越过两格水，竖跳越过三格水。
    return board[i+step] || board[i+2*step] || (Math.abs(step)===7 && board[i+3*step]);
  }
  function canLand(board,p,i,k) {
    return !!landing[k*17+board[targets[k]]] && !(jump[k] && blocked(board,i,jump[k]));
  }

  function generate(st, list, start = 0) {
    const base = st.side * 8, b=st.board;
    let n = start;
    for (let p = base + 1; p <= base + 8; p++) {
      const i = st.pos[p];
      if (i < 0) continue;
      const idx=p*64+i, last=end[idx];
      for (let k=idx*4; k<last; k++) {
        const t=targets[k];
        if (!landing[k*17+b[t]] || (jump[k] && blocked(b,i,jump[k]))) continue;
        if (!list) return 1; // 只问是否有路可走，找到第一步就能结束。
        list[n++] = (i << 6) | t;
      }
    }
    return n - start;
  }
  const scratch = new Uint16Array(32);
  function moves(st) {
    const n = generate(st, scratch);
    return Array.from(scratch.subarray(0,n));
  }

  // 两条 32 位增量键供置换表使用。实际对局判重直接比较完整局面。
  const a = new Int32Array(17 * 64), b = new Int32Array(a.length);
  let seed = 0x3164e55b;
  function nextKey() {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    // 乘法混合打散相邻伪随机数之间的线性关系。
    return Math.imul(seed, 0x9e3779b1) ^ (seed >>> 16);
  }
  for (let i = 64; i < a.length; i++) {
    a[i] = nextKey();
    b[i] = nextKey();
  }
  function state(cells, side = BLUE) {
    const board = Uint8Array.from(cells), pos = new Int8Array(17).fill(-1);
    let key = -side, lock = -side, count = 0;
    for (let i = 0; i < 63; i++) {
      const p = board[i];
      if (!p) continue;
      pos[p] = i;
      count++;
      key ^= a[p * 64 + i];
      lock ^= b[p * 64 + i];
    }
    return { board, pos, key, lock, side, count };
  }
  function initial(side = BLUE) {
    const board = new Uint8Array(63);
    const start = [0, 14, 12, 8, 18, 16, 6, 0, 20];
    for (let r = 1; r <= 8; r++) {
      board[start[r]] = r + 8;
      board[62 - start[r]] = r;
    }
    return state(board, side);
  }
  function flip(st, p, i, t, q) {
    const x = p * 64 + i, y = p * 64 + t, z = q * 64 + t;
    st.key = ~(st.key ^ a[x] ^ a[y] ^ a[z]);
    st.lock = ~(st.lock ^ b[x] ^ b[y] ^ b[z]);
    st.side ^= 1;
  }
  function play(st, m) {
    const i = m >> 6, t = m & 63, p = st.board[i], q = st.board[t];
    flip(st, p, i, t, q);
    st.board[i] = 0;
    st.board[t] = p;
    st.pos[p] = t;
    if (q) { st.pos[q] = -1; st.count--; }
    return q;
  }
  function undo(st, m, q) {
    const i = m >> 6, t = m & 63, p = st.board[t];
    flip(st, p, i, t, q);
    st.board[t] = q;
    st.board[i] = p;
    st.pos[p] = i;
    if (q) { st.pos[q] = t; st.count++; }
  }
  const snapshot = st => ({ board: st.board.slice(), side: st.side });
  const same = (st, item) => st.side === item.side && st.board.every((p,i) => p === item.board[i]);
  // history 不包含当前局面。吃子不可逆，调用方可以截去上一次吃子之前的历史。
  function outcome(st, history = []) {
    if (st.board[DEN[st.side]]) return { winner: 1 - st.side, reason: 'den' };
    if (!generate(st)) {
      const alive = st.pos.subarray(8 * st.side + 1, 8 * st.side + 9).some(i => i >= 0);
      return { winner: 1 - st.side, reason: alive ? 'blocked' : 'captured' };
    }
    if (history.filter(h => same(st, h)).length >= 2) return { winner: null, reason: 'repeat' };
    return null;
  }
  return { BLUE, RED, DEN, TRAPS, names, team, rank, water, trap, targets, end, jump, edible, landing, blocked,
    from, to, coord, state, initial, snapshot, canLand, generate, moves, play, undo, outcome };
}
if (typeof module !== 'undefined') module.exports = createRules;
