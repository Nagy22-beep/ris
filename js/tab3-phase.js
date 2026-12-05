'use strict';
/* =====================================================================
   TAB 3 - PHASE CONTROL
   Live parallel RLC unit cell:  Zn = 1/(1/R + jwC + 1/(jwL))
   Gamma = (Zn - Z0)/(Zn + Z0) = |Gamma| e^(j theta),  f0 = 1/(2 pi sqrt(LC))
   Resonance curve, phase vs frequency, Smith chart, phase vs bias.
   ===================================================================== */
(function () {
  const R = RIS, TAU = R.TAU, P = R.phys, CS = P.cellSet, Z0 = P.Z0;
  const DW = 1100, DH = 800;
  let st, ui = {}, cur = null;

  const Cnow = () => CS.mode === 'man' ? CS.Cman : P.Cof(CS.V, CS.mode);
  const deg = a => a * 180 / Math.PI;
  const fmtZ = Z => Z.re.toFixed(0) + (Z.im < 0 ? ' \u2212 j' : ' + j') + Math.abs(Z.im).toFixed(0) + ' \u03A9';

  function compute() {
    const C = Cnow(), r = P.cell(CS.R, CS.L, C, CS.f);
    cur = { C, Z: r.Z, G: r.G, f0: r.f0 };
  }

  /* ---------- schematic ---------- */
  function res(c, x, y0, y1, col) {
    const n = 7, a = y0 + (y1 - y0) * 0.22, b = y1 - (y1 - y0) * 0.22;
    c.strokeStyle = col; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, a);
    for (let i = 0; i < n; i++) c.lineTo(x + (i % 2 ? -9 : 9), a + (b - a) * (i + 0.5) / n);
    c.lineTo(x, b); c.lineTo(x, y1); c.stroke();
  }
  function coil(c, x, y0, y1, col) {
    const a = y0 + (y1 - y0) * 0.2, b = y1 - (y1 - y0) * 0.2, n = 5, h = (b - a) / n;
    c.strokeStyle = col; c.lineWidth = 2.4; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, a);
    for (let i = 0; i < n; i++) c.bezierCurveTo(x + 17, a + i * h, x + 17, a + (i + 1) * h, x, a + (i + 1) * h);
    c.lineTo(x, y1); c.stroke();
  }
  function cap(c, x, y0, y1, col) {
    const m = (y0 + y1) / 2;
    c.strokeStyle = col; c.lineWidth = 2.6; c.beginPath(); c.moveTo(x, y0); c.lineTo(x, m - 6); c.moveTo(x - 16, m - 6); c.lineTo(x + 16, m - 6); c.moveTo(x - 16, m + 6); c.lineTo(x + 16, m + 6); c.moveTo(x, m + 6); c.lineTo(x, y1); c.stroke();
    if (CS.mode !== 'man') { c.beginPath(); c.moveTo(x - 24, m + 16); c.lineTo(x + 24, m - 18); c.stroke(); c.beginPath(); c.moveTo(x + 24, m - 18); c.lineTo(x + 14, m - 17); c.moveTo(x + 24, m - 18); c.lineTo(x + 20, m - 9); c.stroke(); }
  }
  function drawSchem(c, t) {
    const dark = R.theme === 'dark';
    const X = 20, Y = 56, W = 520, H = 250;
    R.rr(c, X, Y, W, H, 12); c.fillStyle = dark ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.03)'; c.fill(); c.strokeStyle = R.C.line; c.lineWidth = 1.2; c.stroke();
    const ty = 86, by = 168, xs = [140, 230, 320];
    c.strokeStyle = R.C.dim; c.lineWidth = 2.4; c.beginPath(); c.moveTo(70, ty); c.lineTo(350, ty); c.moveTo(70, by); c.lineTo(350, by); c.moveTo(70, ty); c.lineTo(70, by); c.stroke();
    res(c, xs[0], ty, by, R.C.warn); coil(c, xs[1], ty, by, R.C.accent2); cap(c, xs[2], ty, by, R.C.good);
    R.txt(c, 'R', xs[0] + 18, ty + 36, { px: 15, col: R.C.warn, wt: 800 }); R.txt(c, 'L', xs[1] + 24, ty + 36, { px: 15, col: R.C.accent2, wt: 800 }); R.txt(c, 'C', xs[2] + 22, ty + 36, { px: 15, col: R.C.good, wt: 800 });
    R.txt(c, CS.R.toFixed(0) + ' \u03A9', xs[0], by + 18, { al: 'center', px: 12, col: R.C.warn, mono: true });
    R.txt(c, (CS.L * 1e9).toFixed(1) + ' nH', xs[1], by + 18, { al: 'center', px: 12, col: R.C.accent2, mono: true });
    R.txt(c, (cur.C * 1e12).toFixed(3) + ' pF', xs[2], by + 18, { al: 'center', px: 12, col: R.C.good, mono: true });
    R.txt(c, 'losses', xs[0], ty - 6, { al: 'center', px: 10, col: R.C.dim }); R.txt(c, 'current path', xs[1], ty - 6, { al: 'center', px: 10, col: R.C.dim }); R.txt(c, 'gaps + tunable', xs[2], ty - 6, { al: 'center', px: 10, col: R.C.dim });
    // terminal Zn
    c.fillStyle = R.C.ink; c.beginPath(); c.arc(70, ty, 4, 0, TAU); c.arc(70, by, 4, 0, TAU); c.fill();
    R.txt(c, 'Z\u2099', 50, (ty + by) / 2 + 5, { al: 'right', px: 16, wt: 800, col: R.C.accent });
    // flowing current dots
    const L = 280 + (by - ty);
    for (let k = 0; k < 3; k++) {
      const w = [1 / CS.R, 0.4 * (1 / (TAU * CS.f * CS.L)) , TAU * CS.f * cur.C];
      const wt = w[k] / (w[0] + w[1] + w[2]);
      for (let m = 0; m < 3; m++) {
        const f = ((t * 0.5 + m / 3) % 1); if (m / 3 > wt * 3 + 0.2) continue;
        const px = xs[k], py = R.lerp(ty, by, f); c.fillStyle = '#fff'; c.globalAlpha = 0.4 + wt; c.beginPath(); c.arc(px, py, 2.6, 0, TAU); c.fill(); c.globalAlpha = 1;
      }
    }
    // phase scope
    const sx = 372, sy = 70, sw = 150, sh = 118, ph = cur.G.ph, mg = cur.G.mag;
    R.rr(c, sx, sy, sw, sh, 8); c.fillStyle = dark ? 'rgba(0,0,0,.25)' : 'rgba(255,255,255,.6)'; c.fill(); c.strokeStyle = R.C.line; c.stroke();
    c.save(); c.beginPath(); c.rect(sx, sy, sw, sh); c.clip();
    c.strokeStyle = R.C.line; c.beginPath(); c.moveTo(sx, sy + sh / 2); c.lineTo(sx + sw, sy + sh / 2); c.stroke();
    const wave = (A, p, col, lw) => { c.strokeStyle = col; c.lineWidth = lw; c.beginPath(); for (let i = 0; i <= 120; i++) { const u = i / 120, y = sy + sh / 2 - Math.sin(u * TAU * 1.5 - t * 4 + p) * A * (sh / 2 - 12); i ? c.lineTo(sx + u * sw, y) : c.moveTo(sx, y); } c.stroke(); };
    wave(1, 0, R.C.accent, 1.8); wave(mg, ph, R.C.accent2, 2.4);
    c.restore();
    R.txt(c, 'incident', sx + 6, sy + 13, { px: 10, col: R.C.accent }); R.txt(c, 'reflected', sx + sw - 6, sy + 13, { px: 10, col: R.C.accent2, al: 'right' });
    R.txt(c, '\u03B8 = ' + deg(ph).toFixed(0) + '\u00B0', sx + sw / 2, sy + sh + 16, { al: 'center', px: 13, col: R.C.accent2, mono: true });
    // equations with live numbers
    R.txt(c, 'Z\u2099 = 1 / ( 1/R + j\u03C9C + 1/(j\u03C9L) )', X + 16, 222, { px: 14, mono: true });
    R.txt(c, '= ' + fmtZ(cur.Z), X + W - 16, 222, { px: 14, mono: true, col: R.C.accent, al: 'right' });
    R.txt(c, '\u0393\u2099 = (Z\u2099 \u2212 Z\u2080)/(Z\u2099 + Z\u2080) = |\u0393|e^(j\u03B8)', X + 16, 250, { px: 14, mono: true });
    R.txt(c, '= ' + cur.G.mag.toFixed(2) + ' \u2220 ' + deg(cur.G.ph).toFixed(0) + '\u00B0', X + W - 16, 250, { px: 14, mono: true, col: R.C.accent2, al: 'right' });
    R.txt(c, 'f\u2080 = 1 / (2\u03C0\u221ALC)', X + 16, 278, { px: 14, mono: true });
    R.txt(c, '= ' + (cur.f0 / 1e9).toFixed(2) + ' GHz     Z\u2080 = 377 \u03A9', X + W - 16, 278, { px: 14, mono: true, col: R.C.good, al: 'right' });
  }

  /* ---------- curves ---------- */
  const FA = 2e9, FB = 6e9;
  function drawRes(c) {
    const x = 20, y = 322, w = 520, h = 218;
    let zmax = 100; const N = 160, pts = [];
    for (let i = 0; i <= N; i++) { const f = FA + (FB - FA) * i / N, Z = P.Zn(CS.R, CS.L, cur.C, f); pts.push([f, Math.hypot(Z.re, Z.im)]); zmax = Math.max(zmax, pts[i][1]); }
    zmax *= 1.12;
    const m = R.plot(c, x, y, w, h, { x0: FA / 1e9, x1: FB / 1e9, y0: 0, y1: zmax });
    const g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(53,208,255,.35)'); g.addColorStop(1, 'rgba(53,208,255,0)');
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(m.X(p[0] / 1e9), m.Y(p[1])) : c.moveTo(m.X(p[0] / 1e9), m.Y(p[1]))); c.lineTo(m.X(FB / 1e9), y + h); c.lineTo(m.X(FA / 1e9), y + h); c.closePath(); c.fillStyle = g; c.fill();
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(m.X(p[0] / 1e9), m.Y(p[1])) : c.moveTo(m.X(p[0] / 1e9), m.Y(p[1]))); c.strokeStyle = R.C.accent; c.lineWidth = 2.6; c.stroke();
    vline(c, m.X(cur.f0 / 1e9), y, h, R.C.accent2, 'f\u2080 ' + (cur.f0 / 1e9).toFixed(2), true);
    vline(c, m.X(CS.f / 1e9), y, h, R.C.good, 'f ' + (CS.f / 1e9).toFixed(2), false);
    R.txt(c, '|Z\u2099| (\u03A9) vs frequency', x + 12, y + 18, { px: 12, col: R.C.dim });
    for (let g2 = 2; g2 <= 6; g2++) R.txt(c, g2 + '', m.X(g2), y + h - 5, { al: 'center', px: 10, col: R.C.dim, mono: true });
    R.txt(c, 'GHz', x + w - 8, y + h - 5, { al: 'right', px: 10, col: R.C.dim });
  }
  function vline(c, px, y, h, col, label, top) {
    c.setLineDash([5, 5]); c.strokeStyle = col; c.lineWidth = 1.8; c.beginPath(); c.moveTo(px, y + 26); c.lineTo(px, y + h); c.stroke(); c.setLineDash([]);
    R.chip(c, label, px, y + (top ? 28 : 46), col, { px: 10, al: 'center' });
  }
  function drawPhase(c) {
    const x = 20, y = 556, w = 520, h = 224;
    const m = R.plot(c, x, y, w, h, { x0: FA / 1e9, x1: FB / 1e9, y0: -180, y1: 180 });
    const N = 200; let prev = null;
    c.lineWidth = 2.8;
    for (let i = 0; i <= N; i++) {
      const f = FA + (FB - FA) * i / N, G = P.gamma(P.Zn(CS.R, CS.L, cur.C, f)), px = m.X(f / 1e9), py = m.Y(deg(G.ph));
      if (prev && Math.abs(py - prev[1]) < h * 0.6) { c.strokeStyle = R.phaseColor(G.ph); c.beginPath(); c.moveTo(prev[0], prev[1]); c.lineTo(px, py); c.stroke(); }
      prev = [px, py];
    }
    c.setLineDash([3, 4]); c.strokeStyle = R.C.warn; c.lineWidth = 1.4; c.beginPath();
    for (let i = 0; i <= N; i++) { const f = FA + (FB - FA) * i / N, G = P.gamma(P.Zn(CS.R, CS.L, cur.C, f)); const px = m.X(f / 1e9), py = y + h - G.mag * (h - 30) - 10; i ? c.lineTo(px, py) : c.moveTo(px, py); }
    c.stroke(); c.setLineDash([]);
    vline(c, m.X(cur.f0 / 1e9), y, h, R.C.accent2, 'f\u2080', true);
    const px = m.X(CS.f / 1e9), py = m.Y(deg(cur.G.ph));
    vline(c, px, y, h, R.C.good, 'f', false);
    c.fillStyle = R.phaseColor(cur.G.ph); c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(px, py, 7, 0, TAU); c.fill(); c.stroke();
    R.txt(c, '\u03B8 (deg)  and  |\u0393| (dashed)', x + 12, y + 18, { px: 12, col: R.C.dim });
    R.txt(c, '+180', x + 6, m.Y(180) + 12, { px: 10, col: R.C.dim, mono: true }); R.txt(c, '0', x + 6, m.Y(0) - 3, { px: 10, col: R.C.dim, mono: true }); R.txt(c, '\u2212180', x + 6, m.Y(-180) - 5, { px: 10, col: R.C.dim, mono: true });
    for (let g2 = 2; g2 <= 6; g2++) R.txt(c, g2 + '', m.X(g2), y + h - 5, { al: 'center', px: 10, col: R.C.dim, mono: true });
  }

  /* ---------- Smith chart (reflection-coefficient plane) ---------- */
  function drawSmith(c, t) {
    const cx = 822, cy = 316, r = 238;
    const X = v => cx + v * r, Y = v => cy - v * r;
    c.save(); c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.clip();
    c.fillStyle = R.theme === 'dark' ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.03)'; c.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    c.strokeStyle = R.C.line; c.lineWidth = 1;
    [0.2, 0.5, 1, 2, 5].forEach(rr => { c.beginPath(); c.arc(X(rr / (1 + rr)), cy, r / (1 + rr), 0, TAU); c.stroke(); });
    [0.2, 0.5, 1, 2, 5].forEach(xx => { [1, -1].forEach(sg => { c.beginPath(); c.arc(X(1), Y(sg / xx), r / xx, 0, TAU); c.stroke(); }); });
    c.beginPath(); c.moveTo(cx - r, cy); c.lineTo(cx + r, cy); c.stroke();
    c.restore();
    c.strokeStyle = R.C.dim; c.lineWidth = 1.8; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.stroke();
    R.txt(c, 'Z\u2080 centre', cx + 8, cy + 16, { px: 10, col: R.C.dim });
    R.txt(c, 'SMITH CHART', cx - r, 52, { px: 12, col: R.C.accent, wt: 800 }); R.txt(c, '\u0393 plane, normalised to Z\u2080 = 377 \u03A9', cx - r + 110, 52, { px: 11, col: R.C.dim });
    // frequency locus at current C
    c.strokeStyle = R.C.dim; c.setLineDash([4, 5]); c.lineWidth = 1.4; c.beginPath();
    for (let i = 0; i <= 160; i++) { const f = FA + (FB - FA) * i / 160, G = P.gamma(P.Zn(CS.R, CS.L, cur.C, f)); i ? c.lineTo(X(G.re), Y(G.im)) : c.moveTo(X(G.re), Y(G.im)); }
    c.stroke(); c.setLineDash([]);
    // bias locus at f_op
    if (CS.mode === 'var') {
      c.lineWidth = 4; let prev = null;
      for (let V = 0; V <= P.VAR.Vmax + 1e-6; V += 0.1) {
        const G = P.cell(CS.R, CS.L, P.Cof(V, 'var'), CS.f).G; const p = [X(G.re), Y(G.im)];
        if (prev) { c.strokeStyle = R.phaseColor(G.ph); c.beginPath(); c.moveTo(prev[0], prev[1]); c.lineTo(p[0], p[1]); c.stroke(); } prev = p;
      }
      R.chip(c, '0 V', X(P.cell(CS.R, CS.L, P.Cof(0, 'var'), CS.f).G.re), Y(P.cell(CS.R, CS.L, P.Cof(0, 'var'), CS.f).G.im), R.C.dim, { px: 10, al: 'center' });
      R.chip(c, '15 V', X(P.cell(CS.R, CS.L, P.Cof(15, 'var'), CS.f).G.re), Y(P.cell(CS.R, CS.L, P.Cof(15, 'var'), CS.f).G.im), R.C.dim, { px: 10, al: 'center' });
    } else if (CS.mode === 'pin') {
      [0, 1].forEach(s => { const G = P.cell(CS.R, CS.L, P.Cof(s ? 1 : 0, 'pin'), CS.f).G; c.fillStyle = R.phaseColor(G.ph); c.beginPath(); c.arc(X(G.re), Y(G.im), 6, 0, TAU); c.fill(); R.chip(c, s ? 'ON' : 'OFF', X(G.re), Y(G.im) - 18, R.C.dim, { px: 10, al: 'center' }); });
    }
    // current point + phase arc
    const gx = X(cur.G.re), gy = Y(cur.G.im);
    c.strokeStyle = R.C.accent2; c.lineWidth = 2; c.beginPath(); c.moveTo(cx, cy); c.lineTo(gx, gy); c.stroke();
    c.beginPath(); c.arc(cx, cy, 34, 0, -cur.G.ph, cur.G.ph > 0); c.stroke();
    c.save(); c.shadowColor = R.phaseColor(cur.G.ph); c.shadowBlur = 18; c.fillStyle = R.phaseColor(cur.G.ph); c.beginPath(); c.arc(gx, gy, 9, 0, TAU); c.fill(); c.restore();
    c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(gx, gy, 9, 0, TAU); c.stroke();
    R.chip(c, '\u0393 = ' + cur.G.mag.toFixed(2) + ' \u2220 ' + deg(cur.G.ph).toFixed(0) + '\u00B0', gx + (gx > cx ? -14 : 14), gy - 26, R.C.accent2, { px: 12, al: gx > cx ? 'right' : 'left' });
    R.txt(c, '\u03B8', cx + 40, cy - 8, { px: 13, col: R.C.accent2, wt: 800 });
  }

  /* ---------- phase vs bias ---------- */
  function drawBias(c) {
    const x = 580, y = 576, w = 500, h = 204;
    const m = R.plot(c, x, y, w, h, { x0: 0, x1: 15, y0: -180, y1: 180 });
    let rng = [9, -9];
    if (CS.mode === 'var') {
      let prev = null; c.lineWidth = 3;
      for (let V = 0; V <= 15.001; V += 0.1) {
        const G = P.cell(CS.R, CS.L, P.Cof(V, 'var'), CS.f).G, px = m.X(V), py = m.Y(deg(G.ph));
        if (prev && Math.abs(py - prev[1]) < h * 0.6) { c.strokeStyle = R.phaseColor(G.ph); c.beginPath(); c.moveTo(prev[0], prev[1]); c.lineTo(px, py); c.stroke(); } prev = [px, py];
      }
      c.setLineDash([3, 4]); c.strokeStyle = R.C.warn; c.lineWidth = 1.4; c.beginPath();
      for (let V = 0; V <= 15.001; V += 0.1) { const G = P.cell(CS.R, CS.L, P.Cof(V, 'var'), CS.f).G; const px = m.X(V), py = y + h - G.mag * (h - 30) - 10; V ? c.lineTo(px, py) : c.moveTo(px, py); } c.stroke(); c.setLineDash([]);
      const px = m.X(CS.V), py = m.Y(deg(cur.G.ph)); c.fillStyle = R.phaseColor(cur.G.ph); c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(px, py, 7, 0, TAU); c.fill(); c.stroke();
      c.setLineDash([4, 4]); c.strokeStyle = R.C.good; c.lineWidth = 1.4; c.beginPath(); c.moveTo(px, y + 26); c.lineTo(px, y + h); c.stroke(); c.setLineDash([]);
    } else if (CS.mode === 'pin') {
      [0, 1].forEach(s => { const G = P.cell(CS.R, CS.L, P.Cof(s ? 1 : 0, 'pin'), CS.f).G; const px = m.X(s ? 12 : 3), py = m.Y(deg(G.ph)); c.fillStyle = R.phaseColor(G.ph); c.beginPath(); c.arc(px, py, 10, 0, TAU); c.fill(); R.txt(c, s ? 'ON' : 'OFF', px, py - 16, { al: 'center', px: 12, col: R.C.ink }); });
    } else R.txt(c, 'Manual C: use the C slider', x + w / 2, y + h / 2, { al: 'center', px: 13, col: R.C.dim });
    R.txt(c, '\u03B8 (deg) at f vs bias V', x + 12, y + 18, { px: 12, col: R.C.dim });
    for (let v = 0; v <= 15; v += 3) R.txt(c, v + ' V', m.X(v) + (v === 0 ? 14 : 0), y + h - 5, { al: 'center', px: 10, col: R.C.dim, mono: true });
  }

  function draw(c, t) {
    compute();
    drawSchem(c, t); drawRes(c); drawPhase(c); drawSmith(c, t); drawBias(c);
    updateRO();
  }

  /* ---------- controls ---------- */
  function range() {
    if (CS.mode !== 'var') return '\u2013';
    let a = [], lo = 9, hi = -9;
    for (let V = 0; V <= 15.001; V += 0.1) a.push(P.cell(CS.R, CS.L, P.Cof(V, 'var'), CS.f).G.ph);
    let mx = 0; for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j += 3) mx = Math.max(mx, Math.abs(deg(a[i] - a[j])));
    return Math.min(360, mx).toFixed(0) + '\u00B0';
  }
  let ro = {}, rcount = 0;
  function updateRO() {
    if (!ro.C) return;
    ro.C((cur.C * 1e12).toFixed(3) + ' pF'); ro.f0((cur.f0 / 1e9).toFixed(3) + ' GHz'); ro.df(((CS.f - cur.f0) / 1e6).toFixed(0) + ' MHz');
    ro.Z(fmtZ(cur.Z)); ro.mag(cur.G.mag.toFixed(3)); ro.ph(deg(cur.G.ph).toFixed(1) + '\u00B0'); ro.loss((10 * Math.log10(Math.max(1e-6, cur.G.mag * cur.G.mag))).toFixed(1) + ' dB');
    if (++rcount % 20 === 1) ro.rng(range());
    if (ui.Cs && CS.mode !== 'man') ui.Cs.set(cur.C * 1e12, true);
  }
  function init(view) {
    const v = R.mkView(view, 'PHASE CONTROL', 'RLC unit cell');
    st = R.Stage(v.cv, DW, DH, draw);
    const sd = v.side;
    R.ui.h3(sd, 'Unit cell');
    ui.mode = R.ui.seg(sd, { label: 'Tuning element', val: CS.mode, key: 'diode', opts: [['var', 'Varactor'], ['pin', 'PIN'], ['man', 'Manual C']], onchange: m => { CS.mode = m; sync(); } }); CS.mode = ui.mode.val;
    ui.V = R.ui.slider(sd, { label: 'Bias voltage', min: 0, max: 15, step: 0.1, val: CS.V, key: 'V', fmt: x => x.toFixed(1) + ' V', onchange: x => { CS.V = x; } }); CS.V = ui.V.val;
    ui.Cs = R.ui.slider(sd, { label: 'C', min: 0.1, max: 0.9, step: 0.005, val: CS.Cman * 1e12, key: 'C', fmt: x => x.toFixed(3) + ' pF', onchange: x => { if (CS.mode === 'man') CS.Cman = x * 1e-12; } }); CS.Cman = ui.Cs.val * 1e-12;
    ui.R = R.ui.slider(sd, { label: 'R', min: 150, max: 3000, step: 10, val: CS.R, key: 'R', fmt: x => x.toFixed(0) + ' \u03A9', onchange: x => { CS.R = x; } }); CS.R = ui.R.val;
    ui.L = R.ui.slider(sd, { label: 'L', min: 3, max: 12, step: 0.1, val: CS.L * 1e9, key: 'L', fmt: x => x.toFixed(1) + ' nH', onchange: x => { CS.L = x * 1e-9; } }); CS.L = ui.L.val * 1e-9;
    ui.F = R.ui.slider(sd, { label: 'Frequency f', min: 2.5, max: 5, step: 0.01, val: CS.f / 1e9, key: 'f', fmt: x => x.toFixed(2) + ' GHz', onchange: x => { CS.f = x * 1e9; } }); CS.f = ui.F.val * 1e9;
    function sync() { ui.V.disable(CS.mode === 'man'); ui.Cs.disable(CS.mode !== 'man'); }
    sync();
    R.ui.h3(sd, 'Readouts');
    ro.C = R.ui.ro(sd, 'C'); ro.f0 = R.ui.ro(sd, 'f\u2080', 'good'); ro.df = R.ui.ro(sd, 'f \u2212 f\u2080'); ro.Z = R.ui.ro(sd, 'Z\u2099', 'warn'); ro.mag = R.ui.ro(sd, '|\u0393|', 'pink'); ro.ph = R.ui.ro(sd, '\u03B8', 'pink'); ro.loss = R.ui.ro(sd, 'Reflection loss'); ro.rng = R.ui.ro(sd, 'Phase range');
    const inf = R.ui.info(sd);
    inf('Phase tuning', ['Wave excites patch currents', 'Diode changes R or C', 'f\u2080 and Z\u2099 change', '\u0393 gets a new phase']);
  }
  R.tabs.push({ id: 'phase', init, frame(t, dt) { st.render(t, dt); } });
})();
