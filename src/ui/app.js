/*
 * Musa’if / ui/app.js – application shell, RESUS views, dialogs.
 * Reads everything from the RESUS engine and its unified event store; holds no clinical logic itself.
 */
(function () {
  'use strict';
  const MU = window.MUSAIF;
  const LB = MU.labels, CK = MU.clock, I = MU.i18n.S;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------------- app state ---------------- */
  const A = {
    lang: 'en', tab: 'resus',
    mode: 'live', speed: 5, operator: 'Operator', patientLabel: MU.scenario.patientLabel, usePatient: true,
    engine: null, clock: null, player: null,
    version: 0, drawn: {}, tlFilter: 'all', open: new Set(), heard: null, newAlerts: new Set(),
    mic: { state: 'off', stt: 'off', supported: null, lang: 'en-US' }, cam: { state: 'off', zone: false, log: false },
    approveChecked: false,
  };
  const t = (k) => (I[A.lang][k] != null ? I[A.lang][k] : (I.en[k] != null ? I.en[k] : k));
  const L = (m) => LB.L(m, A.lang);
  const bump = () => { A.version++; };
  MU.app = A;

  /* ---------------- glyphs ---------------- */
  const ICON = {
    voice: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="1.5" width="5" height="8.5" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    manual: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 13l1-3.5L11 2.5l2.5 2.5L6.5 12z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>',
    vision: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 8s2.5-4.5 6.5-4.5S14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>',
    simulation: '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="2" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="2.5 2"/><path d="M6.5 5.5l4 2.5-4 2.5z" fill="currentColor"/></svg>',
  };
  const ST_GLYPH = { confirmed: '✓', corrected: '✎', pending: '◷', detected: '○', rejected: '✕' };
  const statusBadge = (s) => '<span class="st ' + s + '"><span class="g" aria-hidden="true">' + ST_GLYPH[s] + '</span>' + esc(L(LB.STATUS[s])) + '</span>';
  const sourceChip = (ev) => '<span class="src ' + ev.source + '">' + ICON[ev.source] + esc(L(LB.SOURCE[ev.source])) + (ev.channel && LB.CHANNEL[ev.channel] ? ' · ' + esc(L(LB.CHANNEL[ev.channel])) : '') + '</span>';
  const pct = (c) => (c == null ? '' : Math.round(c * 100) + '%');
  const MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="8" fill="#16304A"/><path d="M16 6v20" stroke="#5FC1B9" stroke-width="2"/><circle cx="16" cy="10" r="3" fill="#5FC1B9"/><circle cx="16" cy="17" r="3" fill="#5FC1B9"/><circle cx="16" cy="24" r="2.6" fill="#16304A" stroke="#E9EEF3" stroke-width="1.6"/></svg>';

  function toast(msg) {
    let el = $('toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { el.hidden = true; }, 3200);
  }

  /* ---------------- engine lifecycle ---------------- */
  function newEngine() {
    if (A.player) A.player.stop();
    A.clock = CK.createClock({ mode: A.mode, speed: A.mode === 'simulation' ? A.speed : 1 });
    A.engine = MU.resus.createResus({ clock: A.clock, scenario: Object.assign({}, MU.scenario, { patientLabel: A.patientLabel }), operator: A.operator, patient: A.usePatient ? (MU.patient || null) : null });
    A.engine.store.on(bump);
    A.heard = null; A.open.clear(); A.approveChecked = false; A.newAlerts.clear();
    bump();
  }

  /* scripted scenario playback on the session clock (SIMULATION only) */
  function createPlayer(lines, onLine) {
    let q = [], base = 0, on = false;
    return {
      start() { q = lines.slice(); base = A.clock.now(); on = true; },
      stop() { on = false; q = []; },
      get running() { return on; },
      step() {
        if (!on) return;
        const el = (A.clock.now() - base) / 1000;
        while (q.length && q[0][0] <= el) onLine(q.shift()[1]);
        if (!q.length) { on = false; toast(A.lang === 'ar' ? 'انتهى السيناريو. راجع ما تبقّى وأكّده، ثم أنهِ الجلسة متى ما كنت جاهزاً.' : 'That’s the end of the script. Review what’s left, confirm it, then end the session when you’re ready.'); bump(); }
      },
    };
  }

  /* ---------------- intake ---------------- */
  function handleTranscript(text, meta) {
    text = String(text || '').trim(); if (!text || !A.engine) return;
    // while Musa'if is speaking a reminder, the microphone would hear it: ignore voice input until it has finished
    if (meta && meta.source === 'voice' && Date.now() < speakQuietUntil) return;
    const r = A.engine.ingest(text, meta);
    A.heard = { text, meta, res: r, at: Date.now() };
    r.alerts.forEach((a) => A.newAlerts.add(a.id));
    alertSound(r.alerts);
    bump(); renderResusDynamic(true);
    return r;
  }
  MU.handleTranscript = handleTranscript;

  /* ---------------- spoken reminders (browser speech synthesis) ---------------- */
  let speakQuietUntil = 0;
  const SPEAK_KEY = 'musaif.speak';
  function speakOn() { try { return localStorage.getItem(SPEAK_KEY) !== '0'; } catch (e) { return true; } }
  function speakSet(v) { try { localStorage.setItem(SPEAK_KEY, v ? '1' : '0'); } catch (e) { /* storage blocked */ } }
  const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
  function speakAlerts(list) {
    if (!list || !list.length || !speakOn() || !canSpeak()) return;
    const a = list.find((x) => x.level === 'attention') || list[0];
    const text = (A.lang === 'ar' ? 'تذكير: ' : 'Reminder: ') + L(a.reason);
    try {
      const u = new SpeechSynthesisUtterance(text); u.lang = A.lang === 'ar' ? 'ar-SA' : 'en-US'; u.rate = 1;
      const v = window.speechSynthesis.getVoices().find((x) => x.lang && x.lang.toLowerCase().startsWith(A.lang === 'ar' ? 'ar' : 'en')); if (v) u.voice = v;
      speakQuietUntil = Date.now() + 2500 + text.length * 90;
      u.onend = () => { speakQuietUntil = Date.now() + 600; };
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
    } catch (e) { /* speech blocked */ }
  }
  MU.speakAlerts = speakAlerts;

  let audioCtx = null;
  function alertSound(list) {
    if (!list || !list.length) return;
    speakAlerts(list);
    const crit = list.some((a) => a.level === 'attention');
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      const o = audioCtx.createOscillator(), g = audioCtx.createGain(); o.connect(g); g.connect(audioCtx.destination);
      o.frequency.value = crit ? 760 : 560; g.gain.value = 0.04; o.start(); o.stop(audioCtx.currentTime + (crit ? 0.2 : 0.1));
    } catch (e) { /* audio blocked */ }
  }

  /* ================================================================== */
  /* Top bar + input health                                              */
  /* ================================================================== */
  function renderTop() {
    $('top').innerHTML = '<div class="top-in"><div class="brand">' + MARK + '<div><b>' + esc(t('brand')) + '</b><span>' + esc(t('descriptor')) + '</span></div></div>'
      + '<nav class="tabs" role="tablist">' + ['resus', 'or', 'tests', 'about'].map((k) => '<button role="tab" data-tab="' + k + '" aria-selected="' + (A.tab === k) + '">' + esc(t('tab_' + k)) + '</button>').join('') + '</nav>'
      + '<div class="top-tools">' + (MU.palette ? MU.palette.buttonHTML() : '') + '<span class="demo-flag">' + esc(t('demo_banner')) + '</span><span class="seg" role="group" aria-label="Language"><button data-lang="en" aria-pressed="' + (A.lang === 'en') + '">EN</button><button data-lang="ar" aria-pressed="' + (A.lang === 'ar') + '">ع</button></span></div></div>';
    $('top').querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
    $('top').querySelectorAll('[data-lang]').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
    if ($('palBtn')) $('palBtn').addEventListener('click', () => MU.palette.show());
  }
  function pill(state, label) { return '<span class="pill ' + state + '">' + esc(label) + '</span>'; }
  function renderHealth() {
    const m = A.mic, c = A.cam;
    const micS = m.state, sttS = m.supported === false ? 'unavailable' : m.stt, camS = c.state;
    const orClk = A.tab === 'or' && MU.orView ? MU.orView.engine.clock : null;
    const clk = orClk || A.clock || { mode: A.mode, speed: A.mode === 'simulation' ? A.speed : 1 };
    const sim = clk.mode === 'simulation';
    const now = clk.now ? clk.now() : Date.now();
    const sig = [A.lang, A.tab, micS, sttS, camS, clk.mode, clk.speed, Math.floor(now / 1000)].join('|');
    if (A.drawn.health === sig) return; A.drawn.health = sig;
    $('health').innerHTML = '<div class="health-in">'
      + '<span class="hi"><span class="k">' + esc(t('mic')) + '</span>' + pill(micS, t('st_' + micS)) + '</span>'
      + '<span class="hi"><span class="k">' + esc(t('stt')) + '</span>' + pill(sttS, t('st_' + sttS)) + '</span>'
      + '<span class="hi"><span class="k">' + esc(t('camera')) + '</span>' + pill(camS, t('st_' + camS)) + '</span>'
      + '<span class="hi"><span class="k">' + esc(t('clockh')) + '</span>' + (sim ? pill('simulated', t('mode_sim') + ' ×' + clk.speed) : pill('live', t('mode_live'))) + '</span>'
      + (sim && !orClk && A.engine && A.engine.state === 'active' ? '<span class="seg" role="group" aria-label="' + esc(t('speed')) + '">' + CK.SIM_SPEEDS.map((s) => '<button data-speed="' + s + '" aria-pressed="' + (clk.speed === s) + '">×' + s + '</button>').join('') + '</span>' : '')
      + '<span class="spacer"></span><span class="clockline"><b class="num">' + CK.clockTime(now) + '</b> ' + esc(CK.TZ_LABEL) + (sim ? ' · ' + esc(A.lang === 'ar' ? 'ساعة محاكاة' : 'simulated clock') : '') + '</span></div>';
    $('health').querySelectorAll('[data-speed]').forEach((b) => b.addEventListener('click', () => { A.clock.setSpeed(+b.dataset.speed); A.speed = +b.dataset.speed; A.drawn.health = ''; renderHealth(); }));
  }

  /* ================================================================== */
  /* RESUS – setup                                                       */
  /* ================================================================== */
  function roomSVG() {
    const lab = A.lang === 'ar'
      ? ['ميكروفون', 'كاميرا', 'شاشة الحائط', 'السرير', 'قائد الفريق', 'المشغّل يؤكد']
      : ['Microphone', 'Camera', 'Wall display', 'Bed', 'Team leader', 'Operator confirms'];
    return '<svg class="room-svg" viewBox="0 0 420 210" role="img" aria-label="Room layout" direction="ltr" style="direction:ltr"><rect x="1" y="1" width="418" height="208" rx="12" fill="#0B1D2B" stroke="#22404F"/>'
      + '<rect x="160" y="78" width="100" height="54" rx="8" fill="#102A3B" stroke="#7FA3B5" stroke-width="1.5"/><text x="210" y="110" text-anchor="middle" font-size="12" fill="#D9E7ED">' + lab[3] + '</text>'
      + '<circle cx="210" cy="26" r="9" fill="#0B1D2B" stroke="#2EC9BA" stroke-width="1.5"/><path d="M210 35v10" stroke="#2EC9BA" stroke-width="1.5"/><text x="226" y="30" font-size="11" fill="#8FE3D7" text-anchor="start">' + lab[0] + '</text>'
      + '<rect x="40" y="20" width="22" height="16" rx="3" fill="#0B1D2B" stroke="#2EC9BA" stroke-width="1.5"/><path d="M62 28l90 50" stroke="#2EC9BA" stroke-dasharray="3 3"/><text x="36" y="52" font-size="11" fill="#8FE3D7" text-anchor="start">' + lab[1] + '</text>'
      + '<rect x="330" y="60" width="70" height="44" rx="4" fill="#050E16" stroke="#2A4C60"/><path d="M342 74h46M342 84h30M342 94h38" stroke="#2EC9BA" stroke-width="2"/><text x="365" y="120" text-anchor="middle" font-size="11" fill="#D9E7ED">' + lab[2] + '</text>'
      + '<circle cx="120" cy="160" r="9" fill="#D9E7ED"/><text x="120" y="186" text-anchor="middle" font-size="11" fill="#D9E7ED">' + lab[4] + '</text>'
      + '<circle cx="320" cy="164" r="9" fill="#0B1D2B" stroke="#D9E7ED" stroke-width="1.5"/><path d="M314 164l4 4 8-8" stroke="#2EC9BA" stroke-width="2" fill="none"/><text x="320" y="190" text-anchor="middle" font-size="11" fill="#D9E7ED">' + lab[5] + '</text></svg>';
  }
  /* Hero: the room's noise (an ECG trace) settling into a clean, confirmed record. Presentation only. */
  function heroHTML() {
    const cx = (P) => 'L' + (P - 24) + ' 70 L' + (P - 16) + ' 62 L' + (P - 8) + ' 70 L' + (P - 4) + ' 70 L' + P + ' 28 L' + (P + 7) + ' 104 L' + (P + 13) + ' 70 L' + (P + 25) + ' 70 L' + (P + 35) + ' 60 L' + (P + 47) + ' 70';
    const path = 'M0 70 ' + [110, 260, 410].map(cx).join(' ') + ' L640 70';
    const ev = [[110, 'hc1', 'hs_ok', '00:00', 'ok'], [260, 'hc2', 'hs_ok', '00:12', 'ok'], [410, 'hc3', 'hs_wait', '00:34', 'wait'], [560, 'hc4', 'hs_ok', '02:19', 'ok']];
    const rtl = A.lang === 'ar', mx = (x) => (rtl ? 640 - x : x);   // time flows right-to-left in Arabic
    const svg = '<svg class="line" viewBox="0 0 640 250" role="img" aria-label="' + esc(t('hero_alt')) + '" direction="ltr" style="direction:ltr">'
      + '<defs><linearGradient id="traceGrad" x1="0" x2="1"><stop offset="0" stop-color="#2EC9BA" stop-opacity=".35"/><stop offset=".55" stop-color="#2EC9BA"/><stop offset="1" stop-color="#8FF0E3"/></linearGradient></defs>'
      + '<path class="trace" d="' + path + '"' + (rtl ? ' transform="translate(640,0) scale(-1,1)"' : '') + '/>'
      + '<line class="rail" x1="20" y1="168" x2="620" y2="168"/>'
      + ev.map((e, i) => {
        const d = (0.9 + i * 0.5).toFixed(2) + 's', x = mx(e[0]);
        return '<line class="drop" x1="' + x + '" y1="' + (e[0] === 560 ? 72 : 108) + '" x2="' + x + '" y2="160" style="animation-delay:' + d + '"/>'
          + (e[4] === 'ok' ? '<circle class="node" cx="' + x + '" cy="168" r="7" fill="#2EC9BA" style="animation-delay:' + d + '"/>' : '<circle class="node" cx="' + x + '" cy="168" r="6.5" fill="#0B1D2B" stroke="#F0C16A" stroke-width="2.4" style="animation-delay:' + d + '"/>')
          + '<g class="chip ' + e[4] + '" style="animation-delay:' + (0.9 + i * 0.5 + 0.15).toFixed(2) + 's"><rect x="' + (x - 68) + '" y="186" width="136" height="48" rx="10"/>'
          + '<text x="' + x + '" y="206" text-anchor="middle">' + esc(t(e[1])) + '</text><text class="s" x="' + x + '" y="224" text-anchor="middle">' + esc(t(e[2])) + ' · ' + e[3] + '</text></g>';
      }).join('') + '</svg>';
    return '<section class="hero"><div class="hero-copy"><span class="kicker"><i></i>' + esc(t('hero_kicker')) + '</span><h1>' + esc(t('hero_title')) + '</h1><p class="lead2">' + esc(t('hero_lead')) + '</p>'
      + '<div class="facts3"><span>' + esc(t('hero_f1')) + '</span><span>' + esc(t('hero_f2')) + '</span><span>' + esc(t('hero_f3')) + '</span></div></div>'
      + '<div class="lab" id="heroLab"></div>'
      + '<div class="viz">' + svg + '</div></section>';
  }
  function renderSetup() {
    const v = $('resusBody');
    const ack = A.engine && A.engine.session.privacyAck;
    v.innerHTML = heroHTML() + '<div class="setup">'
      + '<section class="stack"><div><h1>' + esc(t('setup_title')) + '</h1><p class="lead">' + esc(t('setup_sub')) + '</p></div>'
      + '<div class="panel"><div class="body stack">'
      + '<div class="stack"><span class="small muted" style="font-weight:600">' + esc(t('f_mode')) + '</span><div class="modes">'
      + '<button class="mode" data-mode="live" aria-pressed="' + (A.mode === 'live') + '"><b>' + esc(t('f_mode_live')) + '</b><span>' + esc(t('f_mode_live_d')) + '</span></button>'
      + '<button class="mode" data-mode="simulation" aria-pressed="' + (A.mode === 'simulation') + '"><b>' + esc(t('f_mode_sim')) + '</b><span>' + esc(t('f_mode_sim_d')) + '</span></button></div></div>'
      + '<div class="grid2"><label class="field"><span>' + esc(t('f_scenario')) + '</span><input type="text" value="' + esc(MU.scenario.id + ' – ' + L(MU.scenario.title)) + '" readonly></label>'
      + '<label class="field"><span>' + esc(t('f_patient')) + '</span><input id="fPatient" type="text" value="' + esc(A.patientLabel) + '"></label></div>'
      + '<label class="field"><span>' + esc(t('f_operator')) + '</span><input id="fOperator" type="text" value="' + esc(A.operator) + '"></label>'
      + '<div class="notice"><h3>' + esc(t('privacy_title')) + '</h3><p>' + esc(t('privacy_body')) + '</p><p>' + esc(t('how_body')) + '</p><label class="check"><input type="checkbox" id="fAck"' + (ack ? ' checked' : '') + '> <span>' + esc(t('privacy_ack')) + '</span></label></div>'
      + '<div class="row"><button class="btn primary big" id="bStart"' + (ack ? '' : ' disabled') + '>' + esc(t('start')) + '</button>'
      + (A.mode === 'simulation' ? '<button class="btn dark big" id="bStartDemo"' + (ack ? '' : ' disabled') + '>' + esc(t('start_demo')) + '</button>' : '')
      + '<span class="small muted" id="ackHint"' + (ack ? ' hidden' : '') + '>' + esc(t('need_ack')) + '</span></div>'
      + '</div></div></section>'
      + '<aside class="stack">' + patientCardHTML(true) + '<div class="panel"><header><h2>' + esc(t('checks')) + '</h2></header><div class="body" id="setupChecks"></div></div><div class="panel"><div class="body">' + roomSVG() + '<p class="small muted" style="margin-top:8px">' + esc(L(MU.scenario.summary)) + '</p></div></div></aside></div>';
    v.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { A.mode = b.dataset.mode; newEngine(); if (ack) A.engine.acknowledgePrivacy(); renderSetup(); renderHealth(); }));
    $('fPatient').addEventListener('change', (e) => { A.patientLabel = e.target.value.trim() || MU.scenario.patientLabel; });
    $('fOperator').addEventListener('change', (e) => { A.operator = e.target.value.trim() || 'Operator'; A.engine.store.setOperator(A.operator); });
    $('fAck').addEventListener('change', (e) => {
      if (e.target.checked) A.engine.acknowledgePrivacy(); else { newEngine(); }
      renderSetup();
    });
    if ($('fUsePt')) $('fUsePt').addEventListener('change', (e) => { A.usePatient = e.target.checked; newEngine(); if (ack) A.engine.acknowledgePrivacy(); renderSetup(); });
    $('bStart').addEventListener('click', () => startSession(false));
    if ($('bStartDemo')) $('bStartDemo').addEventListener('click', () => startSession(true));
    renderChecks();
    if (MU.lab && $('heroLab')) MU.lab.mountLab($('heroLab'));
  }
  /* Device-check panel: current state, what it means, and what to do next. Re-rendered on every state change. */
  function checkHelp(dev) {
    const s = dev === 'mic' ? A.mic.state : A.cam.state, r = A.check && A.check[dev];
    if (s === 'requesting') return t('chk_requesting');
    if (s === 'denied') return t('chk_denied');
    if (s === 'unavailable') return t('chk_unavailable');
    if (s === 'error') return t('chk_error').replace('{d}', (r && r.detail) || '—');
    if (r && r.ok) return dev === 'mic' ? t('chk_ok_mic').replace('{p}', r.peak) : t('chk_ok_cam');
    return t('chk_untested');
  }
  function renderChecks() {
    const box = $('setupChecks'); if (!box) return;
    const row = (dev, label, btnId, btnText) => {
      const s = dev === 'mic' ? A.mic.state : A.cam.state, r = A.check && A.check[dev];
      const ok = r && r.ok && (s === 'off' || s === 'live');
      return '<div class="checkrow" style="display:grid;grid-template-columns:1fr auto;gap:6px 10px;align-items:start"><span><b>' + esc(label) + '</b> ' + pill(s, t('st_' + s)).replace('pill ', 'pill onlight ')
        + (ok ? ' <span class="st confirmed"><span class="g">✓</span>' + esc(A.lang === 'ar' ? 'نجح الاختبار' : 'test passed') + '</span>' : '') + '</span>'
        + '<button class="btn sm" id="' + btnId + '"' + (s === 'requesting' ? ' disabled' : '') + '>' + esc(btnText) + '</button>'
        + '<span class="small muted" style="grid-column:1/-1">' + esc(checkHelp(dev)) + '</span></div>';
    };
    box.innerHTML = row('mic', t('mic'), 'bTestMic', t('check_mic'))
      + '<div class="checkrow" style="display:block"><b>' + esc(t('stt')) + '</b> ' + pill(A.mic.supported === false ? 'unavailable' : 'ready', A.mic.supported === false ? t('st_unavailable') : sttSupportText()).replace('pill ', 'pill onlight ')
      + '<div class="small muted" style="margin-top:4px">' + esc(t('chk_stt')) + ' ' + esc(t('mic_note_ws')) + '</div></div>'
      + row('cam', t('camera'), 'bTestCam', t('check_cam'))
      + '<p class="small" style="margin-top:10px;font-weight:600">' + esc(t('chk_after')) + '</p>';
    $('bTestMic').addEventListener('click', () => (MU.inputs && MU.inputs.testMic ? MU.inputs.testMic() : toast(t('st_unavailable'))));
    $('bTestCam').addEventListener('click', () => (MU.inputs && MU.inputs.testCam ? MU.inputs.testCam() : toast(t('st_unavailable'))));
  }
  function sttSupportText() {
    if (A.mic.supported === null) return '';
    return A.mic.supported ? (A.lang === 'ar' ? 'مدعوم في هذا المتصفح' : 'supported in this browser') : (A.lang === 'ar' ? 'غير مدعوم في هذا المتصفح' : 'not supported in this browser');
  }
  function startSession(withDemo) {
    const keepAck = A.engine.session.privacyAck;
    A.engine.store.setOperator(A.operator);
    if (A.engine.scenario) A.engine.scenario.patientLabel = A.patientLabel;
    if (!keepAck) return;
    A.engine.start();
    A.drawn = {};
    if (withDemo && A.mode === 'simulation') {
      A.player = createPlayer(MU.scenario.script[A.lang], (line) => handleTranscript(line, { source: 'simulation', channel: 'script' }));
      A.player.start();
    }
    bump(); renderResus();
  }

  /* ================================================================== */
  /* RESUS – active                                                      */
  /* ================================================================== */
  /* ---------------- three pillars + patient context + GUIDE & REMIND ---------------- */
  function pillarHTML(k) {
    return '<div class="pillar pillar-' + k + '"><b>' + esc(t('pillar_' + k)) + '</b><span>' + esc(t('pillar_' + k + '_d')) + '</span></div>';
  }
  function patientCardHTML(setup) {
    const P = MU.patient;
    const on = setup ? A.usePatient : !!(A.engine && A.engine.patient);
    const head = '<header><h2>' + esc(t('pt_title')) + '</h2><span class="pill onlight ' + (on ? 'ready' : 'off') + '">' + esc(on ? t('pt_sim') : t('pt_none')) + '</span></header>';
    const toggle = setup && P ? '<label class="check" style="margin-top:10px"><input type="checkbox" id="fUsePt"' + (A.usePatient ? ' checked' : '') + '> <span>' + esc(t('pt_use')) + '</span></label>' : '';
    if (!on || !P) return '<div class="panel ptcard">' + head + '<div class="body"><p class="small muted">' + esc(t('pt_off_note')) + '</p>' + toggle + '</div></div>';
    const row = (k, v, cls) => '<div class="ptrow' + (cls ? ' ' + cls : '') + '"><span class="k">' + esc(k) + '</span><span class="v">' + v + '</span></div>';
    return '<div class="panel ptcard">' + head + '<div class="body">'
      + row(t('pt_id'), esc(P.id)) + row(t('pt_age'), P.ageGroup ? esc(L(P.ageText)) : '<em>' + esc(t('pt_notdoc')) + '</em>', P.ageGroup ? '' : 'missing')
      + row(t('pt_weight'), P.weightKg == null ? '<em>' + esc(t('pt_notdoc')) + '</em>' : esc(P.weightKg + ' kg'), P.weightKg == null ? 'missing' : '')
      + row(t('pt_allergy'), (P.allergies || []).map((x) => esc(L(x.text))).join('<br>') || esc(t('none')), (P.allergies || []).length ? 'alg' : '')
      + row(t('pt_cond'), (P.conditions || []).map((x) => esc(L(x))).join('<br>'))
      + row(t('pt_meds'), (P.medications || []).map((x) => esc(L(x))).join('<br>'))
      + '<p class="tiny muted" style="margin-top:8px">' + esc(L(P.source)) + '</p>' + toggle + '</div></div>';
  }
  const CP_STATE = { done: 'ok', due: 'due', overdue: 'over', waiting: 'wait', needed: 'need', flagged: 'flag', clear: 'ok', idle: 'idle' };
  function renderGuide() {
    const box = $('guideBody'); if (!box) return;
    const pr = A.engine.protocol();
    const pt = A.engine.patient;
    let html = '<div class="ptstrip">' + (pt
      ? '<b>' + esc(pt.id) + '</b> · ' + (pt.ageGroup ? esc(L(pt.ageText)) : esc(t('pt_age')) + ': <em>' + esc(t('pt_notdoc')) + '</em>') + ' · ' + esc(t('pt_weight')) + ': <em>' + esc(pt.weightKg == null ? t('pt_notdoc') : pt.weightKg + ' kg') + '</em>' + ((pt.allergies || []).length ? ' · <span class="alg">' + esc(t('pt_allergy')) + ': ' + pt.allergies.map((x) => esc(L(x.text))).join(', ') + '</span>' : '') + '<div class="tiny muted">' + esc(L(pt.source)) + '</div>'
      : esc(t('pt_none_live'))) + '</div>';
    if (!pr.template) {
      html += '<div class="cp-unavail"><b>' + esc(t('guide_none')) + '</b><div class="small muted">' + esc(L(pr.reason)) + '</div><div class="tiny muted">' + esc(t('guide_none_d')) + '</div></div>';
    } else {
      const n = pr.next;
      const rem = (c) => (c.remaining != null && (c.state === 'due' || c.state === 'overdue') ? (c.remaining >= 0 ? CK.mmss(c.remaining) : '+' + CK.mmss(-c.remaining)) : '');
      const lab = (c) => c.drug ? t('cp_med').replace('{d}', L(LB.DRUG[c.drug] || { en: c.drug })) : L(c.label);
      html += '<div class="cp-next ' + (n ? CP_STATE[n.state] : 'ok') + '"><div class="k">' + esc(t('guide_next')) + '</div>'
        + (n ? '<div class="v">' + esc(lab(n)) + (rem(n) ? ' <span class="num">' + rem(n) + '</span>' : '') + '</div><div class="small">' + esc(t('cps_' + n.state)) + '</div><div class="tiny muted">' + esc(L(n.why)) + '</div>'
          : '<div class="v">' + esc(t('guide_clear')) + '</div>') + '</div>'
        + '<ul class="cplist">' + pr.checkpoints.map((c) => '<li class="' + CP_STATE[c.state] + '"><i aria-hidden="true"></i><span>' + esc(lab(c)) + (c.count ? ' (' + c.count + ')' : '') + (c.drugs && c.drugs.length ? ': ' + c.drugs.map((d) => esc(L(LB.DRUG[d] || { en: d }))).join(', ') : '') + '</span><span class="st">' + esc(t('cps_' + c.state)) + (rem(c) ? ' · <span class="num">' + rem(c) + '</span>' : '') + '</span></li>').join('') + '</ul>';
    }
    if (A.drawn.guide !== html) { box.innerHTML = html; A.drawn.guide = html; }
    const tpl = $('guideTpl'); const tt = pr.template ? pr.template.id + ' v' + pr.template.version + ' · ' + t('guide_struct') : '';
    if (tpl && tpl.textContent !== tt) tpl.textContent = tt;
  }

  function renderActive() {
    const v = $('resusBody');
    v.innerHTML = '<div class="resus">'
      + '<div class="col col-in">' + pillarHTML('listen')
      + '<section class="panel"><header><h2>' + esc(t('mic')) + '</h2><span id="micPill"></span></header><div class="body" id="micBody"></div></section>'
      + '<section class="panel"><header><h2>' + esc(t('camera')) + '</h2><span id="camPill"></span></header><div class="body" id="camBody"></div></section>'
      + '<section class="panel"><header><h2>' + esc(t('manual')) + '</h2></header><div class="body stack">'
      + '<div class="heard" id="heardBox" aria-live="polite"><div class="partial" id="partial"></div><div class="final"></div><div class="res"></div></div>'
      + '<div class="row"><input type="text" id="cmdIn" class="grow" autocomplete="off" dir="auto" placeholder="' + esc(t('type_ph')) + '"><button class="btn primary" id="cmdSend">' + esc(t('send')) + '</button></div>'
      + '<div class="small muted">' + esc(t('quick')) + '</div><div class="quick">'
      + [['cpr', 'q_cpr'], ['rhythm_check', 'q_check'], ['shock', 'q_shock'], ['access', 'q_access'], ['airway', 'q_airway'], ['rosc', 'q_rosc']].map(([k, s]) => '<button class="btn" data-quick="' + k + '">' + esc(t(s)) + '</button>').join('')
      + '<button class="btn" data-med="1" style="grid-column:1/-1">' + esc(t('q_med')) + '</button></div></div></section>'
      + '</div>'
      + '<div class="col col-mid">' + pillarHTML('guide')
      + '<section class="panel" id="clockArea"></section>'
      + '<section class="panel guide"><header><h2>' + esc(t('guide_title')) + '</h2><span class="tiny muted" id="guideTpl"></span></header><div class="body" id="guideBody"></div>'
      + '<div class="body ref-row" id="refSrc"><span class="ref-k">' + esc(t('ref_k')) + '</span><span class="ref-src now">' + esc(t('ref_now')) + '</span><span class="ref-src next">' + esc(t('ref_next')) + '</span><span class="tiny muted">' + esc(t('ref_note')) + '</span></div></section>'
      + '<section class="panel"><header><h2>' + esc(t('queue')) + ' <span class="small muted" id="qCount"></span></h2></header><div class="body"><div class="queue" id="queue"></div></div></section>'
      + '<section class="panel signal"><header><h2>' + esc(t('signal')) + '</h2><span class="live-dot" aria-hidden="true"></span></header><div class="body" id="signalBody"></div></section>'
      + '<section class="panel"><header><h2>' + esc(t('reminders')) + '</h2><span class="tiny muted">' + esc(A.engine.ruleset.id + ' v' + A.engine.ruleset.version + ' · ' + L(A.engine.ruleset.status)) + '</span>' + (canSpeak() ? '<button class="btn sm" id="bSpeak" aria-pressed="' + speakOn() + '" title="' + esc(t('speak_d')) + '">' + (speakOn() ? '🔊 ' + esc(t('speak_on')) : '🔇 ' + esc(t('speak_off'))) + '</button>' : '') + '</header><div class="body"><div class="alerts" id="alerts"></div></div></section>'
      + '</div>'
      + '<div class="col col-tl">' + pillarHTML('document') + '<section class="panel"><header><h2>' + esc(t('timeline')) + '</h2><button class="btn danger sm" id="bEnd">' + esc(t('end_session')) + '</button></header>'
      + '<div style="height:10px"></div><div class="tlf" id="tlf"></div><div class="spine" id="spine"></div></section></div>'
      + '</div>';
    $('cmdSend').addEventListener('click', sendTyped);
    $('cmdIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendTyped(); });
    if ($('bSpeak')) $('bSpeak').onclick = () => { const on = !speakOn(); speakSet(on); if (!on && canSpeak()) window.speechSynthesis.cancel(); const b = $('bSpeak'); b.setAttribute('aria-pressed', on); b.textContent = (on ? '🔊 ' + t('speak_on') : '🔇 ' + t('speak_off')); };
    v.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
      const r = A.engine.addManual(b.dataset.quick, {}, { channel: 'button' }); r.alerts.forEach((a) => A.newAlerts.add(a.id)); alertSound(r.alerts); bump(); renderResusDynamic(true);
    }));
    v.querySelector('[data-med]').addEventListener('click', () => medDialog({}));
    $('bEnd').addEventListener('click', endSession);
    if (MU.inputs && MU.inputs.mount) MU.inputs.mount(); else { $('micBody').innerHTML = '<p class="small muted">' + esc(t('st_unavailable')) + '</p>'; $('camBody').innerHTML = '<p class="small muted">' + esc(t('cam_off_note')) + '</p>'; }
    A.drawn = {}; renderResusDynamic(true);
  }
  function sendTyped() {
    const v = $('cmdIn').value; $('cmdIn').value = '';
    handleTranscript(v, { source: 'manual', channel: 'typed' });
  }
  function endSession() {
    if (A.player) A.player.stop();
    if (MU.inputs && MU.inputs.stopAll) MU.inputs.stopAll();
    else if (MU.inputs && MU.inputs.stopListening) MU.inputs.stopListening();
    A.engine.end(); bump(); renderResus();
  }

  function renderClock() {
    const st = A.engine.status();
    const now = A.clock.now();
    const c = st.cycle;
    let cyc = '<div class="fact"><div class="k">' + esc(t('compress')) + '</div><div class="v small muted" style="font-size:14px;font-weight:500">' + esc(t(st.outcome && st.counts.total ? 'comp_stopped' : 'comp_none')) + '</div></div>';
    if (c) {
      const due = c.remaining <= 0;
      cyc = '<div class="fact ' + (due ? 'warn' : 'ok') + '"><div class="k">' + esc(t('compress')) + ' · <span class="tiny">' + esc(t('placeholder')) + ' ' + CK.mmss(c.threshold) + '</span></div>'
        + '<div class="v num">' + (c.paused ? esc(t('comp_paused')) : CK.mmss(c.since)) + ' <small>' + (c.paused ? '' : esc(due ? t('comp_due') : t('since_last'))) + '</small></div>'
        + '<div class="meter ' + (c.paused ? 'paused' : (due ? 'due' : '')) + '"><i style="width:' + Math.min(100, (c.since / c.threshold) * 100).toFixed(1) + '%"></i></div>'
        + (c.basedOnUnconfirmed ? '<div class="tiny muted">' + esc(t('based_unconf')) + '</div>' : '') + '</div>';
    }
    const meds = Object.keys(st.meds);
    const medHtml = meds.length ? meds.map((d) => {
      const m = st.meds[d], due = m.lastConfirmedSince != null && m.lastConfirmedSince >= st.threshold;
      return '<div class="fact ' + (due ? 'warn' : '') + '"><div class="k">' + esc(L(LB.DRUG[d])) + '</div><div class="v num">' + (m.lastConfirmedSince != null ? CK.mmss(m.lastConfirmedSince) + ' <small>' + esc(t('last_conf')) + '</small>' : '<small>' + esc(t('no_conf')) + '</small>') + '</div>'
        + '<div class="tiny muted">' + m.confirmed + ' ✓' + (m.unconfirmed ? ' · ' + m.unconfirmed + ' ' + esc(t('unconf_n')) : '') + '</div></div>';
    }).join('') : '<div class="fact"><div class="k">' + esc(t('meds')) + '</div><div class="v" style="font-size:14px;font-weight:500"><small>' + esc(t('meds_none')) + '</small></div></div>';
    const html = '<div class="clockbar"><div><div class="sub">' + esc(t('elapsed')) + (A.clock.mode === 'simulation' ? ' · ' + esc(t('mode_sim')) + ' ×' + A.clock.speed : '') + '</div><div class="big num">' + CK.mmss(st.elapsed) + '</div>'
      + '<div class="sub">' + esc(t('started_at')) + ' <span class="num">' + CK.clockTime(st.startedAt) + '</span> ' + esc(CK.TZ_LABEL) + ' · ' + esc(A.engine.scenario.patientLabel) + '</div></div>'
      + '<div class="facts">' + cyc + medHtml
      + '<div class="fact"><div class="k">' + esc(t('shocks')) + '</div><div class="v num">' + st.counts.shocksConfirmed + ' <small>✓ / ' + st.counts.shocks + '</small></div></div>'
      + (st.lastRhythm ? '<div class="fact"><div class="k">' + esc(t('rhythm_last')) + '</div><div class="v" style="font-size:15px">' + esc(L(LB.RHYTHM[st.lastRhythm.data.rhythm])) + '</div></div>' : '')
      + (st.outcome ? '<div class="fact ok"><div class="k">' + esc(t('outcome')) + '</div><div class="v" style="font-size:15px">' + esc(LB.describe(st.outcome, A.lang)) + '</div></div>' : '')
      + '</div></div>';
    if (A.drawn.clock !== html) { $('clockArea').innerHTML = html; A.drawn.clock = html; }
    void now;
  }

  function queueItems() {
    return A.engine.store.list((e) => (e.status === 'pending' || (e.status === 'detected' && !e.flags.acknowledged)) && e.kind !== 'session_start' && e.kind !== 'session_end')
      .sort((a, b) => a.recordedAt - b.recordedAt);
  }
  function queueCardHTML(ev) {
    const obs = ev.status === 'detected';
    const mention = ev.kind === 'drug_mention'; const vis = ev.kind === 'vision_obs';
    const meta = '<div class="meta"><span class="num">' + CK.mmss(A.engine.secOf(ev.t)) + '</span>' + statusBadge(ev.status) + sourceChip(ev) + (ev.confidence != null ? '<span>' + esc(t('t_conf')) + ' ' + pct(ev.confidence) + '</span>' : '') + (ev.flags && ev.flags.unclear ? '<span class="st unclear" title="' + esc(t(ev.flags.unclearReason === 'model_disagrees' ? 'unclear_dis' : 'unclear_low')) + '">' + esc(t('unclear')) + '</span>' : '')
      + (ev.flags.timeReference ? '<span class="st pending">' + esc((A.lang === 'ar' ? 'إشارة زمنية: ' : 'time reference: ') + ev.flags.timeReference) + '</span>' : '') + '</div>';
    const acts = mention
      ? '<button class="btn" data-act="ack" data-id="' + ev.id + '">' + esc(t('ack')) + '</button><button class="btn" data-act="admin" data-id="' + ev.id + '">' + esc(t('record_admin')) + '</button><button class="btn ghost" data-act="dismiss" data-id="' + ev.id + '">' + esc(t('dismiss')) + '</button>'
      : vis
        ? '<button class="btn" data-act="ack" data-id="' + ev.id + '">' + esc(t('ack')) + '</button><button class="btn ghost" data-act="dismiss" data-id="' + ev.id + '">' + esc(t('dismiss')) + '</button>'
        : obs
          ? '<button class="btn primary" data-act="confirm" data-id="' + ev.id + '">' + esc(t('confirm')) + '</button><button class="btn" data-act="ack" data-id="' + ev.id + '">' + esc(t('ack')) + '</button><button class="btn ghost" data-act="reject" data-id="' + ev.id + '">' + esc(t('reject')) + '</button>'
          : '<button class="btn primary" data-act="confirm" data-id="' + ev.id + '">✓ ' + esc(t('confirm')) + '</button><button class="btn" data-act="edit" data-id="' + ev.id + '">' + esc(t('edit')) + '</button><button class="btn danger" data-act="reject" data-id="' + ev.id + '">' + esc(t('reject')) + '</button>';
    return '<div class="what">' + esc(LB.describe(ev, A.lang)) + '</div>' + meta
      + (ev.raw ? '<q dir="auto">“' + esc(ev.raw) + '”</q>' : '') + (mention ? '<div class="note">' + esc(t('mention_note')) + '</div>' : '')
      + '<div class="acts">' + acts + '</div>';
  }
  /* Keyed rendering: existing cards stay in place so a button never moves under the operator's finger. */
  function renderQueue() {
    const items = queueItems();
    const sig = A.version + '|' + A.lang + '|' + items.length;
    if (A.drawn.queue === sig) return; A.drawn.queue = sig;
    $('qCount').textContent = items.length ? '(' + items.length + ')' : '';
    const box = $('queue');
    if (!box.dataset.wired) {
      box.dataset.wired = '1';
      box.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b && box.contains(b)) queueAction(b.dataset.act, b.dataset.id); });
    }
    if (!items.length) { box.innerHTML = '<div class="empty">' + esc(t('queue_empty')) + '</div>'; return; }
    const emp = box.querySelector('.empty'); if (emp) emp.remove();
    const existing = {};
    box.querySelectorAll('.qcard').forEach((el) => { existing[el.dataset.key] = el; });
    const keep = new Set();
    let prev = null;
    items.forEach((ev) => {
      const key = ev.id + '|' + ev.status + '|' + A.lang + '|' + (ev.flags.acknowledged ? 1 : 0);
      let el = existing[key];
      if (!el) { el = document.createElement('article'); el.className = 'qcard' + (ev.status === 'detected' ? ' obs' : ''); el.dataset.key = key; el.innerHTML = queueCardHTML(ev); }
      keep.add(key);
      const want = prev ? prev.nextSibling : box.firstChild;
      if (want !== el) box.insertBefore(el, want);
      prev = el;
    });
    Object.keys(existing).forEach((k) => { if (!keep.has(k)) existing[k].remove(); });
  }
  function queueAction(act, id) {
    const E = A.engine, ev = E.store.get(id);
    try {
      if (act === 'confirm') E.confirm(id);
      else if (act === 'ack') E.acknowledge(id);
      else if (act === 'dismiss') E.reject(id, ev.kind === 'vision_obs' ? 'Observation dismissed by operator' : 'Mention dismissed by operator');
      else if (act === 'reject') return rejectDialog(ev);
      else if (act === 'edit') return editDialog(ev);
      else if (act === 'admin') return medDialog({ drug: ev.data.drug, dose: ev.data.dose, unit: ev.data.unit, fromMention: id });
    } catch (e) { toast(e.message); }
    bump(); renderResusDynamic(true);
  }

  function renderAlerts() {
    const list = A.engine.alerts.slice().sort((a, b) => (a.ack ? 1 : 0) - (b.ack ? 1 : 0) || b.triggeredAt - a.triggeredAt);
    const sig = A.version + '|' + A.lang + '|' + list.map((a) => a.id + (a.ack ? 'a' : '')).join(',');
    if (A.drawn.alerts === sig) return; A.drawn.alerts = sig;
    $('alerts').innerHTML = list.length ? list.slice(0, 12).map((a) => '<article class="alert ' + a.level + (a.ack ? ' acked' : '') + (A.newAlerts.has(a.id) ? ' new' : '') + '">'
      + '<div class="msg">' + esc(L(a.reason)) + '</div>'
      + '<div class="meta"><span>' + esc(t('rule')) + ': ' + esc(L(a.label)) + ' (' + esc(a.ruleId) + ')</span>' + (a.placeholder ? '<span class="tag">' + esc(t('placeholder')) + '</span>' : '')
      + '<span>' + esc(t('triggered')) + ' <span class="num">' + CK.mmss(a.sessionSec) + '</span></span>'
      + (a.sourceEventIds.length ? '<span>' + esc(A.lang === 'ar' ? 'المصدر' : 'Source') + ': ' + a.sourceEventIds.join(', ') + '</span>' : '')
      + (a.basedOnUnconfirmed ? '<span class="tag">' + esc(t('based_unconf')) + '</span>' : '') + '</div>'
      + '<div>' + (a.ack ? '<span class="small muted">✓ ' + esc(t('acked')) + ' · <span class="num">' + CK.clockTime(a.ack.at) + '</span> · ' + esc(a.ack.by) + '</span>' : '<button class="btn sm" data-ack="' + a.id + '">' + esc(t('ack')) + '</button>') + '</div></article>').join('')
      : '<div class="empty">' + esc(t('reminders_empty')) + '</div>';
    A.newAlerts.clear();
    $('alerts').querySelectorAll('[data-ack]').forEach((b) => b.addEventListener('click', () => { A.engine.ack(b.dataset.ack); bump(); renderResusDynamic(true); }));
  }

  function tlRows(filter) {
    const f = { all: () => true, conf: (e) => e.status === 'confirmed' || e.status === 'corrected', unconf: (e) => e.status === 'pending' || e.status === 'detected', rej: (e) => e.status === 'rejected' }[filter];
    return A.engine.store.byTime().filter(f).reverse();
  }
  function renderTimeline() {
    const sig = A.version + '|' + A.lang + '|' + A.tlFilter + '|' + [...A.open].join(',');
    if (A.drawn.tl === sig) return; A.drawn.tl = sig;
    $('tlf').innerHTML = [['all', 'tl_all'], ['conf', 'tl_conf'], ['unconf', 'tl_unconf'], ['rej', 'tl_rej']].map(([k, s]) => '<button data-f="' + k + '" aria-pressed="' + (A.tlFilter === k) + '">' + esc(t(s)) + ' <span class="num">' + tlRows(k).length + '</span></button>').join('');
    $('tlf').querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { A.tlFilter = b.dataset.f; renderTimeline(); }));
    const rows = tlRows(A.tlFilter);
    $('spine').innerHTML = rows.length ? '<ol>' + rows.map((ev) => {
      const open = A.open.has(ev.id);
      return '<li class="ev ' + ev.status + '"><div class="tm num">' + CK.mmss(A.engine.secOf(ev.t)) + '<small>' + CK.clockTime(ev.t) + '</small></div><div class="mk"><i></i></div>'
        + '<div class="bd"><div class="ti">' + esc(LB.describe(ev, A.lang)) + '</div>'
        + '<div class="mt">' + statusBadge(ev.status) + sourceChip(ev) + (ev.confidence != null ? '<span>' + pct(ev.confidence) + '</span>' : '') + (ev.flags && ev.flags.unclear ? '<span class="st unclear">' + esc(t('unclear')) + '</span>' : '') + '<span class="num">' + ev.id + '</span>'
        + (ev.confirmedBy ? '<span>✓ ' + esc(ev.confirmedBy) + '</span>' : '') + '<button class="more" data-open="' + ev.id + '">' + esc(t('history')) + '</button></div>'
        + (ev.raw ? '<q dir="auto">“' + esc(ev.raw) + '”</q>' : '')
        + (open ? '<div class="hist">' + ev.history.map((h) => '<div><span class="num">' + CK.clockTime(h.at) + '</span> · ' + esc(h.action) + ' · ' + esc(h.by) + (h.note ? ' · ' + esc(h.note) : '')
          + (h.before ? ' · <bdi>' + esc(JSON.stringify(h.before.data)) + ' → ' + esc(JSON.stringify(h.after.data)) + (h.before.t !== h.after.t ? ' · t ' + CK.mmss(A.engine.secOf(h.before.t)) + '→' + CK.mmss(A.engine.secOf(h.after.t)) : '') + '</bdi>' : '') + '</div>').join('') + '</div>' : '')
        + '</div></li>';
    }).join('') + '</ol>' : '<div class="empty">' + esc(t('tl_empty')) + '</div>';
    $('spine').querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => { const id = b.dataset.open; if (A.open.has(id)) A.open.delete(id); else A.open.add(id); renderTimeline(); }));
  }

  function renderHeard() {
    const el = $('heardBox'); if (!el) return;
    const h = A.heard;
    const sig = (h ? h.at : 0) + '|' + A.lang;
    if (A.drawn.heard === sig) return; A.drawn.heard = sig;
    const fin = el.querySelector('.final'), res = el.querySelector('.res');
    const sb = $('signalBody');
    if (sb) sb.innerHTML = h && MU.lab ? MU.lab.pathHTML(h.text, { source: h.meta.source, channel: h.meta.channel, alerts: h.res.alerts }) : '<p class="empty">' + esc(t('signal_empty')) + '</p>';
    if (!h) { fin.textContent = ''; res.innerHTML = '<span class="small muted">' + esc(A.lang === 'ar' ? 'تكلّم أو اكتب، ونحن نلتقط الباقي' : 'Speak or type, and we’ll pick it up') + '</span>'; return; }
    fin.textContent = '“' + h.text + '”';
    fin.setAttribute('dir', 'auto');
    const r = h.res;
    res.innerHTML = '<span class="small muted">' + esc(L(LB.SOURCE[h.meta.source])) + ' →</span> ' + (r.added.length
      ? r.added.map((ev) => '<span class="chip">' + esc(LB.describe(ev, A.lang)) + ' · ' + esc(L(LB.STATUS[ev.status])) + '</span>').join('')
      : '<span class="chip neg">' + esc(t('ig_' + (r.ignored || 'no_command'))) + '</span>');
  }

  function renderResusDynamic(force) {
    if (!A.engine || A.engine.state !== 'active' || A.tab !== 'resus') return;
    if (force) { A.drawn.queue = A.drawn.alerts = A.drawn.tl = null; }
    renderClock(); renderGuide(); renderQueue(); renderAlerts(); renderTimeline(); renderHeard();
  }

  /* ================================================================== */
  /* Dialogs                                                             */
  /* ================================================================== */
  function modal(html, onReady) {
    const m = document.createElement('div'); m.className = 'modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true');
    m.innerHTML = '<div class="dialog">' + html + '</div>';
    document.body.appendChild(m);
    const close = () => { m.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    m.addEventListener('click', (e) => { if (e.target === m) close(); });
    onReady(m, close);
    const f = m.querySelector('input,select,textarea,button'); if (f) f.focus();
  }
  const UNITS = ['mg', 'mcg', 'g', 'mEq', 'ml'];
  function parseMMSS(s) { const m = /^(\d{1,3}):([0-5]\d)$/.exec(String(s).trim()); return m ? (+m[1]) * 60 + (+m[2]) : null; }
  function medDialog(pre) {
    const nowSec = A.engine.secOf(A.clock.now());
    modal('<h2>' + esc(t('med_title')) + '</h2>'
      + '<label class="field"><span>' + esc(t('med_drug')) + '</span><select id="mDrug">' + Object.keys(LB.DRUG).map((d) => '<option value="' + d + '"' + (pre.drug === d ? ' selected' : '') + '>' + esc(L(LB.DRUG[d])) + '</option>').join('') + '</select></label>'
      + '<div class="grid2"><label class="field"><span>' + esc(t('med_dose')) + '</span><input id="mDose" type="number" min="0" step="any" value="' + (pre.dose != null ? pre.dose : '') + '"></label>'
      + '<label class="field"><span>' + esc(t('med_unit')) + '</span><select id="mUnit"><option value="">' + esc(t('med_unit_none')) + '</option>' + UNITS.map((u) => '<option' + (pre.unit === u ? ' selected' : '') + '>' + u + '</option>').join('') + '</select></label></div>'
      + '<label class="field"><span>' + esc(t('med_time')) + '</span><input id="mTime" type="text" inputmode="numeric" value="' + CK.mmss(nowSec) + '"></label>'
      + '<div class="note">' + esc(t('med_confirm_note')) + '</div>'
      + '<div class="acts"><button class="btn" data-x>' + esc(t('cancel')) + '</button><button class="btn primary" data-ok>' + esc(t('save')) + '</button></div>', (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = () => {
        const sec = parseMMSS(m.querySelector('#mTime').value);
        if (sec == null) { toast(A.lang === 'ar' ? 'الوقت يُكتب بهذه الصيغة: د:ث، مثل 03:20' : 'Time goes in as mm:ss, like 03:20'); return; }
        const dv = m.querySelector('#mDose').value;
        const data = { drug: m.querySelector('#mDrug').value, dose: dv === '' ? null : +dv, unit: m.querySelector('#mUnit').value || null, unitStated: !!m.querySelector('#mUnit').value };
        const r = A.engine.addManual('drug_admin', data, { channel: 'form', t: A.engine.session.startedAt + sec * 1000, links: pre.fromMention ? { fromMention: pre.fromMention } : {} });
        if (pre.fromMention) A.engine.acknowledge(pre.fromMention);
        r.alerts.forEach((a) => A.newAlerts.add(a.id)); alertSound(r.alerts);
        close(); bump(); renderResusDynamic(true);
      };
    });
  }
  function rejectDialog(ev) {
    modal('<h2>' + esc(t('reject')) + ': ' + esc(LB.describe(ev, A.lang)) + '</h2><label class="field"><span>' + esc(t('reject_reason')) + '</span><input id="rReason" type="text" dir="auto"></label>'
      + '<div class="acts"><button class="btn" data-x>' + esc(t('cancel')) + '</button><button class="btn danger solid" data-ok>' + esc(t('reject')) + '</button></div>', (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = () => { A.engine.reject(ev.id, m.querySelector('#rReason').value.trim() || null); close(); bump(); renderResusDynamic(true); renderReviewIfOpen(); };
    });
  }
  function editDialog(ev) {
    const d = ev.data, isDrug = /^drug_/.test(ev.kind);
    let fields = '';
    if (isDrug) fields = '<div class="grid2"><label class="field"><span>' + esc(t('med_dose')) + '</span><input id="eDose" type="number" min="0" step="any" value="' + (d.dose != null ? d.dose : '') + '"></label>'
      + '<label class="field"><span>' + esc(t('med_unit')) + '</span><select id="eUnit"><option value="">' + esc(t('med_unit_none')) + '</option>' + UNITS.map((u) => '<option' + (d.unit === u ? ' selected' : '') + '>' + u + '</option>').join('') + '</select></label></div>';
    if (ev.kind === 'rhythm') fields = '<label class="field"><span>' + esc(A.lang === 'ar' ? 'الإيقاع' : 'Rhythm') + '</span><select id="eRh">' + Object.keys(LB.RHYTHM).map((r) => '<option value="' + r + '"' + (d.rhythm === r ? ' selected' : '') + '>' + esc(L(LB.RHYTHM[r])) + '</option>').join('') + '</select></label>';
    if (ev.kind === 'shock' || ev.kind === 'charging') fields = '<label class="field"><span>J</span><input id="eJ" type="number" min="0" value="' + (d.energy != null ? d.energy : '') + '"></label>';
    modal('<h2>' + esc(t('edit_title')) + '</h2><p class="small muted">' + esc(LB.describe(ev, A.lang)) + '</p>' + fields
      + '<label class="field"><span>' + esc(t('med_time')) + '</span><input id="eTime" type="text" value="' + CK.mmss(A.engine.secOf(ev.t)) + '"></label>'
      + '<label class="field"><span>' + esc(t('edit_note')) + '</span><input id="eNote" type="text" dir="auto"></label>'
      + '<div class="acts"><button class="btn" data-x>' + esc(t('cancel')) + '</button><button class="btn primary" data-ok>' + esc(t('save')) + '</button></div>', (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = () => {
        const patch = {}, data = {};
        const sec = parseMMSS(m.querySelector('#eTime').value);
        if (sec == null) { toast(A.lang === 'ar' ? 'الوقت يُكتب بهذه الصيغة: د:ث، مثل 03:20' : 'Time goes in as mm:ss, like 03:20'); return; }
        const nt = A.engine.session.startedAt + sec * 1000; if (Math.abs(nt - ev.t) >= 1000) patch.t = nt;
        if (isDrug) { const dv = m.querySelector('#eDose').value; data.dose = dv === '' ? null : +dv; data.unit = m.querySelector('#eUnit').value || null; data.unitStated = !!data.unit; }
        if (ev.kind === 'rhythm') data.rhythm = m.querySelector('#eRh').value;
        if (ev.kind === 'shock' || ev.kind === 'charging') { const j = m.querySelector('#eJ').value; data.energy = j === '' ? null : +j; data.energyUnitStated = j !== ''; }
        if (Object.keys(data).length) patch.data = data;
        try { A.engine.correct(ev.id, patch, m.querySelector('#eNote').value.trim() || null); } catch (e) { toast(e.message); }
        close(); bump(); renderResusDynamic(true); renderReviewIfOpen();
      };
    });
  }
  MU.ui = { medDialog, editDialog, rejectDialog, toast, esc, t, L, statusBadge, sourceChip, pill, ICON, bump, renderHealth, A, modal, renderChecks };

  /* ================================================================== */
  /* RESUS – review & approve                                            */
  /* ================================================================== */
  function renderReview() {
    const E = A.engine, v = $('resusBody');
    const unres = E.store.list((e) => e.status === 'pending' || (e.status === 'detected' && !e.flags.acknowledged && e.kind !== 'session_end' && e.kind !== 'session_start'));
    const approved = E.state === 'approved';
    v.innerHTML = '<div class="review"><div class="col no-print">'
      + '<section class="panel"><header><h2>' + esc(t('review')) + '</h2>' + (approved ? '<span class="st confirmed"><span class="g">✓</span>' + esc(t('approved')) + '</span>' : '') + '</header><div class="body stack"><p class="small muted">' + esc(t('review_sub')) + '</p>'
      + '<h3>' + esc(t('unresolved')) + ' (' + unres.length + ')</h3>'
      + (unres.length ? unres.map((ev) => '<div class="qcard' + (ev.status === 'detected' ? ' obs' : '') + '"><div class="what" style="font-size:14.5px">' + esc(LB.describe(ev, A.lang)) + '</div><div class="meta"><span class="num">' + CK.mmss(E.secOf(ev.t)) + '</span>' + statusBadge(ev.status) + sourceChip(ev) + '</div>'
        + (approved ? '' : '<div class="acts">' + (ev.kind === 'drug_mention' || ev.kind === 'vision_obs' ? '<button class="btn sm" data-r="ack" data-id="' + ev.id + '">' + esc(t('ack')) + '</button>' : '<button class="btn primary sm" data-r="confirm" data-id="' + ev.id + '">' + esc(t('confirm')) + '</button><button class="btn sm" data-r="edit" data-id="' + ev.id + '">' + esc(t('edit')) + '</button>') + '<button class="btn danger sm" data-r="reject" data-id="' + ev.id + '">' + esc(t('reject')) + '</button></div>') + '</div>').join('')
        : '<div class="empty">' + esc(t('unresolved_none')) + '</div>')
      + (approved ? '' : '<label class="check"><input type="checkbox" id="apChk"' + (A.approveChecked ? ' checked' : '') + '><span>' + esc(t('approve_check')) + '</span></label><button class="btn primary big" id="bApprove"' + (A.approveChecked ? '' : ' disabled') + '>' + esc(t('approve')) + '</button>')
      + '<div class="row"><button class="btn dark" id="bPrint"' + (approved ? '' : ' disabled') + '>' + esc(t('print')) + '</button><button class="btn" id="bJson"' + (approved ? '' : ' disabled') + '>' + esc(t('dl_json')) + '</button><button class="btn" id="bTxt"' + (approved ? '' : ' disabled') + '>' + esc(t('dl_txt')) + '</button></div>'
      + (approved ? '' : '<p class="tiny muted">' + esc(t('export_locked')) + '</p>')
      + '<button class="btn ghost" id="bNew">' + esc(t('new_session')) + '</button>'
      + '</div></section></div><div class="sheet-wrap" id="sheetWrap"></div></div>';
    v.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => {
      const ev = E.store.get(b.dataset.id);
      try {
        if (b.dataset.r === 'confirm') E.confirm(ev.id); else if (b.dataset.r === 'ack') E.acknowledge(ev.id);
        else if (b.dataset.r === 'reject') return rejectDialog(ev); else if (b.dataset.r === 'edit') return editDialog(ev);
      } catch (e) { toast(e.message); }
      bump(); renderReview();
    }));
    if ($('apChk')) $('apChk').addEventListener('change', (e) => { A.approveChecked = e.target.checked; $('bApprove').disabled = !e.target.checked; });
    if ($('bApprove')) $('bApprove').addEventListener('click', () => { E.approve(A.lang === 'ar' ? 'روجع من المشغّل' : 'Reviewed by operator'); bump(); renderReview(); });
    $('bNew').addEventListener('click', () => { newEngine(); renderResus(); renderHealth(); });
    const R = MU.codesheet;
    if (R) {
      $('sheetWrap').innerHTML = R.renderHTML(E, A.lang);
      $('bPrint').addEventListener('click', () => window.print());
      $('bJson').addEventListener('click', () => R.download(E, 'json'));
      $('bTxt').addEventListener('click', () => R.download(E, 'txt', A.lang));
    } else $('sheetWrap').innerHTML = '<div class="panel"><div class="body"><p class="muted">Code Sheet module not loaded.</p></div></div>';
  }
  function renderReviewIfOpen() { if (A.engine && (A.engine.state === 'ended' || A.engine.state === 'approved')) renderReview(); }

  /* ================================================================== */
  /* Router                                                              */
  /* ================================================================== */
  function renderResus() {
    if (!A.engine) newEngine();
    const s = A.engine.state;
    if (s === 'setup') renderSetup(); else if (s === 'active') renderActive(); else renderReview();
  }
  function showTab(k) {
    A.tab = k;
    document.querySelectorAll('.view').forEach((el) => { el.hidden = el.id !== 'view-' + k; });
    renderTop();
    if (k === 'resus') renderResus();
    if (k === 'or' && MU.orView) MU.orView.render();
    if (k === 'tests' && MU.testsView) MU.testsView.render();
    if (k === 'about' && MU.aboutView) MU.aboutView.render();
    try { history.replaceState(null, '', '#' + k); } catch (e) { /* ignore */ }
  }
  function setLang(l) {
    A.lang = l; document.documentElement.lang = l; document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
    document.title = t('brand') + ' – ' + t('descriptor');
    A.drawn = {}; renderTop(); renderHealth(); showTab(A.tab);
  }
  MU.showTab = showTab; MU.setLang = setLang;

  /* ---------------- main loop ---------------- */
  function loop() {
    if (A.engine && A.engine.state === 'active') {
      if (A.player) A.player.step();
      const raised = A.engine.tick();
      if (raised.length) { raised.forEach((a) => A.newAlerts.add(a.id)); alertSound(raised); bump(); }
      renderResusDynamic(false);
    }
    renderHealth();
  }

  /* ---------------- boot ---------------- */
  function boot() {
    newEngine();
    const h = (location.hash || '').replace('#', '');
    if (MU.inputs && MU.inputs.init) MU.inputs.init();
    setLang('en');
    if (['resus', 'or', 'tests', 'about'].includes(h)) showTab(h);
    setInterval(loop, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
