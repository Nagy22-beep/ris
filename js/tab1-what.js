'use strict';
/* =====================================================================
   TAB 1 - WHAT IS RIS
   Tx -> RIS panel -> user. Direct path (blocked, fading) vs RIS path
   (programmable, beam steered at the user). Live dBm / SNR readouts and
   a coverage heat map computed from the link model every change.
   ===================================================================== */
(function () {
  const R = RIS, TAU = R.TAU;
  const DW = 1100, DH = 800, MPP = 0.02;                // 1 design px = 2 cm
  const LAM = 299792458 / 3.5e9;                         // 3.5 GHz
  const NOISE = -90;                                     // dBm
  const TX = { x: 90, y: 575 }, RC = { x: 560, y: 62, w: 240 };
  const BLD = { x: 320, y: 420, w: 130, h: 240 };
  const S = { ris: true, block: true, cover: true, N: 32, Pt: 20, ux: 800, uy: 520, walk: false, hist: [], tH: 0 };
  let st, ui = {}, hm, hmx, dirty = true, drag = false;

  /* ---------- link model ---------- */
  function segHits(x1, y1, x2, y2, b) {                  // Liang-Barsky
    let t0 = 0, t1 = 1; const dx = x2 - x1, dy = y2 - y1;
    const p = [-dx, dx, -dy, dy], q = [x1 - b.x, b.x + b.w - x1, y1 - b.y, b.y + b.h - y1];
    for (let i = 0; i < 4; i++) {
      if (p[i] === 0) { if (q[i] < 0) return null; }
      else { const r = q[i] / p[i]; if (p[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; } else { if (r < t0) return null; if (r < t1) t1 = r; } }
    }
    return t0 < t1 ? { t0, t1 } : null;
  }
  const blocked = (x, y) => S.block && !!segHits(TX.x, TX.y, x, y, BLD);
  const KDB = 10 * Math.log10(Math.pow(LAM, 4) / (256 * Math.PI * Math.PI));
  function pDirect(x, y, fade) {
    const d = Math.hypot(x - TX.x, y - TX.y) * MPP;
    return S.Pt - 20 * Math.log10(4 * Math.PI * d / LAM) - (blocked(x, y) ? 30 : 0) + (fade || 0);
  }
  function af(px, py) {                                  // array factor, panel steered at the user
    const N = S.N;
    const dp = Math.hypot(px - RC.x, py - RC.y), du = Math.hypot(S.ux - RC.x, S.uy - RC.y);
    const sp = (px - RC.x) / dp, su = (S.ux - RC.x) / du, psi = Math.PI * (sp - su);
    const den = N * Math.sin(psi / 2);
    return Math.abs(Math.abs(den) < 1e-6 ? 1 : Math.sin(N * psi / 2) / den) * Math.max(0.05, (py - RC.y) / dp);
  }
  function pRis(px, py) {
    if (!S.ris || py <= RC.y + 4) return -200;
    const d1 = Math.hypot(RC.x - TX.x, RC.y - TX.y) * MPP, d2 = Math.hypot(px - RC.x, py - RC.y) * MPP;
    return S.Pt + KDB - 0.9 - 20 * Math.log10(d1 * d2) + 20 * Math.log10(S.N * Math.max(af(px, py), 1e-4));
  }
  const sumdB = (a, b) => 10 * Math.log10(Math.pow(10, a / 10) + Math.pow(10, b / 10));
  const fadeAt = t => 2.6 * Math.sin(1.1 * t) + 1.6 * Math.sin(2.7 * t + 1) + (S.walk ? 1.5 * Math.sin(7 * t) : 0);

  /* ---------- heat map (computed per cell, drawn as a live canvas) ---------- */
  const GX = 138, GY = 100;
  function buildMap() {
    if (!hm) { hm = document.createElement('canvas'); hm.width = GX; hm.height = GY; hmx = hm.getContext('2d'); }
    const img = hmx.createImageData(GX, GY), dat = img.data;
    for (let j = 0; j < GY; j++) for (let i = 0; i < GX; i++) {
      const x = (i + 0.5) * DW / GX, y = (j + 0.5) * DH / GY, k = (j * GX + i) * 4;
      if (y < RC.y + 8 || (S.block && x > BLD.x && x < BLD.x + BLD.w && y > BLD.y && y < BLD.y + BLD.h)) { dat[k + 3] = 0; continue; }
      const p = sumdB(pDirect(x, y, 0), pRis(x, y));
      const v = R.clamp((p + 105) / 68, 0, 1), c = ramp(v);
      dat[k] = c[0]; dat[k + 1] = c[1]; dat[k + 2] = c[2]; dat[k + 3] = 40 + 150 * v;
    }
    hmx.putImageData(img, 0, 0);
  }
  const STOPS = [[0, [20, 30, 90]], [0.25, [30, 90, 200]], [0.5, [20, 200, 200]], [0.72, [90, 220, 90]], [0.88, [250, 210, 50]], [1, [255, 70, 60]]];
  function ramp(v) {
    for (let i = 1; i < STOPS.length; i++) if (v <= STOPS[i][0]) {
      const a = STOPS[i - 1], b = STOPS[i], t = (v - a[0]) / (b[0] - a[0]);
      return [a[1][0] + (b[1][0] - a[1][0]) * t, a[1][1] + (b[1][1] - a[1][1]) * t, a[1][2] + (b[1][2] - a[1][2]) * t];
    }
    return STOPS[STOPS.length - 1][1];
  }

  /* ---------- drawing ---------- */
  const KV = TAU / 14;                                   // display wavenumber for element colours
  function drawScene(c, t) {
    const dark = R.theme === 'dark';
    // floor grid
    c.fillStyle = dark ? '#0a1224' : '#eef3fa'; c.fillRect(0, 0, DW, DH);
    c.strokeStyle = dark ? 'rgba(80,120,200,.10)' : 'rgba(30,60,120,.10)'; c.lineWidth = 1;
    for (let x = 0; x <= DW; x += 50) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, DH); c.stroke(); }
    for (let y = 0; y <= DH; y += 50) { c.beginPath(); c.moveTo(0, y); c.lineTo(DW, y); c.stroke(); }
    if (S.cover && hm) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(hm, 0, 0, DW, DH); }
    // wall
    const g = c.createLinearGradient(0, 0, 0, 78); g.addColorStop(0, dark ? '#1b2a4a' : '#c7d3e8'); g.addColorStop(1, dark ? '#0f1a30' : '#dbe4f2');
    c.fillStyle = g; c.fillRect(0, 0, DW, 56);
    c.fillStyle = R.C.line; c.fillRect(0, 56, DW, 3);

    // building (blocker)
    if (S.block) {
      const b = BLD;
      c.save(); c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
      R.rr(c, b.x, b.y, b.w, b.h, 6); c.fillStyle = dark ? '#16213b' : '#b8c4da'; c.fill(); c.restore();
      c.strokeStyle = dark ? '#3a4d78' : '#8394b4'; c.lineWidth = 2; R.rr(c, b.x, b.y, b.w, b.h, 6); c.stroke();
      for (let i = 0; i < 4; i++) for (let j = 0; j < 8; j++) {
        c.fillStyle = (i * 7 + j * 3) % 5 === 0 ? (dark ? '#ffd27a' : '#e0a030') : (dark ? '#26385f' : '#9db0d0');
        c.fillRect(b.x + 12 + i * 29, b.y + 12 + j * 28, 18, 16);
      }
      R.txt(c, 'Blocker', b.x + b.w / 2, b.y + b.h + 18, { al: 'center', col: R.C.dim, px: 12 });
    }

    // geometry
    const U = { x: S.ux, y: S.uy };
    const bl = blocked(U.x, U.y);
    const fade = fadeAt(t);
    const pd = pDirect(U.x, U.y, fade), pr = pRis(U.x, U.y), pt = sumdB(pd, pr), pt0 = sumdB(pDirect(U.x, U.y, 0), -200);
    ui.cache = { pd, pr, pt, snr: pt - NOISE, snr0: pt0 - NOISE };

    // RIS beam cone
    if (S.ris) {
      const x0 = RC.x - RC.w / 2, x1 = RC.x + RC.w / 2;
      const gr = c.createLinearGradient(RC.x, RC.y, U.x, U.y);
      gr.addColorStop(0, 'rgba(53,208,255,.38)'); gr.addColorStop(1, 'rgba(53,208,255,.05)');
      c.fillStyle = gr; c.beginPath(); c.moveTo(x0, RC.y + 14); c.lineTo(x1, RC.y + 14); c.lineTo(U.x + 6, U.y); c.lineTo(U.x - 6, U.y); c.closePath(); c.fill();
      // coherent wavefronts inside the beam
      c.save(); c.clip(); c.restore();
      const L = Math.hypot(U.x - RC.x, U.y - RC.y);
      c.strokeStyle = 'rgba(160,235,255,.55)'; c.lineWidth = 1.6;
      for (let k = 0; k < 14; k++) {
        const f = ((k / 14) + t * 0.35) % 1, px = R.lerp(RC.x, U.x, f), py = R.lerp(RC.y + 14, U.y, f), wdt = R.lerp(RC.w / 2, 6, f);
        const nx = (U.y - RC.y) / L, ny = -(U.x - RC.x) / L;
        c.beginPath(); c.moveTo(px - nx * wdt, py - ny * wdt); c.lineTo(px + nx * wdt, py + ny * wdt); c.stroke();
      }
    }
    // Tx -> RIS feed
    path(c, TX.x, TX.y, RC.x, RC.y + 12, '#7aa7ff', t, false, 3);
    // direct path
    if (bl) {
      const h = segHits(TX.x, TX.y, U.x, U.y, BLD);
      const hx = R.lerp(TX.x, U.x, h.t0), hy = R.lerp(TX.y, U.y, h.t0);
      path(c, TX.x, TX.y, hx, hy, R.C.accent2, t, true, 2);
      c.setLineDash([3, 7]); c.strokeStyle = 'rgba(255,95,162,.35)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(R.lerp(TX.x, U.x, h.t1), R.lerp(TX.y, U.y, h.t1)); c.lineTo(U.x, U.y); c.stroke(); c.setLineDash([]);
      c.strokeStyle = R.C.accent2; c.lineWidth = 3; c.beginPath(); c.moveTo(hx - 8, hy - 8); c.lineTo(hx + 8, hy + 8); c.moveTo(hx + 8, hy - 8); c.lineTo(hx - 8, hy + 8); c.stroke();
    } else path(c, TX.x, TX.y, U.x, U.y, R.C.accent2, t, true, 2.4);
    R.chip(c, 'Direct: uncontrollable, time-varying', R.lerp(TX.x, U.x, 0.5) - 40, R.lerp(TX.y, U.y, 0.5) + 44, R.C.accent2, { px: 11 });
    if (S.ris) R.chip(c, 'RIS path: programmable', R.lerp(RC.x, U.x, 0.5) + 70, R.lerp(RC.y, U.y, 0.5), R.C.accent, { px: 11 });

    // RIS panel
    const rw = RC.w, rx = RC.x - rw / 2;
    R.rr(c, rx - 6, RC.y - 12, rw + 12, 36, 6); c.fillStyle = dark ? '#101a30' : '#dfe7f3'; c.fill(); c.strokeStyle = R.C.line; c.lineWidth = 1.5; c.stroke();
    const nT = Math.min(S.N, 64), tw = rw / nT;
    const d1c = Math.hypot(RC.x - TX.x, RC.y - TX.y);
    for (let n = 0; n < nT; n++) {
      const ex = rx + (n + 0.5) * tw;
      const ph = S.ris ? KV * ((Math.hypot(ex - TX.x, RC.y - TX.y) + Math.hypot(U.x - ex, U.y - RC.y)) - d1c - Math.hypot(U.x - RC.x, U.y - RC.y)) + t * 1.2 * 0 : 0;
      for (let r = 0; r < 3; r++) {
        c.fillStyle = S.ris ? R.phaseColor(ph, 0.95) : (dark ? '#2b3a5c' : '#aab8d0');
        c.fillRect(rx + n * tw + 0.5, RC.y - 8 + r * 10, Math.max(1, tw - 1), 8);
      }
    }
    R.txt(c, 'RIS', RC.x, RC.y - 20, { al: 'center', col: R.C.accent, px: 13, wt: 800 });
    R.txt(c, 'meta-atoms \u00B7 \u03BB/2', RC.x + rw / 2 + 12, RC.y + 6, { col: R.C.dim, px: 11 });

    // Tx
    for (let k = 0; k < 3; k++) {
      const f = ((t * 0.6 + k / 3) % 1);
      c.strokeStyle = 'rgba(122,167,255,' + (0.5 * (1 - f)) + ')'; c.lineWidth = 2; c.beginPath(); c.arc(TX.x, TX.y - 30, 12 + f * 55, -1.1, 1.1); c.stroke();
    }
    c.fillStyle = dark ? '#5a78c0' : '#4a64a8'; c.fillRect(TX.x - 3, TX.y - 30, 6, 52);
    c.beginPath(); c.moveTo(TX.x - 12, TX.y + 22); c.lineTo(TX.x, TX.y - 10); c.lineTo(TX.x + 12, TX.y + 22); c.closePath(); c.strokeStyle = dark ? '#5a78c0' : '#4a64a8'; c.lineWidth = 2; c.stroke();
    c.fillStyle = R.C.accent; c.beginPath(); c.arc(TX.x, TX.y - 32, 7, 0, TAU); c.fill();
    R.txt(c, 'Tx', TX.x, TX.y + 42, { al: 'center', px: 14, wt: 800 });

    // user
    const col = ui.cache.snr > 15 ? R.C.good : (ui.cache.snr > 5 ? R.C.warn : R.C.accent2);
    const pl = (t * 0.9) % 1;
    c.strokeStyle = col; c.globalAlpha = 1 - pl; c.lineWidth = 2; c.beginPath(); c.arc(U.x, U.y, 16 + pl * 26, 0, TAU); c.stroke(); c.globalAlpha = 1;
    c.fillStyle = col; c.beginPath(); c.arc(U.x, U.y, 11, 0, TAU); c.fill();
    c.fillStyle = dark ? '#06101e' : '#fff'; c.beginPath(); c.arc(U.x, U.y - 3, 3.2, 0, TAU); c.fill(); R.rr(c, U.x - 5, U.y + 1, 10, 6, 3); c.fill();
    R.txt(c, 'User', U.x, U.y + 34, { al: 'center', px: 13, wt: 800 });
    R.txt(c, (ui.cache.snr).toFixed(1) + ' dB', U.x, U.y - 24, { al: 'center', col: col, px: 12, mono: true });
    if (S.cover) legend(c);
    strip(c, t);
  }
  function path(c, x1, y1, x2, y2, col, t, dash, w) {
    c.strokeStyle = col; c.lineWidth = w; c.globalAlpha = 0.85;
    if (dash) c.setLineDash([9, 7]); c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
    const L = Math.hypot(x2 - x1, y2 - y1);
    for (let k = 0; k < Math.max(1, Math.floor(L / 110)); k++) {
      const f = ((t * 0.28 + k * 110 / L) % 1);
      c.fillStyle = col; c.beginPath(); c.arc(R.lerp(x1, x2, f), R.lerp(y1, y2, f), 3.6, 0, TAU); c.fill();
    }
  }
  function legend(c) {
    const x = 28, y = 700, w = 190, h = 10;
    const g = c.createLinearGradient(x, 0, x + w, 0); STOPS.forEach(s => g.addColorStop(s[0], 'rgb(' + s[1].map(Math.round) + ')'));
    c.fillStyle = g; R.rr(c, x, y, w, h, 5); c.fill();
    R.txt(c, '-105', x, y + 26, { px: 11, col: R.C.dim, mono: true }); R.txt(c, '-37 dBm', x + w, y + 26, { px: 11, col: R.C.dim, al: 'right', mono: true });
    R.txt(c, 'Coverage', x, y - 8, { px: 12, col: R.C.dim });
  }
  function strip(c, t) {                                 // live strip chart: direct vs RIS vs total
    const x = 790, y = 676, w = 290, h = 104;
    R.rr(c, x, y, w, h, 10); c.fillStyle = R.theme === 'dark' ? 'rgba(8,14,28,.86)' : 'rgba(255,255,255,.9)'; c.fill(); c.strokeStyle = R.C.line; c.lineWidth = 1; c.stroke();
    const H = S.hist, Y = v => y + h - 14 - R.clamp((v + 100) / 60, 0, 1) * (h - 28);
    const tr = (key, col, wd) => { c.strokeStyle = col; c.lineWidth = wd; c.beginPath(); H.forEach((p, i) => { const px = x + 8 + i / 239 * (w - 16); i ? c.lineTo(px, Y(p[key])) : c.moveTo(px, Y(p[key])); }); c.stroke(); };
    c.save(); R.rr(c, x, y, w, h, 10); c.clip();
    tr('d', R.C.accent2, 1.6); if (S.ris) tr('r', R.C.accent, 1.6); tr('t', R.C.good, 2.4);
    c.restore();
    R.txt(c, 'Received power', x + 10, y + 14, { px: 11, col: R.C.dim });
    R.txt(c, 'Direct', x + w - 10, y + 14, { px: 10, col: R.C.accent2, al: 'right' });
    R.txt(c, 'RIS', x + w - 52, y + 14, { px: 10, col: R.C.accent, al: 'right' }); R.txt(c, 'Total', x + w - 80, y + 14, { px: 10, col: R.C.good, al: 'right' });
  }

  /* ---------- init ---------- */
  function init(view) {
    const v = R.mkView(view, 'WHAT IS RIS', 'Tx \u2192 RIS \u2192 User');
    st = R.Stage(v.cv, DW, DH, drawScene);
    const sd = v.side;
    S.ris = R.param('ris', 'on') !== 'off'; S.block = R.param('block', 'on') !== 'off';
    const ux = parseFloat(R.param('ux', S.ux)), uy = parseFloat(R.param('uy', S.uy)); if (isFinite(ux)) S.ux = ux; if (isFinite(uy)) S.uy = uy;
    R.ui.h3(sd, 'Controls');
    ui.ris = R.ui.seg(sd, { label: 'RIS', val: S.ris ? 'on' : 'off', key: 'ris', opts: [['on', 'ON'], ['off', 'OFF']], onchange: v => { S.ris = v === 'on'; dirty = true; } });
    ui.blk = R.ui.seg(sd, { label: 'Blocker', val: S.block ? 'on' : 'off', key: 'block', opts: [['on', 'Present'], ['off', 'Removed']], onchange: v => { S.block = v === 'on'; dirty = true; } });
    ui.cov = R.ui.seg(sd, { label: 'Coverage map', val: 'on', key: 'cov', opts: [['on', 'Show'], ['off', 'Hide']], onchange: v => { S.cover = v === 'on'; } });
    S.cover = ui.cov.val === 'on';
    ui.N = R.ui.slider(sd, { label: 'Meta-atoms N', min: 8, max: 64, step: 8, val: 32, key: 'N', fmt: v => v + '', onchange: v => { S.N = v; dirty = true; } }); S.N = ui.N.val;
    ui.Pt = R.ui.slider(sd, { label: 'Tx power', min: 10, max: 30, step: 1, val: 20, key: 'Pt', fmt: v => v + ' dBm', onchange: v => { S.Pt = v; dirty = true; } }); S.Pt = ui.Pt.val;
    ui.ux = R.ui.slider(sd, { label: 'User x', min: 40, max: 1060, step: 1, val: S.ux, fmt: v => (v * MPP).toFixed(1) + ' m', onchange: v => { S.ux = v; dirty = true; } });
    ui.uy = R.ui.slider(sd, { label: 'User y', min: 130, max: 770, step: 1, val: S.uy, fmt: v => (v * MPP).toFixed(1) + ' m', onchange: v => { S.uy = v; dirty = true; } });
    ui.walk = R.ui.btns(sd, [['Walk', () => { S.walk = !S.walk; ui.walk[0].classList.toggle('pri', S.walk); }], ['Reset', () => { S.ux = 800; S.uy = 520; syncXY(); dirty = true; }]]);
    R.ui.h3(sd, 'Link at user');
    ui.rd = R.ui.ro(sd, 'Direct path', 'pink'); ui.rr = R.ui.ro(sd, 'RIS path', 'acc'); ui.rt = R.ui.ro(sd, 'Total', ''); ui.rs = R.ui.ro(sd, 'SNR', 'good'); ui.rg = R.ui.ro(sd, 'RIS gain', 'good'); ui.rb = R.ui.ro(sd, 'Spectral eff.', '');
    ui.info = R.ui.info(sd);
    ui.info('Meta-atoms', ['Redirect signals', 'Control reflected phase', 'Improve coverage']);
    // drag the user on the canvas
    v.cv.addEventListener('pointerdown', e => { const p = st.pt(e); if (Math.hypot(p.x - S.ux, p.y - S.uy) < 60) { drag = true; v.cv.setPointerCapture(e.pointerId); move(e); } });
    v.cv.addEventListener('pointermove', e => { if (drag) move(e); });
    v.cv.addEventListener('pointerup', () => { drag = false; });
    function move(e) {
      const p = st.pt(e); S.ux = R.clamp(p.x, 40, 1060); S.uy = R.clamp(p.y, 130, 770);
      if (S.block && S.ux > BLD.x - 14 && S.ux < BLD.x + BLD.w + 14 && S.uy > BLD.y - 14 && S.uy < BLD.y + BLD.h + 14) S.ux = BLD.x + BLD.w + 14;
      syncXY(); dirty = true;
    }
    function syncXY() { ui.ux.set(S.ux, true); ui.uy.set(S.uy, true); R.setParam('ux', Math.round(S.ux)); R.setParam('uy', Math.round(S.uy)); }
    ui.syncXY = syncXY;
  }

  function frame(t, dt) {
    if (S.walk) {
      S.ux = 800 + 210 * Math.sin(t * 0.45); S.uy = 470 + 190 * Math.cos(t * 0.31);
      if (S.block && S.ux < BLD.x + BLD.w + 14) S.ux = BLD.x + BLD.w + 14;
      ui.ux.set(S.ux, true); ui.uy.set(S.uy, true); dirty = true;
    }
    if (dirty) { buildMap(); dirty = false; }
    st.render(t, dt);
    const k = ui.cache; if (!k) return;
    S.tH += dt; if (S.tH > 0.05) { S.tH = 0; S.hist.push({ d: R.clamp(k.pd, -100, -40), r: R.clamp(k.pr, -100, -40), t: R.clamp(k.pt, -100, -40) }); if (S.hist.length > 240) S.hist.shift(); }
    const f = v => (v < -150 ? 'off' : v.toFixed(1) + ' dBm');
    ui.rd(f(k.pd)); ui.rr(S.ris ? f(k.pr) : 'off'); ui.rt(f(k.pt));
    ui.rs(k.snr.toFixed(1) + ' dB', k.snr > 15 ? 'good' : (k.snr > 5 ? 'warn' : 'pink'));
    const gain = k.snr - (sumdB(pDirect(S.ux, S.uy, 0), -200) - NOISE);
    ui.rg((S.ris ? '+' : '') + (S.ris ? gain : 0).toFixed(1) + ' dB', S.ris && gain > 0.5 ? 'good' : '');
    ui.rb(Math.log2(1 + Math.pow(10, k.snr / 10)).toFixed(1) + ' b/s/Hz');
  }
  R.tabs.push({ id: 'what', init, frame, onShow() { dirty = true; } });
})();
