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
    sessionType: 'operation', ptIdx: 0, procIdx: 0, opening: null, session: null, or: null, demoOffset: 0,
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
  const sourceChip = (ev) => '<span class="src ' + ev.source + '">' + (ICON[ev.source] || '') + esc(L(LB.SOURCE[ev.source])) + (ev.channel && LB.CHANNEL[ev.channel] ? ' · ' + esc(L(LB.CHANNEL[ev.channel])) : '') + '</span>';
  const pct = (c) => (c == null ? '' : Math.round(c * 100) + '%');
  const MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="1" y="1" width="30" height="30" rx="8" fill="#16304A"/><path d="M16 6v20" stroke="#5FC1B9" stroke-width="2"/><circle cx="16" cy="10" r="3" fill="#5FC1B9"/><circle cx="16" cy="17" r="3" fill="#5FC1B9"/><circle cx="16" cy="24" r="2.6" fill="#16304A" stroke="#E9EEF3" stroke-width="1.6"/></svg>';

  function toast(msg) {
    let el = $('toast'); if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg; el.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { el.hidden = true; }, 3200);
  }

  /* ---------------- engine lifecycle ---------------- */
  function newEngine() {
    if (A.player) A.player.stop();
    A.player = null;
    A.clock = CK.createClock({ mode: A.mode, speed: A.mode === 'simulation' ? A.speed : 1 });
    if (A.sessionType === 'operation' && MU.session && MU.sessionSim) {
      const SIM = MU.sessionSim, proc = SIM.PROCEDURES[A.procIdx] || SIM.PROCEDURES[0];
      A.session = MU.session.createSession({ clock: A.clock, patient: SIM.PATIENTS[A.ptIdx] || SIM.PATIENTS[0], procedure: proc, operator: A.operator });
      A.engine = A.session.E; A.or = A.session.OR;
      if (!A.opening || A.opening.__proc !== proc.id) A.opening = Object.assign({ __proc: proc.id }, proc.counts);
    } else {
      A.session = null; A.or = null;
      A.engine = MU.resus.createResus({ clock: A.clock, scenario: Object.assign({}, MU.scenario, { patientLabel: A.patientLabel }), operator: A.operator, patient: A.usePatient ? (MU.patient || null) : null });
    }
    A.engine.store.on(bump);
    A.heard = null; A.open.clear(); A.approveChecked = false; A.newAlerts.clear();
    if (MU.visionUI) MU.visionUI.reset();
    bump();
  }
  MU.newEngine = () => newEngine();
  /* ---------------- emergency mode inside an operation ---------------- */
  function startEmergency(trigger, triggerText) {
    if (!A.session || A.session.emergency) return;
    A.session.startEmergency({ trigger: trigger || 'manual', triggerText: triggerText || null });
    bump(); renderActive();
    // no spoken announcement here: the team is talking, and speech output would mute the microphone for a moment
  }
  function endEmergencyDialog() {
    modal('<h2>' + esc(T2('Return to the operation?', 'العودة إلى العملية؟')) + '</h2><p class="small muted">' + esc(T2('Emergency mode ends. Everything recorded stays in the same session timeline and report.', 'ينتهي وضع الطوارئ. كل ما سُجّل يبقى في نفس الخط الزمني وتقرير الجلسة.')) + '</p>'
      + '<label class="field"><span>' + esc(T2('Note (optional, the team’s words)', 'ملاحظة (اختيارية، بكلمات الفريق)')) + '</span><input type="text" id="emgNote" dir="auto"></label>'
      + '<div class="acts"><button class="btn" data-x>' + esc(t('cancel')) + '</button><button class="btn primary" data-ok>' + esc(T2('Return to operation', 'عودة إلى العملية')) + '</button></div>', (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = () => { A.session.endEmergency(m.querySelector('#emgNote').value.trim() || null); close(); bump(); renderActive(); };
    });
  }
  MU.startEmergency = startEmergency;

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
        if (!q.length) { on = false; toast(A.lang === 'ar' ? 'انتهى السيناريو. الخطوة التالية: مراجعة ما تبقّى ثم إنهاء الجلسة.' : 'That’s the end of the script. Review what’s left, confirm it, then end the session when you’re ready.'); bump(); }
      },
    };
  }

  /* ---------------- intake ---------------- */
  function handleTranscript(text, meta) {
    text = String(text || '').trim(); if (!text || !A.engine) return;
    // while Musa'if is speaking a reminder, the microphone would hear it: ignore voice input until it has finished
    if (meta && meta.source === 'voice' && V() && (V().speaking || Date.now() < V().quietUntil)) return;
    const r = A.session ? A.session.ingest(text, meta) : A.engine.ingest(text, meta);
    if (r.suggestEmergency) {
      const hit = A.engine.store.get(r.suggestEmergency.eventId);
      // An explicit spoken declaration ("code blue") is the team's own declaration: switch the screen to emergency
      // mode at once (recorded, with an undo). Anything less explicit stays a suggestion.
      if (hit && hit.kind === 'code_called') { A.autoEmg = { at: Date.now(), text }; setTimeout(() => startEmergency('voice', r.suggestEmergency.text), 0); }
      else if (MU.visionUI) MU.visionUI.offerEmergency(r.suggestEmergency);
    }
    A.heard = { text, meta, res: r, at: Date.now() };
    A.feed = A.feed || [];
    A.feed.push({ n: A.feed.length, text, meta, res: r, at: Date.now(), sec: A.engine.secOf(A.clock.now()), fixed: null });
    r.alerts.forEach((a) => A.newAlerts.add(a.id));
    alertSound(r.alerts);
    bump(); renderResusDynamic(true);
    return r;
  }
  MU.handleTranscript = handleTranscript;

  /* ---------------- spoken reminders: see ui/voice.js ---------------- */
  const V = () => MU.voice;
  function speakOn() { return V() ? V().settings.on : false; }
  function speakSet(v) { if (V()) V().set('on', !!v); }
  const canSpeak = () => !!(V() && V().supported());
  function speakAlerts(list) { if (V()) V().speakAlerts(list); }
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
      + '<nav class="tabs" role="tablist">' + ['resus', 'or', 'reports'].map((k) => '<button role="tab" data-tab="' + k + '" aria-selected="' + (A.tab === k) + '">' + esc(t('tab_' + k)) + '</button>').join('') + '<span class="tab-sep" aria-hidden="true"></span>' + ['about'].map((k) => '<button role="tab" class="tab-minor" data-tab="' + k + '" aria-selected="' + (A.tab === k) + '">' + esc(t('tab_' + k)) + '</button>').join('') + '</nav>'
      + '<div class="top-tools">' + '<span class="demo-flag">' + esc(t('demo_banner')) + '</span><span class="seg" role="group" aria-label="Language"><button data-lang="en" aria-pressed="' + (A.lang === 'en') + '">EN</button><button data-lang="ar" aria-pressed="' + (A.lang === 'ar') + '">ع</button></span></div></div>';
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
    const showBar = sim && !orClk && A.engine && A.engine.state === 'active';
    $('health').hidden = !showBar; document.body.classList.toggle('no-health', !showBar);
    if (!showBar) return;
    $('health').innerHTML = '<div class="health-in">'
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
  const T2 = (en, ar) => (A.lang === 'ar' ? ar : en);
  function stepperHTML(n) {
    const steps = A.sessionType === 'operation' ? [T2('Prepare', 'التحضير'), T2('Operation', 'العملية'), T2('Close', 'الإغلاق'), T2('Report', 'التقرير')]
      : [T2('Prepare', 'التحضير'), T2('Live session', 'الجلسة المباشرة'), T2('Review & sign off', 'المراجعة والاعتماد')];
    return '<ol class="stepper" aria-label="' + esc(T2('Workflow', 'سير العمل')) + '">' + steps.map((x, i) => '<li class="' + (i + 1 < n ? 'done' : i + 1 === n ? 'cur' : '') + '"' + (i + 1 === n ? ' aria-current="step"' : '') + '><span class="n">' + (i + 1 < n ? '✓' : i + 1) + '</span>' + esc(x) + '</li>').join('') + '</ol>';
  }
  function opPrepHTML() {
    const SIM = MU.sessionSim, proc = SIM.PROCEDURES[A.procIdx];
    const items = ['sponge', 'needle', 'blade', 'instrument'];
    return '<div class="prep-block"><h3>① ' + esc(T2('Patient', 'المريض')) + ' <span class="vtag vt-sim">' + esc(T2('Synthetic', 'مصطنع')) + '</span></h3><div class="pt-pick">'
      + SIM.PATIENTS.map((p, i) => '<button data-pt="' + i + '" aria-pressed="' + (i === A.ptIdx) + '"><b>' + esc(p.id) + '</b><span>' + esc((p.allergies.length ? T2('Allergy: ', 'حساسية: ') + p.allergies.map((a) => L(a.text)).join(', ') : T2('No allergies recorded', 'لا حساسية مسجّلة'))) + '</span></button>').join('') + '</div></div>'
      + '<div class="prep-block"><h3>② ' + esc(T2('Procedure', 'الإجراء')) + ' <span class="vtag vt-sim">' + esc(T2('Synthetic', 'مصطنع')) + '</span></h3>'
      + '<select id="fProc">' + SIM.PROCEDURES.map((x, i) => '<option value="' + i + '"' + (i === A.procIdx ? ' selected' : '') + '>' + esc(L(x.name)) + '</option>').join('') + '</select>'
      + '<div class="small"><span class="phase-mini">' + ['signin', 'timeout', 'signout'].map((k) => esc(L(LB.OR_STEP[k]))).join(' → ') + '</span></div>'
      + '<p class="tiny muted">' + esc(L(proc.structure)) + ' ' + esc(L(proc.protocol)) + '</p></div>'
      + '<div class="prep-block"><h3>③ ' + esc(T2('Opening count', 'عدّ البداية')) + '</h3><div class="open-grid">'
      + items.map((k) => '<label class="field"><span>' + esc(L(LB.OR_ITEM[k])) + '</span><input type="number" min="0" inputmode="numeric" data-open="' + k + '" value="' + (A.opening && A.opening[k] != null ? A.opening[k] : '') + '"></label>').join('') + '</div>'
      + '<p class="tiny muted">' + esc(L(proc.trayNote)) + ' ' + esc(T2('Entered once here. When the session starts it becomes the opening count in the Counts section, recorded as your confirmed entries.', 'يُدخَل هنا مرة واحدة، وعند بدء الجلسة يصبح عدّ البداية في قسم العدّ ويُسجَّل كإدخالات مؤكدة.')) + '</p></div>';
  }
  function renderSetup() {
    const v = $('resusBody');
    const ack = A.engine && A.engine.session.privacyAck;
    const sttOk = !!(MU.mic && MU.mic.webSpeechAvailable);
    if (A.autoListen == null) A.autoListen = sttOk;
    v.innerHTML = stepperHTML(1) + '<div class="prep">'
      + '<section class="panel prep-main"><div class="body stack">'
      + '<div><h1>' + esc(T2('Prepare the operation', 'تجهيز العملية')) + '</h1><p class="lead">' + esc(T2('Choose the patient and procedure, confirm the opening count, then start. During the operation the team just talks.', 'اختيار المريض والإجراء، وتأكيد عدّ البداية، ثم البدء. أثناء العملية يتكلم الفريق فقط.')) + '</p></div>'
      + '<div class="seg-big" role="radiogroup" aria-label="' + esc(T2('Session type', 'نوع الجلسة')) + '">'
      + '<button role="radio" data-stype="operation" aria-checked="' + (A.sessionType === 'operation') + '"><b>' + esc(T2('Operation', 'عملية جراحية')) + '</b><span>' + esc(T2('Patient + procedure, live record, emergency mode when needed, counts', 'مريض + إجراء، سجل مباشر، وضع طوارئ عند الحاجة، عدّ الأدوات')) + '</span></button>'
      + '<button role="radio" data-stype="resus" aria-checked="' + (A.sessionType === 'resus') + '"><b>' + esc(T2('Emergency only', 'طوارئ فقط')) + '</b><span>' + esc(T2('A code blue outside the operating room', 'كود أزرق خارج غرفة العمليات')) + '</span></button></div>'
      + (A.sessionType === 'operation' ? opPrepHTML() : '')
      + '<div class="prep-block"><h3>🎙 ' + esc(T2('Listening', 'الاستماع')) + '</h3>'
      + (sttOk ? '<label class="check"><input type="checkbox" id="fAutoListen"' + (A.autoListen ? ' checked' : '') + '><span>' + esc(T2('Start listening as soon as the session starts', 'بدء الاستماع تلقائياً مع بدء الجلسة')) + '</span></label>'
        + '<div class="row" style="align-items:center;gap:10px"><button class="btn sm" id="bDiagP" type="button">' + esc(T2('Check microphone', 'فحص الميكروفون')) + '</button><span class="tiny muted">' + esc(T2('Asks for permission once, then closes the test.', 'يطلب الإذن مرة واحدة ثم يُغلق الفحص.')) + '</span></div><div id="diagBoxP"></div>'
        + '<details class="fold-sm"><summary>' + esc(T2('Speech language and privacy', 'لغة الكلام والخصوصية')) + '</summary><p class="small muted">' + esc(T2('Speech language follows the interface: English (en-US). Switch to ع for Arabic (ar-SA). ', 'لغة الكلام تتبع لغة الواجهة: العربية (ar-SA). للإنجليزية: زر EN. ') + t('stt_consent_body')) + '</p></details>'
        : '<p class="small warn">' + esc(T2('This browser has no speech recognition. Use Chrome or Edge on a laptop (or Safari on iPad with Siri enabled), or type statements during the session.', 'هذا المتصفح لا يدعم التعرف على الكلام. يعمل الاستماع في Chrome أو Edge على اللابتوب (أو Safari على الآيباد مع تفعيل Siri)، والإدخال الكتابي متاح أثناء الجلسة.')) + '</p>')
      + '</div>'
      + '<div class="prep-block"><h3>🔊 ' + esc(T2('Spoken reminders', 'التذكيرات الصوتية')) + '</h3><div id="voicePanel"></div></div>'
      + '<div class="notice"><h3>' + esc(t('privacy_title')) + '</h3><p>' + esc(t('privacy_body')) + '</p><label class="check"><input type="checkbox" id="fAck"' + (ack ? ' checked' : '') + '> <span>' + esc(t('privacy_ack')) + '</span></label></div>'
      + '<div class="row start-row"><button class="btn primary big" id="bStart"' + (ack ? '' : ' disabled') + '>' + esc(T2('Start session', 'بدء الجلسة')) + '</button>'
      + '<button class="btn big" id="bStartDemo"' + (ack ? '' : ' disabled') + '>▶ ' + esc(T2('Run the scripted demo', 'تشغيل العرض التجريبي')) + '</button>'
      + '<span class="small muted" id="ackHint"' + (ack ? ' hidden' : '') + '>' + esc(t('need_ack')) + '</span></div>'
      + '<details class="fold-sm"><summary>' + esc(T2('Session details (clock mode, names)', 'تفاصيل الجلسة (وضع الساعة، الأسماء)')) + '</summary><div class="stack" style="margin-top:10px">'
      + '<div class="modes"><button class="mode" data-mode="live" aria-pressed="' + (A.mode === 'live') + '"><b>' + esc(t('f_mode_live')) + '</b><span>' + esc(t('f_mode_live_d')) + '</span></button>'
      + '<button class="mode" data-mode="simulation" aria-pressed="' + (A.mode === 'simulation') + '"><b>' + esc(t('f_mode_sim')) + '</b><span>' + esc(t('f_mode_sim_d')) + '</span></button></div>'
      + '<div class="grid2"><label class="field"><span>' + esc(t('f_scenario')) + '</span><input type="text" value="' + esc(MU.scenario.id + ' – ' + L(MU.scenario.title)) + '" readonly></label>'
      + '<label class="field"><span>' + esc(t('f_patient')) + '</span><input id="fPatient" type="text" value="' + esc(A.patientLabel) + '"></label></div>'
      + '<label class="field"><span>' + esc(t('f_operator')) + '</span><input id="fOperator" type="text" value="' + esc(A.operator) + '"></label>'
      + '<p class="small muted">' + esc(t('how_body')) + '</p></div></details>'
      + '</div></section>'
      + '<aside class="stack">' + patientCardHTML(true) 
      + '<details class="panel fold"><summary><h2>' + esc(t('checks')) + '</h2></summary><div class="body" id="setupChecks"></div></details>'
      + '</aside></div>';
    v.querySelectorAll('[data-stype]').forEach((b) => b.addEventListener('click', () => { A.sessionType = b.dataset.stype; newEngine(); if (ack) A.engine.acknowledgePrivacy(); renderSetup(); }));
    v.querySelectorAll('[data-pt]').forEach((b) => b.addEventListener('click', () => { A.ptIdx = +b.dataset.pt; newEngine(); if (ack) A.engine.acknowledgePrivacy(); renderSetup(); }));
    if ($('fProc')) $('fProc').addEventListener('change', (e) => { A.procIdx = +e.target.value; A.opening = null; newEngine(); if (ack) A.engine.acknowledgePrivacy(); renderSetup(); });
    v.querySelectorAll('[data-open]').forEach((inp) => inp.addEventListener('change', () => { const n = inp.value === '' ? null : Math.max(0, Math.round(+inp.value)); A.opening[inp.dataset.open] = n; }));
    v.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { A.mode = b.dataset.mode; newEngine(); if (ack) A.engine.acknowledgePrivacy(); renderSetup(); renderHealth(); }));
    $('fPatient').addEventListener('change', (e) => { A.patientLabel = e.target.value.trim() || MU.scenario.patientLabel; });
    $('fOperator').addEventListener('change', (e) => { A.operator = e.target.value.trim() || 'Operator'; A.engine.store.setOperator(A.operator); });
    $('fAck').addEventListener('change', (e) => {
      if (e.target.checked) A.engine.acknowledgePrivacy(); else { newEngine(); }
      renderSetup();
    });
    if ($('fAutoListen')) $('fAutoListen').addEventListener('change', (e) => { A.autoListen = e.target.checked; });
    if ($('bDiagP')) $('bDiagP').addEventListener('click', () => MU.inputs.diagnose($('diagBoxP')));
    if ($('fUsePt')) $('fUsePt').addEventListener('change', (e) => { A.usePatient = e.target.checked; newEngine(); if (ack) A.engine.acknowledgePrivacy(); renderSetup(); });
    $('bStart').addEventListener('click', () => startSession(false));
    $('bStartDemo').addEventListener('click', () => {
      if (A.mode !== 'simulation') { A.mode = 'simulation'; newEngine(); A.engine.acknowledgePrivacy(); }
      startSession(true);
    });
    renderChecks();
    if (MU.voice) MU.voice.mountPanel($('voicePanel'));
    if (MU.visionUI) MU.visionUI.mountPlan();
  }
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
    if (A.session) { const op = {}; Object.keys(A.opening || {}).forEach((k) => { if (k !== '__proc') op[k] = A.opening[k]; }); A.session.start(op); } else A.engine.start();
    A.drawn = {}; A.demoOffset = 0;
    if (withDemo && A.mode === 'simulation') {
      let lines = MU.scenario.script[A.lang];
      if (A.session) {   // operation demo: the operation starts, then the scripted arrest happens inside it
        A.demoOffset = 40;
        const pre = A.lang === 'ar' ? [[2, 'تم الساين ان'], [10, 'تم التايم اوت'], [24, 'أضفنا اثنين شاش']] : [[2, 'Sign in complete'], [10, 'Time out complete'], [24, 'Two more sponges added']];
        const post = A.lang === 'ar' ? [[330, 'عدّ الإغلاق ١١ شاش']] : [[330, 'Closing count eleven sponges']];
        lines = pre.concat(lines.map(([sec, txt]) => [sec + A.demoOffset, txt])).concat(post);
      }
      A.player = createPlayer(lines, (line) => handleTranscript(line, { source: 'simulation', channel: 'script' }));
      A.player.start();
    }
    A.feed = [];
    bump(); renderResus();
    // voice-first: the Start click is the user gesture the browser needs to open the microphone
    if (!withDemo && A.autoListen && MU.inputs && MU.inputs.listen) { A.sttConsent = true; MU.inputs.listen(); }
  }

  /* ================================================================== */
  /* RESUS – active                                                      */
  /* ================================================================== */
  /* ---------------- three pillars + patient context + GUIDE & REMIND ---------------- */
  function pillarHTML(k) {
    return '<div class="pillar pillar-' + k + '"><b>' + esc(t('pillar_' + k)) + '</b><span>' + esc(t('pillar_' + k + '_d')) + '</span></div>';
  }
  function patientCardHTML(setup) {
    const opn = A.sessionType === 'operation' && MU.sessionSim;
    const P = opn ? (A.engine && A.engine.patient) || MU.sessionSim.PATIENTS[A.ptIdx] : MU.patient;
    const on = opn ? true : setup ? A.usePatient : !!(A.engine && A.engine.patient);
    const head = '<header><h2>' + esc(t('pt_title')) + '</h2><span class="pill onlight ' + (on ? 'ready' : 'off') + '">' + esc(on ? t('pt_sim') : t('pt_none')) + '</span></header>';
    const toggle = setup && P && !opn ? '<label class="check" style="margin-top:10px"><input type="checkbox" id="fUsePt"' + (A.usePatient ? ' checked' : '') + '> <span>' + esc(t('pt_use')) + '</span></label>' : '';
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
    const VU = MU.visionUI;
    v.innerHTML = stepperHTML(2) + '<div class="live">' + sessHeadHTML()
      + '<div class="live-strip" role="status">'
      + '<div class="ls-listen" id="lsListen"></div>'
      + '<div class="ls-time"><span>' + esc(T2('Session time', 'وقت الجلسة')) + '</span><b class="num" id="lsTime">00:00</b></div>'
      + (A.session ? '<div class="ls-phase" id="lsPhase"></div>' : '')
      + (VU ? VU.ringStripHTML() : '')
      + '<div class="ls-need" id="lsNeed"></div>'
      + (A.session ? (A.session.emergency ? '<button class="btn" id="bEmgEnd">↩ ' + esc(T2('Return to operation', 'عودة إلى العملية')) + '</button>' : '<button class="btn emg-btn" id="bEmg">⚠ ' + esc(T2('Emergency', 'طوارئ')) + '</button>') : '')
      + '<button class="btn sm" id="bEnd">' + esc(A.session ? T2('Close the operation', 'إغلاق العملية') : T2('End session & review', 'إنهاء الجلسة والمراجعة')) + '</button></div>'
      + (A.session && A.session.emergency ? '<div class="emg-band" role="alert"><b>' + esc(T2('EMERGENCY MODE', 'وضع الطوارئ')) + '</b><span id="emgTime"></span><span class="small">'
        + esc(A.autoEmg && Date.now() - A.autoEmg.at < 30000 ? T2('Started from speech: “' + A.autoEmg.text + '”', 'بدأ من الكلام: «' + A.autoEmg.text + '»') : T2('Same session and timeline. The team decides every step.', 'نفس الجلسة والخط الزمني. الفريق يقرر كل خطوة.')) + '</span>'
        + (A.autoEmg && Date.now() - A.autoEmg.at < 30000 ? '<button class="btn sm" id="emgUndo">' + esc(T2('Not an emergency – undo', 'ليست طوارئ – تراجع')) + '</button>' : '') + '</div>' : '')
      + (VU ? VU.activeTopHTML() : '')
      + '<div class="live-grid">'
      + '<div class="col col-heard">'
      + '<section class="panel heard-panel"><header><h2>' + esc(T2('Captured events', 'الأحداث الملتقطة')) + '</h2><span class="tiny muted" id="feedIgn"></span></header>'
      + '<div class="body"><div class="heard" id="heardBox" aria-live="polite"><div class="partial" id="partial" hidden></div><div class="feed" id="feed"></div></div>'
      + '<details class="fold-sm"><summary>' + esc(T2('Type an entry', 'إدخال كتابي')) + '</summary><div class="row type-row"><input type="text" id="cmdIn" class="grow" autocomplete="off" dir="auto" placeholder="' + esc(T2('e.g. “IV access established”', 'مثال: «تم تأمين الوريد»')) + '"><button class="btn" id="cmdSend">' + esc(t('send')) + '</button></div>'
      + '<div class="quick">' + [['cpr', 'q_cpr'], ['rhythm_check', 'q_check'], ['shock', 'q_shock'], ['access', 'q_access'], ['airway', 'q_airway'], ['rosc', 'q_rosc']].map(([k, s2]) => '<button class="btn sm" data-quick="' + k + '">' + esc(t(s2)) + '</button>').join('')
      + '<button class="btn sm" data-med="1" style="grid-column:1/-1">' + esc(t('q_med')) + '</button></div></details>'
      + (VU ? '<div class="ex-row">' + VU.exButtonHTML() + '</div>' : '')
      + '</div></section>'
      + '<details class="panel fold"><summary><h2>' + esc(T2('Microphone & speech language', 'الميكروفون ولغة الكلام')) + '</h2><span id="micPill"></span></summary><div class="body" id="micBody"></div></details>'
      + '<div hidden><div id="signalBody"></div><span id="camPill"></span><div id="camBody"></div></div>'
      + '</div>'
      + '<div class="col col-act">'
      + (emgView() && A.session ? (''
        + (emgView() ? '<section class="panel" id="clockArea"></section>' : '<section class="panel" id="countsPanel"></section><section class="panel" id="clockArea" hidden></section>')
        + '<details class="panel fold guide"' + (emgView() && A.session ? ' open' : '') + '><summary><h2>' + esc(t('guide_title')) + '</h2><span class="tiny muted" id="guideTpl"></span></summary><div class="body" id="guideBody"></div>'
        + '<div class="body ref-row" id="refSrc"><span class="ref-k">' + esc(t('ref_k')) + '</span><span class="ref-src now">' + esc(t('ref_now')) + '</span><span class="ref-src next">' + esc(t('ref_next')) + '</span><span class="tiny muted">' + esc(t('ref_note')) + '</span></div></details>'
        ) : '')
      + '<section class="panel need-panel"><header><h2>' + esc(t('queue')) + ' <span class="small muted" id="qCount"></span></h2></header><div class="body"><div class="queue" id="queue"></div></div></section>'
      + '<section class="panel"><header><h2>' + esc(t('reminders')) + '</h2>' + (canSpeak() ? '<button class="btn sm" id="bSpeak" aria-pressed="' + speakOn() + '">' + (speakOn() ? '🔊 ' + esc(t('speak_on')) : '🔇 ' + esc(t('speak_off'))) + '</button>' : '') + '</header><div class="body" id="alerts"></div>' + '</section>'
      + (emgView() && A.session ? '' : (''
        + (emgView() ? '<section class="panel" id="clockArea"></section>' : '<section class="panel" id="countsPanel"></section><section class="panel" id="clockArea" hidden></section>')
        + '<details class="panel fold guide"' + (emgView() && A.session ? ' open' : '') + '><summary><h2>' + esc(t('guide_title')) + '</h2><span class="tiny muted" id="guideTpl"></span></summary><div class="body" id="guideBody"></div>'
        + '<div class="body ref-row" id="refSrc"><span class="ref-k">' + esc(t('ref_k')) + '</span><span class="ref-src now">' + esc(t('ref_now')) + '</span><span class="ref-src next">' + esc(t('ref_next')) + '</span><span class="tiny muted">' + esc(t('ref_note')) + '</span></div></details>'
        ))
      + (VU ? VU.monitorHTML() : '')
      + '</div>'
      + '<div class="col col-tl"><section class="panel"><header><h2>' + esc(t('timeline')) + '</h2></header>'
      + '<div style="height:10px"></div><div class="tlf" id="tlf"></div><div class="spine" id="spine"></div></section></div>'
      + '</div></div>';
    $('cmdSend').addEventListener('click', sendTyped);
    $('cmdIn').addEventListener('keydown', (e) => { if (e.key === 'Enter') sendTyped(); });
    if ($('bSpeak')) $('bSpeak').onclick = () => { const on = !speakOn(); speakSet(on); if (!on && canSpeak()) V().stop(); const b = $('bSpeak'); b.setAttribute('aria-pressed', on); b.textContent = (on ? '🔊 ' + t('speak_on') : '🔇 ' + t('speak_off')); };
    v.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
      const r = A.engine.addManual(b.dataset.quick, {}, { channel: 'button' }); r.alerts.forEach((a) => A.newAlerts.add(a.id)); alertSound(r.alerts); bump(); renderResusDynamic(true);
    }));
    v.querySelector('[data-med]').addEventListener('click', () => medDialog({}));
    $('bEnd').addEventListener('click', endSession);
    if ($('bEmg')) $('bEmg').addEventListener('click', () => startEmergency('manual'));
    if ($('bEmgEnd')) $('bEmgEnd').addEventListener('click', endEmergencyDialog);
    if ($('emgUndo')) $('emgUndo').addEventListener('click', () => { A.autoEmg = null; A.session.endEmergency(T2('Undone by the team: not an emergency', 'تراجع الفريق: ليست حالة طوارئ')); bump(); renderActive(); });
    $('feed').addEventListener('click', (e) => { const b = e.target.closest('[data-fix]'); if (b) fixDialog(+b.dataset.fix); });
    if (MU.inputs && MU.inputs.mount) MU.inputs.mount(); else { $('micBody').innerHTML = '<p class="small muted">' + esc(t('st_unavailable')) + '</p>'; $('camBody').innerHTML = '<p class="small muted">' + esc(t('cam_off_note')) + '</p>'; }
    A.drawn = {}; renderResusDynamic(true);
    if (VU) VU.mountActive();
  }
  function sessHeadHTML() {
    const P = A.engine.patient, emg = A.session && A.session.emergency;
    const title = A.session ? L(A.session.procedure.name) : T2('Emergency session (code blue)', 'جلسة طوارئ (كود أزرق)');
    const allergies = P && P.allergies && P.allergies.length ? P.allergies.map((a) => '<span class="sh-alg">⚠ ' + esc(T2('Allergy: ', 'حساسية: ') + L(a.text)) + '</span>').join('') : '';
    return '<div class="sess-head"><div class="sh-main"><h1>' + esc(title) + '</h1><div class="sh-meta">'
      + '<span>' + esc(P ? P.id : T2('No patient profile', 'بدون ملف مريض')) + (P ? ' <span class="vtag vt-sim">' + esc(T2('Synthetic', 'مصطنع')) + '</span>' : '') + '</span>'
      + '<span class="sh-id">' + esc(T2('Session ', 'الجلسة ') + A.engine.scenario.id) + '</span>' + allergies + '</div></div>'
      + '<span class="sh-mode ' + (emg ? 'emg' : A.session ? 'op' : 'resus') + '">' + esc(emg ? T2('Emergency mode', 'وضع الطوارئ') : A.session ? T2('Operation mode', 'وضع العملية') : T2('Resuscitation', 'إنعاش')) + '</span></div>';
  }
  const emgView = () => !A.session || !!A.session.emergency;
  /* operation: WHO checklist phases in the strip, compact counts panel */
  function renderOpPanels() {
    if (!A.session) return;
    const st = A.or.stepsDone(), ph = $('lsPhase');
    if (ph) {
      const h = ['signin', 'timeout', 'signout'].map((k) => '<button data-ph="' + k + '" class="' + (st[k] ? 'done' : !A.or.canStep(k) ? 'locked' : '') + '" title="' + esc(T2('Record this WHO checklist phase', 'تسجيل مرحلة من قائمة منظمة الصحة العالمية')) + '">' + (st[k] ? '✓ ' : '') + esc(L(LB.OR_STEP[k])) + '</button>').join('');
      if (ph.dataset.h !== h) { ph.innerHTML = h; ph.dataset.h = h; ph.querySelectorAll('[data-ph]').forEach((b) => b.onclick = () => { if (st[b.dataset.ph]) return; if (!A.or.canStep(b.dataset.ph)) return toast(t('or_locked_d')); A.or.step(b.dataset.ph); bump(); renderResusDynamic(true); }); }
    }
    const cp = $('countsPanel');
    if (cp) {
      const rows = A.or.counts();
      const pend = A.engine.store.list((e) => (e.kind === 'or_count' || e.kind === 'or_step') && e.status === 'pending').length;
      const h = '<header><h2>' + esc(t('tab_or')) + '</h2><button class="btn sm" id="cntOpen">' + esc(T2('Open Counts', 'فتح قسم العدّ')) + '</button></header><div class="body">'
        + '<div class="cnt-sum">' + rows.map((x) => '<div><span>' + esc(L(LB.OR_ITEM[x.item])) + '</span><b class="num">' + (x.expected == null ? '—' : x.expected) + '</b><i>' + esc(T2('expected', 'متوقع')) + (x.added ? ' · +' + x.added : '') + '</i></div>').join('') + '</div>'
        + (pend ? '<p class="small warn">' + pend + ' ' + esc(T2('count or checklist entries need checking', 'إدخالات عدّ أو قائمة تحقق بانتظار التحقق')) + '</p>' : '')
        + '<p class="tiny muted">' + esc(T2('Read-only summary. Opening, added and closing counts are recorded in the Counts section, or by voice (“two more sponges added”).', 'ملخص للعرض فقط. عدّ البداية والإضافات وعدّ الإغلاق تُسجَّل في قسم العدّ، أو بالصوت («أضفنا اثنين شاش»).')) + '</p></div>';
      if (cp.dataset.h !== h) { cp.innerHTML = h; cp.dataset.h = h;
        $('cntOpen').onclick = () => showTab('or'); }
    }
    const et = $('emgTime'), ep = A.session.emergency;
    if (et && ep) et.textContent = CK.mmss((A.clock.now() - ep.startedAt) / 1000);
  }
  /* live strip: listening state, session time, what needs a person */
  function renderStrip() {
    const el = $('lsListen'); if (!el) return;
    const m = A.mic, sup = m.supported !== false && MU.mic && MU.mic.webSpeechAvailable;
    const listening = MU.inputs && MU.inputs.mic && MU.inputs.mic.listening;
    let cls = 'off', txt = T2('Microphone off', 'الميكروفون مغلق'), sub = T2('Press Listen, or type below', 'الاستماع متوقف · الإدخال الكتابي متاح بالأسفل');
    if (!sup) { cls = 'bad'; txt = T2('No speech recognition here', 'لا يوجد تعرف على الكلام هنا'); sub = T2('Use Chrome/Edge, or type below', 'يتطلب Chrome أو Edge · الإدخال الكتابي متاح بالأسفل'); }
    else if (m.stt === 'listening' || m.stt === 'transcribing') { cls = 'on'; txt = m.stt === 'transcribing' ? T2('Hearing speech…', 'يسمع كلاماً…') : T2('Listening', 'يستمع'); sub = (m.lang || (A.lang === 'ar' ? 'ar-SA' : 'en-US')) + ' · ' + T2('speak naturally', 'الكلام بشكل طبيعي'); }
    else if (m.stt === 'requesting') { cls = 'warn'; txt = T2('Requesting permission…', 'بانتظار الإذن…'); sub = T2('Allow the microphone if the browser asks', 'يُرجى السماح بالميكروفون إذا طلب المتصفح'); }
    else if (m.stt === 'denied') { cls = 'bad'; txt = T2('Permission denied', 'الإذن مرفوض'); sub = T2('Chrome: site settings → Microphone → Allow', 'Chrome: إعدادات الموقع ← الميكروفون ← السماح'); }
    else if (m.stt === 'nodevice') { cls = 'bad'; txt = T2('Microphone unavailable', 'الميكروفون غير متاح'); sub = T2('No working input, or in use by another app', 'لا يوجد إدخال يعمل، أو يستخدمه تطبيق آخر'); }
    else if (m.stt === 'service' || m.stt === 'unavailable') { cls = 'bad'; txt = T2('Speech recognition not available', 'التعرف على الكلام غير متاح'); sub = T2('Use Chrome or Edge on the https site · typing works', 'يُفضَّل Chrome أو Edge عبر https · الكتابة متاحة'); }
    else if (m.stt === 'reconnecting') { cls = 'warn'; txt = T2('Reconnecting to speech service…', 'إعادة الاتصال بخدمة الكلام…'); sub = T2('Keep working; type if needed', 'العمل مستمر · الإدخال الكتابي متاح'); }
    else if (m.stt === 'error') { cls = 'bad'; txt = T2('Recognition error', 'خطأ في التعرف على الكلام'); sub = (m.sttDetail || '').slice(0, 90); }
    else if (sup) { txt = T2('Ready', 'جاهز'); sub = T2('Press Listen to start', 'اضغط «بدء الاستماع» للبدء'); }
    else if (m.state === 'requesting') { cls = 'warn'; txt = T2('Waiting for microphone permission…', 'بانتظار إذن الميكروفون…'); sub = ''; }
    if (A.player && A.player.running) { sub = T2('Scripted demo is speaking for the team', 'العرض التجريبي يتكلم نيابة عن الفريق') + (listening ? '' : ''); }
    const html = '<span class="ls-dot ' + cls + '" aria-hidden="true"></span><div><b>' + esc(txt) + '</b><span>' + esc(sub) + '</span></div>'
      + (sup ? '<button class="btn sm ' + (listening ? '' : 'primary') + '" id="lsBtn">' + esc(listening ? T2('Pause', 'إيقاف مؤقت') : ['denied', 'nodevice', 'service', 'error'].includes(m.stt) ? T2('Try again', 'إعادة المحاولة') : T2('Listen', 'بدء الاستماع')) + '</button>' : '');
    if (A.drawn.strip !== html) { el.innerHTML = html; A.drawn.strip = html; if ($('lsBtn')) $('lsBtn').onclick = () => { if (listening) MU.inputs.stopListening(); else { A.sttConsent = true; MU.inputs.listen(); } A.drawn.strip = ''; }; }
    const sec = A.engine.secOf(A.clock.now()); const tm = $('lsTime'); if (tm) tm.textContent = CK.mmss(sec);
    const n = queueItems().length, nd = $('lsNeed');
    if (nd) { const h = n ? '<b class="num">' + n + '</b> ' + esc(T2('need your check', 'بانتظار التحقق')) : '<span class="muted">✓ ' + esc(T2('Nothing waiting', 'لا شيء بانتظار التحقق')) + '</span>'; if (nd.innerHTML !== h) nd.innerHTML = h; nd.className = 'ls-need' + (n ? ' has' : ''); }
  }
  function sendTyped() {
    const v = $('cmdIn').value; $('cmdIn').value = '';
    handleTranscript(v, { source: 'manual', channel: 'typed' });
  }
  function endSession() {
    if (A.player) A.player.stop();
    if (MU.inputs && MU.inputs.stopAll) MU.inputs.stopAll();
    else if (MU.inputs && MU.inputs.stopListening) MU.inputs.stopListening();
    if (MU.visionUI) MU.visionUI.onEnd();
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

  // Needs a person now: medication statements, count changes, low-confidence entries, suspected deterioration.
  // Everything else is logged automatically (status "logged, not verified") and reviewed together at Close.
  const CHECK_KINDS = ['drug_admin', 'drug_order', 'drug_mention', 'or_count', 'tray_estimate'];
  function needsCheck(e) {
    return CHECK_KINDS.includes(e.kind) || (e.confidence != null && e.confidence < 0.6) || (e.kind === 'monitor_obs' && e.data && e.data.suspected);
  }
  function openItems() {
    return A.engine.store.list((e) => (e.status === 'pending' || (e.status === 'detected' && !e.flags.acknowledged)) && e.kind !== 'session_start' && e.kind !== 'session_end')
      .sort((a, b) => a.recordedAt - b.recordedAt);
  }
  function queueItems() { return openItems().filter(needsCheck); }
  MU.needsCheck = needsCheck;
  function queueCardHTML(ev) {
    const obs = ev.status === 'detected';
    const mention = ev.kind === 'drug_mention'; const vis = ev.kind === 'vision_obs' || ev.kind === 'monitor_obs';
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
      else if (act === 'dismiss') E.reject(id, (ev.kind === 'vision_obs' || ev.kind === 'monitor_obs') ? 'Observation dismissed by operator' : 'Mention dismissed by operator');
      else if (act === 'reject') return rejectDialog(ev);
      else if (act === 'edit') return editDialog(ev);
      else if (act === 'admin') return medDialog({ drug: ev.data.drug, dose: ev.data.dose, unit: ev.data.unit, fromMention: id });
    } catch (e) { toast(e.message); }
    bump(); renderResusDynamic(true);
  }

  // why it matters · what the team does (no clinical advice: who decides and what gets recorded)
  const WHY = {
    'R-ALLERGY': [{ en: 'The patient record lists this drug as an allergy.', ar: 'سجل المريض يذكر هذا الدواء ضمن الحساسية.' }, { en: 'Team leader decides; the decision is recorded.', ar: 'القرار لقائد الفريق ويُسجَّل.' }],
    'R-DOSE-CHANGE': [{ en: 'Dose differs from the last record.', ar: 'الجرعة تختلف عن السجل السابق.' }, { en: 'Confirm the dose given.', ar: 'تأكيد الجرعة المعطاة.' }],
    'R-UNIT': [{ en: 'A dose without a unit is ambiguous.', ar: 'الجرعة بلا وحدة غير واضحة.' }, { en: 'Add the unit.', ar: 'إضافة الوحدة.' }],
    'R-MED-SOON': [{ en: 'Repeat recorded earlier than the interval.', ar: 'التكرار سُجّل قبل الفترة المحددة.' }, { en: 'Confirm or correct the time.', ar: 'تأكيد الوقت أو تصحيحه.' }],
    'R-SHOCK-NORHYTHM': [{ en: 'No rhythm is recorded before the shock.', ar: 'لا يوجد إيقاع مسجّل قبل الصدمة.' }, { en: 'Record the rhythm.', ar: 'تسجيل الإيقاع.' }],
    'R-DUP': [{ en: 'The same entry may be recorded twice.', ar: 'قد يكون الإدخال مسجّلاً مرتين.' }, { en: 'Reject the duplicate.', ar: 'رفض المكرر.' }],
    'R-ORDER-OPEN': [{ en: 'An order has no recorded administration.', ar: 'أمر بلا إعطاء مسجّل.' }, { en: 'Record it if given.', ar: 'التسجيل عند الإعطاء.' }],
  };
  function renderAlerts() {
    const list = A.engine.alerts.slice().sort((a, b) => (a.ack ? 1 : 0) - (b.ack ? 1 : 0) || b.triggeredAt - a.triggeredAt);
    const sig = A.version + '|' + A.lang + '|' + list.map((a) => a.id + (a.ack ? 'a' : '')).join(',');
    if (A.drawn.alerts === sig) return; A.drawn.alerts = sig;
    $('alerts').innerHTML = list.length ? list.slice(0, 12).map((a) => '<article class="alert ' + a.level + (a.ack ? ' acked' : '') + (A.newAlerts.has(a.id) ? ' new' : '') + '">'
      + '<div class="msg"><span class="num al-t">' + CK.mmss(a.sessionSec) + '</span> ' + esc(L(a.reason)) + '</div>'
      + (WHY[a.ruleId] ? '<div class="al-why">' + esc(L(WHY[a.ruleId][0])) + ' <b>' + esc(L(WHY[a.ruleId][1])) + '</b></div>' : '')
      + '<details class="al-more"><summary>' + esc(T2('Source', 'المصدر')) + '</summary><div class="meta"><span>' + esc(L(a.label)) + ' (' + esc(a.ruleId) + ')</span>' + (a.placeholder ? '<span class="tag">' + esc(t('placeholder')) + '</span>' : '')
      + (a.sourceEventIds.length ? '<span>' + a.sourceEventIds.join(', ') + '</span>' : '')
      + (a.basedOnUnconfirmed ? '<span class="tag">' + esc(t('based_unconf')) + '</span>' : '') + '</div></details>'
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
    const el = $('feed'); if (!el) return;
    const h = A.heard, feed = A.feed || [];
    const sig = feed.length + '|' + A.version + '|' + A.lang;
    if (A.drawn.heard === sig) return; A.drawn.heard = sig;
    const sb = $('signalBody');
    if (sb) sb.innerHTML = h && MU.lab ? MU.lab.pathHTML(h.text, { source: h.meta.source, channel: h.meta.channel, alerts: h.res.alerts }) : '<p class="empty">' + esc(t('signal_empty')) + '</p>';
    const ign = feed.filter((f) => !f.res.added.length && !f.fixed).length, fi = $('feedIgn');
    if (fi) fi.textContent = ign ? ign + ' ' + T2('unrelated statements ignored', 'عبارات غير ذات صلة تم تجاهلها') : '';
    const rel = feed.filter((f) => f.res.added.length || f.fixed);
    if (!rel.length) { el.innerHTML = '<div class="feed-empty">' + esc(T2('Listening. Clinical events appear here; other conversation is ignored.', 'يستمع مسعف. الأحداث السريرية تظهر هنا، وبقية الحديث يتم تجاهلها.')) + '</div>'; return; }
    const kindOf = (ev) => (ev.status === 'confirmed' || ev.status === 'corrected' ? 'ok' : ev.status === 'pending' ? (needsCheck(ev) ? 'chk' : 'obs') : ev.status === 'rejected' ? 'rej' : 'obs');
    const stTxt = (ev) => (ev.status === 'pending' ? (needsCheck(ev) ? T2('needs check', 'بانتظار التحقق') : T2('logged', 'مسجّل')) : ev.status === 'detected' ? T2('noted only', 'ملاحظة فقط') : L(LB.STATUS[ev.status]));
    el.innerHTML = rel.slice(-12).reverse().map((f) => {
      const evs = f.res.added.map((e) => A.engine.store.get(e.id) || e);
      const src = f.meta.source === 'voice' ? '🎙' : f.meta.source === 'simulation' ? '▶' : '⌨';
      return '<div class="fi' + (f.fixed ? ' fixed' : '') + '"><div class="ft"><span class="num">' + CK.mmss(f.sec) + '</span><span class="src-i" title="' + esc(L(LB.SOURCE[f.meta.source] || { en: f.meta.source })) + '">' + src + '</span>'
        + '<q dir="auto" class="fq">' + esc(f.text) + '</q>' + (f.meta.sttConfidence != null ? '<span class="tiny muted">' + Math.round(f.meta.sttConfidence * 100) + '%</span>' : '')
        + (f.fixed ? '<span class="tiny muted">' + esc(T2('corrected below', 'صُحّحت')) + '</span>' : '<button class="btn ghost xs" data-fix="' + f.n + '" title="' + esc(T2('Fix what was heard', 'تصحيح ما سُمع')) + '">✎ ' + esc(T2('Fix', 'تصحيح')) + '</button>') + '</div>'
        + '<div class="fe">' + (evs.length ? evs.map((ev) => '<span class="evc ' + kindOf(ev) + '">' + esc(LB.describe(ev, A.lang)) + ' · <i>' + esc(stTxt(ev)) + '</i></span>').join('')
          : '<span class="evc none">' + esc(t('ig_' + (f.res.ignored || 'no_command'))) + '</span>') + '</div></div>';
    }).join('');
  }
  /* Fix a misheard statement: the original entries are rejected (kept, with the reason), the corrected text is
     interpreted again, and both stay in the audit history. Nothing is silently overwritten. */
  function fixDialog(n) {
    const f = (A.feed || [])[n]; if (!f || f.fixed) return;
    modal('<h2>' + esc(T2('Fix what was heard', 'تصحيح ما سُمع')) + '</h2><p class="small muted">' + esc(T2('Musa’if heard:', 'سمع مسعف:')) + ' <q dir="auto">' + esc(f.text) + '</q></p>'
      + '<label class="field"><span>' + esc(T2('What was actually said', 'ما قيل فعلاً')) + '</span><textarea id="fixTxt" rows="2" dir="auto">' + esc(f.text) + '</textarea></label>'
      + '<p class="tiny muted">' + esc(T2('Entries created from the original are rejected with the reason "misheard", and the corrected sentence is interpreted again. Both stay in the history.', 'الإدخالات الناتجة عن العبارة الأصلية تُرفض بسبب «سُمعت خطأ»، وتُفسَّر العبارة المصححة من جديد. يبقى الاثنان في السجل.')) + '</p>'
      + '<div class="acts"><button class="btn" data-x>' + esc(t('cancel') || 'Cancel') + '</button><button class="btn primary" data-ok>' + esc(T2('Save correction', 'حفظ التصحيح')) + '</button></div>', (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = () => {
        const txt = m.querySelector('#fixTxt').value.trim(); if (!txt || txt === f.text) return close();
        f.res.added.forEach((e) => { const ev = A.engine.store.get(e.id); if (ev && ev.status !== 'rejected') { try { A.engine.reject(ev.id, 'Misheard. Corrected transcript: "' + txt + '"'); } catch (x) { /* already final */ } } });
        f.fixed = true; close();
        handleTranscript(txt, { source: 'manual', channel: 'corrected' });
      };
    });
  }


  function renderResusDynamic(force) {
    if (!A.engine || A.engine.state !== 'active' || A.tab !== 'resus') return;
    if (force) { A.drawn.queue = A.drawn.alerts = A.drawn.tl = null; }
    if (emgView()) renderClock();
    renderGuide(); renderQueue(); renderAlerts(); renderTimeline(); renderHeard(); renderStrip(); renderOpPanels();
    if (MU.visionUI) MU.visionUI.tick(A.engine.secOf(A.engine.clock.now()));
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
  /* ---------------- Close & report (operation sessions) ---------------- */
  function renderClose() {
    const E = A.engine, S = A.session, v = $('resusBody'), OP = MU.opreport, X = MU.exporter;
    const approved = E.state === 'approved', g = A.or.gate();
    const allOpen = E.store.list((e) => e.status === 'pending' || (e.status === 'detected' && !e.flags.acknowledged && e.kind !== 'session_end' && e.kind !== 'session_start'));
    const unres = allOpen.filter(needsCheck), routine = allOpen.filter((e) => !needsCheck(e));
    const rows = A.or.counts().filter((x) => x.status !== 'unused');
    const gCls = g.state === 'reconciled' ? 'ok' : 'attn';
    const gTxt = g.state === 'reconciled' ? T2('Counts match. Verified by the team.', 'العدّ مطابق. تحقق منه الفريق.') : g.state === 'hold' ? T2('Count does not match', 'العدّ غير مطابق') : T2('Closing count not recorded yet', 'لم يُسجَّل عدّ الإغلاق بعد');
    v.innerHTML = stepperHTML(approved ? 4 : 3) + '<div class="review"><div class="col no-print">'
      + '<section class="panel close-panel"><div class="body stack">'
      + '<h2 class="cl-h">' + esc(approved ? T2('Report signed', 'تم اعتماد التقرير') : T2('Close the operation', 'إغلاق العملية')) + '</h2>'
      // 1. final count
      + '<div class="cl-block"><div class="cl-k">1 · ' + esc(T2('Final count', 'العدّ النهائي')) + '</div>'
      + '<div class="gate-mini ' + gCls + '"><b>' + esc(gTxt) + '</b>' + (g.state !== 'reconciled' && g.reasons.length ? '<ul>' + g.reasons.slice(0, 3).map((x) => '<li>' + esc(L(x)) + '</li>').join('') + '</ul>' : '') + '</div>'
      + '<div class="cnt-sum">' + rows.map((x) => '<div class="' + (x.status === 'missing' || x.status === 'extra' ? 'bad' : x.status === 'ok' ? 'good' : '') + '"><span>' + esc(L(LB.OR_ITEM[x.item])) + '</span><b class="num">' + (x.final == null ? '—' : x.final) + '<small>/' + (x.expected == null ? '—' : x.expected) + '</small></b><i>' + esc(T2('closing / expected', 'الإغلاق / المتوقع')) + '</i></div>').join('') + '</div>'
      + (approved ? '' : '<button class="btn" id="clCounts">' + esc(T2('Record closing count in Counts', 'تسجيل عدّ الإغلاق في قسم العدّ')) + '</button>') + '</div>'
      // 2. open items
      + '<div class="cl-block"><div class="cl-k">2 · ' + esc(T2('To verify', 'للتحقق')) + ' (' + unres.length + ')</div>'
      + (routine.length && !approved ? '<div class="routine"><span>' + routine.length + ' ' + esc(T2('routine entries were logged automatically (checklist, interventions, monitor changes).', 'إدخالات روتينية سُجّلت تلقائياً (قائمة التحقق، التدخلات، تغيّرات المونيتر).')) + '</span><button class="btn sm" id="clRoutine">' + esc(T2('Confirm all routine entries', 'تأكيد كل الإدخالات الروتينية')) + '</button></div>' : '')
      + (unres.length ? unres.map((ev) => '<div class="qcard sm' + (ev.status === 'detected' ? ' obs' : '') + '"><div class="what">' + esc(LB.describe(ev, A.lang)) + '</div><div class="meta"><span class="num">' + CK.mmss(E.secOf(ev.t)) + '</span></div>'
        + (approved ? '' : '<div class="acts">' + (ev.kind === 'drug_mention' || ev.kind === 'vision_obs' || ev.kind === 'monitor_obs' ? '<button class="btn sm" data-r="ack" data-id="' + ev.id + '">' + esc(t('ack')) + '</button>' : '<button class="btn sm primary" data-r="confirm" data-id="' + ev.id + '">' + esc(t('confirm')) + '</button><button class="btn sm" data-r="edit" data-id="' + ev.id + '">' + esc(t('edit')) + '</button>') + '<button class="btn sm ghost" data-r="reject" data-id="' + ev.id + '">' + esc(t('reject')) + '</button></div>') + '</div>').join('')
        : '<p class="small muted">' + esc(T2('Nothing open.', 'لا شيء مفتوح.')) + '</p>') + '</div>'
      // 3. sign off
      + '<div class="cl-block"><div class="cl-k">3 · ' + esc(T2('Review and sign off', 'المراجعة والاعتماد')) + '</div>'
      + (approved ? '<p class="small">' + esc(T2('Signed. Saved to Reports.', 'معتمد. محفوظ في التقارير.')) + '</p>'
        + '<div class="row"><button class="btn primary" id="bPrint">' + esc(t('print')) + '</button><button class="btn" id="bJson">' + esc(t('dl_json')) + '</button><button class="btn" id="bTxt">' + esc(t('dl_txt')) + '</button></div>'
        : '<label class="field"><span>' + esc(T2('Clinician note (optional)', 'ملاحظة الطبيب (اختيارية)')) + '</span><textarea id="apNote" rows="2" dir="auto">' + esc(A.apNote || '') + '</textarea></label>'
        + '<label class="check"><input type="checkbox" id="apChk"' + (A.approveChecked ? ' checked' : '') + '><span>' + esc(T2('I reviewed the timeline. Confirmed entries are correct.', 'راجعت الخط الزمني، والإدخالات المؤكدة صحيحة.')) + '</span></label>'
        + (g.state === 'reconciled' ? '' : '<label class="check"><input type="checkbox" id="apCnt"' + (A.apCnt ? ' checked' : '') + '><span>' + esc(T2('The count is not reconciled. This is documented and escalated per hospital policy.', 'العدّ غير مطابق، وقد وُثّق وصُعّد حسب سياسة المستشفى.')) + '</span></label>')
        + '<button class="btn primary big" id="bApprove" disabled>' + esc(T2('Sign the operation record', 'اعتماد سجل العملية')) + '</button>')
      + '</div><button class="btn ghost" id="bNew">' + esc(t('new_session')) + '</button></div></section></div>'
      + '<div class="sheet-wrap" id="sheetWrap">' + (OP ? OP.renderHTML(S, A.lang) : '') + '</div></div>';
    v.querySelectorAll('[data-r]').forEach((b) => b.addEventListener('click', () => {
      const ev = E.store.get(b.dataset.id);
      try { if (b.dataset.r === 'confirm') E.confirm(ev.id); else if (b.dataset.r === 'ack') E.acknowledge(ev.id); else if (b.dataset.r === 'reject') return rejectDialog(ev); else if (b.dataset.r === 'edit') return editDialog(ev); } catch (e) { toast(e.message); }
      bump(); renderClose();
    }));
    if ($('clCounts')) $('clCounts').onclick = () => showTab('or');
    // bulk review of routine entries only; medication statements and counts are never confirmed in bulk
    if ($('clRoutine')) $('clRoutine').onclick = () => {
      routine.forEach((ev) => { try { if (ev.status === 'pending') E.confirm(ev.id); else E.acknowledge(ev.id); } catch (e) { try { E.acknowledge(ev.id); } catch (x) { /* already final */ } } });
      bump(); renderClose();
    };
    const sync = () => { if ($('bApprove')) $('bApprove').disabled = !(A.approveChecked && (g.state === 'reconciled' || A.apCnt)); };
    if ($('apNote')) $('apNote').oninput = (e) => { A.apNote = e.target.value; };
    if ($('apChk')) $('apChk').onchange = (e) => { A.approveChecked = e.target.checked; sync(); };
    if ($('apCnt')) $('apCnt').onchange = (e) => { A.apCnt = e.target.checked; sync(); };
    sync();
    if ($('bApprove')) $('bApprove').onclick = () => {
      E.store.setOperator(!A.operator || A.operator === 'Operator' ? T2('Responsible clinician (demo)', 'الطبيب المسؤول (تجريبي)') : A.operator);
      E.approve((A.apNote || '').trim() || null);
      const sv = MU.archive ? MU.archive.save(E, { session: S, title: L(S.procedure.name) }) : null;
      if (sv) toast(sv.persisted ? T2('Signed and saved to Reports', 'تم الاعتماد والحفظ في التقارير') : T2('Signed. Kept for this visit only (browser storage blocked)', 'تم الاعتماد. محفوظ لهذه الزيارة فقط (التخزين محجوب)'));
      bump(); renderClose();
    };
    const fail = (e) => toast(T2('Export failed: ', 'تعذّر التصدير: ') + e.message);
    if ($('bPrint')) $('bPrint').onclick = () => X.printReport(OP.renderHTML(S, A.lang), { lang: A.lang, title: S.id + '-operation-record' }).catch(fail);
    if ($('bJson')) $('bJson').onclick = () => X.saveFile(S.id + '-operation-record.json', JSON.stringify(OP.toJSON(S), null, 2), 'application/json').then(() => toast(T2('Exported JSON', 'تم تصدير JSON'))).catch(fail);
    if ($('bTxt')) $('bTxt').onclick = () => X.saveFile(S.id + '-operation-record.txt', OP.toText(S, A.lang), 'text/plain;charset=utf-8').then(() => toast(T2('Exported TXT', 'تم تصدير TXT'))).catch(fail);
    $('bNew').onclick = () => { A.apNote = ''; A.apCnt = false; A.approveChecked = false; newEngine(); renderResus(); renderHealth(); };
  }
  function renderReview() {
    const E = A.engine, v = $('resusBody');
    if (A.session && MU.opreport) return renderClose();
    const unres = E.store.list((e) => e.status === 'pending' || (e.status === 'detected' && !e.flags.acknowledged && e.kind !== 'session_end' && e.kind !== 'session_start'));
    const approved = E.state === 'approved';
    v.innerHTML = stepperHTML(3) + '<div class="review"><div class="col no-print">'
      + '<section class="panel"><header><h2>' + esc(t('review')) + '</h2>' + (approved ? '<span class="st confirmed"><span class="g">✓</span>' + esc(t('approved')) + '</span>' : '') + '</header><div class="body stack"><p class="small muted">' + esc(t('review_sub')) + '</p>'
      + '<h3>' + esc(t('unresolved')) + ' (' + unres.length + ')</h3>'
      + (unres.length ? unres.map((ev) => '<div class="qcard' + (ev.status === 'detected' ? ' obs' : '') + '"><div class="what" style="font-size:14.5px">' + esc(LB.describe(ev, A.lang)) + '</div><div class="meta"><span class="num">' + CK.mmss(E.secOf(ev.t)) + '</span>' + statusBadge(ev.status) + sourceChip(ev) + '</div>'
        + (approved ? '' : '<div class="acts">' + (ev.kind === 'drug_mention' || ev.kind === 'vision_obs' || ev.kind === 'monitor_obs' ? '<button class="btn sm" data-r="ack" data-id="' + ev.id + '">' + esc(t('ack')) + '</button>' : '<button class="btn primary sm" data-r="confirm" data-id="' + ev.id + '">' + esc(t('confirm')) + '</button><button class="btn sm" data-r="edit" data-id="' + ev.id + '">' + esc(t('edit')) + '</button>') + '<button class="btn danger sm" data-r="reject" data-id="' + ev.id + '">' + esc(t('reject')) + '</button></div>') + '</div>').join('')
        : '<div class="empty">' + esc(t('unresolved_none')) + '</div>')
      + (approved ? '' : '<label class="check"><input type="checkbox" id="apChk"' + (A.approveChecked ? ' checked' : '') + '><span>' + esc(t('approve_check')) + '</span></label><button class="btn primary big" id="bApprove"' + (A.approveChecked ? '' : ' disabled') + '>' + esc(t('approve')) + '</button>')
      + '<div class="row"><button class="btn dark" id="bPrint"' + (approved ? '' : ' disabled') + '>' + esc(t('print')) + '</button><button class="btn" id="bJson"' + (approved ? '' : ' disabled') + '>' + esc(t('dl_json')) + '</button><button class="btn" id="bTxt"' + (approved ? '' : ' disabled') + '>' + esc(t('dl_txt')) + '</button></div>'
      + (approved ? '' : '<p class="tiny muted">' + esc(t('export_locked')) + '</p>')
      + (MU.visionUI ? '<div class="plan-cmp">' + MU.visionUI.compareHTML() + '</div>' : '')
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
    if ($('bApprove')) $('bApprove').addEventListener('click', () => { E.approve(A.lang === 'ar' ? 'روجع من المشغّل' : 'Reviewed by operator'); if (MU.visionUI) { const sv = MU.visionUI.saveReport(E); if (sv) toast(sv.persisted ? (A.lang === 'ar' ? 'حُفظ التقرير في تبويب التقارير' : 'Report saved to the Reports tab') : (A.lang === 'ar' ? 'حُفظ التقرير لهذه الجلسة فقط (التخزين محجوب)' : 'Report kept for this visit only (browser storage blocked)')); } bump(); renderReview(); });
    $('bNew').addEventListener('click', () => { newEngine(); renderResus(); renderHealth(); });
    const R = MU.codesheet;
    if (R) {
      $('sheetWrap').innerHTML = R.renderHTML(E, A.lang);
      const run = (fmt) => R.download(E, fmt, A.lang).then((r) => { if (r && r.ok && r.method !== 'print') toast((A.lang === 'ar' ? 'تم تصدير ' : 'Exported ') + fmt.toUpperCase()); })
        .catch((e) => toast((A.lang === 'ar' ? 'تعذّر التصدير: ' : 'Export failed: ') + e.message));
      $('bPrint').addEventListener('click', () => run('pdf'));
      $('bJson').addEventListener('click', () => run('json'));
      $('bTxt').addEventListener('click', () => run('txt'));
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
    if (k === 'reports' && MU.reportsView) MU.reportsView.render();
    if (k === 'tests' && MU.testsView) MU.testsView.render();
    if (k === 'about' && MU.aboutView) MU.aboutView.render();
    try { history.replaceState(null, '', '#' + k); } catch (e) { /* ignore */ }
  }
  function setLang(l) {
    A.lang = l; document.documentElement.lang = l;
    A.mic.lang = l === 'ar' ? 'ar-SA' : 'en-US'; if (MU.inputs && MU.inputs.mic && MU.inputs.mic.listening) MU.inputs.mic.setLang(A.mic.lang); document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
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
  /* ---------------- welcome screen (once per visit; a single button enters the system) ---------------- */
  const WELCOME = {
    ar: { t: 'مُسعِف', l1: 'ذكاء يساند الفريق الطبي. وسلامة تبدأ من التفاصيل.', l2: 'مساعد سريري ذكي يرافق رحلة العملية الجراحية، من التجهيز ومتابعة الأحداث إلى دعم الاستجابة للطوارئ والتوثيق النهائي.', steps: ['من التجهيز', 'إلى الاستجابة', 'إلى التوثيق'], go: 'الدخول إلى النظام', note: 'نموذج أولي للهاكاثون · بيانات مصطنعة فقط · ليس جهازاً طبياً' },
    en: { t: 'Musa’if', l1: 'Intelligence that supports the medical team. Safety that starts with the details.', l2: 'A clinical assistant that accompanies the surgical journey: from preparation and live event tracking to emergency response and final documentation.', steps: ['From preparation', 'to response', 'to documentation'], go: 'Enter the system', note: 'Hackathon prototype · synthetic data only · not a medical device' },
  };
  function showWelcome(deepLink) {
    let seen = false; try { seen = sessionStorage.getItem('musaif.welcome') === '1'; } catch (e) { /* storage blocked */ }
    if (seen || deepLink || /[?&]nowelcome/.test(location.search)) return;
    const el = document.createElement('div'); el.id = 'welcome'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'wTitle');
    const mark = document.querySelector('.brand svg, .brand .mark, .logo svg');
    const draw = () => {
      const W = WELCOME[A.lang === 'ar' ? 'ar' : 'en'];
      el.setAttribute('dir', A.lang === 'ar' ? 'rtl' : 'ltr');
      el.innerHTML = '<div class="w-lang"><button data-wl="en" aria-pressed="' + (A.lang === 'en') + '">EN</button><button data-wl="ar" aria-pressed="' + (A.lang === 'ar') + '">ع</button></div>'
        + '<div class="w-card">' + (mark ? '<div class="w-mark">' + mark.outerHTML + '</div>' : '')
        + '<h1 id="wTitle">' + esc(W.t) + '</h1><p class="w-l1">' + esc(W.l1) + '</p><p class="w-l2">' + esc(W.l2) + '</p>'
        + '<ol class="w-steps">' + W.steps.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol>'
        + '<button class="btn primary big" id="wGo">' + esc(W.go) + '</button><p class="w-note">' + esc(W.note) + '</p></div>';
      el.querySelectorAll('[data-wl]').forEach((b) => b.onclick = () => { setLang(b.dataset.wl); draw(); });
      const go = el.querySelector('#wGo'); go.onclick = close; go.focus();
    };
    const close = () => { try { sessionStorage.setItem('musaif.welcome', '1'); } catch (e) { /* ignore */ } el.classList.add('out'); setTimeout(() => el.remove(), 260); document.removeEventListener('keydown', key); };
    const key = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', key);
    document.body.appendChild(el); draw();
  }
  function boot() {
    newEngine();
    const h = (location.hash || '').replace('#', '');
    if (MU.inputs && MU.inputs.init) MU.inputs.init();
    setLang('en');
    if (['resus', 'or', 'reports', 'tests', 'about'].includes(h)) showTab(h);
    setInterval(loop, 250);
    showWelcome(!!h && h !== 'resus');
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
