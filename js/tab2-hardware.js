'use strict';
/* =====================================================================
   TAB 2 - HARDWARE
   Exploded isometric view of the multi-layer RIS PCB (all drawn live on
   canvas) and a zoomed unit cell: patch, substrate, diode, via, bias line.
   ===================================================================== */
(function () {
  const R = RIS, TAU = R.TAU;
  const DW = 1100, DH = 800;
  const S = { explode: 0.75, yaw: 0.52, sel: -1, hover: -1, showPhase: false, V: 6 };
  let st, ui = {}, polys = [];

  const LAYERS = [
    { id: 'ctl', tag: '+', name: 'IRS controller board', thk: 9, w: 300, d: 200, ins: ['MCU or FPGA', 'Receives target phases', 'Drives the bias network'] },
    { id: 'bias', tag: 'c', name: 'Control & biasing layer', thk: 6, w: 300, d: 300, ins: ['Control circuits + DC bias lines', 'Voltage or current to the diodes', 'Sets unit-cell EM response'] },
    { id: 'gnd', tag: 'b', name: 'Copper ground plane', thk: 3, w: 300, d: 300, ins: ['Separates patches from control', 'Reflects energy to the front'] },
    { id: 'sub', tag: 'a', name: 'Dielectric substrate', thk: 16, w: 300, d: 300, ins: ['Carries the patch layer', 'Patch pitch \u03BB/2'] },
    { id: 'patch', tag: 'a', name: 'Meta-atoms layer', thk: 3, w: 300, d: 300, ins: ['Metallic patches on dielectric', 'Spacing \u03BB/2', 'Each patch has an electronic component'] }
  ];

  function iso(cx, cy, sc, yaw) {
    const cy_ = Math.cos(yaw), sy_ = Math.sin(yaw);
    return (x, y, z) => {
      const a = x * cy_ - y * sy_, b = x * sy_ + y * cy_;
      return [cx + (a - b) * 0.866 * sc, cy + (a + b) * 0.5 * sc - z * sc];
    };
  }
  function poly(c, pts, fill, stroke, lw) {
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 1; c.stroke(); }
  }
  /* box with visible side faces; returns top polygon */
  function box(c, P, yaw, x0, y0, x1, y1, za, zb, top, side, edge, alpha) {
    c.globalAlpha = alpha == null ? 1 : alpha;
    const cs = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], nrm = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const cr = Math.cos(yaw), sr = Math.sin(yaw);
    for (let i = 0; i < 4; i++) {
      const nx = nrm[i][0] * cr - nrm[i][1] * sr, ny = nrm[i][0] * sr + nrm[i][1] * cr;
      if (nx + ny <= 0.001) continue;
      const a = cs[i], b = cs[(i + 1) % 4];
      poly(c, [P(a[0], a[1], za), P(b[0], b[1], za), P(b[0], b[1], zb), P(a[0], a[1], zb)], side[i % 2], edge, 1);
    }
    const tp = cs.map(q => P(q[0], q[1], zb));
    poly(c, tp, top, edge, 1.2);
    c.globalAlpha = 1;
    return tp;
  }
  const inPoly = (p, pg) => { let o = false; for (let i = 0, j = pg.length - 1; i < pg.length; j = i++) { if (((pg[i][1] > p.y) !== (pg[j][1] > p.y)) && (p.x < (pg[j][0] - pg[i][0]) * (p.y - pg[i][1]) / (pg[j][1] - pg[i][1]) + pg[i][0])) o = !o; } return o; };

  function drawStack(c, t) {
    const dark = R.theme === 'dark';
    const P = iso(262, 545, 1.08, S.yaw);
    const gap = S.explode * 58, out = [];
    let z = 6;
    const zs = LAYERS.map(L => { const z0 = z; z += L.thk + gap; return z0; });
    const act = S.hover >= 0 ? S.hover : S.sel;
    polys = [];
    // draw bottom -> top
    LAYERS.forEach((L, i) => {
      const z0 = zs[i], z1 = z0 + L.thk, hw = L.w / 2, hd = L.d / 2;
      const al = act < 0 || act === i ? 1 : 0.28;
      let top, sideA, sideB, edge = dark ? 'rgba(160,190,255,.45)' : 'rgba(30,50,90,.5)';
      if (L.id === 'ctl') { top = '#0f6b4a'; sideA = '#0a4a34'; sideB = '#083a29'; }
      else if (L.id === 'bias') { top = dark ? '#16365e' : '#9fc3ea'; sideA = dark ? '#10294a' : '#7fa6d4'; sideB = dark ? '#0b1f3a' : '#6f94c2'; }
      else if (L.id === 'gnd') { top = '#c77b3b'; sideA = '#9c5a24'; sideB = '#7e4617'; }
      else if (L.id === 'sub') { top = dark ? 'rgba(90,170,190,.55)' : 'rgba(80,150,170,.55)'; sideA = dark ? 'rgba(60,130,150,.7)' : 'rgba(60,130,150,.7)'; sideB = 'rgba(40,100,120,.75)'; }
      else { top = 'rgba(0,0,0,0)'; sideA = 'rgba(0,0,0,0)'; sideB = 'rgba(0,0,0,0)'; }
      const tp = box(c, P, S.yaw, -hw, -hd, hw, hd, z0, z1, top, [sideA, sideB], L.id === 'patch' ? 'rgba(0,0,0,0)' : edge, al);
      polys[i] = tp;
      c.globalAlpha = al;
      if (L.id === 'ctl') {                       // MCU/FPGA, traces, connector
        poly(c, [P(-40, -35, z1), P(40, -35, z1), P(40, 35, z1), P(-40, 35, z1)], '#1c2433', '#8fb1ff', 1.4);
        for (let k = -3; k <= 3; k++) { c.strokeStyle = '#d8b24a'; c.lineWidth = 1.2; [[-40, k * 10, -52, k * 10], [40, k * 10, 52, k * 10]].forEach(l => { const a = P(l[0], l[1], z1), b = P(l[2], l[3], z1); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); }); }
        c.strokeStyle = 'rgba(120,230,170,.7)'; c.lineWidth = 1.2;
        for (let k = 0; k < 6; k++) { const yy = -75 + k * 30; const a = P(-100, yy, z1), b = P(-52, yy, z1), d = P(-52, yy * 0.4, z1); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(d[0], d[1]); c.stroke(); const e = P(100, yy, z1), f = P(52, yy, z1), g = P(52, yy * 0.4, z1); c.beginPath(); c.moveTo(e[0], e[1]); c.lineTo(f[0], f[1]); c.lineTo(g[0], g[1]); c.stroke(); }
        const q = P(0, 0, z1 + 0.5); R.txt(c, 'MCU / FPGA', q[0], q[1] + 3, { al: 'center', px: 10, col: '#cfe0ff', wt: 800 });
        for (let k = 0; k < 4; k++) { const l = P(-130 + k * 14, 85, z1 + 1); c.fillStyle = (Math.floor(t * 3 + k) % 2) ? '#4ade80' : '#1d5a37'; c.beginPath(); c.arc(l[0], l[1], 2.8, 0, TAU); c.fill(); }
        poly(c, [P(112, -30, z1), P(150, -30, z1), P(150, 30, z1), P(112, 30, z1)], '#9aa4b8', '#e0e7f5', 1);
      } else if (L.id === 'bias') {                // DC bias lines + current
        c.strokeStyle = 'rgba(80,225,150,.85)'; c.lineWidth = 1.3;
        for (let k = 0; k < 8; k++) {
          const v = -127.5 + k * 36.4;
          let a = P(v, -140, z1), b = P(v, 140, z1); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
          a = P(-140, v, z1); b = P(140, v, z1); c.strokeStyle = 'rgba(80,150,255,.6)'; c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke(); c.strokeStyle = 'rgba(80,225,150,.85)';
          for (let m = 0; m < 8; m++) { const q = P(v, -127.5 + m * 36.4, z1); c.fillStyle = '#d8ffe9'; c.beginPath(); c.arc(q[0], q[1], 1.9, 0, TAU); c.fill(); }
          const f = ((t * 0.5 + k * 0.13) % 1) * 280 - 140, d = P(v, f, z1); c.fillStyle = '#fff'; c.beginPath(); c.arc(d[0], d[1], 2.2, 0, TAU); c.fill();
        }
      } else if (L.id === 'gnd') {                 // copper sheen
        c.save(); c.beginPath(); tp.forEach((p, k) => k ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.clip();
        const g = c.createLinearGradient(tp[0][0], tp[0][1], tp[2][0], tp[2][1]); g.addColorStop(0, 'rgba(255,230,190,.45)'); g.addColorStop(0.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(60,20,0,.35)'); c.fillStyle = g; c.fillRect(0, 0, DW, DH); c.restore();
      } else if (L.id === 'patch') {               // meta-atoms
        poly(c, tp, dark ? 'rgba(120,160,255,.06)' : 'rgba(20,60,160,.05)', dark ? 'rgba(160,190,255,.35)' : 'rgba(30,50,90,.4)', 1);
        for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) {
          const x = -127.5 + a * 36.4, y = -127.5 + b * 36.4, h = 13.5;
          const col = S.showPhase ? R.phaseColor((a + b * 1.0) * 0.55 + t * 0.9, 0.95) : (dark ? '#e0b45a' : '#c9972f');
          const q = [P(x - h, y - h, z1), P(x + h, y - h, z1), P(x + h, y + h, z1), P(x - h, y + h, z1)];
          poly(c, q, col, 'rgba(0,0,0,.35)', 0.8);
          const dpt = P(x, y, z1 + 0.5); c.fillStyle = dark ? '#0b1020' : '#1a2238'; c.beginPath(); c.arc(dpt[0], dpt[1], 2.2, 0, TAU); c.fill();
        }
      }
      c.globalAlpha = 1;
      // highlight outline
      if (act === i) { c.save(); c.shadowColor = R.C.accent; c.shadowBlur = 16; poly(c, tp, null, R.C.accent, 2.4); c.restore(); }
    });
    // incident + reflected waves
    const ptc = P(0, 0, zs[4] + 3);
    for (let k = 0; k < 3; k++) {
      const off = (k - 1) * 46, f = ((t * 0.5 + k * 0.3) % 1);
      const tx = ptc[0] + off - 110, ty = ptc[1] - 150;
      c.strokeStyle = 'rgba(255,200,90,.9)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(tx, ty); c.lineTo(ptc[0] + off * 0.6, ptc[1] - 6); c.stroke();
      c.strokeStyle = 'rgba(120,230,255,.9)';
      c.beginPath(); c.moveTo(ptc[0] + off * 0.6, ptc[1] - 6); c.lineTo(ptc[0] + off + 110, ty); c.stroke();
      c.fillStyle = '#ffd27a'; c.beginPath(); c.arc(R.lerp(tx, ptc[0] + off * 0.6, f), R.lerp(ty, ptc[1] - 6, f), 3.4, 0, TAU); c.fill();
      c.fillStyle = '#9af0ff'; c.beginPath(); c.arc(R.lerp(ptc[0] + off * 0.6, ptc[0] + off + 110, f), R.lerp(ptc[1] - 6, ty, f), 3.4, 0, TAU); c.fill();
    }
    R.txt(c, 'Incident', ptc[0] - 170, ptc[1] - 160, { px: 12, col: '#ffd27a' }); R.txt(c, 'Reflected', ptc[0] + 120, ptc[1] - 160, { px: 12, col: R.C.accent });
    // labels with leaders
    LAYERS.forEach((L, i) => {
      const tp = polys[i], ex = Math.max(...tp.map(p => p[0])), ey = (tp[1][1] + tp[2][1]) / 2;
      const lx = 515, ly = (tp[1][1] + tp[2][1]) / 2 + 4;
      const on = act === i;
      c.strokeStyle = on ? R.C.accent : R.C.line; c.lineWidth = on ? 2 : 1; c.beginPath(); c.moveTo(ex - 6, (tp[1][1] + tp[2][1]) / 2 - 2); c.lineTo(lx - 6, ly); c.stroke();
      R.chip(c, L.tag === '+' ? L.name : '(' + L.tag + ') ' + L.name, lx, ly, on ? R.C.accent : R.C.dim, { px: 12 });
    });
  }

  /* ---------- zoomed unit cell ---------- */
  function drawCell(c, t) {
    const dark = R.theme === 'dark';
    const X = 705, Y = 50, W = 375, H = 730;
    R.rr(c, X, Y, W, H, 14); c.fillStyle = dark ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.03)'; c.fill(); c.strokeStyle = R.C.line; c.lineWidth = 1.2; c.stroke();
    R.txt(c, 'UNIT CELL', X + 16, Y + 26, { px: 13, col: R.C.accent, wt: 800 }); 
    const P = iso(X + W / 2, Y + 400, 1.45, 0.62);
    const on = S.V > 0.7, k = R.clamp(S.V / 15, 0, 1);
    const sideC = (a, b) => [a, b];
    const hw = 90;
    // bias layer + trace
    box(c, P, 0.62, -hw, -hw, hw, hw, 0, 3, dark ? '#16365e' : '#9fc3ea', ['#10294a', '#0b1f3a'], R.C.line);
    const a0 = P(-hw, 0, 3), a1 = P(0, 0, 3); c.strokeStyle = '#4ade80'; c.lineWidth = 3; c.beginPath(); c.moveTo(a0[0], a0[1]); c.lineTo(P(0, 0, 3)[0], P(0, 0, 3)[1]); c.stroke();
    // ground plane with via hole
    box(c, P, 0.62, -hw, -hw, hw, hw, 20, 24, '#c77b3b', ['#9c5a24', '#7e4617'], R.C.line);
    const hole = P(0, 0, 24); c.fillStyle = '#20120a'; c.beginPath(); c.ellipse(hole[0], hole[1], 15, 8, 0, 0, TAU); c.fill();
    // substrate
    box(c, P, 0.62, -hw, -hw, hw, hw, 24, 64, 'rgba(90,170,190,.5)', ['rgba(60,130,150,.65)', 'rgba(40,100,120,.7)'], R.C.line);
    // via (through substrate)
    const v0 = P(0, 0, 3), v1 = P(0, 0, 66);
    c.strokeStyle = '#e0b45a'; c.lineWidth = 6; c.beginPath(); c.moveTo(v0[0], v0[1]); c.lineTo(v1[0], v1[1]); c.stroke();
    // two patch halves with gap (diode)
    const ph = 62, gp = 9;
    const pc = on ? '#ffe3a0' : '#e0b45a';
    box(c, P, 0.62, -ph, -ph, -gp, ph, 64, 68, pc, ['#a07a2a', '#7e5f1c'], 'rgba(0,0,0,.4)');
    box(c, P, 0.62, gp, -ph, ph, ph, 64, 68, pc, ['#a07a2a', '#7e5f1c'], 'rgba(0,0,0,.4)');
    // diode in gap
    const d0 = P(-gp, 0, 69), d1 = P(gp, 0, 69), dm = P(0, 0, 69);
    c.save(); if (on) { c.shadowColor = '#ffd27a'; c.shadowBlur = 18 * (0.5 + 0.5 * Math.sin(t * 6)); }
    c.fillStyle = on ? '#ffd27a' : '#6b778f'; c.beginPath(); c.arc(dm[0], dm[1], 7, 0, TAU); c.fill(); c.restore();
    c.strokeStyle = dark ? '#0b1020' : '#1a2238'; c.lineWidth = 2; c.beginPath(); c.moveTo(d0[0], d0[1]); c.lineTo(d1[0], d1[1]); c.stroke();
    // current dots along bias line + via when ON
    if (on) for (let m = 0; m < 5; m++) {
      const f = ((t * (0.4 + k) + m / 5) % 1);
      const px = f < 0.4 ? R.lerp(a0[0], v0[0], f / 0.4) : v0[0], py = f < 0.4 ? R.lerp(a0[1], v0[1], f / 0.4) : R.lerp(v0[1], v1[1], (f - 0.4) / 0.6);
      c.fillStyle = '#fff'; c.beginPath(); c.arc(px, py, 3.2, 0, TAU); c.fill();
    }
    // callouts
    const call = (txt, from, to, col) => { c.strokeStyle = col || R.C.dim; c.lineWidth = 1.2; c.beginPath(); c.moveTo(from[0], from[1]); c.lineTo(to[0], to[1]); c.stroke(); c.fillStyle = col || R.C.dim; c.beginPath(); c.arc(from[0], from[1], 3, 0, TAU); c.fill(); R.chip(c, txt, to[0], to[1], col || R.C.dim, { px: 11, al: to[0] > X + W / 2 ? 'right' : 'left' }); };
    call('Patch', P(-ph + 10, -ph + 10, 68), [X + 22, Y + 120], R.C.warn);
    call('Diode', dm, [X + W - 100, Y + 90], R.C.accent2);
    call('Substrate', P(hw, hw * 0.2, 44), [X + W - 118, Y + 260], R.C.accent);
    call('Ground plane', P(hw, -hw * 0.3, 22), [X + W - 150, Y + 520], '#e0955a');
    call('Via', P(0, 0, 40), [X + 22, Y + 330], R.C.warn);
    call('DC bias line', a0, [X + 22, Y + 600], R.C.good);
    // pitch dimension
    const ly = Y + H - 34;
    c.strokeStyle = R.C.dim; c.lineWidth = 1.4; c.beginPath(); c.moveTo(X + 60, ly); c.lineTo(X + W - 60, ly); c.moveTo(X + 60, ly - 6); c.lineTo(X + 60, ly + 6); c.moveTo(X + W - 60, ly - 6); c.lineTo(X + W - 60, ly + 6); c.stroke();
    R.chip(c, 'pitch \u03BB/2', X + W / 2, ly, R.C.dim, { px: 11, al: 'center' });
    R.chip(c, on ? 'Diode ON  ' + S.V.toFixed(1) + ' V' : 'Diode OFF  ' + S.V.toFixed(1) + ' V', X + W - 16, Y + 26, on ? R.C.warn : R.C.dim, { px: 11, al: 'right' });
  }

  function draw(c, t) {
    drawStack(c, t);
    drawCell(c, t);
  }

  function init(view) {
    const v = R.mkView(view, 'HARDWARE', 'Multi-layer PCB');
    st = R.Stage(v.cv, DW, DH, draw);
    const sd = v.side;
    S.sel = parseInt(R.param('layer', -1), 10); if (!isFinite(S.sel)) S.sel = -1;
    R.ui.h3(sd, 'View');
    ui.ex = R.ui.slider(sd, { label: 'Explode', min: 0, max: 1, step: 0.01, val: S.explode, key: 'explode', fmt: v => Math.round(v * 100) + '%', onchange: v => { S.explode = v; } }); S.explode = ui.ex.val;
    ui.yaw = R.ui.slider(sd, { label: 'Rotate', min: 0.1, max: 1.5, step: 0.01, val: S.yaw, key: 'yaw', fmt: v => Math.round(v * 57.3) + '\u00B0', onchange: v => { S.yaw = v; } }); S.yaw = ui.yaw.val;
    ui.V = R.ui.slider(sd, { label: 'Diode bias', min: 0, max: 15, step: 0.1, val: S.V, key: 'bv', fmt: v => v.toFixed(1) + ' V', onchange: v => { S.V = v; } }); S.V = ui.V.val;
    ui.ph = R.ui.seg(sd, { label: 'Patch colour', val: 'metal', key: 'paint', opts: [['metal', 'Copper'], ['phase', 'Phase']], onchange: v => { S.showPhase = v === 'phase'; } }); S.showPhase = ui.ph.val === 'phase';
    R.ui.h3(sd, 'Layer');
    const list = document.createElement('div'); list.className = 'btns'; list.style.flexWrap = 'wrap'; sd.appendChild(list);
    const mk = (txt, idx) => { const b = document.createElement('button'); b.className = 'btn'; b.textContent = txt; b.style.flex = '1 1 45%'; b.onclick = () => select(idx); list.appendChild(b); return b; };
    ui.lb = [mk('All', -1)]; const order = [4, 3, 2, 1, 0];
    order.forEach(i => ui.lb.push(mk(LAYERS[i].tag === '+' ? 'Controller' : '(' + LAYERS[i].tag + ') ' + LAYERS[i].name.split(' ')[0], i)));
    ui.info = R.ui.info(sd);
    function select(i) { S.sel = i; R.setParam('layer', i); refresh(); }
    function refresh() {
      const i = S.hover >= 0 ? S.hover : S.sel;
      if (i < 0) ui.info('Specialized multi-layer PCB', ['Meta-atoms layer', 'Copper ground plane', 'Control and biasing layer', 'IRS controller board']);
      else ui.info(LAYERS[i].name, LAYERS[i].ins);
      ui.lb.forEach((b, k) => b.classList.toggle('pri', (k === 0 && S.sel < 0) || (k > 0 && order[k - 1] === S.sel)));
    }
    refresh();
    v.cv.addEventListener('pointermove', e => {
      const p = st.pt(e); let h = -1;
      for (let i = LAYERS.length - 1; i >= 0; i--) if (polys[i] && inPoly(p, polys[i])) { h = i; break; }
      
      if (h !== S.hover) { S.hover = h; refresh(); }
    });
    v.cv.addEventListener('pointerleave', () => { S.hover = -1; refresh(); });
    v.cv.addEventListener('click', () => { if (S.hover >= 0) select(S.hover === S.sel ? -1 : S.hover); });
  }
  R.tabs.push({ id: 'hardware', init, frame(t, dt) { st.render(t, dt); } });
})();
