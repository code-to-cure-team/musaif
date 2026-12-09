/* Musa’if / inputs/inputs-ui.js – connects the mic and camera adapters to the RESUS screen. */
(function () {
  'use strict';
  const MU = window.MUSAIF;
  const $ = (id) => document.getElementById(id);
  let mic = null, cam = null, bars = [], lastDetail = { mic: '', stt: '', cam: '' };

  const U = () => MU.ui; const A = () => MU.app;
  const t = (k) => U().t(k);

  function init() {
    mic = MU.mic.createMic({
      onCapture: (s, d) => { A().mic.state = s; lastDetail.mic = d || ''; lastDetail.micBad = s === 'error' || s === 'denied' || s === 'unavailable'; refresh(); if (d && (s === 'error' || s === 'denied' || s === 'unavailable')) U().toast(t('mic') + ': ' + d); },
      onStt: (s, d) => { const bad = ['error', 'denied', 'nodevice', 'service', 'unavailable'].includes(s); A().mic.stt = s; A().mic.sttDetail = d || ''; lastDetail.stt = d || ''; lastDetail.sttBad = bad; refresh(); },
      onLevel: (v) => drawLevel(v),
      onPartial: (txt) => { const p = $('partial'); if (p) { p.textContent = txt ? '… ' + txt : ''; p.setAttribute('dir', 'auto'); } },
      onFinal: (txt, conf, channel) => {
        const app = A();
        if (app.engine && app.engine.state === 'active') MU.handleTranscript(txt, { source: 'voice', channel, sttConfidence: conf });
        else U().toast((app.lang === 'ar' ? 'سُمع (لا توجد جلسة نشطة – لم يُسجَّل): ' : 'Heard (no active session – not logged): ') + txt);
      },
      onSupport: (ok) => { A().mic.supported = ok; refresh(); },
    });
    A().mic.supported = mic.sttSupported;
    A().mic.state = mic.capture;
    A().mic.stt = mic.sttSupported ? 'off' : 'unavailable';
    cam = MU.camera.createCamera({
      onState: (s, d) => { A().cam.state = s; lastDetail.cam = d || ''; lastDetail.camBad = s === 'error' || s === 'denied' || s === 'unavailable'; refresh(); if (d && (s === 'error' || s === 'denied' || s === 'unavailable')) U().toast(t('camera') + ': ' + d); },
      onZone: (z) => {
        const box = document.querySelector('.cam .zone'); if (box) box.classList.toggle('active', z === 'active');
        const zl = $('zoneLabel'); if (zl) zl.textContent = t('cam_zone') + ': ' + (z === 'active' ? t('zone_active') : t('zone_quiet'));
        if (A().cam.log && A().engine && A().engine.state === 'active') { A().engine.addVision(z); U().bump(); }
      },
    });
    A().cam.state = cam.state;
  }

  const levels = new Array(40).fill(0);
  function drawLevel(v) {
    levels.shift(); levels.push(v);
    if (!bars.length || !bars[0].isConnected) return;
    for (let i = 0; i < bars.length; i++) bars[i].style.height = Math.max(3, Math.round(levels[i] * 34)) + 'px';
  }

  function refresh() {
    const app = A(); if (!app) return;
    const mp = $('micPill'), cp = $('camPill');
    if (mp) mp.innerHTML = U().pill(app.mic.state, t('st_' + app.mic.state)).replace('pill ', 'pill onlight ');
    if (cp) cp.innerHTML = U().pill(app.cam.state, t('st_' + app.cam.state)).replace('pill ', 'pill onlight ');
    const lb = $('bListen');
    if (lb) { lb.textContent = mic.listening ? t('mic_stop') : t('mic_listen'); lb.className = 'btn ' + (mic.listening ? 'danger solid' : 'primary'); }
    const ml = $('micLevel'); if (ml) ml.classList.toggle('on', app.mic.state === 'live');
    const md = $('micDetail'); if (md) { md.innerHTML = (lastDetail.mic ? '<span style="color:' + (lastDetail.micBad ? 'var(--alert)' : 'var(--muted)') + '">' + U().esc((lastDetail.micBad ? '' : (app.lang === 'ar' ? 'الجهاز: ' : 'Device: ')) + lastDetail.mic) + '</span><br>' : '') + (lastDetail.stt && lastDetail.sttBad ? '<span style="color:var(--alert)">' + U().esc(lastDetail.stt) + '</span>' : ''); }
    const cb = $('bCam'); if (cb) cb.textContent = cam.stream ? t('cam_stop') : t('cam_start');
    const cd = $('camDetail'); if (cd) { cd.textContent = (lastDetail.cam && !lastDetail.camBad ? (app.lang === 'ar' ? 'الجهاز: ' : 'Device: ') : '') + lastDetail.cam; cd.style.color = lastDetail.camBad ? 'var(--alert)' : 'var(--muted)'; }
    const ph = $('camPh'); if (ph) ph.hidden = !!cam.stream;
    const rec = $('camRec'); if (rec) rec.hidden = !cam.stream;
    MU.ui.renderHealth();
    if (app.engine && app.engine.state === 'setup' && app.tab === 'resus' && MU.ui.renderChecks) MU.ui.renderChecks();
  }

  function mount() {
    const app = A();
    const sttOk = mic.sttSupported;
    $('micBody').innerHTML = '<div class="row"><button class="btn primary" id="bListen">' + U().esc(t('mic_listen')) + '</button>'
      + '<label class="field grow" style="gap:2px"><span class="tiny muted">' + U().esc(t('stt_lang')) + '</span><select id="sttLang"><option value="en-US">English (en-US)</option><option value="ar-SA">العربية (ar-SA)</option></select></label></div>'
      + '<div class="mic-level" id="micLevel" aria-label="' + U().esc(t('level')) + '"></div>'
      + '<p class="tiny muted">' + U().esc(sttOk ? t('mic_note_ws') : t('mic_note_none')) + '</p><p class="tiny" id="micDetail"></p>'
      + '<button class="btn sm" id="bDiag">' + U().esc(app.lang === 'ar' ? 'فحص الميكروفون' : 'Check microphone') + '</button><div id="diagBox"></div>';
    $('bDiag').onclick = () => diagnose($('diagBox'));
    const ml = $('micLevel'); bars = [];
    for (let i = 0; i < 40; i++) { const b = document.createElement('i'); ml.appendChild(b); bars.push(b); }
    $('sttLang').value = app.mic.lang = (app.mic.lang && app.mic.lang.slice(0, 2) === app.lang ? app.mic.lang : (app.lang === 'ar' ? 'ar-SA' : 'en-US'));
    $('sttLang').addEventListener('change', (e) => { app.mic.lang = e.target.value; mic.setLang(e.target.value); });
    $('bListen').addEventListener('click', async () => {
      if (mic.listening) { mic.stopListening(); refresh(); return; }
      if (mic.sttSupported && !app.sttConsent) return sttConsent(async () => { await mic.startListening($('sttLang').value); refresh(); });
      await mic.startListening($('sttLang').value);
      refresh();
    });

    $('camBody').innerHTML = '<div class="cam" id="camBox"><span id="camPh">' + U().esc(t('cam_off_note')) + '</span><video id="camVideo" muted playsinline></video><div class="zone' + (cam.zone === 'active' ? ' active' : '') + '"' + (app.cam.zone ? '' : ' hidden') + '></div>'
      + '<span class="zl" id="zoneLabel"' + (app.cam.zone ? '' : ' hidden') + '>' + U().esc(t('cam_zone') + ': ' + t(cam.zone === 'active' ? 'zone_active' : 'zone_quiet')) + '</span><span class="rec" id="camRec" hidden>● ' + U().esc(t('st_live')) + '</span></div>'
      + '<div class="row" style="margin-top:10px"><button class="btn" id="bCam">' + U().esc(t('cam_start')) + '</button></div>'
      + '<p class="tiny" style="margin-top:10px;color:var(--muted)"><b>' + U().esc(app.lang === 'ar' ? 'النطاق:' : 'Scope:') + '</b> ' + U().esc(t('cam_what')) + '</p>'
      + '<label class="check small" style="margin-top:10px;font-weight:600"><input type="checkbox" id="zoneOn"' + (app.cam.zone ? ' checked' : '') + '><span>' + U().esc(t('cam_zone')) + '<br><span class="tiny muted" style="font-weight:400">' + U().esc(t('cam_zone_d')) + '</span></span></label>'
      + '<label class="check small" style="margin-top:8px;font-weight:600"><input type="checkbox" id="zoneLog"' + (app.cam.log ? ' checked' : '') + (app.cam.zone ? '' : ' disabled') + '><span>' + U().esc(t('cam_log')) + '</span></label>'
      + '<p class="tiny" id="camDetail"></p>';
    cam.attach($('camVideo'));
    $('bCam').addEventListener('click', async () => { if (cam.stream) cam.stop(); else await cam.start($('camVideo')); refresh(); });
    $('zoneOn').addEventListener('change', (e) => {
      app.cam.zone = e.target.checked; cam.setZone(app.cam.zone);
      document.querySelector('.cam .zone').hidden = !app.cam.zone; $('zoneLabel').hidden = !app.cam.zone; $('zoneLog').disabled = !app.cam.zone;
      if (!app.cam.zone) { app.cam.log = false; $('zoneLog').checked = false; }
    });
    $('zoneLog').addEventListener('change', (e) => { app.cam.log = e.target.checked; });
    refresh();
  }

  /* One-time (per page load) confirmation that speech audio may be processed outside this device. */
  function sttConsent(onOk) {
    const esc = U().esc;
    U().modal('<h2>' + esc(t('stt_consent_title')) + '</h2><p>' + esc(t('stt_consent_body')) + '</p><p class="tiny muted">' + esc(t('stt_consent_note')) + '</p>'
      + '<div class="acts"><button class="btn" data-x>' + esc(t('stt_consent_cancel')) + '</button><button class="btn primary" data-ok>' + esc(t('stt_consent_ok')) + '</button></div>', (m, close) => {
      m.querySelector('[data-x]').onclick = close;
      m.querySelector('[data-ok]').onclick = () => { A().sttConsent = true; close(); onOk(); };
    });
  }
  /* Device tests: open, measure, release. Results stay visible in the setup panel. */
  async function testMic() {
    const app = A(); app.check = app.check || {};
    app.check.mic = { ok: false };
    const peak = await mic.test(3000);
    if (peak != null) app.check.mic = { ok: true, peak: Math.round(peak * 100) };
    else app.check.mic = { ok: false, detail: lastDetail.mic };
    refresh();
  }
  async function testCam() {
    const app = A(); app.check = app.check || {};
    app.check.cam = { ok: false };
    const ok = await cam.start(null);
    if (!ok) { app.check.cam = { ok: false, detail: lastDetail.cam }; refresh(); return; }
    setTimeout(() => {
      if (!(app.engine && app.engine.state === 'active')) cam.stop();
      app.check.cam = { ok: true }; refresh();
    }, 1500);
  }
  /* voice-first: start listening in the interface language (called from Start session / the Listen button) */
  async function listen(lang) {
    const app = A(); app.mic.lang = lang || (app.lang === 'ar' ? 'ar-SA' : 'en-US');
    if ($('sttLang')) $('sttLang').value = app.mic.lang;
    await mic.startListening(app.mic.lang); refresh();
  }
  function stopListening() { if (mic && mic.listening) mic.stopListening(); }
  /* Session end: release every capture device, microphone and camera. */
  function stopAll() { stopListening(); if (cam && cam.stream) cam.stop(); refresh(); }

  /* Explicit diagnostic (button click only). Stops listening, opens a short test stream, stops it. */
  async function diagnose(box) {
    const ar = A().lang === 'ar', T = (en, a) => (ar ? a : en), esc = U().esc;
    if (box) box.innerHTML = '<p class="small muted">' + esc(T('Testing… allow the microphone if the browser asks.', 'جارٍ الفحص… يُرجى السماح بالميكروفون إذا طلب المتصفح.')) + '</p>';
    const r = await mic.diagnose(); refresh();
    const row = (ok, txt) => '<li class="' + (ok === true ? 'ok' : ok === false ? 'bad' : 'warn') + '">' + (ok === true ? '✓ ' : ok === false ? '✕ ' : '! ') + esc(txt) + '</li>';
    const fileWarn = r.protocol === 'file:';
    const html = '<ul class="diag">'
      + row(r.secure && !fileWarn ? true : fileWarn ? null : false, r.secure && !fileWarn ? T('Secure page (' + r.protocol.replace(':', '') + ')', 'صفحة آمنة (' + r.protocol.replace(':', '') + ')') : fileWarn ? T('Opened as a local file. Chrome may block speech recognition here: use the https site.', 'الصفحة مفتوحة كملف محلي، وقد يمنع Chrome التعرف على الكلام. يُفضَّل فتح الموقع عبر https.') : T('Page is not secure (https needed)', 'الصفحة غير آمنة (يلزم https)'))
      + row(r.speechApi, r.speechApi ? T('Speech recognition supported by this browser', 'المتصفح يدعم التعرف على الكلام') : T('No speech recognition in this browser. Use Chrome or Edge.', 'المتصفح لا يدعم التعرف على الكلام. يُفضَّل Chrome أو Edge.'))
      + row(r.granted, r.granted ? T('Microphone permission granted', 'تم منح إذن الميكروفون') : (r.error && /NotAllowed|Security/.test(r.error) ? T('Permission denied. Chrome: icon left of the address bar → Site settings → Microphone → Allow, then test again.', 'الإذن مرفوض. في Chrome: الأيقونة يسار شريط العنوان ← إعدادات الموقع ← الميكروفون ← السماح، ثم إعادة الفحص.') : T('Microphone could not be opened: ', 'تعذّر فتح الميكروفون: ') + (r.error || '')))
      + (r.devices != null ? row(r.devices > 0, r.devices > 0 ? T(r.devices + ' audio input device(s) found', 'عدد أجهزة الإدخال الصوتي: ' + r.devices) + (r.deviceLabel ? ' · ' + r.deviceLabel : '') : T('No audio input device found', 'لا يوجد جهاز إدخال صوتي')) : '')
      + (r.peak != null ? row(r.peak > 0.04 ? true : null, r.peak > 0.04 ? T('Sound detected', 'تم التقاط صوت') : T('No sound detected in 2 s. Check mute or the input device.', 'لم يُلتقط صوت خلال ثانيتين. يُرجى التحقق من كتم الصوت أو جهاز الإدخال.')) : '')
      + (r.lastSpeechError ? row(false, T('Last speech-recognition error: ', 'آخر خطأ في التعرف على الكلام: ') + r.lastSpeechError) : '')
      + '</ul><p class="tiny muted">' + esc(T('A working microphone does not guarantee speech recognition: Chrome sends audio to its online speech service. Test stream closed.', 'نجاح الميكروفون لا يضمن عمل التعرف على الكلام، فـ Chrome يرسل الصوت لخدمته عبر الإنترنت. تم إغلاق بث الفحص.')) + '</p>';
    if (box) box.innerHTML = html;
    return r;
  }
  MU.inputs = { init, mount, listen, diagnose, testMic, testCam, stopListening, stopAll, get mic() { return mic; }, get cam() { return cam; } };
})();
