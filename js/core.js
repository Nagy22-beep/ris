'use strict';
/* =====================================================================
   RIS Lab - core
   Params (hash + query), theme, zoom + pan, canvas stage, small UI kit.
   No external libraries. No network calls. Works from file://
   ===================================================================== */
window.RIS = (function () {
  const R = { tabs: [], z: 1, C: {}, theme: 'dark', P: {}, active: null, TAU: Math.PI * 2, stages: [] };

  /* ---------- URL params: ?theme=light&tab=phase#V=5&zoom=1.5 ---------- */
  (function parse() {
    const s = location.search.replace(/^\?/, '') + '&' + location.hash.replace(/^#/, '');
    s.split('&').forEach(kv => {
      if (!kv) return;
      const i = kv.indexOf('=');
      const k = decodeURIComponent(i < 0 ? kv : kv.slice(0, i));
      R.P[k] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1));
    });
  })();
  let ptimer = null;
  R.param = (k, d) => ((k in R.P) && R.P[k] !== '' ? R.P[k] : d);
  R.setParam = (k, v) => {
    R.P[k] = String(v);
    clearTimeout(ptimer);
    ptimer = setTimeout(() => {
      const h = Object.keys(R.P).filter(x => x !== 'theme').map(x => x + '=' + encodeURIComponent(R.P[x])).join('&');
      try { history.replaceState(null, '', '#' + h); } catch (e) { /* file:// may refuse */ }
    }, 250);
  };

  /* ---------- theme ---------- */
  function readColors() {
    const cs = getComputedStyle(document.documentElement);
    ['bg', 'panel', 'panel2', 'ink', 'dim', 'line', 'accent', 'accent2', 'warn', 'good'].forEach(k => { R.C[k] = cs.getPropertyValue('--' + k).trim(); });
  }
  R.setTheme = t => {
    R.theme = t === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = R.theme;
    try { localStorage.setItem('ris-theme', R.theme); } catch (e) { /* ignore */ }
    document.getElementById('themeBtn').textContent = R.theme === 'dark' ? '\u2600' : '\u263E';
    readColors();
    R.tabs.forEach(t2 => t2.onTheme && t2.onTheme());
  };
  R.initTheme = () => {
    let t = R.param('theme', null);
    if (!t) { try { t = localStorage.getItem('ris-theme'); } catch (e) { /* ignore */ } }
    document.getElementById('themeBtn').onclick = () => R.setTheme(R.theme === 'dark' ? 'light' : 'dark');
    R.setTheme(t || 'dark');
  };

  /* ---------- zoom 50-250% (canvas is redrawn at the new scale) ---------- */
  R.pan = { x: 0, y: 0 };
  R.setZoom = z => {
    z = Math.max(0.5, Math.min(2.5, Math.round(z * 100) / 100));
    R.z = z;
    document.getElementById('zval').textContent = Math.round(z * 100) + '%';
    const sz = Math.max(0.8, Math.min(1.5, z));
    document.querySelectorAll('.side').forEach(e => { e.style.zoom = sz; });
    if (z <= 1) { R.pan.x = 0; R.pan.y = 0; }
    if (z !== 1) R.setParam('zoom', z); else delete R.P.zoom;
  };
  R.initZoom = () => {
    document.getElementById('zin').onclick = () => R.setZoom(R.z + 0.1);
    document.getElementById('zout').onclick = () => R.setZoom(R.z - 0.1);
    document.getElementById('zreset').onclick = () => { R.pan.x = 0; R.pan.y = 0; R.setZoom(1); };
    window.addEventListener('wheel', e => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      R.setZoom(R.z + (e.deltaY < 0 ? 0.05 : -0.05));
    }, { passive: false });
    window.addEventListener('keydown', e => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === '+' || e.key === '=') { e.preventDefault(); R.setZoom(R.z + 0.1); }
      else if (e.key === '-') { e.preventDefault(); R.setZoom(R.z - 0.1); }
      else if (e.key === '0') { e.preventDefault(); R.pan.x = 0; R.pan.y = 0; R.setZoom(1); }
    });
    const z = parseFloat(R.param('zoom', 1));
    R.setZoom(isFinite(z) ? z : 1);
  };

  /* ---------- canvas stage: fixed design space redrawn at zoom scale ----------
     Pan with right-drag, middle-drag or Shift+drag when zoomed in. */
  R.Stage = function (canvas, DW, DH, draw) {
    const s = { canvas, DW, DH, k: 1, ox: 0, oy: 0, w: 0, h: 0, dpr: 1 };
    s.render = function (t, dt) {
      const r = canvas.getBoundingClientRect();
      s.dpr = window.devicePixelRatio || 1;
      const W = Math.max(10, Math.round(r.width * s.dpr)), H = Math.max(10, Math.round(r.height * s.dpr));
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
      s.w = r.width; s.h = r.height;
      const ctx = canvas.getContext('2d');
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = R.C.panel; ctx.fillRect(0, 0, W, H);
      s.k = Math.min(s.w / DW, s.h / DH) * R.z;
      s.ox = (s.w - DW * s.k) / 2 + R.pan.x; s.oy = (s.h - DH * s.k) / 2 + R.pan.y;
      ctx.setTransform(s.dpr * s.k, 0, 0, s.dpr * s.k, s.dpr * s.ox, s.dpr * s.oy);
      draw(ctx, t, dt);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    };
    s.pt = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left - s.ox) / s.k, y: (e.clientY - r.top - s.oy) / s.k }; };
    let pn = null;
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('pointerdown', e => {
      if (e.button === 2 || e.button === 1 || e.shiftKey) {
        pn = { x: e.clientX, y: e.clientY, px: R.pan.x, py: R.pan.y };
        canvas.setPointerCapture(e.pointerId); e.stopImmediatePropagation(); e.preventDefault();
      }
    }, true);
    canvas.addEventListener('pointermove', e => {
      if (!pn) return;
      R.pan.x = pn.px + e.clientX - pn.x; R.pan.y = pn.py + e.clientY - pn.y;
      e.stopImmediatePropagation();
    }, true);
    const up = e => { if (pn) { pn = null; e.stopImmediatePropagation(); } };
    canvas.addEventListener('pointerup', up, true);
    canvas.addEventListener('pointercancel', up, true);
    R.stages.push(s);
    return s;
  };

  /* ---------- view scaffold: stage on the left, controls on the right ---------- */
  R.mkView = (view, title, sub) => {
    view.innerHTML = '';
    const w = document.createElement('div'); w.className = 'stagewrap';
    const cv = document.createElement('canvas'); w.appendChild(cv);
    const t = document.createElement('div'); t.className = 'ttl';
    t.innerHTML = '<em></em><small></small>';
    t.firstChild.textContent = title; t.lastChild.textContent = sub || '';
    w.appendChild(t);
    const side = document.createElement('div'); side.className = 'side';
    view.appendChild(w); view.appendChild(side);
    return { cv, side, wrap: w };
  };

  /* ---------- UI kit ---------- */
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  R.ui = {
    h3(p, t) { return p.appendChild(el('h3', '', t)); },
    slider(p, o) {
      const row = el('div', 'row'); const lab = el('label'); const nm = el('span', '', o.label); const b = el('b');
      lab.appendChild(nm); lab.appendChild(b);
      const inp = el('input'); inp.type = 'range'; inp.min = o.min; inp.max = o.max; inp.step = o.step || 'any';
      row.appendChild(lab); row.appendChild(inp); p.appendChild(row);
      const api = { el: inp, row, val: o.val };
      const fmt = o.fmt || (v => String(v));
      api.set = (v, silent) => {
        v = Math.max(+o.min, Math.min(+o.max, +v)); api.val = v; inp.value = v; b.textContent = fmt(v);
        if (o.key) R.setParam(o.key, +(+v).toFixed(4));
        if (!silent && o.onchange) o.onchange(v);
      };
      inp.oninput = () => api.set(+inp.value);
      api.disable = d => { inp.disabled = d; row.style.opacity = d ? 0.5 : 1; };
      let v0 = o.val;
      if (o.key) { const q = parseFloat(R.param(o.key, NaN)); if (isFinite(q)) v0 = q; }
      api.set(v0, true);
      return api;
    },
    seg(p, o) {
      const d = el('div', 'seg'); const api = { val: o.val, btns: {} };
      let v0 = o.val;
      if (o.key) { const q = R.param(o.key, null); if (q != null && o.opts.some(x => String(x[0]) === q)) v0 = o.opts.find(x => String(x[0]) === q)[0]; }
      api.set = (v, silent) => {
        api.val = v; for (const k in api.btns) api.btns[k].classList.toggle('on', String(k) === String(v));
        if (o.key) R.setParam(o.key, v);
        if (!silent && o.onchange) o.onchange(v);
      };
      o.opts.forEach(x => { const b = el('button', '', x[1]); b.onclick = () => api.set(x[0]); d.appendChild(b); api.btns[x[0]] = b; });
      const row = el('div', 'row'); if (o.label) { const l = el('label'); l.appendChild(el('span', '', o.label)); row.appendChild(l); }
      row.appendChild(d); p.appendChild(row);
      api.set(v0, true);
      return api;
    },
    btns(p, list) {
      const d = el('div', 'btns'); const out = [];
      list.forEach(x => { const b = el('button', 'btn' + (x[2] ? ' pri' : ''), x[0]); b.onclick = x[1]; d.appendChild(b); out.push(b); });
      p.appendChild(d); return out;
    },
    ro(p, label, cls) {
      const r = el('div', 'ro'); const s = el('span', '', label); const b = el('b', cls || ''); r.appendChild(s); r.appendChild(b); p.appendChild(r);
      return (txt, c) => { b.textContent = txt; if (c !== undefined) b.className = c; };
    },
    info(p) {
      const d = el('div', 'info'); const h = el('h4'); const ul = el('ul'); d.appendChild(h); d.appendChild(ul); p.appendChild(d);
      return (title, items) => { h.textContent = title; ul.innerHTML = ''; (items || []).forEach(t => ul.appendChild(el('li', '', t))); };
    }
  };

  /* ---------- drawing helpers ---------- */
  R.phaseColor = (th, a) => {
    const d = ((((th / R.TAU) % 1) + 1) % 1) * 360;
    return 'hsla(' + d.toFixed(0) + ',85%,' + (R.theme === 'light' ? 46 : 58) + '%,' + (a == null ? 1 : a) + ')';
  };
  R.rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
  R.font = (px, wt) => (wt || 600) + ' ' + px + 'px system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif';
  R.mono = px => '600 ' + px + 'px ui-monospace,Consolas,"Courier New",monospace';
  R.txt = (c, s, x, y, o) => {
    o = o || {};
    c.font = o.mono ? R.mono(o.px || 12) : R.font(o.px || 12, o.wt || 600);
    c.fillStyle = o.col || R.C.ink; c.textAlign = o.al || 'left'; c.textBaseline = o.bl || 'alphabetic';
    c.fillText(s, x, y);
  };
  R.chip = (c, s, x, y, col, o) => {
    o = o || {}; const px = o.px || 12;
    c.font = R.font(px, 700);
    const w = c.measureText(s).width + 14, h = px + 9;
    const x0 = o.al === 'center' ? x - w / 2 : (o.al === 'right' ? x - w : x);
    R.rr(c, x0, y - h / 2, w, h, h / 2);
    c.fillStyle = R.theme === 'dark' ? 'rgba(8,14,28,.82)' : 'rgba(255,255,255,.9)'; c.fill();
    c.lineWidth = 1.2; c.strokeStyle = col || R.C.accent; c.stroke();
    c.fillStyle = col || R.C.accent; c.textAlign = 'left'; c.textBaseline = 'middle';
    c.fillText(s, x0 + 7, y + 0.5);
    return w;
  };
  R.lerp = (a, b, t) => a + (b - a) * t;
  R.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  R.wrap = a => { a = a % R.TAU; if (a > Math.PI) a -= R.TAU; if (a < -Math.PI) a += R.TAU; return a; };
  R.rgba = (r, g, b, a) => 'rgba(' + (r | 0) + ',' + (g | 0) + ',' + (b | 0) + ',' + a + ')';
  R.plot = (c, x, y, w, h, o) => {            // framed plot area with grid; returns mappers
    R.rr(c, x, y, w, h, 8); c.fillStyle = R.theme === 'dark' ? 'rgba(255,255,255,.03)' : 'rgba(0,0,0,.03)'; c.fill();
    c.strokeStyle = R.C.line; c.lineWidth = 1; c.stroke();
    c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
    c.strokeStyle = R.C.line; c.globalAlpha = 0.5; c.lineWidth = 0.6;
    for (let i = 1; i < 6; i++) { c.beginPath(); c.moveTo(x + w * i / 6, y); c.lineTo(x + w * i / 6, y + h); c.stroke(); }
    for (let i = 1; i < 4; i++) { c.beginPath(); c.moveTo(x, y + h * i / 4); c.lineTo(x + w, y + h * i / 4); c.stroke(); }
    c.globalAlpha = 1; c.restore();
    return { X: v => x + (v - o.x0) / (o.x1 - o.x0) * w, Y: v => y + h - (v - o.y0) / (o.y1 - o.y0) * h };
  };
  return R;
})();
