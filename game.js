(() => {
  'use strict';
  const R = createRules();
  const planner = createPlanner(R,openingBook);
  const { BLUE, RED, from, to, team, rank, names, coord } = R;
  const $ = id => document.getElementById(id);
  const grid = $('grid'), popup = $('popup'), cells = [], pieces = [null];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const prefsKey='jungle-prefs-v2';
  const opts = { ms:QUICK_MS, first:BLUE, sound:true, letters:false };
  try {
    const stored=localStorage.getItem(prefsKey);
    const prefs=JSON.parse(stored || localStorage.getItem('jungle-prefs-v1') || '{}');
    Object.assign(opts,prefs);
    // 旧版所有档位都会等至少一秒。迁移时保留其余偏好，首次启用极速。
    if (!stored || ![QUICK_MS,1000,3000,8000].includes(opts.ms)) opts.ms=QUICK_MS;
  } catch {}
  function save() {
    try { localStorage.setItem(prefsKey, JSON.stringify(opts)); } catch {}
  }
  let st, history, selected, legal, finish, job, aiInfo, deferred;
  let opening, endTimer, toastTimer, audio, drag, requestId=0;
  const animals = p => names[rank[p]];
  const asset = name => 'assets/'+name+'.webp';
  const players = [$('blue'), $('red')];
  const who = ['玩家','电脑'];
  const soundButton = $('audio');
  const squareName = i => R.DEN.includes(i) ? '兽穴' : R.trap[i] >= 0 ? '陷阱' : R.water[i] ? '河道' : '陆地';

  function toast(text, duration = 1600) {
    clearTimeout(toastTimer);
    $('toast').textContent = text;
    $('toast').classList.toggle('high',selected>=35);
    $('toast').classList.toggle('show', !!text);
    toastTimer = setTimeout(() => $('toast').classList.remove('show'), duration);
  }
  function soundIcon() {
    const label = opts.sound ? '关闭音效' : '开启音效';
    soundButton.title = label;
    soundButton.setAttribute('aria-label',label);
    soundButton.querySelector('use').setAttribute('href',opts.sound ? '#i-sound' : '#i-muted');
  }
  // Web Audio 合成短促的木质落子声；无需请求音频资源。
  function wake() {
    try {
      if (!opts.sound) return;
      if (!audio) audio = new AudioContext();
      if (audio.state === 'suspended') audio.resume();
    } catch {}
  }
  function fx(kind) {
    if (!audio || !opts.sound || audio.state !== 'running') return;
    const [hz, length, volume] = {
      click:[920,.078,.055], move:[460,.13,.14], capture:[255,.23,.19], splash:[630,.16,.1]
    }[kind];
    const t = audio.currentTime;
    for (const overtone of [1, 1.61, 2.29]) {
      const osc = audio.createOscillator(), env = audio.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(hz*overtone,t);
      osc.frequency.exponentialRampToValueAtTime(hz*overtone*(kind==='splash'?1.6:.55),t+length);
      env.gain.setValueAtTime(volume/overtone,t);
      env.gain.exponentialRampToValueAtTime(.0001,t+length/overtone);
      osc.connect(env).connect(audio.destination);
      osc.start(t); osc.stop(t+length);
    }
  }
  document.addEventListener('pointerdown',wake);
  document.addEventListener('keydown',wake);
  soundButton.onclick = () => {
    opts.sound = !opts.sound;
    soundIcon(); save(); wake(); fx('click');
  };

  function createBoard() {
    drawBoard($('board'), R);
    for (let i = 0; i < 63; i++) {
      const cell = document.createElement('button');
      cell.className = 'square';
      cell.dataset.cell = i;
      cell.tabIndex = i===42 ? 0 : -1;
      cell.onmouseenter = () => {
        const p = st.board[i];
        if (p && team[p] === BLUE && st.side === BLUE && !finish) pieces[p].classList.add('over');
      };
      cell.onmouseleave = () => pieces.forEach(el => el?.classList.remove('over'));
      cell.onclick = () => clickCell(i);
      grid.appendChild(cell);
      cells.push(cell);
    }
    for (let p = 1; p <= 16; p++) {
      const el = document.createElement('div');
      el.className = 'piece ' + (team[p] === BLUE ? 'blue' : 'red');
      el.dataset.rank = rank[p];
      el.innerHTML = '<div class="puck"><img draggable="false" alt="" src="'+asset(rank[p])+'"><b></b></div>';
      $('pieces').appendChild(el);
      pieces.push(el);
    }
    for (let j = 0; j < 23; j++) {
      const dot = document.createElement('i'), size = .1+Math.random()*.16;
      Object.assign(dot.style, { left: (j%2?77:0) + Math.random()*23+'%', top:Math.random()*110+'%',
        width:size+'em',height:size+'em',animationDuration:4+Math.random()*7+'s',animationDelay:-Math.random()*11+'s' });
      $('glints').appendChild(dot);
    }
  }
  function render() {
    const prev = history.at(-1), counts = [0,0], active = !finish && st.side === BLUE;
    const options = legal.filter(m => from(m) === selected).map(to);
    for (let p=1; p<=16; p++) {
      const el = pieces[p], i=st.pos[p];
      el.hidden = i < 0;
      if (i < 0) continue;
      counts[team[p]]++;
      el.style.left = (i%7)+'em';
      el.style.top = (i/7|0)*.92+'em';
      el.classList.toggle('selected', i === selected);
      el.classList.toggle('bathing', !!R.water[i]);
      el.querySelector('b').textContent = opts.letters ? animals(p) : rank[p];
    }
    cells.forEach((cell, i) => {
      const p = st.board[i], option = options.includes(i);
      cell.className = ['square', active && team[p]===BLUE && 'own',
        option && 'option', option && !!p && 'capture', selected===i && 'selected',
        prev && from(prev.m)===i && 'previous', prev && to(prev.m)===i && 'recent'
      ].filter(Boolean).join(' ');
      const text = coord(i)+' '+squareName(i)+(p?' · '+who[team[p]]+animals(p)+' '+rank[p]+'级':'');
      cell.setAttribute('aria-label', text + (option ? ' 可落子' : ''));
      cell.setAttribute('aria-pressed', i===selected);
      cell.title = text;
    });
    players.forEach((el,s) => {
      el.classList.toggle('active', st.side===s && !finish || finish?.winner===s);
      el.querySelector('.units b').textContent = counts[s];
      el.querySelector('.units').setAttribute('aria-label','剩余 '+counts[s]+' 枚');
      el.querySelector('.turn span').textContent = finish ? '获胜' : s===RED?'思考中…':'你的回合';
    });
    $('round').textContent = Math.ceil((history.length + (finish?0:1))/2) || 1;
    $('undo').disabled = !history.some(h => h.side===BLUE);
    $('hint').disabled = !active || job === 'hint';
    $('hint').querySelector('span').textContent = job==='hint' ? '分析中' : '提示';
    $('status').textContent = finish ? resultText() : active ? '轮到玩家，选择蓝方棋子' : '电脑思考中';
  }
  function clearSelection() {
    selected = -1;
    $('arrow').replaceChildren();
    toast('');
  }
  function select(i) {
    clearSelection();
    selected = i;
    if (i >= 0) {
      const moves = legal.filter(m=>from(m)===i);
      if (!moves.length) toast('这枚棋子暂时无路可走');
      else planner.prepare(st,history,moves,opts.ms);
    }
    render();
  }
  function clickCell(i) {
    if (finish) { showResult(); return; }
    if (st.side !== BLUE) return;
    if (job === 'hint') stopSearch();
    if (team[st.board[i]] === BLUE) {
      fx('click');
      select(selected===i ? -1 : i);
      return;
    }
    if (selected >= 0) {
      const m = (selected<<6) | i;
      if (legal.includes(m)) move(m);
      else {
        const p = st.board[selected], q = st.board[i];
        select(-1);
        if (q && R.water[selected]!==R.water[i]) toast('水陆之间不能吃子');
        else if (R.water[i] && rank[p]!==1) toast('只有鼠能入水');
        else if (i === R.DEN[BLUE]) toast('不能进入己方兽穴');
        else if (q && rank[p]===8 && rank[q]===1) toast('象不能吃鼠');
      }
    } else if (st.board[i]) toast('请选择蓝方棋子');
  }

  // 支持单击、触屏拖放和方向键。落子始终再通过同一份合法着法表。
  grid.onkeydown = ev => {
    const i = Number(ev.target.dataset.cell);
    if (ev.key === 'Escape') { select(-1); return; }
    const d = {ArrowUp:-7, ArrowDown:7, ArrowLeft:-1, ArrowRight:1}[ev.key];
    if (!d) return;
    ev.preventDefault();
    if (!cells[i+d] || (d===1 && i%7===6) || (d===-1 && i%7===0)) return;
    cells.forEach((c,j)=>c.tabIndex = i+d===j?0:-1);
    cells[i+d].focus({preventScroll:true});
  };
  grid.onpointerdown = ev => {
    const i = Number(ev.target.dataset.cell), p = st.board[i];
    if (ev.button || !ev.isPrimary || finish || st.side!==BLUE || team[p]!==BLUE) return;
    if (selected!==i && !job) planner.prepare(st,history,legal.filter(m=>from(m)===i),opts.ms);
    drag = { i, p, x:ev.clientX, y:ev.clientY, id:ev.pointerId };
  };
  grid.onpointermove = ev => {
    if (ev.pointerId !== drag?.id) return;
    const dx = ev.clientX-drag.x, dy = ev.clientY-drag.y;
    if (!drag.active) {
      if (Math.hypot(dx,dy) < 7) return;
      drag.active = true;
      grid.setPointerCapture(ev.pointerId);
      if (job==='hint') stopSearch();
      select(drag.i);
    }
    pieces[drag.p].style.transform = 'translate('+dx+'px,'+dy+'px)';
  };
  function release(ev) {
    if (ev.pointerId !== drag?.id) return;
    const {active,p,i} = drag;
    drag=null;
    if (!active) return;
    pieces[p].style.transform = '';
    const end = Number(document.elementFromPoint(ev.clientX,ev.clientY)?.dataset.cell);
    if (ev.type==='pointerup' && end!==i && legal.includes(i<<6|end) && Number.isInteger(end)) move(i<<6|end);
    else select(-1);
  }
  window.addEventListener('pointerup',release);
  window.addEventListener('pointercancel',release);

  function animate(m,p,q) {
    if (reduced.matches) return;
    const a = from(m), b = to(m), el = pieces[p];
    const x=(a%7-b%7), y=((a/7|0)-(b/7|0))*.92;
    const hop=Math.abs(x)+Math.abs(y)>1.1;
    const fast=opts.ms===QUICK_MS;
    const duration=fast ? (team[p]===BLUE ? (hop?160:100) : (hop?210:145)) : (hop?405:245);
    el.classList.add('flying');
    const motion = el.animate([
      { transform:'translate('+x+'em,'+y+'em)' },
      { transform:'translate('+x/2+'em,'+(y/2-(hop?.38:.12))+'em) scale('+(hop?1.21:1.08)+')' },
      { transform:'none' }
    ],{duration,easing:'cubic-bezier(.28,.04,.27,1)'});
    motion.onfinish = motion.oncancel = () => el.classList.remove('flying');
    if (q) {
      const captured = pieces[q].cloneNode(true);
      captured.hidden=false;
      $('pieces').appendChild(captured);
      const vanish = captured.animate([{opacity:1},{opacity:0,transform:'translateY(-.35em) scale(.45) rotate(30deg)'}],
        {delay:duration*.35,duration:fast?105:240,fill:'forwards'});
      vanish.onfinish = vanish.oncancel = () => captured.remove();
    }
    return motion;
  }
  function move(m, info=null) {
    if (!legal.includes(m) || finish) return;
    const p = st.board[from(m)], q = st.board[to(m)];
    history.push({ ...R.snapshot(st), m, p, q, info });
    R.play(st,m);
    finish = R.outcome(st,history);
    legal = finish ? [] : R.moves(st);
    pieces[p].classList.remove('over');
    clearSelection();
    render();
    const motion=animate(m,p,q);
    fx(q?'capture':R.water[to(m)]?'splash':'move');
    if (finish) {
      endTimer = setTimeout(showResult,520);
    } else if (st.side === RED) {
      requestSearch('cpu',motion);
    }
  }
  function stopSearch() {
    requestId++;
    planner.cancel();
    job = deferred = null;
    clearTimeout(endTimer);
    aiInfo = null;
  }
  function requestSearch(kind, motion) {
    const ms = kind==='hint' ? QUICK_MS : opts.ms;
    const start=performance.now(), id=++requestId;
    job=kind;
    if (kind==='cpu') aiInfo=null;
    else render();
    function report(info) {
      if (id!==requestId || kind!=='cpu') return;
      aiInfo=info;
      // 很快就会落子的场合不闪烁显示每一层。
      if (opts.ms!==QUICK_MS) players[RED].querySelector('.turn span').textContent='思考中 · '+info.depth+' 层';
    }
    function done(result) {
      if (id!==requestId || job!==kind) return;
      job=null;
      if (!result || !legal.includes(result.move)) {
        render();
        toast('未能完成计算，请重新尝试');
        return;
      }
      if (kind==='hint') {
        select(from(result.move));
        drawHint(result.move);
        toast('建议走'+animals(st.board[selected])+' · '+coord(selected)+' → '+coord(to(result.move)),2200);
        return;
      }
      aiInfo={...result,waitMs:performance.now()-start};
      const commit=()=>{
        if (id===requestId && st.side===RED) move(result.move,aiInfo);
      };
      function execute() {
        if (id!==requestId) return;
        if (popup.open) deferred=commit;
        else commit();
      }
      if (motion?.playState!=='running') return execute();
      // 两步互不占用同一格时，玩家的棋子移动过半就可以起手。
      // 追吃或占用刚腾出的格子，仍等前一枚棋子落稳。
      const last=history.at(-1).m, target=to(result.move);
      if (ms!==QUICK_MS || target===from(last) || target===to(last)) {
        motion.finished.then(execute,()=>{});
      } else {
        const left=motion.effect.getTiming().duration*0.45-(performance.now()-start);
        if (left>0) setTimeout(execute,left);
        else execute();
      }
    }
    planner.search(st,history,ms,report,done);
  }
  function drawHint(m) {
    const a=from(m), b=to(m);
    const x1=a%7*100+50,y1=(a/7|0)*92+46,x2=b%7*100+50,y2=(b/7|0)*92+46;
    const len=Math.hypot(y2-y1,x2-x1), angle=Math.atan2(y2-y1,x2-x1)*180/Math.PI;
    $('arrow').innerHTML='<g transform="translate('+x2+' '+y2+') rotate('+angle+')">'+
      '<path d="M-'+(len-32)+' -6 H-20 V-15 L0 0 -20 15 V6 H-'+(len-32)+'Z" fill="#ffe242" stroke="#865417" stroke-width="2.5" stroke-linejoin="round"/></g>';
  }
  function reset() {
    stopSearch();
    opening = opts.first;
    st = R.initial(opening);
    history = [];
    legal = R.moves(st);
    finish = null;
    clearSelection();
    render();
    if (st.side === RED) requestSearch('cpu');
  }
  function takeBack() {
    const last = history.findLastIndex(h=>h.side===BLUE);
    if (last < 0) return;
    stopSearch();
    $('pieces').getAnimations({subtree:true}).forEach(a => a.cancel());
    st = R.state(history[last].board,BLUE);
    history.length = last;
    finish = null;
    legal = R.moves(st);
    clearSelection();
    render();
    fx('click');
  }
  $('hint').onclick = () => { fx('click'); select(-1); requestSearch('hint'); };
  $('undo').onclick = takeBack;

  function modal(title,body,actions) {
    fx('click');
    $('heading').textContent = title;
    $('content').innerHTML = body;
    $('buttons').replaceChildren();
    actions.forEach(([label,run,primary])=>{
      const btn = document.createElement('button');
      btn.className = primary ? 'choice amber' : 'choice';
      btn.textContent = label;
      btn.onclick = () => { popup.close(); run?.(); };
      $('buttons').appendChild(btn);
    });
    popup.showModal();
    popup.scrollTop = 0;
  }
  popup.querySelector('.close').onclick=()=>popup.close();
  popup.onclick = e => {
    if (e.target!==popup) return;
    const rect=popup.getBoundingClientRect();
    if (e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom) popup.close();
  };
  popup.onclose = () => {
    const commit=deferred; deferred=null;
    if (commit) commit();
  };
  $('restart').onclick = () => {
    modal('重新开始','<p class="center">'+(history.length?'将结束这盘棋并清空棋谱。<br>':'')+
      '新对局由 <strong>'+who[opts.first]+'</strong> 先手。</p>',
    [['取消'],['开始新局',reset,true]]);
  };
  function riverDemo() {
    // 单独演示棋盘左侧 A7–D6，和实战共用走法判断，切换示例不会改动本局。
    const board=$('river-demo'), button=$('move-rat');
    const cells=new Uint8Array(63);
    cells[21]=6; cells[24]=13; // 蓝虎 A6、红豹 D6
    function show(onBank) {
      cells[15]=onBank ? 9 : 0;
      cells[22]=onBank ? 0 : 9;
      const canJump=R.moves(R.state(cells,BLUE)).includes(21<<6|24);
      board.classList.toggle('clear',canJump);
      board.setAttribute('aria-label','蓝虎在 A6，红豹在 D6，红鼠在'+(onBank?' B7 岸上':' B6 水中'));
      board.innerHTML=[14,15,16,17,21,22,23,24].map(i=>{
        const p=cells[i];
        return '<span class="'+(R.water[i]?'water':'')+'">'+
          (p ? '<img alt="" class="'+(team[p]===BLUE?'blue':'red')+'" src="'+asset(rank[p])+'">' : '')+'</span>';
      }).join('');
      $('river-note').textContent=canJump ? '河道空了，你的虎能跳过去吃掉我的豹。' : '我的鼠挡住了你的虎，一枚小子就保住了豹。';
      button.textContent=onBank?'让鼠回到水里':'试试让鼠上岸';
      button.onclick=()=>show(!onBank);
    }
    show(false);
  }
  function openGuide(showStrategy) {
    modal('游戏说明',$('guide').innerHTML,[[history.length || finish ? '返回棋盘' : '开始挑战',null,true]]);
    $('content').querySelector('.animal-list').innerHTML=Array.from({length:8},(_,i)=>8-i).map(r=>
      '<div><img src="'+asset(r)+'" alt="">'+names[r]+' <b>'+r+'</b></div>').join('');
    $('quick-budget').textContent=QUICK_MS;
    riverDemo();
    const tabs=[$('guide-rules'),$('guide-ai')];
    function selectTab(tab) {
      for (const item of tabs) {
        const active=item===tab;
        item.setAttribute('aria-selected',active);
        item.tabIndex=active ? 0 : -1;
        $(item.getAttribute('aria-controls')).hidden=!active;
      }
      tab.focus({preventScroll:true});
    }
    tabs.forEach((tab,i)=>{
      tab.onclick=()=>selectTab(tab);
      tab.onkeydown=e=>{
        if (!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)) return;
        e.preventDefault();
        selectTab(tabs[e.key==='Home'?0:e.key==='End'?1:1-i]);
      };
    });
    if (showStrategy) selectTab(tabs[1]);
  }
  $('rules').onclick=()=>openGuide(false);
  $('challenge').onclick=()=>openGuide(true);
  $('settings').onclick = () => {
    const config={...opts};
    const group=(key,title,options)=>'<strong>'+title+'</strong><div class="options">'+options.map(([v,label])=>
      '<button data-key="'+key+'" data-v="'+v+'" aria-pressed="'+(v===opts[key])+'">'+label+'</button>').join('')+'</div>';
    modal('对局设置',
      group('first','新对局先手',[[BLUE,'玩家'],[RED,'电脑']])+
      group('ms','电脑思考时间',[[QUICK_MS,'极速'],[1000,'1 秒'],[3000,'3 秒'],[8000,'8 秒']])+
      group('letters','棋子标记',[[false,'等级数字'],[true,'动物名称']])+
      '<p class="note">极速档在选子时就开始计算。需要更深的推演，可选较长时间。先手设置从新对局起生效。</p>',
      [['保存设置',()=>{
        Object.assign(opts,config); save();
        if (!history.length && opening!==opts.first) reset();
        else render();
      },true]]);
    $('content').querySelectorAll('[data-key]').forEach(el=>el.onclick=()=>{
      config[el.dataset.key] = JSON.parse(el.dataset.v);
      for(const item of el.parentNode.children) item.setAttribute('aria-pressed',item===el);
    });
  };
  function stat(info) {
    if (!info) return '';
    const count = info.nodes.toLocaleString('zh-CN');
    const wait = info.waitMs==null ? '计算中' : '响应'+(info.waitMs<1?'不足 1':' '+Math.round(info.waitMs))+' 毫秒';
    if (info.proof) return '残局穷举 · '+count+' 个局面 · '+(info.score>0?'电脑必胜':info.score<0?'玩家必胜':'双方可保和')+'<br>'+wait;
    const source = {book:'开局库',preview:'提前计算',cache:'复用分析'}[info.source] || '实时搜索';
    const line = info.variation?.length ? '<br>预计走法　'+info.variation.join('，') : '';
    const safe = info.safe ? '<br>已排除 '+info.safe+' 手内被迫落败的走法。' : '';
    return source+' · '+wait+'<br>'+(info.source==='book'?'预先搜索 ':'搜索 ')+info.depth+' 层 · '+count+' 个节点'+
      '<span class="note">'+line+safe+'</span>';
  }
  $('record').onclick = () => {
    const rows=history.map(({p,q,m,side},j)=>'<div class="'+(side===RED?'red':'blue')+'"><em>'+(j+1)+
      '</em><img src="'+asset(rank[p])+'" alt=""><b>'+who[side]+' · '+animals(p)+'</b> '+coord(from(m))+
      ' → '+coord(to(m))+'<span>'+(q?'吃'+animals(q):R.DEN.includes(to(m))?'进穴':Math.abs(from(m)-to(m))===1||Math.abs(from(m)-to(m))===7?'':'跳河')+'</span></div>').join('');
    const last = aiInfo || history.findLast(h=>h.info)?.info;
    modal('本局棋谱',
      (rows?'<div class="log">'+rows+'</div>':'<p class="center">尚未落子，'+who[opening]+'先手。</p>')+
      '<p class="note">横向从左至右为 A–G，纵向从下至上为 1–9。</p>'+
      (last?'<p><strong>电脑分析</strong><br>'+stat(last)+'</p>':'')+
      (finish?'<p>'+resultText()+'</p>':''),[['返回棋盘',null,true]]);
    const log=$('content').querySelector('.log');
    if (log) log.scrollTop=log.scrollHeight;
  };
  function resultText() {
    if (finish.reason==='repeat') return '相同局面第三次出现，本局和棋。';
    return who[finish.winner]+{den:'攻入了对方兽穴',captured:'吃光了对方的棋子',blocked:'让对方无棋可走'}[finish.reason]+'。';
  }
  function showResult() {
    if (!finish || popup.open) return;
    const title=finish.winner===BLUE?'你赢了！':finish.winner===RED?'电脑获胜':'和棋';
    const image=finish.winner===RED?'robot':finish.winner===BLUE?'explorer':'7';
    modal(title,'<div class="trophy"><img src="'+asset(image)+'" alt=""><p>'+resultText()+'</p></div>',
      [['查看棋盘'],['再来一局',reset,true]]);
  }
  createBoard();
  soundIcon();
  reset();
})();
