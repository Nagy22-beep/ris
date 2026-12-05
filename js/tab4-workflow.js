'use strict';
/* =====================================================================
   TAB 4 - THE WORKFLOW  (software-hardware collaboration, end to end)
   1 Channel Estimation  2 Phase Optimization  3 Controller Commands
   4 DC Biasing          5 Wavefront Shaping   6 Feedback
   A 16 x 6 RIS (96 meta-atoms, lambda/2 pitch) is simulated with true
   3-D distances. Phases are estimated, optimised, quantised, written as
   frames, converted to bias voltages through the Tab 3 unit cell, and the
   reflected spherical waves are summed on a field grid every frame.
   Wave pattern uses an enlarged wavelength for display; dB numbers use
   3.5 GHz physical amplitudes (see docs).
   ===================================================================== */
(function () {
  const R = RIS, TAU = R.TAU, P = R.phys;
  const DW = 1100, DH = 800;
  const NC = 16, NR = 6, NE = NC * NR;
  const K = TAU / 40;                                   // display wavenumber (lambda = 40 px)
  const LAM = 299792458 / 3.5e9, MPP = 0.02, NOISE = -90, PT = 20;
  const TX = { x: 75, y: 725, z: 0 }, RISC = { x: 365, y: 236 };
  const FX = 24, FY = 262, CELL = 7, GXN = 96, GYN = 74;           // field grid
  const STG = [
    { n: 'Channel Estimation', s: 'CSI', T: 2.8, pk: '\u0124' },
    { n: 'Phase Optimization', s: '\u03B8 per cell', T: 2.8, pk: '\u03B8 map' },
    { n: 'Controller Commands', s: 'MCU / FPGA', T: 3.0, pk: 'frames' },
    { n: 'DC Biasing', s: 'Bias network', T: 3.0, pk: 'V map' },
    { n: 'Wavefront Shaping', s: 'Beam to user', T: 3.0, pk: 'beam' },
    { n: 'Feedback', s: 'Update on change', T: 3.0, pk: '\u0394' }
  ];
  const INFO = [
    ['Channel Estimation', ['System estimates the CSI', 'Pilots: more pilots, less error']],
    ['Phase Optimization', ['Software computes the phase', 'for each unit cell']],
    ['Controller Commands', ['MCU or FPGA converts target', 'phases into control commands']],
    ['DC Biasing', ['Bias network applies the voltage', 'or current to the diodes']],
    ['Wavefront Shaping', ['Reflected waves combine to', 'improve the received signal']],
    ['Feedback', ['System updates the configuration', 'when the channel changes']]
  ];
  const ex = new Float32Array(NE), ey = new Float32Array(NE), ez = new Float32Array(NE);
  const d1 = new Float32Array(NE), Qre = new Float32Array(NE), Qim = new Float32Array(NE);
  const d2u = new Float32Array(NE), Pure = new Float32Array(NE), Puim = new Float32Array(NE), phiT = new Float32Array(NE);
  const hwTh = new Float32Array(NE), hwMg = new Float32Array(NE).fill(1);
  const est = new Float32Array(NE), noise = new Float32Array(NE), tgTh = new Float32Array(NE), tgMg = new Float32Array(NE).fill(1);
  const code = new Int16Array(NE), Vt = new Float32Array(NE), Vap = new Float32Array(NE).fill(-1), qPh = new Float32Array(NE);
  let Pre, Pim, wQre = new Float32Array(NE), wQim = new Float32Array(NE);
  let Sre = new Float32Array(GXN * GYN), Sim = new Float32Array(GXN * GYN), fieldDirty = true;
  const U = { x: 560, y: 640 };
  const M = { mode: 'idle', stage: -1, p: 0, speed: 1, bits: 3, pilots: 4, auto: true, walk: false, run: 0, tab: null, frames: [], hand: null, alert: false, base: null, clock: 0, hist: [], loopAnim: 0, userAt: { x: 560, y: 640 } };
  let st, ui = {}, hmc, hmx, himg, rng;

  /* ---------- helpers ---------- */
  function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(TAU * rng());
  const sumdB = (a, b) => 10 * Math.log10(Math.pow(10, a / 10) + Math.pow(10, b / 10));
  function table() {
    const cs = P.cellSet, key = [cs.R, cs.L, cs.f, cs.mode, cs.Cman].join('|');
    if (!M.tab || M.tab.key !== key) {
      M.tab = P.table(cs);
      let lo = 9, hi = -9; M.tab.ph.forEach(x => { lo = Math.min(lo, x); hi = Math.max(hi, x); }); M.tab.lo = lo; M.tab.hi = hi;
    }
    return M.tab;
  }
  const bitsEff = () => (P.cellSet.mode === 'pin' ? 1 : M.bits);

  /* ---------- geometry ---------- */
  function geom() {
    for (let n = 0; n < NE; n++) {
      const c = n % NC, r = (n / NC) | 0;
      ex[n] = RISC.x + (c - (NC - 1) / 2) * 20; ey[n] = RISC.y; ez[n] = (r - (NR - 1) / 2) * 20;
      const d = Math.hypot(ex[n] - TX.x, ey[n] - TX.y, ez[n] - TX.z); d1[n] = d;
      Qre[n] = Math.cos(K * d) / d; Qim[n] = -Math.sin(K * d) / d;
    }
    Pre = new Float32Array(GXN * GYN * NE); Pim = new Float32Array(GXN * GYN * NE);
    for (let j = 0; j < GYN; j++) for (let i = 0; i < GXN; i++) {
      const x = FX + (i + 0.5) * CELL, y = FY + (j + 0.5) * CELL, o = (j * GXN + i) * NE;
      for (let n = 0; n < NE; n++) { const d = Math.hypot(x - ex[n], y - ey[n], ez[n]); Pre[o + n] = Math.cos(K * d) / d; Pim[o + n] = -Math.sin(K * d) / d; }
    }
    userGeom();
  }
  function userGeom() {
    for (let n = 0; n < NE; n++) {
      const d = Math.hypot(U.x - ex[n], U.y - ey[n], ez[n]); d2u[n] = d;
      Pure[n] = Math.cos(K * d) / d; Puim[n] = -Math.sin(K * d) / d; phiT[n] = R.wrap(-K * (d1[n] + d));
    }
  }
  function field() {
    for (let n = 0; n < NE; n++) {
      const wr = hwMg[n] * Math.cos(hwTh[n]), wi = hwMg[n] * Math.sin(hwTh[n]);
      wQre[n] = wr * Qre[n] - wi * Qim[n]; wQim[n] = wr * Qim[n] + wi * Qre[n];
    }
    for (let c = 0, o = 0; c < GXN * GYN; c++, o += NE) {
      let sr = 0, si = 0;
      for (let n = 0; n < NE; n++) { const a = Pre[o + n], b = Pim[o + n]; sr += wQre[n] * a - wQim[n] * b; si += wQre[n] * b + wQim[n] * a; }
      Sre[c] = sr; Sim[c] = si;
    }
    fieldDirty = false;
  }
  function link() {
    let sr = 0, si = 0, sa2 = 0, sa = 0;
    for (let n = 0; n < NE; n++) {
      const a = 1 / (d1[n] * MPP * d2u[n] * MPP), ph = hwTh[n] + phiT[n];
      sr += a * hwMg[n] * Math.cos(ph); si += a * hwMg[n] * Math.sin(ph); sa2 += a * a * hwMg[n] * hwMg[n]; sa += a * hwMg[n];
    }
    let fr = 0; for (let n = 0; n < NE; n++) { const a = 1 / (d1[n] * MPP * d2u[n] * MPP); fr += a * a; }
    const amp = Math.hypot(sr, si), rnd = Math.sqrt(fr), kdb = 20 * Math.log10(LAM * LAM / (16 * Math.PI));
    const pris = PT + kdb + 20 * Math.log10(Math.max(amp, 1e-9)), prand = PT + kdb + 20 * Math.log10(rnd);
    const dd = Math.hypot(U.x - TX.x, U.y - TX.y, 0) * MPP, pdir = PT - 20 * Math.log10(4 * Math.PI * dd / LAM) - 30;
    const tot = sumdB(pdir, pris), tot0 = sumdB(pdir, prand);
    // coherence of the committed phase map (resultant / sum of amplitudes)
    return { pris, pdir, tot, snr: tot - NOISE, snr0: tot0 - NOISE, gain: tot - tot0, arr: 20 * Math.log10(Math.max(amp, 1e-9) / rnd), coh: amp / sa, rand: prand };
  }

  /* ---------- state machine ---------- */
  function resetAll() {
    M.mode = 'idle'; M.stage = -1; M.p = 0; M.hand = null; M.alert = false; M.base = null; M.frames = []; M.hist = []; M.loopAnim = 0;
    hwTh.fill(0); hwMg.fill(1); Vap.fill(-1); tgTh.fill(0); tgMg.fill(1); est.fill(0); fieldDirty = true; M.run = 0;
  }
  function beginStage(i) {
    M.stage = i; M.p = 0;
    if (i === 0) { M.run++; rng = mulberry(M.run * 977 + 13); for (let n = 0; n < NE; n++) noise[n] = gauss(); userGeom(); M.userAt = { x: U.x, y: U.y }; Vap.fill(-1); M.alert = false; }
  }
  function estimate(p) {
    const sig = 1.5 / Math.sqrt(1 + p * (M.pilots - 1));
    for (let n = 0; n < NE; n++) est[n] = R.wrap(phiT[n] + noise[n] * sig);
    return sig;
  }
  function optimise() { for (let n = 0; n < NE; n++) tgTh[n] = R.wrap(-est[n]); }
  function quantise() {
    const t = table(), b = bitsEff(), bytes = [];
    let levels = null;
    if (t.Vs.length > 2 && b > 0) { levels = []; const L = 1 << b; for (let k = 0; k < L; k++) levels.push(t.lo + (t.hi - t.lo) * k / (L - 1)); }
    for (let n = 0; n < NE; n++) {
      let idx, k = 0;
      if (t.Vs.length === 2) { idx = P.nearest(t, tgTh[n]); k = idx; }
      else if (b > 0) { let be = 9; levels.forEach((lv, q) => { const e = Math.abs(R.wrap(lv - tgTh[n])); if (e < be) { be = e; k = q; } }); idx = P.nearest(t, levels[k]); }
      else { idx = P.nearest(t, tgTh[n]); k = Math.round(t.Vs[idx] / 15 * 255); }
      code[n] = k; Vt[n] = t.Vs[idx]; qPh[n] = t.ph[idx]; tgMg[n] = t.mag[idx];
    }
    // frames: SYNC, ROW, payload (b bits per cell, MSB first), XOR
    M.frames = [];
    const bb = b > 0 ? b : 8;
    for (let r = 0; r < NR; r++) {
      let bits = ''; for (let c = 0; c < NC; c++) bits += (code[r * NC + c] & ((1 << bb) - 1)).toString(2).padStart(bb, '0');
      const by = [0xA5, r]; for (let i = 0; i < bits.length; i += 8) by.push(parseInt(bits.slice(i, i + 8).padEnd(8, '0'), 2));
      let x = 0; by.forEach(v => { x ^= v; }); by.push(x); M.frames.push(by);
    }
  }
  function update(dt) {
    M.clock += dt;
    // device physics: committed bias drives the actual phase with a first-order lag
    const lag = 1 - Math.exp(-dt * M.speed / 0.45);
    let moving = false;
    for (let n = 0; n < NE; n++) {
      if (Vap[n] >= 0) {
        const dth = R.wrap(qPh[n] - hwTh[n]), dm = tgMg[n] - hwMg[n];
        if (Math.abs(dth) > 1e-3 || Math.abs(dm) > 1e-4) { hwTh[n] = R.wrap(hwTh[n] + dth * lag); hwMg[n] += dm * lag; moving = true; }
      }
    }
    if (moving) fieldDirty = true;
    // user motion (walk)
    if (M.walk) { U.x = 540 + 130 * Math.sin(M.clock * 0.42); U.y = 600 + 110 * Math.cos(M.clock * 0.3); userGeom(); ui.ux && ui.ux.set(U.x, true); ui.uy && ui.uy.set(U.y, true); }
    // handoff packet
    if (M.hand) { M.hand.t += dt * M.speed / 0.9; if (M.hand.t >= 1) M.hand = null; }
    if (M.loopAnim > 0) M.loopAnim = Math.max(0, M.loopAnim - dt * M.speed / 1.4);
    const L = link(); M.L = L;
    if (M.stage === 5 && M.p >= 1 && M.base != null) {
      M.hist.push(L.snr); if (M.hist.length > 400) M.hist.shift();
    } else if (M.stage >= 4) { M.hist.push(L.snr); if (M.hist.length > 400) M.hist.shift(); }
    if (M.mode === 'idle' || M.stage < 0) {
      if (M.stage === 5 && M.p >= 1 && M.mode === 'idle' && M.base != null && L.snr < M.base - 3) M.alert = true;
      return;
    }
    // monitoring (feedback complete)
    if (M.stage === 5 && M.p >= 1) {
      if (M.base == null) M.base = L.snr;
      // Auto: re-estimate and re-run the six stages by itself.  Manual: raise the alert
      // and stop at stage 6, so the user presses Run to re-converge.
      if (L.snr < M.base - 3) { M.alert = true; if (M.auto) { M.hand = { from: 5, to: 0, t: 0, loop: true }; M.loopAnim = 1; beginStage(0); } else M.mode = 'idle'; }
      return;
    }
    const T = STG[M.stage].T; M.p = Math.min(1, M.p + dt * M.speed / T);
    const s = M.stage, p = M.p;
    if (s === 0) { estimate(p); }
    else if (s === 1) { optimise(); }
    else if (s === 2) { if (p < 0.05 || !M.frames.length) quantise(); }
    else if (s === 3) {
      const rows = Math.min(NR, Math.floor(p * NR * 1.08) + 1);
      for (let n = 0; n < rows * NC; n++) if (Vap[n] < 0) Vap[n] = Vt[n];
    } else if (s === 4) { if (p >= 1 && M.base == null) M.base = L.snr; }
    if (M.p >= 1) {
      if (s === 3) for (let n = 0; n < NE; n++) if (Vap[n] < 0) Vap[n] = Vt[n];
      // Lock. A stale estimate (the user moved after stage 1) means the beam was shaped for a
      // channel that no longer exists. In Auto, re-estimate once instead of locking a bad beam;
      // while walking, the SNR monitor below handles it at its own pace. Otherwise the baseline
      // is what the aligned beam delivers for the channel that was estimated.
      if (s === 5) {
        const stale = M.userAt && Math.hypot(M.userAt.x - U.x, M.userAt.y - U.y) > 12;
        if (stale && !M.walk && M.auto && M.mode === 'run') { M.alert = true; M.hand = { from: 5, to: 0, t: 0, loop: true }; M.loopAnim = 1; beginStage(0); return; }
        if (!stale || M.base == null) M.base = M.L.snr;
        return;
      }
      M.hand = { from: s, to: s + 1, t: 0 };
      if (M.mode === 'run') beginStage(s + 1); else M.mode = 'idle';
    }
  }
  function stepNext() {
    if (M.stage === -1 || (M.stage === 5 && M.p >= 1)) { beginStage(M.stage === 5 ? 0 : 0); M.mode = 'step'; return; }
    if (M.mode === 'idle' && M.p >= 1 && M.stage < 5) { beginStage(M.stage + 1); M.mode = 'step'; return; }
    if (M.mode === 'idle') M.mode = 'step';
  }
  function toggleRun() {
    if (M.mode === 'run') { M.mode = 'idle'; return; }
    if (M.stage === -1 || (M.stage === 5 && M.p >= 1)) beginStage(0);
    else if (M.p >= 1 && M.stage < 5) beginStage(M.stage + 1);
    M.mode = 'run';
  }
  /* deterministic fast-forward (deep link / test): run to stage s at progress p, then pause */
  function ff(s, p) {
    resetAll(); beginStage(0); M.mode = 'run';
    for (let i = 0; i < 4000; i++) {
      update(0.05);
      if (M.stage > s || (M.stage === s && M.p >= p)) break;
    }
    M.mode = 'idle'; M.hand = null; fieldDirty = true;
  }
  window.RIS_ff = ff;

  /* ---------- drawing: pipeline ---------- */
  function icon(c, i, x, y, col) {
    c.save(); c.translate(x, y); c.strokeStyle = col; c.fillStyle = col; c.lineWidth = 2.2; c.lineCap = 'round'; c.lineJoin = 'round';
    if (i === 0) { [[-12, 6], [-4, -2], [4, 8], [12, -8]].forEach(a => { c.fillRect(a[0] - 2.5, a[1], 5, 14 - a[1]); }); }
    else if (i === 1) { c.beginPath(); c.ellipse(0, 0, 8, 11, 0, 0, TAU); c.moveTo(-8, 0); c.lineTo(8, 0); c.stroke(); c.beginPath(); c.arc(0, 0, 15, -0.9, 0.9); c.stroke(); }
    else if (i === 2) { c.strokeRect(-9, -9, 18, 18); for (let k = -1; k <= 1; k++) { c.beginPath(); c.moveTo(k * 6, -9); c.lineTo(k * 6, -14); c.moveTo(k * 6, 9); c.lineTo(k * 6, 14); c.moveTo(-9, k * 6); c.lineTo(-14, k * 6); c.moveTo(9, k * 6); c.lineTo(14, k * 6); c.stroke(); } }
    else if (i === 3) { c.beginPath(); c.moveTo(3, -14); c.lineTo(-7, 2); c.lineTo(0, 2); c.lineTo(-3, 14); c.lineTo(8, -4); c.lineTo(1, -4); c.closePath(); c.fill(); }
    else if (i === 4) { for (let k = 1; k <= 3; k++) { c.beginPath(); c.arc(-12, 0, k * 8, -0.7, 0.7); c.stroke(); } c.beginPath(); c.arc(14, 0, 3.5, 0, TAU); c.fill(); }
    else { c.beginPath(); c.arc(0, 0, 11, 0.6, TAU - 0.4); c.stroke(); c.beginPath(); c.moveTo(9, -9); c.lineTo(12, 1); c.lineTo(3, -2); c.stroke(); }
    c.restore();
  }
  function drawPipe(c, t) {
    const dark = R.theme === 'dark';
    for (let i = 0; i < 6; i++) {
      const x = 20 + i * 180, y = 52, w = 168, h = 80, act = M.stage === i, done = M.stage > i || (M.stage === i && M.p >= 1);
      c.save();
      if (act) { c.shadowColor = R.C.accent; c.shadowBlur = 18; }
      R.rr(c, x, y, w, h, 12); c.fillStyle = act ? (dark ? '#15294a' : '#e1f1fb') : (dark ? '#0f182c' : '#f2f5fa'); c.fill();
      c.strokeStyle = act ? R.C.accent : (done ? R.C.good : R.C.line); c.lineWidth = act ? 2.4 : 1.5; c.stroke(); c.restore();
      R.rr(c, x + 8, y + 8, 20, 20, 10); c.fillStyle = act ? R.C.accent : (done ? R.C.good : R.C.line); c.fill();
      R.txt(c, String(i + 1), x + 18, y + 22, { al: 'center', px: 12, wt: 800, col: dark ? '#04121c' : '#fff' });
      icon(c, i, x + 142, y + 30, act ? R.C.accent : (done ? R.C.good : R.C.dim));
      const nm = STG[i].n.split(' ');
      R.txt(c, nm[0], x + 36, y + 22, { px: 13, wt: 800, col: act ? R.C.ink : R.C.dim });
      R.txt(c, nm.slice(1).join(' '), x + 12, y + 44, { px: 13, wt: 800, col: act ? R.C.ink : R.C.dim });
      R.txt(c, STG[i].s, x + 12, y + 62, { px: 11, col: act ? R.C.accent : R.C.dim });
      if (act) { R.rr(c, x + 12, y + h - 9, w - 24, 4, 2); c.fillStyle = R.C.line; c.fill(); R.rr(c, x + 12, y + h - 9, (w - 24) * (i === 5 ? 1 : M.p), 4, 2); c.fillStyle = R.C.accent; c.fill(); }
    }
    // track + packets
    c.strokeStyle = R.C.line; c.lineWidth = 2; c.beginPath(); c.moveTo(104, 142); c.lineTo(1004, 142); c.stroke();
    for (let i = 0; i < 6; i++) { c.fillStyle = M.stage >= i ? R.C.accent : R.C.line; c.beginPath(); c.arc(104 + i * 180, 142, 4, 0, TAU); c.fill(); }
    c.setLineDash([4, 5]); c.strokeStyle = M.alert ? R.C.accent2 : R.C.line; c.beginPath(); c.moveTo(1004, 142); c.lineTo(1004, 152); c.lineTo(104, 152); c.lineTo(104, 142); c.stroke(); c.setLineDash([]);
    R.txt(c, 'loop', 560, 164, { al: 'center', px: 10, col: M.alert ? R.C.accent2 : R.C.dim });
    if (M.hand) {
      const h = M.hand, f = h.t;
      if (h.loop) { const px = R.lerp(1004, 104, f); R.chip(c, 'Channel changed', px, 152, R.C.accent2, { px: 11, al: 'center' }); }
      else {
        const px = R.lerp(104 + h.from * 180, 104 + h.to * 180, f);
        R.chip(c, STG[h.from].pk, px, 142, R.C.accent, { px: 11, al: 'center' });
      }
    }
  }

  /* ---------- drawing: scene ---------- */
  function drawScene(c, t) {
    const dark = R.theme === 'dark';
    R.rr(c, 20, 170, 690, 610, 14); c.fillStyle = dark ? '#070d1b' : '#f6f8fc'; c.fill(); c.strokeStyle = R.C.line; c.lineWidth = 1.2; c.stroke();
    // field
    if (fieldDirty) field();
    if (!hmc) { hmc = document.createElement('canvas'); hmc.width = GXN; hmc.height = GYN; hmx = hmc.getContext('2d'); himg = hmx.createImageData(GXN, GYN); }
    let ref = 0; for (let n = 0; n < NE; n++) ref += Math.hypot(Qre[n], Qim[n]) * Math.hypot(Pure[n], Puim[n]);
    const ct = Math.cos(t * 5.5), sn = Math.sin(t * 5.5), dat = himg.data, inv = 1 / (ref * 0.8);
    const bs = dark ? [7, 13, 26] : [244, 247, 252], pc = dark ? [60, 215, 255] : [0, 120, 190], nc = dark ? [255, 85, 160] : [214, 36, 110];
    for (let k = 0; k < GXN * GYN; k++) {
      const v = R.clamp((Sre[k] * ct - Sim[k] * sn) * inv, -1, 1), env = Math.min(1.2, Math.hypot(Sre[k], Sim[k]) * inv), a = Math.pow(Math.abs(v), 0.8) * (0.3 + 0.7 * Math.min(1, Math.pow(env, 1.1) * 1.15)), col = v > 0 ? pc : nc, o = k * 4;
      dat[o] = bs[0] + (col[0] - bs[0]) * a; dat[o + 1] = bs[1] + (col[1] - bs[1]) * a; dat[o + 2] = bs[2] + (col[2] - bs[2]) * a; dat[o + 3] = 255;
    }
    hmx.putImageData(himg, 0, 0);
    c.save(); R.rr(c, 24, 252, 672, 524, 10); c.clip(); c.imageSmoothingEnabled = true; c.drawImage(hmc, FX, FY, GXN * CELL, GYN * CELL); c.restore();
    // incident feed Tx -> RIS
    c.strokeStyle = 'rgba(122,167,255,.55)'; c.lineWidth = 1.6; c.setLineDash([6, 6]); c.beginPath(); c.moveTo(TX.x, TX.y - 30); c.lineTo(RISC.x - 80, RISC.y + 14); c.stroke(); c.setLineDash([]);
    for (let k = 0; k < 4; k++) { const f = ((t * 0.3 + k / 4) % 1); c.fillStyle = '#9db8ff'; c.beginPath(); c.arc(R.lerp(TX.x, RISC.x - 80, f), R.lerp(TX.y - 30, RISC.y + 14, f), 3.4, 0, TAU); c.fill(); }
    // Tx
    for (let k = 0; k < 3; k++) { const f = ((t * 0.6 + k / 3) % 1); c.strokeStyle = 'rgba(122,167,255,' + (0.55 * (1 - f)) + ')'; c.lineWidth = 2; c.beginPath(); c.arc(TX.x, TX.y - 30, 10 + f * 44, -1.2, 0.2); c.stroke(); }
    c.fillStyle = dark ? '#6a88d4' : '#4a64a8'; c.fillRect(TX.x - 2.5, TX.y - 30, 5, 50); c.beginPath(); c.arc(TX.x, TX.y - 32, 6, 0, TAU); c.fillStyle = R.C.accent; c.fill();
    R.txt(c, 'Tx', TX.x, TX.y + 38, { al: 'center', px: 13, wt: 800 });
    // RIS panel
    const rx = RISC.x - NC * 10, rw = NC * 20;
    R.rr(c, rx - 6, RISC.y - 16, rw + 12, 34, 6); c.fillStyle = dark ? '#101a30' : '#dde6f2'; c.fill(); c.strokeStyle = R.C.line; c.lineWidth = 1.5; c.stroke();
    const rowsDone = M.stage === 3 ? Math.min(NR, Math.floor(M.p * NR * 1.08) + 1) : NR;
    for (let cc = 0; cc < NC; cc++) {
      let sx = 0, sy = 0; for (let r = 0; r < NR; r++) { sx += Math.cos(hwTh[r * NC + cc]); sy += Math.sin(hwTh[r * NC + cc]); }
      const ph = Math.atan2(sy, sx), cfg = Vap[cc] >= 0 || Vap[(NR - 1) * NC + cc] >= 0 || M.stage > 3;
      c.fillStyle = cfg ? R.phaseColor(ph) : (dark ? '#2b3a5c' : '#aab8d0'); c.fillRect(rx + cc * 20 + 1.5, RISC.y - 11, 17, 24);
    }
    R.txt(c, 'RIS  16 \u00D7 6 meta-atoms', RISC.x, RISC.y - 26, { al: 'center', px: 12, col: R.C.accent, wt: 800 });
    // MCU + bias wires
    const mx = RISC.x + 232, my = RISC.y - 14;
    const s2 = M.stage === 2, s3 = M.stage === 3;
    R.rr(c, mx, my - 18, 82, 38, 6); c.fillStyle = dark ? '#16301f' : '#d7f0df'; c.fill(); c.strokeStyle = (s2 || s3) ? R.C.good : R.C.line; c.lineWidth = 2; c.stroke();
    R.txt(c, 'MCU / FPGA', mx + 41, my + 6, { al: 'center', px: 10, wt: 800, col: R.C.good });
    c.strokeStyle = (s2 || s3) ? R.C.good : R.C.line; c.lineWidth = 2; c.beginPath(); c.moveTo(mx, my + 1); c.lineTo(rx + rw + 6, my + 1); c.stroke();
    if (s2 || s3) for (let k = 0; k < 4; k++) { const f = ((t * 1.3 + k / 4) % 1); c.fillStyle = s2 ? '#ffe08a' : '#7dffb0'; c.beginPath(); c.arc(R.lerp(mx, rx + rw + 6, f), my + 1, 3.2, 0, TAU); c.fill(); }
    if (s3) { const wy = RISC.y + 14; c.strokeStyle = 'rgba(125,255,176,.8)'; c.lineWidth = 3; c.beginPath(); c.moveTo(rx, wy + 4); c.lineTo(rx + rw, wy + 4); c.stroke(); R.chip(c, 'V', rx + rw + 16, wy + 4, R.C.good, { px: 10, al: 'left' }); }
    // blocked direct path
    c.setLineDash([3, 8]); c.strokeStyle = 'rgba(255,95,162,.55)'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(TX.x + 8, TX.y - 10); c.lineTo(U.x, U.y); c.stroke(); c.setLineDash([]);
    { const bx = R.lerp(TX.x, U.x, 0.42), by = R.lerp(TX.y - 10, U.y, 0.42); c.strokeStyle = R.C.accent2; c.lineWidth = 3; c.beginPath(); c.moveTo(bx - 8, by - 8); c.lineTo(bx + 8, by + 8); c.moveTo(bx + 8, by - 8); c.lineTo(bx - 8, by + 8); c.stroke(); R.chip(c, 'Direct blocked', bx + 6, by + 24, R.C.accent2, { px: 10, al: 'center' }); }
    if (M.stage >= 4 && (M.L ? M.L.coh : 0) > 0.3) {
      const al = Math.min(0.5, (M.L.coh - 0.3) * 0.9), g = c.createLinearGradient(RISC.x, RISC.y, U.x, U.y);
      g.addColorStop(0, 'rgba(53,208,255,' + al + ')'); g.addColorStop(1, 'rgba(53,208,255,' + al * 0.2 + ')');
      c.fillStyle = g; c.beginPath(); c.moveTo(RISC.x - 150, RISC.y + 16); c.lineTo(RISC.x + 150, RISC.y + 16); c.lineTo(U.x + 8, U.y); c.lineTo(U.x - 8, U.y); c.closePath(); c.fill();
    }
    // beam + user
    const L = M.L || link();
    const good = L.snr > 25 ? R.C.good : (L.snr > 15 ? R.C.warn : R.C.accent2);
    const pl = (t * 0.9) % 1;
    c.strokeStyle = good; c.globalAlpha = 1 - pl; c.lineWidth = 2; c.beginPath(); c.arc(U.x, U.y, 14 + pl * 28, 0, TAU); c.stroke(); c.globalAlpha = 1;
    if (M.stage >= 4 && L.coh > 0.6) { c.setLineDash([4, 4]); c.strokeStyle = R.C.accent; c.lineWidth = 1.6; c.beginPath(); c.arc(U.x, U.y, 36, 0, TAU); c.stroke(); c.setLineDash([]); R.chip(c, 'Beam locked', U.x, U.y - 54, R.C.accent, { px: 11, al: 'center' }); }
    c.fillStyle = good; c.beginPath(); c.arc(U.x, U.y, 10, 0, TAU); c.fill();
    c.fillStyle = dark ? '#06101e' : '#fff'; c.beginPath(); c.arc(U.x, U.y - 2.5, 3, 0, TAU); c.fill(); R.rr(c, U.x - 4.5, U.y + 1, 9, 5, 2.5); c.fill();
    R.txt(c, 'User', U.x, U.y + 28, { al: 'center', px: 12, wt: 800, col: R.C.ink });
    if (M.userAt && M.stage > 0 && Math.hypot(M.userAt.x - U.x, M.userAt.y - U.y) > 12) { c.setLineDash([3, 4]); c.strokeStyle = R.C.dim; c.lineWidth = 1.4; c.beginPath(); c.arc(M.userAt.x, M.userAt.y, 10, 0, TAU); c.stroke(); c.setLineDash([]); R.txt(c, 'estimated here', M.userAt.x, M.userAt.y - 16, { al: 'center', px: 10, col: R.C.dim }); }
    R.txt(c, 'wave scale enlarged', 700, 772, { al: 'right', px: 10, col: R.C.dim });
  }

  /* ---------- drawing: data panels ---------- */
  const PX = 726, PW = 354;
  function panelBox(c, y, h, title, right) {
    R.rr(c, PX, y, PW, h, 12); c.fillStyle = R.theme === 'dark' ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.03)'; c.fill(); c.strokeStyle = R.C.line; c.lineWidth = 1.2; c.stroke();
    R.txt(c, title, PX + 14, y + 22, { px: 12, wt: 800, col: R.C.accent });
    if (right) R.txt(c, right, PX + PW - 14, y + 22, { px: 11, al: 'right', col: R.C.dim, mono: true });
  }
  function drawData(c, t) {
    const s = M.stage, y = 170, h = 310, cx = PX + PW / 2, cy = y + 170, r0 = 100;
    const titles = ['Ready', 'CSI estimate', 'Phase optimisation', 'Command frames', 'Bias voltage', 'Wavefront shaping', 'Feedback'];
    panelBox(c, y, h, titles[s + 1], s >= 0 ? 'stage ' + (s + 1) + '/6' : 'press Run');
    const ring = () => { c.strokeStyle = R.C.line; c.lineWidth = 1.2; c.beginPath(); c.arc(cx, cy, r0, 0, TAU); c.stroke(); c.beginPath(); c.arc(cx, cy, r0 * 0.5, 0, TAU); c.stroke(); c.beginPath(); c.moveTo(cx - r0 - 8, cy); c.lineTo(cx + r0 + 8, cy); c.moveTo(cx, cy - r0 - 8); c.lineTo(cx, cy + r0 + 8); c.stroke(); };
    if (s <= 0) {
      ring();
      let rms = 0;
      for (let n = 0; n < NE; n++) {
        const tr = phiT[n], es = s < 0 ? (n * 2.399) % TAU : est[n];
        if (s >= 0) { c.strokeStyle = 'rgba(150,170,210,.5)'; c.lineWidth = 1; c.beginPath(); c.arc(cx + r0 * Math.cos(tr), cy - r0 * Math.sin(tr), 3.5, 0, TAU); c.stroke(); rms += Math.pow(R.wrap(es - tr), 2); }
        c.fillStyle = s < 0 ? R.C.dim : R.phaseColor(tr); c.beginPath(); c.arc(cx + r0 * Math.cos(es), cy - r0 * Math.sin(es), 3, 0, TAU); c.fill();
      }
      if (s >= 0) {
        rms = Math.sqrt(rms / NE) * 180 / Math.PI; const pil = Math.max(1, Math.round(1 + M.p * (M.pilots - 1)));
        R.txt(c, 'filled = estimate   ring = true', PX + 14, y + 44, { px: 11, col: R.C.dim });
        R.txt(c, 'error ' + rms.toFixed(0) + '\u00B0 rms', PX + PW - 14, y + 44, { px: 12, al: 'right', mono: true, col: rms < 30 ? R.C.good : R.C.warn });
        for (let k = 0; k < M.pilots; k++) { c.fillStyle = k < pil ? R.C.accent : R.C.line; R.rr(c, PX + 14 + k * 16, y + h - 26, 12, 8, 3); c.fill(); }
        R.txt(c, 'pilots ' + pil + '/' + M.pilots, PX + PW - 14, y + h - 18, { al: 'right', px: 11, mono: true, col: R.C.dim });
      } else R.txt(c, 'h\u2099 = |h|e^(j\u03C6\u2099)', cx, y + h - 18, { al: 'center', px: 12, mono: true, col: R.C.dim });
    } else if (s === 1) {
      ring(); let sx = 0, sy = 0;
      for (let n = 0; n < NE; n++) {
        const a = est[n] + tgTh[n] * M.p; sx += Math.cos(a); sy += Math.sin(a);
        c.strokeStyle = R.phaseColor(a, 0.6); c.lineWidth = 1.2; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + r0 * 0.9 * Math.cos(a), cy - r0 * 0.9 * Math.sin(a)); c.stroke();
      }
      const L = Math.hypot(sx, sy) / NE, ang = Math.atan2(sy, sx);
      c.strokeStyle = R.C.good; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + r0 * L * Math.cos(ang), cy - r0 * L * Math.sin(ang)); c.stroke(); c.lineCap = 'butt';
      R.txt(c, '\u03B8\u2099 = \u2212arg(\u0124\u2099)', PX + 14, y + 44, { px: 12, mono: true, col: R.C.dim });
      R.txt(c, 'sum ' + Math.round(L * 100) + '%', PX + PW - 14, y + 44, { px: 13, al: 'right', mono: true, col: R.C.good });
      R.txt(c, 'phasors align \u2192 coherent sum', cx, y + h - 18, { al: 'center', px: 11, col: R.C.dim });
    } else if (s === 2) {
      const b = bitsEff(), f = M.frames, shown = Math.min(NR, Math.floor(M.p * (NR + 0.6)));
      R.rr(c, PX + 14, y + 36, 70, 44, 6); c.fillStyle = R.theme === 'dark' ? '#16301f' : '#d7f0df'; c.fill(); c.strokeStyle = R.C.good; c.lineWidth = 2; c.stroke(); icon(c, 2, PX + 49, y + 58, R.C.good);
      R.txt(c, b + '-bit per cell', PX + 100, y + 52, { px: 13, wt: 800 }); R.txt(c, NR + ' frames \u00B7 ' + (f[0] ? f[0].length : 0) + ' bytes each', PX + 100, y + 70, { px: 11, col: R.C.dim });
      for (let r = 0; r < NR; r++) {
        const yy = y + 108 + r * 30; R.rr(c, PX + 14, yy - 17, PW - 28, 25, 6); c.fillStyle = r < shown ? (R.theme === 'dark' ? 'rgba(125,255,176,.1)' : 'rgba(30,150,80,.1)') : 'transparent'; c.fill(); c.strokeStyle = R.C.line; c.lineWidth = 1; c.stroke();
        R.txt(c, 'R' + r, PX + 22, yy, { px: 12, mono: true, col: R.C.accent });
        if (r < shown && f[r]) { const txt = f[r].slice(0, 9).map(v => v.toString(16).toUpperCase().padStart(2, '0')).join(' ') + (f[r].length > 9 ? ' \u2026' : ''); R.txt(c, txt, PX + 52, yy, { px: 12, mono: true, col: R.C.ink }); }
        else if (r === shown) R.txt(c, '\u2026', PX + 52, yy, { px: 12, mono: true, col: R.C.dim });
      }
      R.txt(c, 'SYNC \u00B7 ROW \u00B7 codes \u00B7 XOR', cx, y + h - 12, { al: 'center', px: 10, col: R.C.dim, mono: true });
    } else if (s === 3) {
      const pl = R.plot(c, PX + 14, y + 34, PW - 28, h - 66, { x0: 0, x1: 15, y0: -3.3, y1: 3.3 });
      const tb = table();
      c.strokeStyle = R.C.dim; c.lineWidth = 1.6; c.beginPath(); tb.Vs.forEach((V, i) => { const px = pl.X(V), py = pl.Y(tb.ph[i]); i ? c.lineTo(px, py) : c.moveTo(px, py); }); c.stroke();
      let vmin = 99, vmax = -1;
      for (let n = 0; n < NE; n++) if (Vap[n] >= 0) { vmin = Math.min(vmin, Vap[n]); vmax = Math.max(vmax, Vap[n]); c.fillStyle = R.phaseColor(qPh[n], 0.9); c.beginPath(); c.arc(pl.X(Vap[n]), pl.Y(qPh[n]), 4, 0, TAU); c.fill(); }
      R.txt(c, '\u03B8 (rad) vs V  (Tab 3 cell)', PX + 22, y + 52, { px: 11, col: R.C.dim });
      R.txt(c, vmax >= 0 ? vmin.toFixed(1) + ' to ' + vmax.toFixed(1) + ' V applied' : 'waiting', PX + PW - 22, y + h - 14, { px: 12, mono: true, al: 'right', col: R.C.good });
      R.txt(c, 'V', PX + PW - 22, y + h - 40, { px: 10, col: R.C.dim });
    } else if (s === 4) {
      const L = M.L, bars = [['Direct', L.pdir, R.C.accent2], ['RIS random', L.rand, R.C.dim], ['RIS aligned', L.pris, R.C.accent], ['Total', L.tot, R.C.good]];
      bars.forEach((b, i) => {
        const yy = y + 52 + i * 52, v = R.clamp((b[1] + 100) / 50, 0, 1);
        R.txt(c, b[0], PX + 14, yy + 10, { px: 12, col: R.C.dim }); R.rr(c, PX + 110, yy, 190, 16, 8); c.fillStyle = R.C.line; c.fill();
        R.rr(c, PX + 110, yy, Math.max(8, 190 * v * (0.5 + 0.5 * Math.min(1, M.p * 2))), 16, 8); c.fillStyle = b[2]; c.fill();
        R.txt(c, b[1].toFixed(1), PX + PW - 12, yy + 12, { px: 11, al: 'right', mono: true, col: R.C.ink });
      });
      R.txt(c, 'dBm at the user', PX + 14, y + h - 14, { px: 11, col: R.C.dim });
      R.txt(c, (L.gain >= 0 ? '+' : '') + L.gain.toFixed(1) + ' dB', PX + PW - 14, y + h - 12, { al: 'right', px: 20, wt: 800, col: R.C.good });
    } else {
      const pl = R.plot(c, PX + 14, y + 34, PW - 28, h - 72, { x0: 0, x1: 400, y0: 0, y1: 40 });
      const base = M.base != null ? M.base : (M.L ? M.L.snr : 0), H = M.hist, Y = v => pl.Y(R.clamp(v, 0, 40));
      c.setLineDash([5, 5]); c.strokeStyle = R.C.good; c.lineWidth = 1.4; c.beginPath(); c.moveTo(PX + 14, Y(base)); c.lineTo(PX + PW - 14, Y(base)); c.stroke();
      c.strokeStyle = R.C.accent2; c.beginPath(); c.moveTo(PX + 14, Y(base - 3)); c.lineTo(PX + PW - 14, Y(base - 3)); c.stroke(); c.setLineDash([]);
      c.strokeStyle = R.C.accent; c.lineWidth = 2.4; c.beginPath(); H.forEach((v, i) => { const px = PX + 14 + i / 399 * (PW - 28); i ? c.lineTo(px, Y(v)) : c.moveTo(px, Y(v)); }); c.stroke();
      R.txt(c, 'SNR (dB)', PX + 22, y + 52, { px: 11, col: R.C.dim }); R.txt(c, 'baseline', PX + PW - 22, Y(base) - 5, { px: 10, al: 'right', col: R.C.good }); R.txt(c, '\u22123 dB', PX + PW - 22, Y(base - 3) + 12, { px: 10, al: 'right', col: R.C.accent2 });
      R.chip(c, M.alert ? 'Channel changed: re-estimate' : (M.stage === 5 && M.p >= 1 ? 'Monitoring' : 'Measuring'), cx, y + h - 20, M.alert ? R.C.accent2 : R.C.good, { px: 12, al: 'center' });
    }
  }
  function drawMap(c, t) {
    const y = 492, h = 288, s = M.stage, vmode = s === 3;
    panelBox(c, y, h, vmode ? 'Bias voltage map' : 'Meta-atom phase map', vmode ? '' : '\u2212\u03C0 to \u03C0');
    const cw = 21, gx = PX + (PW - NC * cw) / 2, gy = y + 36;
    const rowsDone = s === 3 ? Math.min(NR, Math.floor(M.p * NR * 1.08) + 1) : NR;
    for (let n = 0; n < NE; n++) {
      const cc = n % NC, r = (n / NC) | 0, x = gx + cc * cw, yy = gy + r * cw;
      const wr = Vap[n] >= 0;
      if (vmode) c.fillStyle = wr ? 'hsl(' + (200 - Vap[n] / 15 * 170).toFixed(0) + ',80%,' + (R.theme === 'dark' ? 52 : 46) + '%)' : (R.theme === 'dark' ? '#1a2540' : '#d3dcea');
      else c.fillStyle = (wr || s > 3 || s < 0 && false) ? R.phaseColor(hwTh[n]) : (R.theme === 'dark' ? '#1a2540' : '#d3dcea');
      R.rr(c, x + 1, yy + 1, cw - 2, cw - 2, 4); c.fill();
    }
    if (s === 3) { const r = Math.min(NR - 1, Math.floor(M.p * NR * 1.08)); c.strokeStyle = R.C.good; c.lineWidth = 2.4; c.shadowColor = R.C.good; c.shadowBlur = 10; R.rr(c, gx - 2, gy + r * cw - 1, NC * cw + 4, cw + 2, 5); c.stroke(); c.shadowBlur = 0; R.txt(c, 'writing row ' + (r + 1), PX + PW - 14, y + 22, { px: 11, al: 'right', mono: true, col: R.C.good }); }
    // legend
    const lx = gx, ly = gy + NR * cw + 14;
    if (vmode) { const g = c.createLinearGradient(lx, 0, lx + NC * cw, 0); g.addColorStop(0, 'hsl(200,80%,52%)'); g.addColorStop(1, 'hsl(30,80%,52%)'); c.fillStyle = g; }
    else { const g = c.createLinearGradient(lx, 0, lx + NC * cw, 0); for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, R.phaseColor(-Math.PI + i / 6 * TAU)); c.fillStyle = g; }
    R.rr(c, lx, ly, NC * cw, 8, 4); c.fill();
    // big metrics
    const L = M.L || { snr: 0, gain: 0, arr: 0, coh: 0 };
    const my = ly + 38;
    R.txt(c, 'SNR', PX + 24, my, { px: 12, col: R.C.dim }); R.txt(c, L.snr.toFixed(1) + ' dB', PX + 24, my + 34, { px: 30, wt: 800, col: L.snr > 25 ? R.C.good : (L.snr > 15 ? R.C.warn : R.C.accent2), mono: false });
    R.txt(c, 'Gain vs random', PX + 190, my, { px: 12, col: R.C.dim }); R.txt(c, (s < 0 ? '\u2013' : (L.gain >= 0 ? '+' : '') + L.gain.toFixed(1) + ' dB'), PX + 190, my + 34, { px: 30, wt: 800, col: R.C.accent });
    R.txt(c, 'Coherence ' + Math.round(L.coh * 100) + '%', PX + 24, my + 58, { px: 12, col: R.C.dim, mono: true });
    R.txt(c, 'Array gain ' + L.arr.toFixed(1) + ' dB', PX + 190, my + 58, { px: 12, col: R.C.dim, mono: true });
  }
  function draw(c, t) {
    R.txt(c, 'THE WORKFLOW', 22, 34, { px: 15, wt: 800, col: R.C.accent }); R.txt(c, 'software \u2194 hardware collaboration', 178, 34, { px: 12, col: R.C.dim });
    drawPipe(c, t); drawScene(c, t); drawData(c, t); drawMap(c, t);
  }

  /* ---------- init ---------- */
  function init(view) {
    const v = R.mkView(view, '', '');
    view.querySelector('.ttl').style.display = 'none';
    st = R.Stage(v.cv, DW, DH, draw);
    const sd = v.side;
    geom(); resetAll();
    R.ui.h3(sd, 'Run');
    ui.btns = R.ui.btns(sd, [['Run', () => { toggleRun(); syncBtn(); }, true], ['Step', () => { stepNext(); syncBtn(); }], ['Reset', () => { resetAll(); syncBtn(); }]]);
    ui.spd = R.ui.slider(sd, { label: 'Speed', min: 0.5, max: 3, step: 0.1, val: 1, key: 'speed', fmt: x => x.toFixed(1) + '\u00D7', onchange: x => { M.speed = x; } }); M.speed = ui.spd.val;
    ui.bits = R.ui.seg(sd, { label: 'Phase bits', val: 3, key: 'bits', opts: [[1, '1'], [2, '2'], [3, '3'], [0, 'Ideal']], onchange: x => { M.bits = +x; } }); M.bits = +ui.bits.val;
    ui.pil = R.ui.slider(sd, { label: 'Pilot symbols', min: 1, max: 16, step: 1, val: 4, key: 'pilots', fmt: x => String(x), onchange: x => { M.pilots = x; } }); M.pilots = ui.pil.val;
    ui.auto = R.ui.seg(sd, { label: 'Feedback loop', val: 'auto', key: 'loop', opts: [['auto', 'Auto'], ['manual', 'Manual']], onchange: x => { M.auto = x === 'auto'; } }); M.auto = ui.auto.val === 'auto';
    R.ui.h3(sd, 'User');
    ui.walk = R.ui.btns(sd, [['Walk', () => { M.walk = !M.walk; ui.walk[0].classList.toggle('pri', M.walk); }], ['Drag the dot', () => { }]]);
    ui.walk[1].style.pointerEvents = 'none'; ui.walk[1].style.opacity = 0.6;
    ui.ux = R.ui.slider(sd, { label: 'x', min: 45, max: 695, step: 1, val: U.x, fmt: x => (x * MPP).toFixed(1) + ' m', onchange: x => { U.x = x; userGeom(); } });
    ui.uy = R.ui.slider(sd, { label: 'y', min: 275, max: 765, step: 1, val: U.y, fmt: x => (x * MPP).toFixed(1) + ' m', onchange: x => { U.y = x; userGeom(); } });
    R.ui.h3(sd, 'Link');
    ui.r1 = R.ui.ro(sd, 'Stage', 'acc'); ui.r2 = R.ui.ro(sd, 'Direct (blocked)', 'pink'); ui.r3 = R.ui.ro(sd, 'RIS path', 'acc'); ui.r4 = R.ui.ro(sd, 'Phase error', ''); ui.r5 = R.ui.ro(sd, 'Cell (Tab 3)', '');
    ui.info = R.ui.info(sd); ui.info('Ready', ['Run the six stages in order']);
    function syncBtn() { ui.btns[0].textContent = M.mode === 'run' ? 'Pause' : 'Run'; }
    ui.syncBtn = syncBtn;
    let drag = false;
    function mv(e) { const p = st.pt(e); U.x = R.clamp(p.x, 45, 695); U.y = R.clamp(p.y, 275, 765); ui.ux.set(U.x, true); ui.uy.set(U.y, true); userGeom(); }
    v.cv.addEventListener('pointerdown', e => { const p = st.pt(e); if (Math.hypot(p.x - U.x, p.y - U.y) < 50) { drag = true; v.cv.setPointerCapture(e.pointerId); mv(e); } });
    v.cv.addEventListener('pointermove', e => { if (drag) mv(e); });
    v.cv.addEventListener('pointerup', () => { drag = false; });
    const s0 = parseInt(R.param('stage', -2), 10);
    if (s0 >= 0) { const p0 = parseFloat(R.param('sp', 1)); ff(s0, p0); }
  }
  let lastInfo = null;
  function frame(t, dt) {
    update(dt);
    st.render(t, dt);
    const s = M.stage, L = M.L;
    if (lastInfo !== s) { lastInfo = s; const I = INFO[s] || ['Ready', ['Run the six stages in order']]; ui.info(I[0], I[1]); ui.syncBtn(); }
    ui.r1(s < 0 ? 'Ready' : (s + 1) + ' ' + STG[s].n.split(' ')[0]);
    ui.r2(L.pdir.toFixed(1) + ' dBm'); ui.r3(L.pris.toFixed(1) + ' dBm');
    let e = 0; for (let n = 0; n < NE; n++) e += Math.pow(R.wrap(-phiT[n] - hwTh[n]), 2);
    ui.r4(s < 0 ? '\u2013' : (Math.sqrt(e / NE) * 180 / Math.PI).toFixed(0) + '\u00B0 rms');
    const cs = P.cellSet; ui.r5((cs.mode === 'var' ? 'Varactor' : (cs.mode === 'pin' ? 'PIN' : 'Manual')) + ' ' + (cs.f / 1e9).toFixed(1) + ' GHz');
    if (M.mode === 'idle' && ui.btns[0].textContent === 'Pause') ui.syncBtn();
  }
  R.tabs.push({ id: 'workflow', init, frame, onShow() { fieldDirty = true; ui.syncBtn && ui.syncBtn(); } });
})();
