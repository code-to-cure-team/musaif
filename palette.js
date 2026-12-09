/*
 * Musa'if / ui/palette.js
 * Command palette (Ctrl/⌘ + K) for navigation and demo control, plus a cursor-following panel light.
 * The palette never confirms, rejects or edits clinical entries: it only navigates and presses
 * the same visible buttons a person would press.
 */
(function () {
  'use strict';
  const MU = window.MUSAIF;
  const U = () => MU.ui, A = () => MU.app;
  const t = (k) => U().t(k), esc = (s) => U().esc(s);
  const $ = (s) => document.querySelector(s);
  let open = false;

  function items() {
    const app = A(), st = app.engine ? app.engine.state : 'setup', out = [];
    const add = (id, label, hint, run, group) => out.push({ id, label, hint, run, group });
    add('resus', t('pal_go_resus'), '', () => MU.showTab('resus'), t('pal_g_nav'));
    add('or', t('pal_go_or'), '', () => MU.showTab('or'), t('pal_g_nav'));
    add('tests', t('pal_go_tests'), '', () => MU.showTab('tests'), t('pal_g_nav'));
    add('about', t('pal_go_about'), '', () => MU.showTab('about'), t('pal_g_nav'));
    add('lang', app.lang === 'ar' ? 'Switch to English' : 'التبديل إلى العربية', '', () => MU.setLang(app.lang === 'ar' ? 'en' : 'ar'), t('pal_g_view'));
    if (st === 'setup') add('demo', t('pal_demo'), '', () => {
      MU.showTab('resus');
      const sim = $('[data-mode="simulation"]'); if (sim && sim.getAttribute('aria-pressed') !== 'true') sim.click();
      if (!app.engine.session.privacyAck) { const ack = $('#fAck'); if (ack) { ack.focus(); ack.scrollIntoView({ block: 'center', behavior: 'smooth' }); } U().toast(t('pal_need_ack')); return; }
      const b = $('#bStartDemo'); if (b) b.click();
    }, t('pal_g_session'));
    if (st === 'active') {
      add('record', t('pal_record'), '', () => { MU.showTab('resus'); const s = $('#spine'); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, t('pal_g_session'));
      add('queue', t('pal_queue'), '', () => { MU.showTab('resus'); const q = $('#queue'); if (q) q.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, t('pal_g_session'));
      add('end', t('pal_end'), '', () => { MU.showTab('resus'); const b = $('#bEnd'); if (b) b.click(); }, t('pal_g_session'));
    }
    if (st === 'approved') add('print', t('print'), '', () => { MU.showTab('resus'); const b = $('#bPrint'); if (b && !b.disabled) b.click(); }, t('pal_g_session'));
    return out;
  }

  function show() {
    if (open) return; open = true;
    let list = items(), sel = 0;
    const m = document.createElement('div'); m.className = 'modal pal-wrap'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.innerHTML = '<div class="pal"><div class="pal-in"><span>Ctrl K</span><input id="palIn" type="text" autocomplete="off" placeholder="' + esc(t('pal_ph')) + '"></div><ul id="palList" role="listbox"></ul><div class="pal-f">' + esc(t('pal_foot')) + '</div></div>';
    document.body.appendChild(m);
    const inp = m.querySelector('#palIn'), ul = m.querySelector('#palList');
    const close = () => { open = false; m.remove(); document.removeEventListener('keydown', key, true); };
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      const vis = list.filter((i) => !q || i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q));
      sel = Math.max(0, Math.min(sel, vis.length - 1));
      let g = '';
      ul.innerHTML = vis.map((i, k) => { const head = i.group !== g ? (g = i.group, '<li class="pal-g">' + esc(i.group) + '</li>') : ''; return head + '<li role="option" data-k="' + k + '" class="' + (k === sel ? 'on' : '') + '"><span>' + esc(i.label) + '</span>' + (i.hint ? '<kbd>' + esc(i.hint) + '</kbd>' : '') + '</li>'; }).join('') || '<li class="pal-g">' + esc(t('pal_none')) + '</li>';
      ul.querySelectorAll('[data-k]').forEach((li) => { li.addEventListener('click', () => { close(); vis[+li.dataset.k].run(); }); li.addEventListener('mousemove', () => { if (sel !== +li.dataset.k) { sel = +li.dataset.k; draw(); } }); });
      return vis;
    };
    const key = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      const vis = draw();
      if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, vis.length); draw(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + vis.length) % Math.max(1, vis.length); draw(); }
      else if (e.key === 'Enter' && vis[sel]) { e.preventDefault(); close(); vis[sel].run(); }
    };
    inp.addEventListener('input', () => { sel = 0; draw(); });
    document.addEventListener('keydown', key, true);
    m.addEventListener('click', (e) => { if (e.target === m) close(); });
    draw(); inp.focus();
  }

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); show(); }
  });

  /* cursor-following light on panels (presentation only) */
  let raf = 0;
  document.addEventListener('pointermove', (e) => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      const el = e.target && e.target.closest && e.target.closest('.panel, .hero, .lab');
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      el.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  }, { passive: true });

  MU.palette = { show, buttonHTML: () => '<button class="kbtn" id="palBtn" type="button" aria-label="' + esc(t('pal_title')) + '"><span>' + esc(t('pal_title')) + '</span><kbd>Ctrl K</kbd></button>' };
})();
