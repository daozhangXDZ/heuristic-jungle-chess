// 棋盘按 754 × 882 的正交坐标作画。棋子和交互格另设 DOM 层，不用像素取色判定走法。
function drawBoard(canvas, R) {
  const c = canvas.getContext('2d');
  const W = 754, H = 882, pad = 27;
  const scale = 2.5;
  canvas.width = (W + 100)*scale;
  canvas.height = (H + 100)*scale;
  c.scale(scale, scale);
  c.translate(50, 46);
  c.lineJoin = c.lineCap = 'round';
  let seed = 31657;
  const rand = () => (seed = (seed*16807) % 2147483647) / 2147483647;
  const tau = Math.PI*2;
  function paint(path, color, edge, width) {
    if (color) { c.fillStyle = color; c.fill(path); }
    if (edge) { c.strokeStyle = edge; c.lineWidth = width; c.stroke(path); }
  }
  function rect(x,y,w,h,r,color,edge,width=1) {
    const p = new Path2D();
    p.roundRect(x,y,w,h,r);
    paint(p,color,edge,width);
    return p;
  }
  function oval(x,y,r,h,color,edge,width=1,a=0) {
    const p = new Path2D();
    p.ellipse(x,y,r,h,a,0,tau);
    paint(p,color,edge,width);
  }
  function path(d,color,edge,width=1) { paint(new Path2D(d),color,edge,width); }
  function gradient(x,y,a,b,...colors) {
    const g = c.createLinearGradient(x,y,a,b);
    colors.forEach((color,i) => g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  const vertical = (a,b,...colors) => gradient(0,a,0,b,...colors);
  function place(x,y,angle,zoom,fn) {
    c.save();
    c.translate(x,y); c.rotate(angle); c.scale(zoom,zoom);
    fn();
    c.restore();
  }
  function shadow(color,blur,y=0) {
    c.shadowColor = color; c.shadowBlur = blur*scale; c.shadowOffsetY = y*scale;
  }

  // 桃花心木框、包边和四角铆钉。
  function wood() {
    shadow('#09180ed0',15,18);
    rect(-2,3,W+4,H+7,35,'#491f0e','#31150b',4);
    shadow('transparent',0);
    rect(-2,0,W+4,H+6,34,vertical(0,H,'#a85823','#773517','#5b260e'),'#51220b',3);
    rect(0,-2,W,H+1,32,vertical(0,H,'#f09c45','#bc6129','#9f451b','#c96b28'),'#ffbe60',2);
    const frame = rect(4,3,W-8,H-8,29,vertical(0,H,'#c9712d','#a75323','#90401b','#ba5b21'),'#944017',1.5);
    c.save(); c.clip(frame);
    for (let j=0; j<520; j++) {
      const x=rand()*W, y=rand()*H, l=16+rand()*175;
      const tint=rand()<.6?'#69240955':'#ffcd774d';
      if (y<32 || y>H-32) {
        path('M'+x+' '+y+'q'+l*.23+' -3 '+l*.54+' -1t'+l*.5+' -1',null,tint,.4+rand()*2);
      }
      if (x<32 || x>W-32) {
        path('M'+x+' '+y+'q-3 '+l*.24+' -1 '+l*.54+'t-1 '+l*.5,null,tint,.4+rand()*2);
      }
    }
    c.restore();
    rect(9,8,W-18,H-18,24,null,'#743311',2);
    rect(10,10,W-20,H-21,22,null,'#ffd177',1.6);
    rect(20,19,W-40,H-38,17,null,'#e9a34f',3);
    rect(21,20,W-42,H-39,16,'#673213','#662809',2);
    rect(25,25,W-50,H-50,12,'#ad672d','#3f180b',2);
    for (const x of [16,W-16]) for (const y of [16,H-16]) {
      oval(x,y,9,9,'#8e420c','#552007',2);
      oval(x,y-1,7.8,7.8,vertical(y-9,y+7,'#ffefad','#ffc143','#ad5611'));
      oval(x-2.7,y-4.2,2.2,1.4,'#fffce0');
    }
  }
  function tile(t) {
    const x=t%7*100+27, y=(t/7|0)*92+27;
    const light = t%2 === 0;
    const top = light ? '#ffe4a5' : '#fad08a', bottom = light ? '#f6cf8e' : '#edba71';
    rect(x+.8,y+.6,98.4,90.8,5.5,'#c88947');
    rect(x+.8,y+.6,98.4,88.7,5.5,vertical(y,y+90,top,bottom));
    rect(x+1.9,y+1.8,96.2,86,4.5,null,vertical(y,y+90,'#fff7c880','#ffefb330'),1.9);
    const shade = rand()<.48 ? '#fff6ca' : '#d07d25';
    c.globalAlpha = .065*rand();
    rect(x+2,y+2,96,86,4,shade);
    c.globalAlpha = 1;
    for (let j=0; j<32; j++) {
      const r=.3+rand()*1.5;
      oval(x+5+rand()*89,y+5+rand()*80,r,r*.7,rand()<.5?'#b56b1921':'#ffffec35');
    }
    if (rand()<.48) {
      const u=x+11+rand()*70, v=y+12+rand()*65;
      oval(u,v,3.2,1.6,'#c475223b');
      oval(u+6,v-3,1.8,1.4,'#c3752230');
    }
  }
  function trap() {
    // 锯齿形的陷阱图案，压入沙地。
    oval(0,2,31.5,28.8,'#fff3b779');
    oval(0,0,31.5,28.8,'#b16832','#b27031',1);
    oval(0,1,28.3,25.6,'#825028','#ffce75',1.2);
    oval(0,0,22.5,20.8,'#c78a45','#6c391d',1.7);
    oval(0,-1,10.8,10,'#9e5b27','#6f3716',2.5);
    oval(0,-2,7.9,7.3,'#d39247','#f9bd6d',1.6);
    for(let i=0;i<12;i++) place(0,0,i*tau/12,1,()=>{
      const h=-27+2.5*Math.cos(i*tau/6);
      place(0,h,0,1,()=>{
        path('M-6 -1 L6 -1 0 10 Z','#ffe2a0','#6f391e',1.5);
        path('M0 0 L5 0 0 8Z','#d4924a');
      });
    });
  }
  function den(blue) {
    const outline = blue?'#173167':'#721d14';
    const dark=blue?'#0b49ad':'#ac2512', warm=blue?'#239fff':'#ff5b37', glint=blue?'#a1eeff':'#ffb05f';
    shadow('#823f17a6',4,3);
    path('M-40 25 L-37 -6 Q-31 -31 0 -34 Q31 -31 37 -6 L40 25Z',dark,outline,3);
    shadow('transparent',0);
    path('M-26 24 L-24 -3 Q-21 -23 0 -23 Q21 -23 24 -3 L26 24Z',vertical(-24,25,'#1c1730',outline),'#53291c',1.5);
    rect(-44,21,88,10,4,dark,outline,2.5);
    rect(-42,21,84,4,2,glint);
    for(const s of [-1,1]) {
      c.save(); c.scale(s,1);
      path('M25 5L39 3 40 20 25 20Z',vertical(4,20,glint,warm,dark),outline,2);
      path('M21 -10L33 -16 39 1 24 3Z',vertical(-14,4,glint,warm,dark),outline,2);
      path('M9 -20L14 -33Q28 -29 34 -17L20 -10Z',vertical(-32,-10,glint,warm,dark),outline,2);
      c.restore();
    }
    path('M-15 -34 Q0 -39 15 -34 L10 -18 Q0 -21 -10 -18Z',vertical(-35,-19,glint,warm,dark),outline,2);
    path('M-10 -31 Q0 -34 10 -31',null,'#fff6d384',2.2);
    // 金色爪印
    place(0,4,0,.88,()=>{
      const gold='#ffda76';
      path('M-10 9Q0 -8 10 9 Q15 18 4 16 Q0 14 -4 16 Q-15 18 -10 9',gold);
      for(const s of [-1,1]) {
        oval(5*s,-6,3.7,5.5,gold,null,0,.12*s);
        oval(12.9*s,-.3,3.1,4.5,gold,null,0,.53*s);
      }
    });
  }
  function lily(x,y,a,z,flower=false) {
    place(x,y,a,z,()=>{
      c.scale(1,.73);
      oval(0,4,16,16,'#0777768c');
      const leaf = new Path2D();
      leaf.arc(0,0,16,.9,tau+.37);
      leaf.lineTo(1,1);
      leaf.closePath();
      paint(leaf,vertical(-15,16,'#d3ed48','#65bd32','#309f45'),'#329346',1);
      path('M-13 -6 Q-7 -18 6 -13',null,'#f2ff97',1.6);
      if (flower) {
        for(let j=0; j<7; j++) place(0,0,j*tau/7,1,()=>{
          oval(0,-6,4,7,vertical(-13,0,'#fff6f5','#ff98bd','#f74e9d'));
        });
        oval(0,0,4.6,4,'#ffb83c','#fff0a2',1.6);
      }
    });
  }
  function pool(right) {
    const x = pad+(right?400:100), y=pad+276;
    place(x,y,0,1,()=>{
      rect(0,0,200,276,16,'#784421','#a66732',1.6);
      rect(1,1,198,274,15,'#c9833e');
      rect(2,4,196,271,14,'#209e9b');
      c.save();
      c.clip(rect(3,6,194,268,13,vertical(0,274,'#139ca9','#12c4cc','#0bb6c9','#24ced0','#56e4d0')));
      for(let j=0;j<155;j++) {
        const x=rand()*200,y=rand()*276;
        oval(x,y,4+rand()*30,1+rand()*7,rand()>.55?'#006da00e':'#a7fff50f',null,0,-.08);
      }
      rect(4,8,192,265,13,null,'#b7ffe956',9);
      rect(5,9,190,262,12,null,'#e1fff6ac',2.5);
      c.setLineDash([3,6]);
      path('M100 2V275M1 92H199M1 184H199',null,'#d5fff596',1.8);
      c.setLineDash([]);
      for (let j=0; j<6; j++) {
        const x=j%2*100+48+rand()*19-10, y=(j/2|0)*92+47+rand()*20-10;
        place(x,y,0,rand()*.34+.71,()=>{
          path('M-19 0 Q-14 5 -7 0 Q0 -5 7 0 Q14 5 19 0',null,'#a5ffffad',3.3);
          path('M-11 9 Q-6 12 -1 9 Q4 6 10 9',null,'#a5ffff8c',2.3);
        });
      }
      for(let i=0;i<62;i++) {
        const x=13+rand()*172,y=16+rand()*247;
        oval(x,y,rand()*3+.65,1.1,'#cefff78a');
      }
      for(let i=0;i<13;i++) {
        const x=rand()<.5?4:178,y=rand()*257;
        path('M'+x+' '+y+'q7 1 10 -2t10 -2',null,'#f0fffb8c',2);
      }
      c.restore();
      if (!right) {
        lily(20,27,.26,.83);
        lily(40,16,-.32,.54);
        lily(173,249,.75,1.13,true);
        lily(147,263,-1,.61);
      } else {
        lily(176,29,1.3,1.1,true);
        lily(149,17,-2,.66);
        lily(18,255,1.44,1.02);
        lily(42,264,.03,.52);
      }
    });
  }
  function leaf(x,y,a,size,shaded=false) {
    place(x,y,a,size,()=>{
      const edge=shaded?'#194a18':'#326815';
      path('M0 0 Q-24 -15 -4 -50 Q18 -29 12 -15 Q7 -4 0 0Z',
        vertical(-45,0,...(shaded?['#83c52e','#439520','#14601b']:['#ceed38','#85bd15','#41931d'])),edge,1.2);
      path('M0 0 Q-24 -15 -4 -50 Q-6 -23 0 0','#275e1a42');
      path('M0 -1 Q-6 -29 -4 -45',null,'#daf04099',1.5);
    });
  }
  function greenery() {
    path('M-7 128 C-27 76 -15 24 16 14 Q50 -4 112 6',null,'#36551a',6);
    path('M-7 128 C-27 76 -15 24 16 14 Q50 -4 112 6',null,'#83a32c',2);
    leaf(5,17,-.98,.94,true);
    leaf(9,12,.35,.98);
    leaf(8,16,-.34,.87,true);
    leaf(5,16,-1.85,1.07);
    leaf(5,15,1.38,1.17);
    leaf(-8,54,-.36,.7);
    leaf(-7,44,2.91,.79,true);
    leaf(54,4,.95,.76,true);
    leaf(58,5,1.88,.68);
    leaf(-13,87,-2.65,.58);
    leaf(-11,107,2.63,.62);
    leaf(89,6,1.39,.62);
    leaf(-6,126,-2.95,.36,true);
  }
  wood();
  c.save();
  c.clip(rect(pad,pad,700,828,9,'#b57b3f'));
  for(let t=0;t<63;t++) {
    if (R.water[t]) continue;
    tile(t);
    const x = t%7*100+77, y = (t/7|0)*92+72;
    if (R.trap[t] >= 0) place(x,y,0,.89,trap);
    if (R.DEN.includes(t)) place(x,y,0,1,()=>den(t===R.DEN[0]));
  }
  pool(false);
  pool(true);
  const light = c.createRadialGradient(348,372,189,348,372,570);
  light.addColorStop(0,'#ffc05900');
  light.addColorStop(1,'#a64c141c');
  rect(pad,pad,700,828,9,light);
  c.restore();
  rect(pad,pad,700,828,9,null,'#713918aa',2);
  shadow('#27180a85',3,3);
  greenery();
  place(W,H,Math.PI,1,greenery);
  for (const [x,y,a] of [[W,97,.68],[0,H-97,Math.PI+.68]]) {
    place(x,y,a,1,()=>{
      leaf(0,0,.11,.81,true); leaf(0,0,1.07,.86); leaf(0,0,1.85,.66,true);
    });
  }
}
