/*
 * Musa’if / ui/voice.js – spoken reminders through the browser's own speech synthesis.
 *
 * Honest scope: this is the text-to-speech engine built into the browser / operating system. It is not a
 * conversational AI voice. Quality depends on which voices the device has installed.
 *
 * Rules:
 *  - The spoken language always matches the interface language; the best installed voice for it is chosen
 *    (neural / natural / enhanced voices first, novelty voices never). The user can pick another voice.
 *  - Short, calm phrases. Never more than one announcement at a time; never the same announcement twice
 *    within REPEAT_MS; low-priority reminders are not spoken at all (they stay on screen).
 *  - A higher-priority reminder may replace a lower one that is still speaking; otherwise only the newest
 *    single item waits in the queue.
 *  - While speaking, voice input is ignored (the microphone would hear Musa’if itself).
 */
(function () {
  'use strict';
  const MU = window.MUSAIF;
  const KEY = 'musaif.voice.v2', REPEAT_MS = 60000, GAP_MS = 1200;
  const ok = () => 'speechSynthesis' in window && typeof SpeechSynthesisUtterance === 'function';
  const M = (en, ar) => ({ en, ar });

  const DEF = { on: true, rate: 0.95, volume: 1, voice: { en: '', ar: '' } };
  let cfg = load();
  function load() { try { return Object.assign({}, DEF, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { return Object.assign({}, DEF); } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { /* storage blocked: settings last for this visit */ } }

  /* ---------------- voices ---------------- */
  const NOVELTY = /albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|superstar|trinoids|whisper|wobble|zarvox|deranged|hysterical|pipe organ|fred|junior|ralph|kathy|grandma|grandpa|eddy|flo|reed|rocko|sandy|shelley/i;
  const QUALITY = [[/natural|neural|online/i, 50], [/premium|enhanced|siri/i, 40], [/google/i, 30], [/microsoft/i, 15],
    [/samantha|ava|allison|susan|zoe|daniel|karen|moira|tessa|serena/i, 10], [/maged|majed|tarik|laila|mariam|hamed|zariyah|salma|shakir|hoda|naayf/i, 10]];
  let voices = [];
  function refresh() { voices = ok() ? window.speechSynthesis.getVoices() : []; return voices; }
  function forLang(lang) {
    const p = lang === 'ar' ? 'ar' : 'en';
    return refresh().filter((v) => (v.lang || '').toLowerCase().replace('_', '-').startsWith(p) && !NOVELTY.test(v.name))
      .map((v) => {
        let s = 0; QUALITY.forEach(([re, w]) => { if (re.test(v.name)) s += w; });
        const l = (v.lang || '').toLowerCase();
        if (p === 'en' && /en-(us|gb)/.test(l)) s += 6;
        if (p === 'ar' && /ar-(sa|ae|eg)/.test(l)) s += 6;
        if (v.default) s += 2;
        return { v, s };
      }).sort((a, b) => b.s - a.s).map((x) => x.v);
  }
  function chosen(lang) {
    const list = forLang(lang), want = cfg.voice[lang];
    return (want && list.find((v) => v.voiceURI === want)) || list[0] || null;
  }
  if (ok()) {
    refresh();
    try { window.speechSynthesis.addEventListener('voiceschanged', () => { refresh(); if (MU.voice && MU.voice.onVoices) MU.voice.onVoices(); }); } catch (e) { /* old Safari */ }
  }

  /* ---------------- short spoken phrases ---------------- */
  // priority: 3 medication safety, 2 check, 1 timing reminder, 0 = stays on screen only (never spoken)
  const PHRASE = {
    'R-ALLERGY': [3, (d) => M('Please check. ' + d.en + ' is on the patient’s allergy list.', 'للتحقق. ' + d.ar + ' موجود في قائمة حساسية المريض.')],
    'R-DOSE-CHANGE': [2, () => M('Please check the dose. It differs from the last record.', 'للتحقق من الجرعة. تختلف عن السجل السابق.')],
    'R-UNIT': [2, () => M('Please check. A dose was recorded without a unit.', 'للتحقق. سُجّلت جرعة بدون وحدة.')],
    'R-MED-SOON': [2, () => M('Please check. A repeat dose was recorded early.', 'للتحقق. سُجّل تكرار جرعة مبكراً.')],
    'R-SHOCK-NORHYTHM': [2, () => M('Shock recorded without a rhythm.', 'سُجّلت صدمة بدون إيقاع.')],
    'R-CYCLE': [1, () => M('Reminder. Compression interval reached.', 'تذكير. انتهت فترة الضغطات.')],
    'R-MED-INTERVAL': [1, () => M('Reminder. Repeat medication interval reached.', 'تذكير. انتهت فترة تكرار الدواء.')],
    'R-ORDER-OPEN': [1, () => M('Reminder. An order has no recorded administration yet.', 'تذكير. يوجد أمر بدون إعطاء مسجّل.')],
    'R-ACCESS': [1, () => M('Reminder. No vascular access recorded yet.', 'تذكير. لا يوجد مدخل وريدي مسجّل.')],
    'R-DUP': [1, () => M('Possible duplicate entry.', 'احتمال تسجيل مكرر.')],
    'R-PENDING-AGE': [0, () => M('', '')],
  };
  function phraseFor(alert) {
    const p = PHRASE[alert.ruleId]; if (!p) return { pri: 1, text: M('Reminder. ' + (alert.label && alert.label.en || ''), 'تذكير. ' + (alert.label && alert.label.ar || '')) };
    let drug = M('This medication', 'هذا الدواء');
    try {
      const E = MU.app.engine, ev = alert.sourceEventIds && E.store.get(alert.sourceEventIds[0]);
      if (ev && ev.data && ev.data.drug && MU.labels.DRUG[ev.data.drug]) drug = MU.labels.DRUG[ev.data.drug];
    } catch (e) { /* keep generic */ }
    return { pri: p[0], text: p[1](drug) };
  }

  /* ---------------- queue ---------------- */
  let current = null, pending = null, lastSaid = {}, quietUntil = 0, lastEnd = 0, timer = 0;
  function utter(item) {
    const lang = item.lang, u = new SpeechSynthesisUtterance(item.text);
    const v = chosen(lang);
    u.lang = v ? v.lang : (lang === 'ar' ? 'ar-SA' : 'en-US'); if (v) u.voice = v;
    u.rate = cfg.rate; u.volume = cfg.volume; u.pitch = 1;
    current = item;
    quietUntil = Date.now() + 1200 + item.text.length * 75 / cfg.rate;   // safety net if onend never fires
    const fin = () => { if (current !== item) return; current = null; lastEnd = Date.now(); quietUntil = Date.now() + 400; next(); };
    u.onend = fin; u.onerror = fin;
    window.speechSynthesis.speak(u);
  }
  function next() {
    if (!pending || current) return;
    const wait = Math.max(0, lastEnd + GAP_MS - Date.now());
    clearTimeout(timer);
    timer = setTimeout(() => { const p = pending; pending = null; if (p) utter(p); }, wait);
  }
  /** say(text{en,ar} | string, { pri, key, force }) -> 'spoken'|'queued'|'skipped:<why>' */
  function say(text, o) {
    o = o || {};
    if (!ok()) return 'skipped:unsupported';
    if (!cfg.on && !o.force) return 'skipped:off';
    const lang = MU.app ? MU.app.lang : 'en';
    const s = typeof text === 'string' ? text : (text[lang] || text.en);
    if (!s) return 'skipped:empty';
    const pri = o.pri == null ? 1 : o.pri;
    if (pri <= 0 && !o.force) return 'skipped:low';
    const key = o.key || s;
    if (!o.force && lastSaid[key] && Date.now() - lastSaid[key] < REPEAT_MS) return 'skipped:repeat';
    lastSaid[key] = Date.now();
    const item = { text: s, lang, pri, key };
    if (current) {
      if (pri > current.pri) { pending = item; current = null; window.speechSynthesis.cancel(); next(); return 'spoken'; }
      if (!pending || pri >= pending.pri) pending = item;     // keep only one waiting item, the most important
      return 'queued';
    }
    pending = item; next(); return 'spoken';
  }
  function speakAlerts(list) {
    if (!list || !list.length) return;
    const best = list.map((a) => Object.assign({ a }, phraseFor(a))).sort((x, y) => y.pri - x.pri)[0];
    return say(best.text, { pri: best.pri, key: best.a.ruleId + ':' + (best.a.sourceEventIds || []).join(',') });
  }
  function test() {
    const lang = MU.app ? MU.app.lang : 'en';
    if (!ok()) return { ok: false, why: 'unsupported' };
    const v = chosen(lang);
    window.speechSynthesis.cancel(); current = null; pending = null;
    say(M('This is the Musa’if voice. Reminders will sound like this.', 'هذا صوت مسعف. ستُقال التذكيرات بهذا الشكل.'), { pri: 3, force: true, key: 'test:' + Date.now() });
    return { ok: true, voice: v ? v.name : null, lang };
  }
  function stop() { if (ok()) window.speechSynthesis.cancel(); current = null; pending = null; clearTimeout(timer); }

  /* ---------------- settings panel (used in Prepare and in the live session) ---------------- */
  function panelHTML() {
    const ar = MU.app && MU.app.lang === 'ar', T = (en, a) => (ar ? a : en), esc = MU.ui.esc;
    if (!ok()) return '<p class="small muted">' + esc(T('This browser has no speech output. Reminders stay on screen.', 'هذا المتصفح لا يدعم الإخراج الصوتي. تبقى التذكيرات على الشاشة.')) + '</p>';
    const lang = ar ? 'ar' : 'en', list = forLang(lang), cur = chosen(lang);
    const nm = cur ? cur.name + ' · ' + cur.lang : T('no voice for this language', 'لا يوجد صوت لهذه اللغة');
    return '<div class="voice-set">'
      + '<div class="row" style="flex-wrap:wrap;gap:10px;align-items:center"><label class="check" style="margin:0"><input type="checkbox" id="vOn"' + (cfg.on ? ' checked' : '') + '><span>' + esc(T('Speak important reminders', 'نطق التذكيرات المهمة')) + '</span></label>'
      + '<button class="btn sm" id="vTest" type="button">▶ ' + esc(T('Test voice', 'تجربة الصوت')) + '</button></div>'
      + (list.length ? '' : '<p class="small warn">' + esc(T('No English voice is installed on this device.', 'لا يوجد صوت عربي مثبّت على هذا الجهاز. يمكن إضافته من إعدادات الجهاز (الكلام / المحتوى المنطوق)، أو استخدام Chrome أو Edge.')) + '</p>')
      + '<details class="fold-sm"><summary>' + esc(T('Voice, speed and volume', 'الصوت والسرعة ومستوى الصوت')) + ' · <span class="tiny">' + esc(nm) + ' · ' + cfg.rate.toFixed(2) + '× · ' + Math.round(cfg.volume * 100) + '%</span></summary><div class="stack" style="margin-top:8px">'
      + (list.length ? '<label class="field"><span>' + esc(T('Voice (English)', 'الصوت (العربية)')) + '</span><select id="vVoice">' + list.map((v) => '<option value="' + esc(v.voiceURI) + '"' + (cur && v.voiceURI === cur.voiceURI ? ' selected' : '') + '>' + esc(v.name + ' · ' + v.lang) + '</option>').join('') + '</select></label>' : '')
      + '<div class="grid2"><label class="field"><span>' + esc(T('Speed', 'السرعة')) + ' <b id="vRateV">' + cfg.rate.toFixed(2) + '×</b></span><input type="range" id="vRate" min="0.7" max="1.3" step="0.05" value="' + cfg.rate + '"></label>'
      + '<label class="field"><span>' + esc(T('Volume', 'مستوى الصوت')) + ' <b id="vVolV">' + Math.round(cfg.volume * 100) + '%</b></span><input type="range" id="vVol" min="0.2" max="1" step="0.05" value="' + cfg.volume + '"></label></div>'
      + '<p class="tiny muted">' + esc(T('Browser speech engine, not an AI voice. One reminder at a time, the most important first, no repeats within a minute. Low-priority reminders stay on screen only.', 'محرّك النطق في المتصفح، وليس صوت ذكاء اصطناعي. تذكير واحد في كل مرة، الأهم أولاً، دون تكرار خلال دقيقة. التذكيرات الأقل أهمية تبقى على الشاشة فقط.')) + '</p></div></details></div>';
  }
  function mountPanel(el) {
    if (!el) return;
    el.innerHTML = panelHTML();
    const q = (id) => el.querySelector('#' + id);
    if (q('vOn')) q('vOn').onchange = (e) => { cfg.on = e.target.checked; save(); if (!cfg.on) stop(); };
    if (q('vVoice')) q('vVoice').onchange = (e) => { cfg.voice[MU.app.lang === 'ar' ? 'ar' : 'en'] = e.target.value; save(); };
    if (q('vRate')) q('vRate').oninput = (e) => { cfg.rate = +e.target.value; q('vRateV').textContent = cfg.rate.toFixed(2) + '×'; save(); };
    if (q('vVol')) q('vVol').oninput = (e) => { cfg.volume = +e.target.value; q('vVolV').textContent = Math.round(cfg.volume * 100) + '%'; save(); };
    if (q('vTest')) q('vTest').onclick = () => { const r = test(); if (!r.voice) MU.ui.toast(MU.app.lang === 'ar' ? 'لا يوجد صوت لهذه اللغة على هذا الجهاز' : 'No voice for this language on this device'); };
    MU.voice.onVoices = () => { if (document.body.contains(el)) mountPanel(el); };
  }

  MU.voice = {
    panelHTML, mountPanel,
    supported: ok, voicesFor: forLang, chosen, say, speakAlerts, test, stop, phraseFor, PHRASE,
    get speaking() { return !!current || (ok() && window.speechSynthesis.speaking); },
    get quietUntil() { return quietUntil; },
    get settings() { return JSON.parse(JSON.stringify(cfg)); },
    set(k, v) { if (k === 'voice') cfg.voice[v.lang] = v.uri; else cfg[k] = v; save(); },
    onVoices: null,
  };
})();
