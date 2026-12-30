(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const R = createRules(), endgame = createEndgame(R), engine = createEngine(R, endgame);
  const pics = Array.from(document.querySelectorAll('.pieces img'), img => img.src);
  const signed = x => x > 0 ? '+' + x : String(x).replace('-', '−');
  const sideName = side => side === R.BLUE ? '蓝方' : '红方';
  const describe = (st, m) => R.names[R.rank[st.board[m >> 6]]] + R.coord(m >> 6) + '→' + R.coord(m & 63);

  function position(key, plies = 12) {
    if (key === 'guard' || key === 'end') {
      const cells = key === 'guard' ? { 10:8, 11:9, 15:15, 43:7, 41:1 } : { 44:8, 24:9, 35:15 };
      return R.state(Object.assign(new Uint8Array(63), cells), R.RED);
    }
    const st = R.initial();
    const steps = 'A3B3 A7B7 A1A2 C7D7 A2A3 B8C8 A3A4 F8E8 A4A5 D7D6 A5A6 B7B6'.split(' ');
    for (const step of steps.slice(0, plies)) {
      const m = R.moves(st).find(m => R.coord(m >> 6) + R.coord(m & 63) === step);
      if (m === undefined) throw Error('走法不合法 ' + step);
      R.play(st, m);
    }
    const b = st.board.slice();
    if (key === 'bank') { b[15] = 9; b[22] = 0; }
    return R.state(b, st.side);
  }
  function el(tag, cls, content = '') {
    const x = document.createElement(tag);
    x.className = cls;
    x.textContent = content;
    return x;
  }
  function grid(box, small, draw) {
    const rows = small ? 2 : 9, cols = small ? 4 : 7, shift = small ? 14 : 0;
    box.style.setProperty('--cols', cols);
    box.replaceChildren();
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = shift + r * 7 + c, cell = el('div', 'cell'), sq = R.coord(i);
      if (r === 0) cell.append(el('span', 'col', sq[0]));
      if (c === 0) cell.append(el('span', 'row', sq[1]));
      draw(cell, i, sq);
      box.append(cell);
    }
  }
  function board(box, st, mark = [], jumpDemo = false) {
    const places = [];
    grid(box, box === $('crop'), (cell, i, sq) => {
      const p = st.board[i], rank = R.rank[p];
      let content = R.water[i] ? '河' : '陆地';
      if (R.water[i]) cell.classList.add('river');
      if (box === $('crop') && i === 15 && !p) cell.append(el('span', 'trail', '↓'));
      if (R.DEN.includes(i) || R.trap[i] >= 0) {
        const den = R.DEN.includes(i);
        content = sideName(den ? R.DEN.indexOf(i) : R.trap[i]) + (den ? '兽穴' : '陷阱');
        cell.classList.add(den ? 'den' : 'trap');
        if (!p) cell.append(el('span', 'tile', den ? '穴' : '◇'));
      }
      if (p) {
        const token = el('div', R.team[p] === R.RED ? 'token red' : 'token blue');
        const img = el('img', 'face');
        img.alt = '';
        img.src = pics[rank - 1];
        token.append(img);
        cell.append(token);
        content += '，' + sideName(R.team[p]) + R.names[rank];
        places.push(sideName(R.team[p]) + R.names[rank] + sq);
      }
      cell.title = sq + ' ' + content;
      if (mark.includes(i)) cell.classList.add('marked');
    });
    if (jumpDemo) {
      const legal = R.moves(st).includes((21 << 6) | 24);
      box.append(el('span', legal ? 'path' : 'stop', legal ? '' : '×'));
      places.push(legal ? '蓝虎可以跳河吃豹' : '红鼠阻止蓝虎跳河');
    }
    box.setAttribute('aria-label', places.join('，'));
  }
  function buttons(attr, initial, apply) {
    const group = document.querySelectorAll('[data-' + attr + ']');
    function update(key) {
      for (const b of group) b.setAttribute('aria-pressed', b.dataset[attr] === key);
      apply(key);
    }
    for (const b of group) b.addEventListener('click', () => update(b.dataset[attr]));
    update(initial);
  }

  buttons('rat', 'water', key => {
    const st = position(key), canJump = R.moves(st).includes((21 << 6) | 24);
    for (const box of [$('crop'), $('example')]) board(box, st, [st.pos[9]], true);
    $('jump-note').textContent = canJump ? '蓝虎可以吃豹' : '蓝虎不能跳';
    const score = signed(engine.evaluate(st));
    $('eval').textContent = score;
    $('eval-calc').textContent = (canJump ? '6,844 − 7,085' : '6,748 − 7,239') + ' + 7 = ' + score;
    $('eval-note').textContent = canJump
      ? '红鼠在岸上。蓝虎多出一条跨河路线，可以直接吃掉 D6 的红豹。'
      : '红鼠挡住跳河路线。蓝虎只剩上下两步，红豹暂时安全。';
  });
  function weight() {
    const w = Number($('water-weight').value);
    $('weight-label').textContent = w + ' 分';
    $('weight-seg').style.width = 100 * w / (118 + w) + '%';
    $('weight-result').textContent = '水域 ' + w + ' 分 + 其他 118 分 = 蓝方减少 ' + (118 + w) + ' 分。';
  }
  $('water-weight').addEventListener('input', weight);
  $('weight-reset').onclick = () => { $('water-weight').value = 132; weight(); };
  weight();

  buttons('species', '6', key => {
    // 复用引擎的邻接表。图上只计算蓝方一种棋子到红方兽穴的距离。
    const d = new Int16Array(63).fill(-1), q = [R.DEN[R.RED]];
    d[q[0]] = 0;
    for (let j = 0; j < q.length; j++) {
      const a = q[j], index = 64 * Number(key) + a;
      for (let k = index * 4; k < R.end[index]; k++) {
        const t = R.targets[k];
        if (d[t] < 0) { d[t] = d[a] + 1; q.push(t); }
      }
    }
    grid($('dist-map'), false, (cell, i, sq) => {
      const n = d[i], desc = n < 0 ? '不可站' : n + ' 手';
      cell.append(el('span', 'dist', n < 0 ? '—' : n));
      cell.title = sq + '　' + desc;
      if (n < 0) cell.classList.add('unreachable');
      else {
        cell.style.backgroundColor = 'hsl(162, ' + (62 - n * 3) + '%, ' + Math.min(96,19 + n * 6.7) + '%)';
        if (n <= 4) cell.style.color = 'white';
      }
      if (i === 21) cell.classList.add('marked');
    });
    $('dist-out').textContent = d[21] + ' 手';
    $('dist-note').textContent = {
      1: '鼠可以一直向右游到 D6，每过一格都算一手，之后还要向上走三手。',
      6: '虎能从 A6 一步跳到 D6，再走三步进穴。一次跳跃省下两手。',
      8: '象得先往上绕开河道，例如先走到 A7，再经 D7 去兽穴。'
    }[key];
    $('dist-map').setAttribute('aria-label', '蓝' + R.names[key] + '从 A6 到 D9 最少 ' + d[21] + ' 手');
  });

  // 教学树使用固定叶值，逐个访问。未访问的值不参与取最小值。
  let first = 'A';
  function tree() {
    const data = { A:[80,32,60], B:[12,104,70] };
    let best = -Infinity, pick, visited = 0;
    $('branches').replaceChildren();
    for (const key of first === 'A' ? 'AB' : 'BA') {
      let low = Infinity, cut = false;
      const box = el('div', 'branch'), leaves = el('div', 'leaves');
      for (const v of data[key]) {
        const leaf = el('span', cut ? 'pruned' : '', signed(v));
        if (!cut) { low = Math.min(v, low); visited++; }
        else leaf.title = '已剪枝，实际无需计算';
        leaves.append(leaf);
        if ($('ab').checked && low <= best) cut = true;
      }
      box.append(el('b', '', key + '　红方取小'), leaves, el('div', '', key + (cut ? ' ≤ ' : ' = ') + signed(low)));
      $('branches').append(box);
      if (low > best) { best = low; pick = key; }
    }
    $('root-value').textContent = pick + '　' + signed(best);
    $('visited').textContent = '检查 ' + visited + ' / 6 个叶节点';
    $('tree-text').textContent = !$('ab').checked
      ? '关闭剪枝后，两边各算三次。红方会给 A 留下 +32，给 B 留下 +12，所以蓝方选择 A。'
      : first === 'A'
        ? 'A 的最差结果是 +32。B 的第一个回答就能把蓝方压到 +12，红方还有可能找到更低的分数。B 无法超过 A，可以跳过两次评估。'
        : '先算 B，蓝方只能先确保 +12。A 的三个回答都高于 +12，必须全部看完才知道最小值是 +32。';
  }
  buttons('first', 'A', key => { first = key; tree(); });
  $('ab').onchange = tree;

  // 把游戏同一份工厂函数发到 Worker。每次创建独立的规则、缓存和残局表。
  function runSearch({ st, mode }) {
    const rules = createRules(), ai = createEngine(rules, createEndgame(rules)), layers = [];
    const opts = mode === 'quick' ? { ms:90 } : { ms:Infinity, depth:8 };
    if (mode === 'compare') opts.maxNodes = 2000000;
    const result = ai.choose(st, { ...opts, progress:info => layers.push(info) });
    return { result, layers };
  }
  function offThread(data, weight) {
    return new Promise((resolve, reject) => {
      let ai = createEngine.toString();
      if (data.mode === 'compare') {
        // 只在实验线程的副本里替换这一项。源码结构改变时，提示重新校对手册。
        const term = 'water[i] ? 132 : 0';
        if (ai.split(term).length !== 2) throw Error('引擎水域参数已更改');
        ai = ai.replace(term, 'water[i] ? ' + weight + ' : 0');
      }
      const source = [createRules,createEndgame,ai,runSearch].map(f => f.toString()).join('\n');
      const blob = new Blob([source, '\nonmessage=e=>postMessage(runSearch(e.data));'], {type:'text/javascript'});
      const url = URL.createObjectURL(blob);
      let worker;
      try { worker = new Worker(url); }
      finally { URL.revokeObjectURL(url); }
      worker.onmessage = ev => { worker.terminate(); resolve(ev.data); };
      worker.onerror = ev => { ev.preventDefault(); worker.terminate(); reject(Error(ev.message)); };
      worker.postMessage(data);
    });
  }

  const cases = $('lab-case'), mode = $('lab-mode'), run = $('run');
  const labDefault = $('lab-note').textContent;
  const prompts = {
    bank:['试试蓝虎会走哪一步', '红鼠在 B7，蓝方静态分为 −234。蓝虎能否利用眼前的机会扭转局势？'],
    water:['跳河被挡，换谁出动？', '红鼠占据 B6，蓝方静态分降到 −484。试试在同样的搜索条件下，蓝方会怎样调整。'],
    guard:['先吃狮，还是先守穴？', '蓝象已在 D8，红狮能跳河吃蓝狮，红鼠也能吃蓝象。哪条路线会让对手下一手就赢？'],
    end:['三子残局能否取胜？', '剩下红鼠、红狮和蓝象。程序会枚举这一组合的合法局面并逆推，算出胜负和到终局的手数。']
  };
  let frames, ply, priorMode = 'fixed';
  function replay(n) {
    ply = n;
    const frame = frames[n];
    board($('lab-board'), frame, frame.mark);
    $('ply').textContent = n + ' / ' + (frames.length - 1);
    $('prev').disabled = n === 0;
    $('next').disabled = n === frames.length - 1;
    $('lab-side').textContent = (n ? '第 ' + n + ' 手后 · ' : '初始局面 · ') + sideName(frame.side) + '走棋';
    [...$('line').children].forEach((b, j) => b.setAttribute('aria-pressed', j + 1 === n));
  }
  function resetLab() {
    const key = cases.value, solved = key === 'end';
    if (solved && !mode.disabled) {
      priorMode = mode.value;
      mode.add(new Option('残局逆推', 'exact'));
      mode.value = 'exact';
    } else if (!solved && mode.disabled) {
      mode.querySelector('[value="exact"]').remove();
      mode.value = priorMode;
    }
    mode.disabled = solved;
    $('trace').hidden = $('lab-stats').hidden = true;
    $('trace').querySelector('tbody').replaceChildren();
    $('line').replaceChildren();
    $('lab-result').textContent = prompts[key][0];
    $('lab-explain').textContent = prompts[key][1];
    $('lab-note').textContent = labDefault;
    frames = [position(key)];
    replay(0);
  }
  $('prev').onclick = () => replay(ply - 1);
  $('next').onclick = () => replay(ply + 1);
  cases.onchange = mode.onchange = resetLab;
  document.querySelector('[data-case="guard"]').onclick = () => {
    if (!run.disabled) { cases.value = 'guard'; resetLab(); }
  };
  function showLine(info) {
    const st = position(cases.value), solved = info.proof === 'tablebase';
    const label = solved ? '残局逆推' : '第 ' + info.depth + ' 层';
    const score = signed(info.score), who = sideName(st.side);
    $('lab-result').textContent = label + ' · ' + describe(st, info.move);
    $('lab-explain').textContent = solved
      ? who + '在双方最优应对下 ' + info.depth + ' 手可胜，得分 ' + score + '。求解器返回第一手和胜距。'
      : who + '搜索分为 ' + score + '。' + (Math.abs(info.score) >= 29000
        ? '本层搜到了' + (info.score > 0 ? '获胜' : '失利') + '的路线。'
        : '图中可以逐手回放这层推演的主线。');
    const names = info.variation?.length ? info.variation : [describe(st, info.move)];
    $('line').replaceChildren();
    frames = [R.snapshot(st)];
    for (const name of names) {
      const m = R.moves(st).find(m => describe(st, m) === name);
      if (m === undefined) throw Error('主线走法不合法 ' + name);
      const n = frames.length;
      const button = el('button', st.side ? 'red-text' : 'blue-text', n + '  ' + name);
      button.onclick = () => replay(n);
      $('line').append(button);
      R.play(st, m);
      frames.push({ ...R.snapshot(st), mark:[m >> 6, m & 63] });
    }
    for (const b of $('trace').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', Number(b.value) === info.depth);
    }
    replay(0);
  }
  function results({result, layers}) {
    const solved = result.proof === 'tablebase';
    const stats = $('lab-stats');
    stats.hidden = false;
    stats.replaceChildren();
    for (const [k,v] of [
      [solved ? '胜距' : '完成深度', result.depth + (solved ? ' 手' : ' 层')],
      [solved ? '枚举局面' : '总节点', result.nodes.toLocaleString('en-US')],
      ['总耗时', result.ms.toFixed(1) + ' ms']
    ]) {
      const item = el('div', '', k);
      item.append(el('b', '', v));
      stats.append(item);
    }
    const tbody = $('trace').querySelector('tbody');
    $('trace').hidden = !layers.length;
    for (const info of layers) {
      const row = tbody.insertRow();
      row.insertCell().textContent = info.depth;
      const button = el('button', '', describe(frames[0], info.move));
      button.value = info.depth;
      button.setAttribute('aria-label', '回放第 ' + info.depth + ' 层 ' + button.textContent);
      button.onclick = () => showLine(info);
      row.insertCell().append(button);
      for (const text of [signed(info.score), info.nodes.toLocaleString('en-US'), info.ms.toFixed(1)]) {
        const cell = row.insertCell();
        cell.className = 'num';
        cell.textContent = text;
      }
    }
    $('lab-note').textContent = solved
      ? '枚举局面数是本次构建的残局表包含的合法状态数。这里的耗时包含构表。'
      : '点击表中首选走法可回放该层的前六手。统计框显示整次搜索，包括超时时未完成的工作。表中只列已完成的层，节点和毫秒均为累计值。';
    showLine(result);
  }
  run.onclick = async () => {
    resetLab();
    cases.disabled = mode.disabled = run.disabled = true;
    run.textContent = '推演中…';
    const data = { st:R.snapshot(frames[0]), mode:mode.value };
    try {
      const answer = await offThread(data).catch(() => runSearch(data));
      results(answer);
    } catch (error) {
      $('lab-result').textContent = '本次推演未能完成';
      $('lab-explain').textContent = error.message;
    } finally {
      run.disabled = cases.disabled = false;
      mode.disabled = cases.value === 'end';
      run.textContent = '运行推演';
    }
  };
  resetLab();

  $('compare').onclick = async () => {
    const button = $('compare'), note = $('compared');
    button.disabled = true;
    const settings = [0,48,132,264];
    let count = 0, matched = 0;
    try {
      for (const [i,w] of settings.entries()) {
        const row = $('comparison').tBodies[0].rows[i];
        for (let j = 0; j < 2; j++) {
          note.textContent = '正在复算第 ' + (count + 1) + ' / 8 个局面…';
          const st = position('water', 11 + j);
          const { result } = await offThread({ st:R.snapshot(st), mode:'compare' }, w);
          const cell = row.cells[1 + j], move = describe(st,result.move);
          const answer = move[0] + ' ' + move.slice(1) + '　' + signed(result.score);
          if (!cell.dataset.expected) cell.dataset.expected = cell.textContent;
          const ok = result.depth === 8 && answer === cell.dataset.expected;
          cell.textContent = answer;
          cell.append(el('small', ok ? 'matched' : 'red-text', (ok ? '✓ ' : '与记录不同 ') + result.nodes.toLocaleString('en-US') + ' 节点'));
          if (ok) matched++;
          count++;
        }
      }
      note.textContent = matched + ' / 8 次的走法与分数和记录一致。';
    } catch (error) {
      note.textContent = '无法复算，请使用支持本地 Worker 的浏览器。' + error.message;
    } finally { button.disabled = false; }
  };

  // search 和 guard 是引擎内部函数，按函数声明所在的缩进提取原文。
  const visible = { createRules, createEndgame, createEngine, createPlanner, openingReply,
    generate:R.generate, build:endgame.build, evaluate:engine.evaluate, choose:engine.choose };
  function showSource() {
    const key = $('fn').value;
    if (visible[key]) $('source').textContent = visible[key].toString();
    else {
      const lines = createEngine.toString().split('\n');
      const i = lines.findIndex(s => s.startsWith('  function ' + key + '('));
      const j = lines.indexOf('  }', i);
      $('source').textContent = lines.slice(i,j+1).map(s => s.slice(2)).join('\n');
    }
    $('source').parentElement.scrollTo(0, 0);
  }
  $('fn').onchange = showSource;
  showSource();
  let collapsed = [];
  $('print').onclick = () => window.print();
  window.addEventListener('beforeprint', () => {
    collapsed = [...document.querySelectorAll('details:not([open])')];
    for (const item of collapsed) item.open = true;
  });
  window.addEventListener('afterprint', () => { for (const item of collapsed) item.open = false; });

  const toc = $('contents'), links = [...toc.querySelectorAll('a:not(.back)')];
  const sections = links.map(link => document.querySelector(link.hash));
  let active;
  function updateReading() {
    const total = document.documentElement.scrollHeight - innerHeight;
    $('progress').style.transform = 'scaleX(' + Math.max(0,Math.min(1,scrollY / total)) + ')';
    let next = 0;
    for (let j = 0; j < sections.length; j++) if (sections[j].getBoundingClientRect().top < 155) next = j;
    if (active === next) return;
    if (active != null) links[active].removeAttribute('aria-current');
    const link = links[active = next];
    link.setAttribute('aria-current', 'location');
    if (toc.scrollWidth > toc.clientWidth) toc.scrollLeft = link.offsetLeft - (toc.clientWidth - link.offsetWidth) / 2;
  }
  window.addEventListener('scroll', updateReading, {passive:true});
  window.addEventListener('resize', updateReading);
  document.addEventListener('toggle', updateReading, true);
  updateReading();
})();
