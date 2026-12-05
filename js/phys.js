'use strict';
/* =====================================================================
   RIS Lab - unit-cell physics shared by Tab 3 and Tab 4
   Z_n   = 1 / (1/R + j w C + 1/(j w L))
   Gamma = (Z_n - Z0) / (Z_n + Z0) = |Gamma| e^(j theta)
   f0    = 1 / (2 pi sqrt(L C))
   Varactor: C(V) = Cj0 / (1 + V/Vj)^m      PIN: two discrete C states
   ===================================================================== */
RIS.phys = (function () {
  const TAU = 2 * Math.PI, Z0 = 377;
  const VAR = { Cj0: 0.9e-12, Vj: 1.0, m: 0.7, Vmax: 15 };
  const PIN = { off: 0.40e-12, on: 0.20e-12 };

  function Cof(V, mode) {
    if (mode === 'pin') return V >= 0.7 ? PIN.on : PIN.off;
    return VAR.Cj0 / Math.pow(1 + V / VAR.Vj, VAR.m);
  }
  function Zn(R, L, C, f) {
    const w = TAU * f, g = 1 / R, b = w * C - 1 / (w * L), d = g * g + b * b;
    return { re: g / d, im: -b / d };
  }
  function gamma(Z) {
    const nr = Z.re - Z0, ni = Z.im, dr = Z.re + Z0, di = Z.im, dd = dr * dr + di * di;
    const re = (nr * dr + ni * di) / dd, im = (ni * dr - nr * di) / dd;
    return { re, im, mag: Math.hypot(re, im), ph: Math.atan2(im, re) };
  }
  function f0(L, C) { return 1 / (TAU * Math.sqrt(L * C)); }
  function cell(R, L, C, f) { const Z = Zn(R, L, C, f); const G = gamma(Z); return { Z, G, f0: f0(L, C) }; }

  /* Shared cell settings: Tab 3 edits them, Tab 4 reads them. */
  const cellSet = { R: 700, L: 6.8e-9, f: 3.5e9, mode: 'var', V: 3.7, Cman: 0.3e-12 };

  /* Bias table for Tab 4: phase and magnitude for every allowed bias */
  function table(cs) {
    const Vs = cs.mode === 'pin' ? [0, 1.0] : (() => { const a = []; for (let v = 0; v <= VAR.Vmax + 1e-9; v += 0.05) a.push(+v.toFixed(2)); return a; })();
    const ph = [], mag = [];
    Vs.forEach(V => { const C = cs.mode === 'man' ? cs.Cman : Cof(V, cs.mode); const g = cell(cs.R, cs.L, C, cs.f).G; ph.push(g.ph); mag.push(g.mag); });
    // unwrapped reachable span
    return { Vs, ph, mag, key: [cs.R, cs.L, cs.f, cs.mode, cs.Cman].join('|') };
  }
  function nearest(tab, target) {
    let bi = 0, be = 9;
    for (let i = 0; i < tab.ph.length; i++) {
      const e = Math.abs(((tab.ph[i] - target + 3 * Math.PI) % TAU) - Math.PI);
      if (e < be) { be = e; bi = i; }
    }
    return bi;
  }
  /* Reachable phase levels for b bits (0 = ideal): evenly spaced over the reachable arc */
  function levels(tab, bits) {
    const n = tab.Vs.length;
    if (!bits || tab.Vs.length === 2) { return null; }
    const idx = [];
    const L = 1 << bits;
    // phase decreases/increases monotonically with V for the varactor; sample evenly by V index
    for (let k = 0; k < L; k++) idx.push(Math.round(k * (n - 1) / (L - 1)));
    return idx;
  }
  return { Z0, TAU, VAR, PIN, Cof, Zn, gamma, f0, cell, cellSet, table, nearest, levels };
})();
