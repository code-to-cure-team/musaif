/* Musa’if / ui/or-view.js – OR count reconciliation screen. */
(function () {
  'use strict';
  const MU = window.MUSAIF, LB = MU.labels, CK = MU.clock;
  const $ = (id) => document.getElementById(id);
  let OR = null;
  const U = () => MU.ui, A = () => MU.app;
  const t = (k) => U().t(k), L = (m) => U().L(m), esc = (s) => U().esc(s);

  function ensure() { if (!OR) OR = MU.or.createOR({ clock: CK.createClock({ mode: 'live' }) }); return OR; }

  /* ---------- experimental camera count (persistent panel, survives re-renders) ---------- */
  let cam = null, camPanel = null, camLast = null;
  function teamSponges() {
    const row = OR.gate().rows.find((r) => r.item === 'sponge');
    if (!row) return null;
    if (row.final != null) return { n: row.final, kind: 'closing' };
    if (row.expected != null) return { n: row.expected, kind: 'expected' };
    return null;
  }
  function camReadout() {
    if (!camPanel) return;
    const out = camPanel.querySelector('#tcOut'), cmp = camPanel.querySelector('#tcCmp'), ar = A().lang === 'ar';
    if (!cam || cam.state !== 'live') { out.textContent = cam && cam.state === 'denied' ? t('tc_denied') : (cam && cam.state === 'requesting' ? t('tc_req') : t('tc_off')); cmp.className = 'tc-cmp'; cmp.textContent = ''; return; }
    const r = camLast; if (!r) { out.textContent = t('tc_wait'); return; }
    out.innerHTML = '<b class="num">' + r.stable + '</b> ' + esc(t('tc_items')) + (r.reason === 'merged' ? ' <span class="tiny muted">(' + esc(t('tc_merged')) + ')</span>' : '');
    const team = teamSponges();
    if (!team) { cmp.className = 'tc-cmp'; cmp.textContent = t('tc_noteam'); return; }
    const lbl0 = team.kind === 'closing' ? t('closing') : t('expected'), lbl = ar ? lbl0 : lbl0.toLowerCase();
    if (team.n === r.stable) { cmp.className = 'tc-cmp same'; cmp.textContent = t('tc_same').replace('{k}', lbl).replace('{n}', team.n); }
    else { cmp.className = 'tc-cmp diff'; cmp.textContent = t('tc_diff').replace('{c}', r.stable).replace('{k}', lbl).replace('{n}', team.n); }
    const ov = camPanel.querySelector('#tcOv'), v = camPanel.querySelector('#tcVid');
    if (ov && v && v.clientWidth) {
      ov.width = v.clientWidth; ov.height = v.clientHeight; const g = ov.getContext('2d'); g.clearRect(0, 0, ov.width, ov.height);
      const sx = ov.width / r.w, sy = ov.height / r.h; g.lineWidth = 2; g.font = '600 13px system-ui'; g.strokeStyle = '#38d39f'; g.fillStyle = '#38d39f';
      r.blobs.forEach((b) => { g.strokeRect(b.x * sx, b.y * sy, b.w * sx, b.h * sy); if (b.n > 1) g.fillText('×' + b.n, b.x * sx + 3, b.y * sy + 14); });
    }
    void ar;
  }
  function buildCamPanel() {
    camPanel = document.createElement('section'); camPanel.className = 'panel tc-panel';
    camPanel.innerHTML = '<header><h2>' + esc(t('tc_title')) + '</h2><span class="tag">' + esc(t('tc_tag')) + '</span></header><div class="body stack">'
      + '<p class="small muted">' + esc(t('tc_how')) + '</p>'
      + '<div class="tc-view"><video id="tcVid" playsinline muted></video><canvas id="tcOv" aria-hidden="true"></canvas></div>'
      + '<div class="row" style="justify-content:space-between"><div id="tcOut" class="tc-out" aria-live="polite"></div><button class="btn sm" id="tcBtn"></button></div>'
      + '<div id="tcCmp" class="tc-cmp" aria-live="polite"></div>'
      + '<p class="tiny muted">' + esc(t('tc_limits')) + '</p></div>';
    camPanel.querySelector('#tcBtn').onclick = async () => {
      if (!cam) cam = MU.traycount.createTrayCounter({ onState: () => { syncBtn(); camReadout(); }, onCount: (r) => { camLast = r; camReadout(); } });
      if (cam.state === 'live') { cam.stop(); camLast = null; } else await cam.start(camPanel.querySelector('#tcVid'));
      syncBtn(); camReadout();
    };
    syncBtn(); camReadout();
  }
  function syncBtn() { if (camPanel) camPanel.querySelector('#tcBtn').textContent = cam && cam.state === 'live' ? t('tc_stop') : t('tc_start'); }
  function mountCam() {
    const slot = $('tcSlot'); if (!slot) return;
    if (!camPanel || camPanel.dataset.lang !== A().lang) { const was = cam && cam.state === 'live'; if (was) { cam.stop(); camLast = null; } buildCamPanel(); camPanel.dataset.lang = A().lang; }
    slot.appendChild(camPanel);
    const v = camPanel.querySelector('#tcVid'); if (v && v.srcObject) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
    camReadout();
  }

  function render() {
    ensure();
    const g = OR.gate(), ar = A().lang === 'ar';
    const gateCls = g.state === 'hold' ? 'hold' : (g.state === 'reconciled' ? 'ok' : '');
    const title = g.state === 'hold' ? '⛔ ' + t('or_hold') : (g.state === 'reconciled' ? '✓ ' + t('or_reconciled') : t('or_incomplete'));
    const pend = OR.store.list((e) => e.status === 'pending');
    const tray = OR.lastTray;
    const st = g.steps;
    $('orBody').innerHTML = '<div class="row" style="justify-content:space-between;margin-bottom:12px"><div><h1 style="font-size:22px">' + esc(t('or_title')) + '</h1><p class="small muted">' + esc(t('or_case')) + ': ' + esc(OR.caseInfo.id + ' – ' + L(OR.caseInfo.label)) + '</p></div><button class="btn" id="orReset">' + esc(t('or_reset')) + '</button></div>'
      + '<div class="gate ' + gateCls + '" role="status"><div class="g1">' + esc(title) + '</div>'
      + (g.reasons.length ? '<ul>' + g.reasons.map((r) => '<li>' + esc(L(r)) + '</li>').join('') + '</ul>' : '')
      + (g.state === 'reconciled' ? '<p class="small" style="font-weight:600">' + esc(t('or_reconciled_note')) + '</p>' : '')
      + (g.state === 'hold' ? '<div class="row" style="margin-top:6px"><span class="small"><b>' + esc(t('or_escalate')) + ':</b> ' + esc(t('or_escalate_d')) + '</span>'
        + (g.escalation && g.escalation.ack ? '<span class="st confirmed"><span class="g">✓</span>' + esc(t('or_escalated')) + ' · ' + CK.clockTime(g.escalation.ack.at) + '</span>' : '<button class="btn danger solid" id="orAck">' + esc(t('or_ack_esc')) + '</button>') + '</div>' : '')
      + '</div>'
      + '<div class="or-grid"><div class="col">'
      + '<section class="panel"><header><h2>' + esc(t('or_checklist')) + '</h2></header><div class="body"><div class="steps">'
      + MU.or.STEPS.map((s) => '<button data-step="' + s + '" class="' + (st[s] ? 'done' : (!OR.canStep(s) ? 'locked' : '')) + '"' + (!st[s] && !OR.canStep(s) ? ' aria-disabled="true"' : '') + '><b>' + esc(L(LB.OR_STEP[s])) + '</b><span>' + (!st[s] && !OR.canStep(s) ? '⛔ ' + esc(t('or_locked')) : st[s] ? esc(t('done_at')) + ' ' + CK.clockTime(st[s].at) + (st[s].outOfOrder ? ' · ' + esc(t('or_order')) : '') + (st[s].status === 'pending' ? ' · ' + esc(L(LB.STATUS.pending)) : '') : (ar ? 'اضغط عند الإنجاز' : 'Tap when done')) + '</span></button>').join('')
      + '</div></div></section>'
      + '<section class="panel"><header><h2>' + esc(t('or_counts')) + '</h2></header><div class="body"><div class="tblwrap"><table class="t"><thead><tr><th>' + esc(t('item')) + '</th><th>' + esc(t('opening')) + '</th><th>' + esc(t('added')) + '</th><th>' + esc(t('expected')) + '</th><th>' + esc(t('closing')) + '</th><th>' + esc(t('status')) + '</th></tr></thead><tbody>'
      + g.rows.map((r) => '<tr><td><b>' + esc(L(LB.OR_ITEM[r.item])) + '</b></td><td><input type="number" min="0" data-a="opening" data-i="' + r.item + '" value="' + (r.opening == null ? '' : r.opening) + '" aria-label="' + esc(t('opening')) + '"></td>'
        + '<td><span class="num">' + (r.added ? '+' + r.added : '0') + '</span> <input type="number" min="1" data-a="add" data-i="' + r.item + '" placeholder="+" style="width:64px" aria-label="' + esc(t('added')) + '"></td>'
        + '<td class="num">' + (r.expected == null ? '—' : r.expected) + '</td><td><input type="number" min="0" data-a="final" data-i="' + r.item + '" value="' + (r.final == null ? '' : r.final) + '" aria-label="' + esc(t('closing')) + '"></td>'
        + '<td><span class="cnt ' + r.status + '">' + esc(t('st_' + r.status)) + (r.diff ? ' (' + (r.diff > 0 ? '+' : '') + r.diff + ')' : '') + '</span>' + (r.unverified ? ' <span class="st pending"><span class="g">◷</span>' + r.unverified + '</span>' : '') + '</td></tr>').join('')
      + '</tbody></table></div><p class="tiny muted" style="margin-top:8px">' + esc(ar ? 'كل رقم تدخله يُحفظ كإدخال جديد، والأرقام السابقة تبقى في سجل العملية ولا تُمسح.' : 'Every number you enter is saved as a new entry; earlier numbers stay in the case record and are never overwritten.') + '</p>'
      + '<div class="row" style="margin-top:10px"><input type="text" id="orIn" class="grow" dir="auto" placeholder="' + esc(t('or_ph')) + '"><button class="btn primary" id="orSend">' + esc(t('send')) + '</button></div>'
      + (pend.length ? '<div class="queue" style="margin-top:12px">' + pend.map((e) => '<article class="qcard"><div class="what" style="font-size:14.5px">' + esc(LB.describe(e, A().lang)) + '</div><div class="meta">' + U().statusBadge(e.status) + U().sourceChip(e) + (e.raw ? '<q dir="auto">“' + esc(e.raw) + '”</q>' : '') + '</div><div class="acts"><button class="btn primary sm" data-c="' + e.id + '">' + esc(t('confirm')) + '</button><button class="btn danger sm" data-r="' + e.id + '">' + esc(t('reject')) + '</button></div></article>').join('') + '</div>' : '')
      + '</div></section></div>'
      + '<div class="col"><div id="tcSlot"></div><section class="panel"><header><h2>' + esc(t('or_tray')) + '</h2></header><div class="body stack"><p class="small muted">' + esc(t('or_tray_d')) + '</p>'
      + '<ul style="margin:0;padding:0;list-style:none">' + OR.trayRequired.map((r) => {
        const issue = tray && tray.data.issues.find((x) => x.id === r.id), ok = tray && tray.data.ok.includes(r.id);
        return '<li class="checkrow"><span>' + esc(L(r.name)) + ' <span class="num muted">×' + r.qty + '</span></span>' + (!tray ? '<span class="cnt unused">' + esc(ar ? 'لم يُمسح' : 'not scanned') + '</span>' : ok ? '<span class="cnt ok">✓ ' + esc(ar ? 'جاهز' : 'ready') + '</span>' : '<span class="cnt missing">' + esc(issue.kind === 'unsterile' ? (ar ? 'غير معقّم' : 'not sterile') : (ar ? 'ناقص ' : 'short ') + issue.short) + '</span>') + '</li>';
      }).join('') + '</ul>'
      + (tray ? '<p class="tiny muted">' + U().sourceChip(tray) + ' · ' + CK.clockTime(tray.t) + '</p>' : '')
      + '<div class="row"><button class="btn sm" id="scanOk">' + esc(t('scan_ok')) + '</button><button class="btn sm" id="scanBad">' + esc(t('scan_bad')) + '</button></div></div></section>'
      + '<section class="panel"><header><h2>' + esc(t('or_record')) + '</h2></header><div class="spine" style="max-height:460px"><ol>'
      + OR.store.byTime().reverse().map((e) => '<li class="ev ' + e.status + '"><div class="tm num">' + CK.clockTime(e.t).slice(0, 5) + '<small>' + CK.clockTime(e.t).slice(6) + '</small></div><div class="mk"><i></i></div><div class="bd"><div class="ti">' + esc(LB.describe(e, A().lang)) + '</div><div class="mt">' + U().statusBadge(e.status) + U().sourceChip(e) + '</div></div></li>').join('')
      + '</ol>' + (OR.store.size ? '' : '<div class="empty">' + esc(t('tl_empty')) + '</div>') + '</div></section></div></div>';

    $('orReset').onclick = () => U().modal('<h2>' + esc(t('or_reset_q')) + '</h2><p class="small muted">' + esc(t('or_reset_d')) + '</p>'
      + '<div class="acts"><button class="btn" data-x>' + esc(t('cancel')) + '</button><button class="btn danger solid" data-ok>' + esc(t('or_reset_ok')) + '</button></div>', (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = () => { close(); OR.reset(); render(); };
    });
    if ($('orAck')) $('orAck').onclick = () => { OR.ackEscalation(); render(); };
    $('orBody').querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => {
      if (!OR.canStep(b.dataset.step)) { U().toast(t('or_locked_d')); return; }
      OR.step(b.dataset.step); render();
    }));
    $('orBody').querySelectorAll('input[data-a]').forEach((inp) => inp.addEventListener('change', () => {
      if (inp.value === '') return;
      const n = Math.max(0, Math.round(+inp.value)); if (inp.dataset.a === 'add' && n === 0) return;
      OR.addCount(inp.dataset.a, inp.dataset.i, n); render();
    }));
    const send = () => { const v = $('orIn').value; $('orIn').value = ''; const r = OR.ingest(v, { source: 'manual', channel: 'typed' }); if (!r.added.length) U().toast(t('ig_' + (r.ignored || 'no_command'))); render(); };
    $('orSend').onclick = send; $('orIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
    $('orBody').querySelectorAll('[data-c]').forEach((b) => b.addEventListener('click', () => { OR.confirm(b.dataset.c); render(); }));
    $('orBody').querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => { OR.reject(b.dataset.r, 'Rejected by operator'); render(); }));
    $('scanOk').onclick = () => { OR.scanTray('complete'); render(); };
    $('scanBad').onclick = () => { OR.scanTray('problems'); render(); };
    mountCam();
  }
  MU.orView = { render, get engine() { return ensure(); } };
})();
