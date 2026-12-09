/*
 * Musa’if / ui/vision-ui.js – monitor panel, ceiling light ring, Clinical Exception Mode, pre-session plan,
 * plan-vs-actual and the saved-reports tab.
 * Every panel carries a status tag: IMPLEMENTED (works in this prototype), SIMULATED (synthetic stand-in for a
 * device or record) or FUTURE (needs hardware, a licence or a hospital integration).
 */
(function () {
  'use strict';
  const MU = window.MUSAIF, CK = MU.clock, LB = MU.labels;
  const $ = (id) => document.getElementById(id);
  const U = () => MU.ui, A = () => MU.app;
  const t = (k) => U().t(k), L = (m) => (m && typeof m === 'object' ? m[A().lang] || m.en : m), esc = (s) => U().esc(s);
  const M = (en, ar) => ({ en, ar });
  const TAG = { impl: M('Implemented', 'مُنفَّذ'), sim: M('Simulated', 'محاكاة'), exp: M('Experimental', 'تجريبي'), future: M('Future integration', 'تكامل مستقبلي') };
  const tag = (k) => '<span class="vtag vt-' + k + '">' + esc(L(TAG[k])) + '</span>';
  const S = {
    monitor: null, changed: {}, lastChange: null, offers: [], offered: {}, ex: null, exStep: 0, plan: null,
  };
  function reset() {
    const F = MU.vitalsSim;   // operation sessions start from the stable pre-event frame; emergency-only sessions start at the arrest
    S.monitor = MU.monitor && F ? MU.monitor.createMonitor(A() && A().session ? F : Object.assign({}, F, { frames: F.frames.filter((f) => f.t >= 0) })) : null; S.changed = {}; S.lastChange = null; S.offers = []; S.offered = {}; S.ex = null; closeDrawer(); }

  /* ------------------------------------------------------------------ */
  /* Light ring (simulated ceiling unit)                                 */
  /* ------------------------------------------------------------------ */
  const RING = {
    calm: { c: 'calm', l: M('Calm', 'هادئ'), d: M('Dim light. Nothing waiting.', 'ضوء خافت. لا شيء بانتظار المراجعة.') },
    attention: { c: 'attn', l: M('Attention', 'انتباه'), d: M('Amber. A reminder or entry is waiting for the team.', 'كهرماني. يوجد تذكير أو مُدخل بانتظار الفريق.') },
    emergency: { c: 'crit', l: M('Emergency', 'طوارئ'), d: M('Alert state. Emergency mode is on for this session.', 'حالة تنبيه. وضع الطوارئ مفعّل لهذه الجلسة.') },
    critical: { c: 'crit', l: M('Exception', 'استثناء'), d: M('Clear signal. An unexpected event is open for the team’s decision.', 'إشارة واضحة. حدث غير متوقع بانتظار قرار الفريق.') },
  };
  function ringState() {
    const E = A().engine; if (!E || E.state !== 'active') return 'calm';
    if (A().session && A().session.emergency) return 'emergency';
    if ((S.ex && !S.exDone) || S.offers.some((o) => o.trigger !== 'emergency')) return 'critical';
    if (S.offers.length) return 'attention';
    const al = (E.alerts || []).some((a) => !a.ack), pend = E.store.list((e) => e.status === 'pending').length;
    return al || pend ? 'attention' : 'calm';
  }
  function ringHTML() {
    return '<section class="panel ring-panel"><div class="body ring-row"><svg class="ring" id="ringSvg" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="17"/></svg>'
      + '<div class="grow"><div class="ring-k">' + esc(L(M('Ceiling light ring', 'حلقة الضوء في الجهاز السقفي'))) + ' ' + tag('sim') + '</div><div class="ring-s" id="ringTxt"></div></div></div>'
      + '<div class="tiny muted ring-note">' + esc(L(M('Complements the monitor and device alarms. Never replaces them.', 'تُكمّل إنذارات المونيتر والأجهزة، ولا تحل محلها.'))) + '</div></section>';
  }
  function renderRing() {
    const st = RING[ringState()], svg = $('ringSvg'); if (!svg) return;
    svg.setAttribute('class', 'ring ' + st.c); const rt = $('ringTxt'); rt.textContent = L(st.l); rt.title = L(st.d);
  }

  /* ------------------------------------------------------------------ */
  /* Monitor panel (simulated feed)                                      */
  /* ------------------------------------------------------------------ */
  function monitorHTML() {
    return '<details class="panel fold mon"' + (A().player ? ' open' : '') + '><summary><h2>' + esc(L(M('Patient monitor', 'مونيتر المريض'))) + '</h2>' + tag('sim') + '</summary><div class="body" id="monBody"></div></details>';
  }
  function renderMonitor(sec) {
    const b = $('monBody'); if (!b) return;
    const live = !!A().player && S.monitor;
    sec = sec - (A().demoOffset || 0);
    if (!live) { b.innerHTML = '<p class="small muted">' + esc(L(M('No device connected. In the scripted demo a synthetic monitor feed plays here so you can see how device readings would sit next to the spoken record.', 'لا يوجد جهاز متصل. في العرض التجريبي يظهر هنا بث مونيتر مصطنع لتوضيح كيف تظهر قراءات الأجهزة بجانب السجل المنطوق.'))) + '</p>'; return; }
    const f = S.monitor.current(sec) || {}, MO = MU.monitor, now = Date.now();
    const cell = (k) => '<div class="mv' + (S.changed[k] && now - S.changed[k] < 8000 ? ' chg' : '') + (f[k] == null ? ' na' : '') + '"><span>' + esc(L(MO.NAME[k])) + '</span><b class="num">' + esc(MO.fmt(f, k)) + '</b><i>' + esc(MO.UNIT[k]) + '</i></div>';
    b.innerHTML = '<div class="mon-rhythm"><span>' + esc(L(M('Rhythm label', 'وصف الإيقاع'))) + '</span><b>' + esc(L(f.rhythm || '—')) + '</b></div>'
      + '<div class="mon-grid">' + MO.SIGNALS.map(cell).join('') + '</div>'
      + '<div class="tiny muted">' + esc(L(MU.vitalsSim.source)) + ' ' + esc(L(M('Change marker: a reading that appears, is lost, or moves ≥' + MO.CHANGE_PCT + '% (placeholder, not an alarm limit).', 'علامة التغيّر: قراءة تظهر أو تختفي أو تتحرك ≥' + MO.CHANGE_PCT + '٪ (قيمة مؤقتة، ليست حد إنذار).'))) + '</div>';
  }
  // Suspected deterioration: a reading is lost or drops by the change rule AND stays that way for PERSIST_S seconds
  // (placeholder persistence window, not a validated criterion). Recorded on the timeline; never declares an emergency.
  const PERSIST_S = 10;
  function checkSuspect(sec) {
    const sp = S.suspect; if (!sp || sp.done || sec < sp.t + PERSIST_S) return;
    const f = S.monitor.current(sec) || {};
    const still = sp.keys.filter((k) => f[k] == null || (S.monitor.current(sp.t - 1) && f[k] < S.monitor.current(sp.t - 1)[k]));
    if (!still.length) { S.suspect = null; return; }
    sp.done = true;
    const names = { en: still.map((k) => MU.monitor.NAME[k].en).join(', '), ar: still.map((k) => MU.monitor.NAME[k].ar).join('، ') };
    const summary = { en: 'Suspected deterioration: ' + names.en + ' lost or falling for ≥' + PERSIST_S + ' s (simulated monitor)', ar: 'اشتباه تدهور: ' + names.ar + ' مفقودة أو منخفضة لمدة ≥' + PERSIST_S + ' ث (مونيتر محاكى)' };
    A().engine.store.add({ kind: 'monitor_obs', source: 'monitor', channel: 'feed', data: { summary, suspected: true, keys: still, persistSec: PERSIST_S, feed: MU.vitalsSim.id } });
    if (A().session && !A().session.emergency) offerEmergency({ trigger: 'monitor', text: summary, key: 'emgmon@' + sp.t });
    U().bump();
  }
  function stepMonitor(sec) {
    if (!A().player || !S.monitor) return;
    sec = sec - (A().demoOffset || 0);
    checkSuspect(sec);
    const E = A().engine;
    S.monitor.step(sec).forEach((c) => {
      c.changes.forEach((x) => { S.changed[x.key] = Date.now(); });
      const summary = { en: c.changes.map((x) => MU.monitor.NAME[x.key].en + ' ' + x.from + ' → ' + x.to).join(', '), ar: c.changes.map((x) => MU.monitor.NAME[x.key].ar + ' ' + x.from + ' ← ' + x.to).join('، ') };
      E.store.add({ kind: 'monitor_obs', source: 'monitor', channel: 'feed', data: { summary, changes: c.changes, feed: MU.vitalsSim.id } });
      S.lastChange = { sec: c.t, summary, frame: c.frame };
      const bad = c.changes.filter((x) => x.kind === 'down' || x.kind === 'lost');
      if (bad.length) S.suspect = { t: c.t, keys: bad.map((x) => x.key), summary, done: false };
      else if (S.suspect && !S.suspect.done) S.suspect = null;   // reading recovered before the persistence window: no alert
      U().bump();
    });
  }

  /* ------------------------------------------------------------------ */
  /* Clinical Exception Mode                                             */
  /* ------------------------------------------------------------------ */
  function offer(trigger, o) {
    if (S.offered[o.key]) return; S.offered[o.key] = 1;
    S.offers.push(Object.assign({ trigger }, o)); renderBanner();
  }
  function scanAlerts() {
    const E = A().engine;
    (E.alerts || []).filter((a) => a.ruleId === 'R-ALLERGY').forEach((a) => {
      const se = a.sourceEventIds && a.sourceEventIds[0] ? E.store.get(a.sourceEventIds[0]) : null, drug = se && se.data ? se.data.drug : null;
      offer('allergy', { key: 'alg@' + a.id, drug, detail: a.reason || M('Medication matches the allergy list', 'الدواء يطابق قائمة الحساسية') });
    });
  }
  function bannerHTML() { return '<div id="exBanner"></div>'; }
  function renderBanner() {
    const b = $('exBanner'); if (!b) return;
    if (!S.offers.length) { b.innerHTML = ''; return; }
    while (S.offers.length && S.offers[0].trigger === 'emergency' && A().session && A().session.emergency) S.offers.shift();
    if (!S.offers.length) { b.innerHTML = ''; return; }
    const o = S.offers[0];
    if (o.trigger === 'emergency') return renderEmgOffer(o, b);
    b.innerHTML = '<div class="ex-banner" role="status"><div><b>' + esc(L(MU.exception.TRIGGERS[o.trigger])) + '</b><div class="small">' + esc(L(o.detail || '')) + '</div></div>'
      + '<button class="btn primary sm" id="exOpen">' + esc(L(M('Open Exception Mode', 'فتح وضع الاستثناء'))) + '</button><button class="btn ghost sm" id="exLater">' + esc(L(M('Not now', 'ليس الآن'))) + '</button></div>';
    $('exOpen').onclick = () => { S.offers.shift(); openException(o.trigger, o); renderBanner(); };
    $('exLater').onclick = () => { S.offers.shift(); renderBanner(); renderRing(); };
  }
  /* An OFFER to switch on emergency mode (experimental voice / monitor activation). Never switches it on itself. */
  function offerEmergency(o) {
    if (!A().session || A().session.emergency) return;
    offer('emergency', { key: o.key || ('emg@' + (o.eventId || Date.now())), detail: o.text, source: o.trigger });
  }
  function renderEmgOffer(o, b) {
    const src = o.source === 'monitor' ? M('Monitor change (simulated feed)', 'تغيّر في المونيتر (بث محاكى)') : M('Heard in the room', 'سُمع في الغرفة');
    b.innerHTML = '<div class="ex-banner emg-offer" role="alert"><div><b>' + esc(L(M('Switch to emergency mode?', 'التحويل إلى وضع الطوارئ؟'))) + '</b> ' + tag('exp') + '<div class="small">' + esc(L(src)) + ': ' + esc(L(o.detail || '')) + '</div><div class="tiny muted">' + esc(L(M('Musa’if only suggests this. Nothing changes until a team member confirms.', 'مسعف يقترح فقط. لا يتغير شيء حتى يؤكد أحد أعضاء الفريق.'))) + '</div></div>'
      + '<button class="btn emg-btn sm" id="emgYes">' + esc(L(M('Start emergency mode', 'بدء وضع الطوارئ'))) + '</button><button class="btn ghost sm" id="exLater">' + esc(L(M('Not now', 'ليس الآن'))) + '</button></div>';
    $('emgYes').onclick = () => { S.offers.shift(); renderBanner(); MU.startEmergency(o.source || 'suggested', o.detail || null); };
    $('exLater').onclick = () => { S.offers.shift(); renderBanner(); renderRing(); };
  }
  function openException(trigger, o) {
    o = o || {}; const E = A().engine, sec = Math.round(E.secOf(E.clock.now()));
    const frame = S.monitor && A().player ? S.monitor.current(sec) : null;
    S.ex = MU.exception.build({ trigger, detail: o.detail, sec, patient: E.patient, protocol: E.protocol(), events: E.store.list(() => true), drug: o.drug, frame,
      frameText: frame ? M(MU.monitor.SIGNALS.map((k) => MU.monitor.NAME[k].en + ' ' + MU.monitor.fmt(frame, k)).join(' · '), MU.monitor.SIGNALS.map((k) => MU.monitor.NAME[k].ar + ' ' + MU.monitor.fmt(frame, k)).join(' · ')) : null,
      feedId: MU.vitalsSim ? MU.vitalsSim.id + ' (simulated)' : null, pack: MU.referencePack });
    S.exStep = 0; S.exDone = null; drawDrawer(); renderRing();
  }
  function closeDrawer() { const d = $('exDrawer'); if (d) d.remove(); S.ex = null; if ($('ringSvg')) renderRing(); }
  const STEPS = [M('Event', 'الحدث'), M('Patient context', 'سياق المريض'), M('Plan & deviation', 'الخطة والانحراف'), M('Evidence', 'المراجع'), M('Clinician decision', 'قرار الطبيب'), M('Documented', 'التوثيق')];
  const ST = { found: M('Found', 'وُجد'), none: M('Nothing matching', 'لا يوجد تطابق'), unavailable: M('Unavailable', 'غير متاح') };
  function stepBody(i) {
    const c = S.ex, ar = A().lang === 'ar';
    if (i === 0) return '<p><b>' + esc(L(c.title)) + '</b></p><p class="small">' + esc(L(c.detail || '')) + '</p><p class="small muted">' + esc(L(M('Session time', 'وقت الجلسة'))) + ' <span class="num">' + CK.mmss(c.sec) + '</span></p>';
    if (i === 1) return '<table class="ex-t">' + c.context.map((x) => '<tr' + (x.flag ? ' class="flag"' : '') + '><th>' + esc(L(x.k)) + '</th><td>' + esc(L(x.v)) + (x.missing ? ' ⚠' : '') + '</td><td class="tiny muted">' + esc(L(x.src)) + '</td></tr>').join('') + '</table>'
      + (c.context.length ? '' : '<p class="small muted">' + esc(L(M('No patient profile in this session.', 'لا يوجد ملف مريض في هذه الجلسة.'))) + '</p>');
    if (i === 2) {
      const p = c.position;
      return '<p class="small"><b>' + esc(L(M('Template', 'القالب'))) + ':</b> ' + esc(p.template || L(p.reason) || '—') + '</p>'
        + (p.next ? '<p class="small"><b>' + esc(L(M('Planned next documentation step', 'خطوة التوثيق التالية المخططة'))) + ':</b> ' + esc(L(p.next)) + '</p>' : '')
        + '<p class="ex-disc">' + esc(L(c.discrepancy)) + '</p><p class="tiny muted">' + esc(L(c.deviationNote)) + '</p>';
    }
    if (i === 3) return '<p class="tiny muted">' + esc(L(M('Every known source is searched in order. Unavailable sources are listed, never skipped. Only stored text is shown; nothing is generated.', 'يُبحث في كل مصدر معروف بالترتيب. المصادر غير المتاحة تُعرض ولا تُتجاهل. يُعرض النص المخزّن فقط، ولا يُولَّد شيء.'))) + '</p>'
      + c.evidence.map((x) => '<div class="ev-src ev-' + x.status + '"><div class="ev-h"><b>' + esc(L(x.source)) + '</b><span class="ev-st">' + esc(L(ST[x.status])) + '</span></div>'
        + (x.ref ? '<div class="tiny muted">' + esc(x.ref) + '</div>' : '')
        + (x.docs ? x.docs.map((d) => '<div class="ev-doc"><div class="small"><b>§' + esc(d.section) + ' ' + esc(L(d.title)) + '</b></div><ul>' + d.points.map((pt) => '<li>' + esc(L(pt)) + '</li>').join('') + '</ul></div>').join('')
          : x.items.length ? '<ul class="small">' + x.items.map((it) => '<li>' + esc(L(it)) + '</li>').join('') + '</ul>' : '')
        + '<div class="tiny ev-lim">⚠ ' + esc(L(x.limitation)) + '</div></div>').join('');
    if (i === 4) {
      if (S.exDone) return '<p class="small">' + esc(L(M('Decision documented.', 'تم توثيق القرار.'))) + '</p>';
      return '<p class="small">' + esc(L(c.notice)) + '</p><label class="field"><span>' + esc(L(M('Decision, in the team’s words', 'القرار بكلمات الفريق'))) + '</span><textarea id="exDec" rows="3" dir="auto"></textarea></label>'
        + '<label class="field"><span>' + esc(L(M('Reason', 'السبب'))) + '</span><select id="exReason">' + Object.keys(MU.exception.REASONS).map((k) => '<option value="' + k + '">' + esc(L(MU.exception.REASONS[k])) + '</option>').join('') + '</select></label>'
        + '<label class="field"><span>' + esc(L(M('Decided by (role)', 'صاحب القرار (الدور)'))) + '</span><input id="exBy" type="text" value="' + esc(ar ? 'قائد الفريق' : 'Team leader') + '"></label>'
        + '<button class="btn primary" id="exSave">' + esc(L(M('Document decision', 'توثيق القرار'))) + '</button>';
    }
    if (i === 5) return S.exDone ? '<p><span class="st confirmed"><span class="g">✓</span>' + esc(S.exDone.id) + '</span></p><p class="small">' + esc(LB.describe(S.exDone, A().lang)) + '</p><p class="tiny muted">' + esc(L(c.deviationNote)) + ' ' + esc(L(M('Sources shown are stored with the decision.', 'المصادر المعروضة محفوظة مع القرار.'))) + '</p>'
      : '<p class="small muted">' + esc(L(M('Waiting for the clinician’s decision.', 'بانتظار قرار الطبيب.'))) + '</p>';
    return '';
  }
  function drawDrawer() {
    let d = $('exDrawer');
    if (!d) { d = document.createElement('aside'); d.id = 'exDrawer'; d.className = 'ex-drawer'; d.setAttribute('aria-label', 'Clinical Exception Mode'); document.body.appendChild(d); }
    const c = S.ex;
    d.innerHTML = '<header><div><b>' + esc(L(M('Clinical Exception Mode', 'وضع الاستثناء السريري'))) + '</b> ' + tag('impl') + '</div><button class="btn ghost sm" id="exClose" aria-label="close">✕</button></header>'
      + '<div class="ex-notice">' + esc(L(c.notice)) + '</div>'
      + '<ol class="ex-steps">' + STEPS.map((s, i) => '<li class="' + (i < S.exStep ? 'done' : i === S.exStep ? 'cur' : '') + '"><button data-exs="' + i + '"><span class="n">' + (i + 1) + '</span>' + esc(L(s)) + '</button>' + (i === S.exStep ? '<div class="ex-body">' + stepBody(i) + '</div>' : '') + '</li>').join('') + '</ol>'
      + '<footer>' + (S.exStep < 4 ? '<button class="btn primary" id="exNext">' + esc(L(M('Next', 'التالي'))) + '</button>' : '') + (S.exStep === 5 ? '<button class="btn" id="exClose2">' + esc(L(M('Close', 'إغلاق'))) + '</button>' : '') + '</footer>';
    d.querySelectorAll('[data-exs]').forEach((b) => b.onclick = () => { const i = +b.dataset.exs; if (i <= 4 || S.exDone) { S.exStep = i; drawDrawer(); } });
    $('exClose').onclick = closeDrawer; if ($('exClose2')) $('exClose2').onclick = closeDrawer;
    if ($('exNext')) $('exNext').onclick = () => { S.exStep++; drawDrawer(); };
    if ($('exSave')) $('exSave').onclick = () => {
      try { S.exDone = MU.exception.record(A().engine, S.ex, { decision: $('exDec').value, reason: $('exReason').value, by: $('exBy').value }); S.exStep = 5; U().bump(); drawDrawer(); renderRing(); }
      catch (e) { U().toast(e.message); }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Pre-session plan and plan-vs-actual                                 */
  /* ------------------------------------------------------------------ */
  function ensurePlan() { const E = A().engine; if (!S.plan) S.plan = MU.plan.defaultPlan(E.patient, E.protocol()); return S.plan; }
  function planHTML() {
    const p = ensurePlan();
    return '<details class="panel fold"><summary><h2>' + esc(L(M('Pre-session plan (optional)', 'خطة ما قبل الجلسة (اختياري)'))) + '</h2>' + tag('impl') + '</summary><div class="body stack small">'
      + '<div><b>' + esc(L(M('Protocol template', 'قالب البروتوكول'))) + ':</b> ' + esc(p.protocol || L(M('none selected', 'لم يُختر'))) + '</div>'
      + '<div class="plan-roles">' + p.roles.map((r, i) => '<label><span>' + esc(L(r.label)) + '</span><input data-role="' + i + '" type="text" value="' + esc(r.who) + '" placeholder="' + esc(L(M('name or role', 'الاسم أو الدور'))) + '"></label>').join('') + '</div>'
      + '<div><b>' + esc(L(M('Known risks', 'مخاطر معروفة'))) + ':</b><ul>' + p.risks.map((r) => '<li>' + esc(L(r)) + '</li>').join('') + '</ul></div>'
      + '<div><b>' + esc(L(M('Expected documentation checkpoints', 'نقاط التوثيق المتوقعة'))) + ':</b> ' + MU.plan.STEPS.map((s) => esc(L(s.label))).join(' · ') + '</div>'
      + '<label class="check"><input type="checkbox" id="planOk"' + (p.reviewed ? ' checked' : '') + '><span>' + esc(L(M('Plan reviewed by the team (optional)', 'تمت مراجعة الخطة من الفريق (اختياري)'))) + '</span></label>'
      + '<p class="tiny muted">' + esc(L(M('A documentation structure, not clinical guidance. Deviations are documented, not counted as errors.', 'هيكل توثيق وليس إرشاداً سريرياً. الانحرافات تُوثَّق ولا تُحسب أخطاء.'))) + '</p></div></details>';
  }
  function mountPlan() {
    document.querySelectorAll('[data-role]').forEach((el) => el.onchange = () => { ensurePlan().roles[+el.dataset.role].who = el.value.trim(); });
    if ($('planOk')) $('planOk').onchange = (e) => { ensurePlan().reviewed = e.target.checked; };
  }
  function compareHTML() {
    const E = A().engine, p = ensurePlan(), cmp = MU.plan.compare(p, E.store.list(() => true), E.session.startedAt);
    const cls = { done: 'confirmed', pending: 'pending', not_documented: 'nd' };
    return '<h3>' + esc(L(M('Plan vs actual', 'الخطة مقابل الفعلي'))) + '</h3><table class="ex-t">'
      + cmp.rows.map((r) => '<tr><th>' + esc(L(r.label)) + '</th><td><span class="st ' + cls[r.state] + '">' + esc(L(MU.plan.STATE[r.state])) + '</span></td><td class="num">' + (r.sec == null ? '' : CK.mmss(r.sec)) + '</td></tr>').join('') + '</table>'
      + '<p class="small"><b>' + esc(L(M('Documented deviations', 'انحرافات موثّقة'))) + ' (' + cmp.deviations.length + ')</b></p>'
      + (cmp.deviations.length ? '<ul class="small">' + cmp.deviations.map((e) => '<li><span class="num">' + CK.mmss(E.secOf(e.t)) + '</span> ' + esc(e.data.text) + ' · <i>' + esc(L(MU.exception.REASONS[e.data.reason])) + '</i></li>').join('') + '</ul>' : '')
      + '<p class="tiny muted">' + esc(L(M('"Not documented" means no record was made. It does not mean the step was wrong or missed.', '«غير موثّق» يعني لم يُسجَّل شيء، ولا يعني أن الخطوة خاطئة أو فائتة.'))) + '</p>';
  }

  /* ------------------------------------------------------------------ */
  /* Hooks used by app.js                                                */
  /* ------------------------------------------------------------------ */
  function activeTopHTML() { return bannerHTML(); }
  function ringStripHTML() {
    return '<div class="ls-ring" title="' + esc(L(M('Simulated ceiling light ring. Complements the monitor and device alarms; never replaces them.', 'حلقة ضوء الجهاز السقفي (محاكاة). تُكمّل إنذارات المونيتر والأجهزة ولا تحل محلها.'))) + '"><svg class="ring" id="ringSvg" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="17"/></svg><div><span>' + esc(L(M('Light ring (simulated)', 'حلقة الضوء (محاكاة)'))) + '</span><b id="ringTxt"></b></div></div>';
  }
  function exButtonHTML() { return '<button class="btn ex-btn" id="exManual">⚠ ' + esc(L(M('Unexpected event', 'حدث غير متوقع'))) + '</button>'; }
  function mountActive() {
    if ($('exManual')) $('exManual').onclick = () => openException('team', { detail: M('Reported by the team', 'أبلغ عنه الفريق') });
    renderBanner(); renderRing(); if (S.ex) drawDrawer();
  }
  function tick(sec) { const E = A().engine; if (!E || E.state !== 'active') return; stepMonitor(sec); scanAlerts(); renderMonitor(sec); renderRing(); }
  function onEnd() { const d = $('exDrawer'); if (d) d.remove(); S.ex = null; S.offers = []; }
  function saveReport(E) { try { return MU.archive.save(E, { plan: S.plan, title: E.scenario.id + (A().player ? ' · demo' : '') }); } catch (e) { return null; } }

  /* ------------------------------------------------------------------ */
  /* Saved reports tab                                                   */
  /* ------------------------------------------------------------------ */
  let openId = null;
  function renderReports() {
    const v = $('reportsBody'); if (!v) return;
    const list = MU.archive.list(), cur = openId && MU.archive.get(openId);
    const fmt = (ms) => { try { return new Date(ms).toISOString().replace('T', ' ').slice(0, 16) + ' UTC'; } catch (e) { return ''; } };
    v.innerHTML = '<div class="reports"><div class="col no-print"><section class="panel"><header><h2>' + esc(L(M('Saved reports', 'التقارير المحفوظة'))) + '</h2>' + tag('impl') + '</header><div class="body stack">'
      + '<div class="notice small">' + esc(L(M('Prototype storage in this browser only, plus two synthetic demo sessions. Not hospital-grade medical-record storage: no accounts, encryption or backup. A report is saved when a Code Sheet is signed off; it is a frozen copy with the full history of every entry.', 'تخزين تجريبي في هذا المتصفح فقط، مع جلستين تجريبيتين مصطنعتين. ليس تخزين سجلات طبية بمستوى المستشفى: لا حسابات ولا تشفير ولا نسخ احتياطي. يُحفظ التقرير عند اعتماد ورقة الإنعاش، وهو نسخة ثابتة بكامل تاريخ كل مُدخل.'))) + '</div>'
      + list.map((r) => '<button class="rep' + (r.id === openId ? ' on' : '') + '" data-rep="' + esc(r.id) + '"><b>' + esc(r.title) + '</b>' + (r.demo ? ' <span class="vtag vt-sim">' + esc(L(M('Synthetic demo', 'تجريبي مصطنع'))) + '</span>' : '')
        + '<span class="tiny muted">' + esc(r.id) + ' · ' + esc(fmt(r.startedAt)) + '</span><span class="tiny">' + r.summary.events + ' ' + esc(L(M('entries', 'مُدخلات'))) + ' · ' + r.summary.confirmed + ' ✓ · ' + r.summary.corrected + ' ✎ · ' + r.summary.rejected + ' ✕ · ' + r.summary.decisions + ' ' + esc(L(M('decisions', 'قرارات'))) + '</span></button>').join('')
      + '</div></section></div><div class="sheet-wrap" id="repView">' + (cur ? repViewHTML(cur) : '<div class="empty">' + esc(L(M('Choose a report to open it.', 'يُرجى اختيار تقرير لعرضه.'))) + '</div>') + '</div></div>';
    v.querySelectorAll('[data-rep]').forEach((b) => b.onclick = () => { openId = b.dataset.rep; renderReports(); });
    if (cur) {
      const X = MU.exporter, lang = A().lang, ar = lang === 'ar';
      const done = (fmt) => (r) => { if (r && r.ok && r.method !== 'print') U().toast((ar ? 'تم تصدير ' : 'Exported ') + fmt); };
      const fail = (e) => U().toast((ar ? 'تعذّر التصدير: ' : 'Export failed: ') + e.message);
      $('rJson').onclick = () => X.saveFile(cur.id + '.json', JSON.stringify(cur, null, 2), 'application/json').then(done('JSON')).catch(fail);
      $('rTxt').onclick = () => X.saveFile(cur.id + '.txt', cur.text[lang] || cur.text.en, 'text/plain;charset=utf-8').then(done('TXT')).catch(fail);
      $('rPrint').onclick = () => X.printReport((cur.html[lang] || cur.html.en) + histHTML(cur), { lang, title: cur.id }).catch(fail);
      if ($('rDel')) $('rDel').onclick = () => { MU.archive.remove(cur.id); openId = null; renderReports(); };
    }
  }
  function repViewHTML(r) {
    return '<div class="row no-print rep-acts"><button class="btn primary" id="rPrint">' + esc(L(M('Download PDF', 'تنزيل PDF'))) + '</button><button class="btn" id="rJson">' + esc(L(M('Download JSON', 'تنزيل JSON'))) + '</button><button class="btn" id="rTxt">' + esc(L(M('Download TXT', 'تنزيل TXT'))) + '</button>'
      + (r.demo ? '' : '<button class="btn ghost" id="rDel">' + esc(L(M('Delete from this browser', 'حذف من هذا المتصفح'))) + '</button>') + '</div>'
      + '<p class="tiny muted no-print">' + esc(L(M('PDF opens the print dialog: choose “Save as PDF” (on iPad: Share → Save to Files, or Print → pinch out → Share).', 'زر PDF يفتح نافذة الطباعة، ومنها «حفظ كـ PDF» (في الآيباد: مشاركة ← حفظ في الملفات، أو طباعة ثم تكبير المعاينة بإصبعين ثم مشاركة).'))) + '</p>'
      + (r.html[A().lang] || r.html.en) + histHTML(r);
  }
  function histHTML(r) {
    const hist = r.events.filter((e) => e.history.length > 1 || e.status === 'rejected' || e.status === 'corrected');
    return '<section class="panel rep-hist"><header><h2>' + esc(L(M('Entry history (preserved)', 'تاريخ المُدخلات (محفوظ)'))) + '</h2></header><div class="body small">'
      + hist.map((e) => '<div class="rh"><b>' + esc(e.id) + '</b> ' + esc(LB.describe(e, A().lang)) + '<ol>' + e.history.map((h) => '<li>' + esc(h.action) + (h.by ? ' · ' + esc(h.by) : '') + (h.note ? ' · ' + esc(h.note) : '') + '</li>').join('') + '</ol></div>').join('')
      + '</div></section>';
  }
  function dl(name, data, type) {
    try { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { U().toast(e.message); }
  }

  MU.visionUI = { offerEmergency, ringStripHTML, reset, planHTML, mountPlan, compareHTML, activeTopHTML, monitorHTML, exButtonHTML, mountActive, tick, onEnd, saveReport, openException, ringState };
  MU.reportsView = { render: renderReports };
})();
