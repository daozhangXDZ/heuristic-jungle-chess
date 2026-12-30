// 无模型、无联网、无随机降级。只读取轮到自己时的公开棋盘与对局历史。
function createEngine(R, endgame) {
  'use strict';
  const { team, rank, water, trap, targets, end, jump, landing, blocked, DEN, TRAPS, generate, play, undo } = R;
  const WIN = 30000, MATE = 29000, INF = 31000, MAXPLY = 96, TABLE = 1 << 19;
  const EXACT = 1, LOWER = 2, UPPER = 3, TIMEOUT = {};
  const material = [0, 730, 255, 305, 370, 460, 1110, 1490, 1450];
  const advance = [0, 510, 180, 133, 102, 78, 53, 34, 22, 13, 7, 3, 0, 0, 0];
  const value = new Int16Array(17), pst = new Int16Array(17 * 64);
  const distance = new Uint8Array(17 * 64).fill(99);
  const guards = [], approach = [new Uint8Array(63), new Uint8Array(63)];
  const basePoints = new Int16Array(17*64), captureGain = new Int16Array(17*17);
  const raid = new Uint8Array(17*64);
  // support 按过河协攻的棋子数查表。control 的下标为守方人数 + 4 × 攻方人数。
  const support = new Int16Array([0, 20, 181, 340, 505, 585, 650, 700, 720]);
  const control = new Int16Array([-36,40,65,67, -230,-74,24,0, -375,-340,0,0, -530]);
  const occupancy = [new Uint8Array(17),new Uint8Array(17)];
  const near = new Uint8Array(64 * 64);
  for (let a = 0; a < 63; a++) for (let b = 0; b < 63; b++) {
    near[a*64+b] = Math.abs(a%7-b%7) + Math.abs((a/7|0)-(b/7|0));
  }
  for (const s of [0,1]) {
    for (const t of TRAPS[s]) {
      guards[t] = [];
      for (let a = 0; a < 63; a++) {
        if (a !== DEN[s] && near[t*64+a] === 1) {
          guards[t].push(a);
          approach[s][a]++;
        }
      }
    }
  }
  // 先在空棋盘上从兽穴反向广搜。虎狮的一跳算一步，鼠可以抄水路。
  for (let p = 1; p <= 16; p++) {
    const side = team[p], r = rank[p], base = 64*p;
    value[p] = material[r];
    occupancy[side][p]=1;
    occupancy[1-side][p]=4;
    for(let q=1; q<=16; q++) {
      const victim = material[rank[q]];
      captureGain[17*p+q] = victim + Math.max(0,victim-value[p]);
    }
    const q = [DEN[1-side]];
    distance[base + q[0]] = 0;
    for (let j = 0; j < q.length; j++) {
      const i = q[j], first = base * 4 + i * 4;
      for (let k = first; k < first+4 && targets[k] >= 0; k++) {
        const t = targets[k];
        if (distance[base+t] === 99) {
          distance[base+t] = 1 + distance[base+i];
          q.push(t);
        }
      }
    }
    for (const i of q) {
      const d = distance[base+i], middle = 3-Math.abs(3-i%7);
      const home = approach[side][i], far = approach[1-side][i];
      const row=side ? 8-(i/7|0) : i/7|0;
      // 鼠留在河里能挡狮虎。走上对岸但仍远离兽穴时，不把它算作协攻的主力。
      raid[base+i]=+(row<=2 && (r!==1 || d<=3));
      const incursion = row<=2 ? (d<=4 ? 199 : 111) : row===3 ? 72 : row===4 ? 34 : 0;
      pst[base+i] = advance[d] + middle*9 + far*19
        + (r===7 || r===6 ? incursion : r===8 ? (row>=6 ? middle*29 : 0) : incursion>>2)
        + (home ? home*(r <= 4 ? 18 : 9) : 0)
        + (water[i] ? 132 : 0) - (trap[i] === side ? 56 : 0);
      basePoints[base+i] = value[p]+pst[base+i];
    }
  }
  function defended(board, t, s) {
    const next = guards[t];
    for (let j = 0; j < next.length; j++) if (team[board[next[j]]] === s) return true;
    return false;
  }
  function invader(board, s) {
    const ts = TRAPS[s], enemy = 1-s;
    if (team[board[ts[0]]] === enemy) return ts[0];
    if (team[board[ts[1]]] === enemy) return ts[1];
    if (team[board[ts[2]]] === enemy) return ts[2];
    return -1;
  }

  // 估值以轮到走的一方为正。象在敌鼠阵亡后升值，鼠失去克制目标后降值。
  // 守穴看三个陷阱各有几个接应点。越接近残局，抢先到达兽穴越重要。
  // 静态估值时本来就要数可走的格子。顺便记下吃子和冲穴，避免在叶节点
  // 再生成、再丢弃全部普通走法。无棋可走和有棋但无战术着要分开处理。
  let tacticalCount = 0, danger = 0;
  function evaluate(st, startAt = MAXPLY*32) {
    const b = st.board, pos = st.pos;
    let score = 0, n = startAt, hasMove = false;
    danger = 0;
    for (let s = 0; s < 2; s++) {
      const start = s*8, enemy = 1-s, other = 8*enemy;
      let points = 0, closest = 16, second = 16, pressure = 0, threat = 0, attackers=0;
      const opposingElephant = pos[other+8], opposingRat = pos[other+1];
      for (let p = start + 1; p <= start+8; p++) {
        const i = pos[p];
        if (i < 0) continue;
        const r = rank[p], idx = p*64+i, d = distance[idx];
        points += basePoints[idx];
        attackers += raid[idx];
        if (d < closest) { second = closest; closest = d; }
        else if (d < second) second = d;
        if (r === 8) {
          if (opposingRat < 0) points += 485;
          else points -= Math.max(0, 6-near[i*64+opposingRat])*26;
          // 大象压制对手的狮、虎，尤其要封住跳河落点。
          const lion = pos[other+7], tiger = pos[other+6];
          if (lion >= 0) points += Math.max(0, 10-near[i*64+lion])*29;
          if (tiger >= 0) points += Math.max(0, 10-near[i*64+tiger])*18;
        } else if (r === 1) {
          if (opposingElephant < 0) points -= 432;
          else points += Math.max(0, 9-near[i*64+opposingElephant])*14;
        } else if (r === 7 && pos[other+7] < 0) points += 81;

        let exits = 0;
        const last = end[idx];
        for (let k = idx*4; k < last; k++) {
          const t = targets[k], q = b[t];
          if (!landing[k*17+q] || (jump[k] && blocked(b,i,jump[k]))) continue;
          if (q) {
            const gain = captureGain[17*p+q];
            if (gain > threat) threat = gain;
            pressure += 12;
          }
          exits++;
          const rush = trap[t] === enemy && !defended(b,t,enemy);
          if (rush) {
            points += 325;
            if (s !== st.side) danger = 2;
          }
          if ((q || rush) && s === st.side) stack[n++] = (i<<6)|t;
        }
        if (exits && s === st.side) hasMove=true;
        points += exits * (r >= 6 ? 7 : 4);
        if (!exits) points -= 35;
      }
      // 数每个陷阱周边的攻守人数。双兽能轮流送入陷阱，再吃掉被迫应战的守军。
      const map=occupancy[s], a=TRAPS[s][0], c=TRAPS[s][1], e=TRAPS[s][2], dir=s?7:-7;
      points += support[attackers]
        + control[map[b[a+dir]]+map[b[a-1]]+map[b[a+1]]]
        + control[map[b[c+dir]]+map[b[c-1]]]
        + control[map[b[e+dir]]+map[b[e+1]]];
      const urgency = st.count <= 6 ? 3 : 1;
      if (s !== st.side && threat && !danger) danger=1;
      points += pressure + (threat * (s === st.side ? 0.112 : 0.065) | 0);
      points += urgency * (Math.max(0, 9-closest)*19 + Math.max(0, 7-second)*10);
      score += s === st.side ? points : -points;
    }
    tacticalCount = hasMove ? n-startAt : -1;
    return score + 7;
  }

  // 防守复核独立于估值。逐着验证：假设我先走一步，敌方是否存在一条
  // 无论我怎样应对都能在限定手数内获胜的路线？敌方只需一招奏效，
  // 我方只需一招解围。这里使用完整局面核对重复，不用置换表或深度缩减。
  const bad = new Uint8Array(4096);
  const proofList = new Uint16Array(32 * 7);
  const proofPath = Array.from({length:7}, () => new Int8Array(17));
  const samePos = (a,b) => {
    for (let i=1; i<=16; i++) if (a[i] !== b[i]) return false;
    return true;
  };
  // 安全的提前结束条件。敌人即使在空棋盘上也来不及进穴，并且我方有
  // 2k 个起点、落点互不相交的非跳跃走法。对手每次最多破坏其中一个，
  // 我方每次用掉一个，k 次进攻后仍有棋可走。找不足时照常穷举。
  function canSurvive(st, k) {
    const attacker = st.side*8, defender = 8-attacker;
    for (let p=attacker+1; p<=attacker+8; p++) {
      const i=st.pos[p];
      if (i>=0 && distance[p*64+i]<=k) return false;
    }
    let lo=0, hi=0, needed=2*k;
    for (let p=defender+1; p<=defender+8; p++) {
      const i=st.pos[p];
      if (i<0) continue;
      const idx=p*64+i;
      for (let a=idx*4; a<end[idx]; a++) {
        const t=targets[a], bit=1<<(t&31);
        if (jump[a] || ((t<32?lo:hi)&bit) || !landing[17*a+st.board[t]]) continue;
        if (t<32) lo|=bit;
        else hi|=bit;
        if (--needed===0) return true;
        break;
      }
    }
    return false;
  }
  function guard(st, past, limit, until) {
    const attacker = 1-st.side;
    const unsafe = [], moves = R.moves(st);
    proofPath[0].set(st.pos);
    function forced(ply) {
      if ((++nodes & 2047) === 0 && performance.now() >= until) throw TIMEOUT;
      const attacking = st.side === attacker;
      if (st.board[DEN[st.side]]) return !attacking;
      if (ply === limit) return !attacking && !generate(st);
      if (attacking && canSurvive(st,(limit-ply+1)>>1)) return false;
      const start = 32*ply, n = generate(st,proofList,start);
      if (!n) return !attacking;
      let seen = 0;
      for (let i=seenBuckets[st.key&65535]?past.length-1:-1; i>=0; i--) {
        if (past[i].side === st.side && past[i].key === st.key &&
            samePos(st.pos,past[i].pos) && ++seen === 2) return false;
      }
      for (let i=ply-4; i>=0; i-=2) {
        if (samePos(st.pos,proofPath[i]) && ++seen === 2) return false;
      }
      if (invader(st.board,1-st.side) >= 0) return attacking;
      proofPath[ply].set(st.pos);
      for (let j=start; j<start+n; j++) {
        const m = proofList[j], q = play(st,m);
        const win = forced(ply+1);
        undo(st,m,q);
        if (attacking === win) return win;
      }
      return !attacking;
    }
    for (const m of moves) {
      if (bad[m]) { unsafe.push(m); continue; }
      const q=play(st,m);
      if (forced(1)) unsafe.push(m);
      undo(st,m,q);
    }
    // 如果所有着法都输，仍由主搜索决定如何尽量延迟失败。
    if (unsafe.length === moves.length) return 0;
    for (const m of unsafe) bad[m]=1;
    return moves.length-unsafe.length;
  }

  // 置换表存的是分值的上下界或精确值。将杀棋距离换算到当前节点以便复用。
  const ttK = new Int32Array(TABLE), ttL = new Int32Array(TABLE);
  const ttV = new Int16Array(TABLE), ttM = new Uint16Array(TABLE);
  const ttD = new Int8Array(TABLE), ttF = new Uint8Array(TABLE);
  // 只缓存与走棋历史无关的静态分数和战术着。重复和胜负仍在缓存前检查。
  const LEAVES = 1 << 17;
  const leafA = new Int32Array(LEAVES), leafB = new Int32Array(LEAVES);
  const leafV = new Int16Array(LEAVES), leafN = new Int8Array(LEAVES).fill(-2);
  const leafDanger = new Uint8Array(LEAVES);
  const leafMoves = new Uint16Array(LEAVES*4);
  const stack = new Uint16Array((MAXPLY+1)*32), order = new Int32Array(MAXPLY*32);
  const pvMoves = new Uint16Array(6 * 6);
  const killer = new Uint16Array(MAXPLY * 2), historyScore = new Int32Array(8192);
  const reply = new Uint16Array(17*64), previous = new Uint16Array(MAXPLY);
  const reduce = new Uint8Array(64*32);
  for (let d=3;d<64;d++) for (let k=2;k<32;k++) {
    reduce[d*32+k] = Math.min(d-2, Math.floor(0.62 + Math.log(d)*Math.log(k+1)/1.64));
  }
  const pathA = new Int32Array(MAXPLY), pathB = new Int32Array(MAXPLY);
  const seenBuckets = new Uint8Array(65536);
  let pastA, pastB, deadline, nodes, rootMove, maxNodes, iteration;
  let fourIds = [], subgames = new Map();
  function threeLeft(st, ply) {
    // 四子局面吃成三子时，之前不可能出现过这个局面，直接接入完整残局库。
    let key = 0;
    for (const p of fourIds) if (st.pos[p]>=0) key |= 1 << (p-1);
    if (!(key & 255) || !(key & 65280)) return -WIN+ply;
    let db = subgames.get(key);
    if (!db) {
      db = endgame.build(st);
      subgames.set(key,db);
    }
    const v=db.probe(st);
    return v>0 ? WIN-ply-v+1 : v<0 ? -WIN+ply-v-1 : 0;
  }
  function repeated(st, ply) {
    let count = 0;
    for (let j = ply-4; j >= 0; j -= 2) {
      if (pathA[j] === st.key && pathB[j] === st.lock && ++count === 2) return true;
    }
    if (!seenBuckets[st.key&65535]) return false;
    for (let j = pastA.length-1; j >= 0; j--) {
      if (pastA[j] === st.key && pastB[j] === st.lock && ++count === 2) return true;
    }
    return false;
  }
  function pick(i, end) {
    let top = i;
    for (let j = i+1; j < end; j++) if (order[j] > order[top]) top = j;
    const m = stack[top];
    stack[top] = stack[i]; order[top] = order[i];
    stack[i] = m;
    return m;
  }
  function reward(st, m, depth, ply, end) {
    const base = st.side*4096, j = base + m, bonus = Math.min(1800, 25*depth*depth);
    historyScore[j] += bonus - ((bonus*historyScore[j]) >> 14);
    if (ply) reply[previous[ply]]=m;
    const malus=bonus>>1;
    for (let k=ply*32;k<end;k++) {
      const other=stack[k];
      if (!st.board[other&63]) historyScore[base+other]-=malus+((malus*historyScore[base+other])>>14);
    }
    if (killer[ply*2] !== m) {
      killer[ply*2+1] = killer[ply*2];
      killer[ply*2] = m;
    }
  }
  function staticScore(st,start) {
    const slot=st.key & (LEAVES-1);
    if (leafN[slot] !== -2 && leafA[slot] === st.key && leafB[slot] === st.lock) {
      tacticalCount=leafN[slot];
      danger=leafDanger[slot];
      for (let j=0;j<tacticalCount;j++) stack[start+j] = leafMoves[slot*4+j];
      return leafV[slot];
    }
    const score=evaluate(st,start);
    if (tacticalCount<=4) {
      leafA[slot]=st.key; leafB[slot]=st.lock;
      leafV[slot]=score; leafN[slot]=tacticalCount; leafDanger[slot]=danger;
      for (let j=0;j<tacticalCount;j++) leafMoves[slot*4+j]=stack[start+j];
    }
    return score;
  }
  // 核心：递归问“走完这步，对手最强的反击能得几分？”取负后比较。
  // 若对手已经有更好的选择（达到 beta），余下分支无需再算。
  // 深度耗尽仍算完吃子、冲穴和强制防守，避免把一串交换只看一半。
  function search(st, depth, alpha, beta, ply) {
    if ((++nodes & 1023) === 0 && iteration > 1 && (nodes >= maxNodes || performance.now() >= deadline)) throw TIMEOUT;
    if (ply < 6) pvMoves[ply*6] = 0;
    const s = st.side, b = st.board, enemy = 1-s;
    if (b[DEN[s]]) return -WIN + ply;
    if (st.count === 3 && fourIds.length === 4) return threeLeft(st,ply);
    const winFrom = invader(b, enemy);
    if (ply && repeated(st,ply)) return 0;
    if (winFrom >= 0) {
      if (ply < 6) pvMoves[ply*6] = (winFrom << 6) | DEN[enemy];
      if (!ply) rootMove = pvMoves[0];
      return WIN-ply-1;
    }
    if (ply >= MAXPLY-1) return evaluate(st);
    const mustTake = invader(b,s);
    const quiet = depth <= 0, pv = beta > alpha + 1;
    const idx = st.key & (TABLE - 1), original = alpha;
    let hint = 0;
    if (ttF[idx] && ttK[idx] === st.key && ttL[idx] === st.lock) {
      hint = ttM[idx];
      if (!pv && ttD[idx] >= depth) {
        const v = ttV[idx], score = v >= MATE ? v-ply : v <= -MATE ? v+ply : v;
        if (ttF[idx] === EXACT || (ttF[idx] === LOWER ? score >= beta : score <= alpha)) return score;
      }
    }
    const start = ply * 32;
    let best = -INF, bestMove = 0, n = start, length, urgent = false, quietLimit=32;
    if (quiet && mustTake < 0) {
      best=staticScore(st,start);
      length=tacticalCount;
      if (length < 0) return -WIN+ply;
      // 对方下一步能踏进无人防守的陷阱时，静止估分会漏算调兵守穴。
      urgent=danger===2 && depth>=-2;
      if (urgent) {
        length=generate(st,stack,start);
        best=-INF;
      } else {
        if (!length || best >= beta) return best;
        if (best > alpha) alpha = best;
      }
    } else {
      // 只在浅层旁支用静态分缩减候选。对面有吃子或冲穴机会时，保留全部应手。
      if (!pv && mustTake<0 && depth<=3 && st.count>=9 && Math.abs(beta)<MATE) {
        const v=staticScore(st,start);
        if (tacticalCount<0) return -WIN+ply;
        if (!danger && v >= beta+72*depth) return v;
        if (!danger && Math.abs(alpha)<MATE) {
          quietLimit = v+100*depth<alpha ? 2 : 3+depth*depth*2;
        }
        urgent=danger===2;
      }
      length = generate(st, stack, start);
      if (!length) return -WIN + ply;
    }
    pathA[ply] = st.key;
    pathB[ply] = st.lock;
    const counter=reply[previous[ply]];
    for (let j = start; j < start+length; j++) {
      const m = stack[j], t = m & 63, i = m >> 6;
      const q = b[t], p = b[i], check = trap[t] === enemy;
      if (!ply && bad[m]) continue;
      // 敌子已在我方穴旁。除直接获胜和达成三次重复外，必须吃掉它。
      if (mustTake >= 0 && t !== mustTake) {
        play(st,m);
        const draw = repeated(st,ply+1);
        undo(st,m,q);
        if (!draw) continue;
      }
      stack[n] = m;
      let weight;
      if (m === hint) weight = 1000000;
      else if (check && !defended(b,t,enemy)) weight = 800000;
      else if (q) weight = 100000 + value[q]*16 - value[p];
      else if (m === killer[ply*2]) weight = 80000;
      else if (m === killer[ply*2+1]) weight = 70000;
      else if (m === counter) weight = 60000;
      else weight = historyScore[s*4096+m] + pst[p*64+t] - pst[p*64+i];
      order[n++] = weight;
    }
    if (mustTake >= 0 && n === start) {
      if (!ply) rootMove = stack[start];
      return -WIN + ply + 2;
    }
    for (let j = start; j < n; j++) {
      const m = pick(j,n), t = m & 63, i = m >> 6;
      if (j-start>=quietLimit && !b[t] && trap[t]<0 && !approach[0][t] && !approach[1][t] &&
          !approach[s][i] && m!==counter && m!==killer[ply*2]) continue;
      previous[ply+1]=b[i]*64+t;
      const q = play(st,m);
      const next = mustTake >= 0 ? depth : depth-1;
      let score;
      if (j === start) score = -search(st, next, -beta, -alpha, ply+1);
      else {
        // 主变搜索：先用一个极窄窗口检验能否超越当前最好值。
        // 靠后且远离兽穴的安静着法先浅搜；能抬高分数时，必须恢复原深度复核。
        let reduction = 0;
        if (depth >= 3 && j-start >= 2 && !q && mustTake < 0 && trap[t] < 0 && !urgent) {
          reduction=reduce[depth*32+j-start];
          if (pv && (j-start<6 || reduction>1)) reduction--;
          if (approach[enemy][t] || approach[s][i] || approach[s][t]) reduction--;
          if (killer[ply*2]===m || counter===m || historyScore[s*4096+m]>3000) reduction--;
          if (reduction<0) reduction=0;
        }
        score = -search(st, next-reduction, -alpha-1, -alpha, ply+1);
        if (score > alpha && reduction) score = -search(st, next, -alpha-1, -alpha, ply+1);
        if (score > alpha && score < beta) score = -search(st, next, -beta, -alpha, ply+1);
      }
      undo(st,m,q);
      if (score > best) {
        best = score;
        bestMove = m;
        if (!ply) rootMove = m;
        // 把最佳应手前六手保留给棋谱。直接保存，避免深搜覆盖置换表时丢失后续。
        if (pv && ply<6) {
          pvMoves[ply*6] = m;
          for (let j=1; j<6-ply; j++) {
            const nextMove = pvMoves[(ply+1)*6+j-1];
            pvMoves[ply*6+j] = nextMove;
            if (!nextMove) break;
          }
        }
      }
      if (score > alpha) {
        alpha = score;
        if (alpha >= beta) {
          if (!q && !quiet) reward(st,m,depth,ply,j);
          break;
        }
      }
    }
    if (!quiet) {
      ttK[idx] = st.key; ttL[idx] = st.lock; ttM[idx] = bestMove; ttD[idx] = depth;
      ttV[idx] = best >= MATE ? best+ply : best <= -MATE ? best-ply : best;
      ttF[idx] = best <= original ? UPPER : best >= beta ? LOWER : EXACT;
    }
    return best;
  }

  function line(position, first, depth, history) {
    const s = R.state(position.board,position.side), variation = [];
    let move = first;
    const path = history.slice();
    while (variation.length < Math.min(6,depth) && R.moves(s).includes(move)) {
      const p = s.board[move>>6];
      variation.push(R.names[rank[p]]+R.coord(move>>6)+'→'+R.coord(move&63));
      path.push(R.snapshot(s));
      play(s,move);
      if (pvMoves[0]!==first || R.outcome(s,path)) break;
      move = pvMoves[variation.length];
    }
    return variation;
  }

  // 迭代加深。每一层完整算完才提交一步，时限到了就保留上一层的最优着。
  function choose(position, options = {}) {
    const start = performance.now(), st = R.state(position.board, position.side);
    const history = options.history || [];
    if (R.outcome(st, history)) return null;
    if (st.count <= 3) return { ...endgame.solve(st,history), ms: performance.now()-start };
    const past = history.map(h => R.state(h.board,h.side)).filter(h => h.count === st.count);
    pastA = past.map(h => h.key); pastB = past.map(h => h.lock);
    seenBuckets.fill(0);
    for (const key of pastA) seenBuckets[key&65535]=1;
    const ids = st.count===4 ? Array.from(st.board).filter(Boolean).sort((a,b)=>a-b) : [];
    if (ids.join() !== fourIds.join()) subgames.clear();
    fourIds = ids;
    // 历史不同，可能恰好影响三次重复。跨局只复用着法排序。
    ttF.fill(0);
    for (let j = 0; j < historyScore.length; j++) historyScore[j] >>= 2;
    killer.fill(0);
    reply.fill(0);
    nodes = 0;
    maxNodes = options.maxNodes ?? Infinity;
    const budget = options.ms ?? 90;
    deadline = start + budget;
    bad.fill(0);
    let result = null, safe = 0, choices = 0;
    if (invader(st.board,1-st.side)<0) {
      choices = guard(st,past,4,Infinity);
      if (choices) safe = 4;
      if (safe && budget >= 70 && !options.maxNodes) {
        try {
          const extra = R.state(st.board,st.side);
          const count = guard(extra,past,6,start+Math.min(240,budget*.12));
          if (count) { safe=6; choices=count; }
        } catch (e) { if (e!==TIMEOUT) throw e; }
      }
    }
    for (let d = 1; d <= (options.depth || 42); d++) {
      iteration=d;
      try {
        let low = -INF, high = INF;
        if (d >= 4) { low = result.score - 68; high = result.score + 68; }
        rootMove = 0;
        let score = search(st,d,low,high,0);
        if (score <= low || score >= high) score = search(st,d,-INF,INF,0);
        result = { move:rootMove, score, depth:d, nodes, safe,
          variation:line(st,rootMove,d,history), ms:performance.now()-start };
        if (options.progress) options.progress(result);
        if (Math.abs(score) >= MATE || performance.now() >= deadline || nodes >= maxNodes) break;
        // 已排除的着法都在有限手数内必败。只剩一种应对时，加深也不会换招。
        if (choices===1 && !options.depth && !options.maxNodes) break;
      } catch (err) {
        if (err !== TIMEOUT) throw err;
        break;
      }
    }
    return { ...result, nodes, ms:performance.now()-start };
  }
  return { choose, evaluate };
}
if (typeof module !== 'undefined') module.exports = createEngine;
