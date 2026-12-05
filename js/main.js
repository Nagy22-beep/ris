'use strict';
/* =====================================================================
   RIS Lab - main: builds header tabs, views, runs the animation loop
   ===================================================================== */
(function () {
  const R = RIS;
  const ids = ['what', 'hardware', 'phase', 'workflow'];
  const names = ['What is RIS', 'Hardware', 'Phase Control', 'The Workflow'];
  R.initTheme();
  const nav = document.getElementById('tabs'), main = document.getElementById('main');
  R.tabs.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  R.tabs.forEach((t, i) => {
    const v = document.createElement('section'); v.className = 'view'; v.id = 'view-' + t.id; main.appendChild(v);
    t.view = v;
    const b = document.createElement('button'); b.innerHTML = '<b>' + (i + 1) + '</b>' + names[ids.indexOf(t.id)];
    b.onclick = () => select(t.id); nav.appendChild(b); t.btn = b;
    t.init(v);
  });
  R.initZoom();
  function select(id) {
    R.active = R.tabs.find(t => t.id === id) || R.tabs[0];
    R.tabs.forEach(t => { t.view.classList.toggle('on', t === R.active); t.btn.classList.toggle('on', t === R.active); });
    R.setParam('tab', R.active.id);
    R.pan.x = 0; R.pan.y = 0;
    R.active.onShow && R.active.onShow();
  }
  select(R.param('tab', 'what'));
  window.addEventListener('hashchange', () => { /* deep links are read at load */ });
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const t = R.active;
    t.frame(now / 1000, dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
  window.RIS_ready = true;
})();
