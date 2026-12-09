/*
 * Musa’if / recognition/nlu.js
 * Constrained bilingual (English + Arabic) command recognition.
 *
 * Derived from the HALO prototype parser, with the safety changes from the audit:
 *   - a medication MENTION is never treated as an administration;
 *     only explicit administration wording yields status 'administration_stated'; preparation wording
 *     ('prepare', 'draw up', 'get … ready', «جهّز», «حضّر») yields 'preparation', never an order or an administration,
 *     and even that still needs human confirmation downstream;
 *   - negation ("don't give", "no shock", "لا تعطون") suppresses the event;
 *   - questions ("did we give epi?", "هل اعطيناه؟") produce no events;
 *   - spoken relative times ("2 minutes ago") are never read as doses;
 *   - each drug is bound only to the dose spoken next to it;
 *   - no doses or units are ever assumed;
 *   - the parser never starts a session by itself.
 *
 * Pure functions, no dependencies. Works in Node and the browser (MUSAIF.nlu).
 * Input : transcript string.  Output: { lang, norm, events[], flags{}, confidence }
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).nlu = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* Normalisation                                                       */
  /* ------------------------------------------------------------------ */
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  function norm(input) {
    let s = String(input == null ? '' : input);
    s = s.replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)));
    s = s.replace(/٫/g, '.');
    s = s.replace(/[ً-ٰٟـ]/g, '');
    s = s.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '');
    s = s.toLowerCase();
    s = s.replace(/['’`]/g, '');                 // don't -> dont, it's -> its
    s = s.replace(/[-_/]/g, ' ');
    s = s.replace(/(?<!\d)\.|\.(?!\d)/g, ' ');
    s = s.replace(/[,;:!?؟،"()\[\]{}]/g, ' ');
    s = s.replace(/(\d)([^\d\s.])/g, '$1 $2').replace(/([^\d\s.])(\d)/g, '$1 $2');
    return s.replace(/\s+/g, ' ').trim();
  }
  function detectLang(raw) {
    const ar = (String(raw).match(/[؀-ۿ]/g) || []).length;
    const en = (String(raw).match(/[A-Za-z]/g) || []).length;
    if (!ar && !en) return 'en';
    return ar >= en ? 'ar' : 'en';
  }

  /* ------------------------------------------------------------------ */
  /* Number words -> digits                                              */
  /* ------------------------------------------------------------------ */
  const EN_NUM = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
    ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
    seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
    sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  };
  const AR_NUM_RAW = {
    'صفر': 0, 'واحد': 1, 'واحده': 1, 'اثنين': 2, 'اثنان': 2, 'اتنين': 2, 'ثنتين': 2,
    'ثلاثه': 3, 'ثلاث': 3, 'تلاته': 3, 'اربعه': 4, 'اربع': 4, 'خمسه': 5, 'خمس': 5,
    'سته': 6, 'ست': 6, 'سبعه': 7, 'سبع': 7, 'ثمانيه': 8, 'ثماني': 8, 'ثمان': 8,
    'تسعه': 9, 'تسع': 9, 'عشره': 10, 'عشر': 10,
    'عشرين': 20, 'ثلاثين': 30, 'اربعين': 40, 'خمسين': 50, 'ستين': 60, 'سبعين': 70,
    'ثمانين': 80, 'تسعين': 90,
    'ميه': 100, 'مايه': 100, 'مئه': 100, 'ميتين': 200, 'مايتين': 200, 'مئتين': 200,
    'ثلاثميه': 300, 'ثلاثمايه': 300, 'تلتميه': 300, 'ثلاثمية': 300, 'اربعميه': 400, 'خمسميه': 500, 'الف': 1000,
  };
  const AR_NUM = {};
  Object.keys(AR_NUM_RAW).forEach((k) => { AR_NUM[norm(k)] = AR_NUM_RAW[k]; });

  function numVal(tok) {
    if (/^\d+(\.\d+)?$/.test(tok)) return { v: parseFloat(tok), kind: 'digit' };
    if (tok in EN_NUM) return { v: EN_NUM[tok], kind: 'en' };
    if (tok === 'hundred') return { v: 100, kind: 'enh' };
    if (tok in AR_NUM) return { v: AR_NUM[tok], kind: 'ar' };
    return null;
  }
  // Arabic 11–19 are two words ("احدى عشر" = 11). Join them first so "عشر" is not read as a separate 10.
  const AR_TEEN = { 'احد': 1, 'احدي': 1, 'اثنا': 2, 'اثني': 2, 'اثنين': 2, 'ثلاث': 3, 'ثلاثه': 3, 'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5, 'ست': 6, 'سته': 6, 'سبع': 7, 'سبعه': 7, 'ثمان': 8, 'ثماني': 8, 'ثمانيه': 8, 'تسع': 9, 'تسعه': 9 };
  const AR_TEEN_N = {}; Object.keys(AR_TEEN).forEach((k) => { AR_TEEN_N[norm(k)] = AR_TEEN[k]; });
  const TEN_N = [norm('عشر'), norm('عشره'), norm('عشرة')];
  function wordsToDigits(s) {
    {
      const tk = s.split(' '), o = [];
      for (let k = 0; k < tk.length; k++) {
        if (AR_TEEN_N[tk[k]] != null && k + 1 < tk.length && TEN_N.includes(tk[k + 1])) { o.push(String(10 + AR_TEEN_N[tk[k]])); k++; } else o.push(tk[k]);
      }
      s = o.join(' ');
    }
    const toks = s.split(' ');
    const out = [];
    let i = 0;
    while (i < toks.length) {
      const t = toks[i];
      const nv = numVal(t);
      if (!nv && t.length > 2 && t[0] === 'و' && numVal(t.slice(1))) { out.push('و'); toks[i] = t.slice(1); continue; }
      if (!nv || nv.kind === 'digit') { out.push(t); i++; continue; }
      let cur = 0, j = i, used = false;
      while (j < toks.length) {
        const tk = toks[j];
        const v = numVal(tk);
        if (!v && (tk === 'and' || tk === 'و') && j + 1 < toks.length) {
          const nx = numVal(toks[j + 1]);
          if (nx && nx.kind !== 'digit') { j++; continue; }
        }
        if (!v && tk.length > 2 && tk[0] === 'و' && numVal(tk.slice(1))) { toks[j] = tk.slice(1); continue; }
        if (!v || v.kind === 'digit') break;
        const prev = j > i ? numVal(toks[j - 1]) : null;
        if (v.kind === 'enh') cur = (cur || 1) * 100;
        else if (v.kind === 'en' && v.v >= 20 && cur >= 1 && cur <= 9 && prev && prev.kind === 'en' && prev.v === cur) cur = cur * 100 + v.v; // "one fifty" = 150
        else cur += v.v;
        used = true; j++;
      }
      if (used) { out.push(String(cur)); i = j; } else { out.push(t); i++; }
    }
    return out.join(' ');
  }

  /* ------------------------------------------------------------------ */
  /* Pattern helpers                                                     */
  /* ------------------------------------------------------------------ */
  const reCache = new Map();
  function rx(list, ar, flags) {
    const key = (ar ? 'a:' : 'e:') + (flags || '') + list.join('|');
    if (reCache.has(key)) return reCache.get(key);
    const alts = list.map(norm).sort((a, b) => b.length - a.length).map(escapeRe).join('|');
    const re = ar
      ? new RegExp('(^|\\s)[وبفل]?(?:ال)?(?:' + alts + ')\\S{0,2}(?=\\s|$)', flags || '')
      : new RegExp('(^|\\s)(?:' + alts + ')(?=\\s|$)', flags || '');
    reCache.set(key, re);
    return re;
  }
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function test(text, en, ar) {
    return !!((en && rx(en, false).test(text)) || (ar && rx(ar, true).test(text)));
  }
  /** All match spans [{start,end}] for a vocabulary in text. */
  function spans(text, en, ar) {
    const out = [];
    [[en, false], [ar, true]].forEach(([list, isAr]) => {
      if (!list) return;
      const re = rx(list, isAr, 'g');
      re.lastIndex = 0;
      let m;
      while ((m = re.exec(text))) {
        const start = m.index + m[1].length;
        out.push({ start, end: m.index + m[0].length });
        if (re.lastIndex === m.index) re.lastIndex++;
      }
    });
    return out.sort((a, b) => a.start - b.start);
  }
  function firstSpan(text, en, ar) { const s = spans(text, en, ar); return s.length ? s[0] : null; }

  /* ------------------------------------------------------------------ */
  /* Vocabulary                                                          */
  /* ------------------------------------------------------------------ */
  const DRUGS = {
    epinephrine: {
      en: ['epi', 'epinephrine', 'epinephrin', 'adrenaline', 'adrenalin'],
      ar: ['ادرينالين', 'ادرنالين', 'ادرينالن', 'ابينفرين', 'ابي نفرين', 'ايبينفرين', 'ايبي', 'ابينفرن'],
    },
    amiodarone: {
      en: ['amiodarone', 'amiodaron', 'amio', 'cordarone', 'amiadarone'],
      ar: ['اميودارون', 'اميودارن', 'اميو', 'اميدارون', 'كوردارون', 'اميودرون'],
    },
    lidocaine: { en: ['lidocaine', 'lidocain', 'lignocaine'], ar: ['ليدوكايين', 'ليدوكاين', 'ليدوكين', 'ليدو'] },
    bicarbonate: { en: ['bicarb', 'bicarbonate', 'sodium bicarb', 'sodium bicarbonate'], ar: ['بيكربونات', 'بيكاربونات', 'بيكرب'] },
    calcium: { en: ['calcium', 'calcium chloride', 'calcium gluconate'], ar: ['كالسيوم'] },
    magnesium: { en: ['magnesium', 'mag sulfate', 'mag sulphate'], ar: ['ماغنيسيوم', 'مغنيسيوم', 'ماغنيزيوم'] },
  };
  const FUZZY_EN = ['epinephrine', 'amiodarone', 'lidocaine', 'bicarbonate', 'magnesium', 'calcium'];

  // Explicit administration wording only. Bare "in" is handled separately (end of utterance only).
  const ADMIN_EN = ['given', 'gave', 'pushed', 'administered', 'has been given', 'was given', 'delivered', 'flushed'];
  // "in" / "is in" / "went in" count only at the very end of the utterance ("epi 1 mg in"), never "epi is in the cart"
  const ADMIN_END_RE = /(^|\s)(?:is |its |went |it went )?in$/;
  const ADMIN_AR = ['انعطي', 'انعطى', 'انعطت', 'اعطيناه', 'اعطيته', 'عطيناه', 'عطيته', 'اعطينا', 'عطينا', 'انحط', 'حطيناه', 'حطيته', 'تم اعطاء', 'تم اعطاوه', 'دخل', 'دخلت'];
  const ADMIN_WEAK_AR = ['تم'];   // "done" – accepted, but at lower confidence
  // «تم» must be the whole word: the Arabic suffix allowance would otherwise read «تمام» ("okay") as "done"
  const weakAdmin = (s) => /(^|\s)و?تم(?=\s|$)/.test(s);
  const ORDER_EN = ['give', 'push', 'get', 'need', 'order', 'lets', 'hang', 'next dose'];
  const ORDER_AR = ['اعطو', 'اعطي', 'اعطوه', 'اعطيه', 'حطو', 'حط', 'ابي', 'ابغي', 'نبي', 'هاتو', 'جيبو', 'عطو', 'عطوه'];
  // preparation: getting a medication ready is NOT an order to give it and never an administration
  const PREP_EN = ['prepare', 'preparing', 'prepared', 'draw up', 'drawing up', 'drawn up', 'prep', 'pull up', 'ready', 'get ready', 'set up'];
  const PREP_AR = ['جهز', 'جهزو', 'جهزوا', 'جهزي', 'نجهز', 'حضر', 'حضرو', 'حضروا', 'حضري', 'نحضر', 'جاهز', 'جاهزه', 'تجهزون', 'تحضرون', 'تجهز', 'تحضر'];

  const NEG_EN = ['dont', 'do not', 'no', 'not', 'never', 'hold', 'hold off', 'cancel', 'didnt', 'did not', 'havent', 'have not', 'hasnt', 'has not', 'wasnt', 'was not', 'without', 'stop giving', 'nobody', 'none'];
  const NEG_AR = ['لا', 'ما', 'مو', 'مب', 'ماهو', 'بدون', 'الغو', 'الغي', 'ولا', 'مافي', 'مافيه', 'لسا ما', 'للحين ما', 'بلاش'];
  const NEG_AFTER_EN = ['not given', 'not yet', 'wasnt given', 'not delivered', 'not back', 'not in', 'canceled', 'cancelled'];

  const Q_START_EN = ['did', 'do', 'does', 'is', 'are', 'was', 'were', 'has', 'have', 'should', 'can', 'could', 'shall', 'how', 'what', 'when', 'where', 'who', 'why', 'which', 'any'];
  const Q_START_AR = ['هل', 'كم', 'متى', 'وين', 'ليش', 'شنو', 'ايش', 'وش', 'شو', 'كيف', 'منو', 'مين', 'احد'];

  const T = {
    rhythmCheck: {
      en: ['rhythm check', 'pulse check', 'check rhythm', 'check pulse', 'analyze', 'analyse', 'pause compressions', 'hold compressions', 'stop compressions', 'stop cpr', 'pause cpr', 'hold cpr', 'rhythm analysis', 'switch and check', 'check the rhythm', 'check the pulse', 'rhythm and pulse check', 'lets check the rhythm'],
      ar: ['فحص النبض', 'تشييك النبض', 'شيك النبض', 'شيكو على النبض', 'شيك الايقاع', 'فحص الايقاع', 'تحليل الايقاع', 'ايقاف الضغطات', 'وقفو الضغطات', 'وقف الضغطات', 'وقفو الضغط', 'وقفوا الضغطات', 'تشييك الايقاع', 'شيكو الايقاع'],
    },
    cpr: {
      en: ['compressions', 'compression', 'cpr', 'chest compressions', 'back on the chest', 'hands on'],
      ar: ['ضغطات', 'ضغطه', 'الضغطات', 'سي بي ار', 'ضغط على الصدر', 'ضغط الصدر', 'كملو'],
    },
    resume: { en: ['resume', 'continue', 'restart', 'start', 'starting', 'started', 'keep', 'back on'], ar: ['كمل', 'كملو', 'استانفو', 'ابدا', 'ابدو', 'بدينا', 'بدانا', 'رجعو', 'ارجعو', 'ابدوا'] },
    start: {
      en: ['code blue', 'start code', 'starting code', 'cardiac arrest', 'patient arrested', 'calling a code', 'code called'],
      ar: ['كود بلو', 'كود ازرق', 'توقف قلب', 'توقف القلب', 'بدينا كود', 'بدا الكود', 'بدينا الانعاش', 'بدا الانعاش', 'ابدا الانعاش', 'وقف قلبه'],
    },
    shockable: { en: ['shockable', 'shockable rhythm'], ar: ['قابل للصدمه', 'قابل للصدم', 'شوكابل', 'ايقاع قابل للصدمه'] },
    vf: { en: ['vf', 'v fib', 'vfib', 'ventricular fibrillation', 'vee fib'], ar: ['رجفان بطيني', 'رجفان', 'في اف'] },
    vt: { en: ['vt', 'pulseless vt', 'pvt', 'v tach', 'vtach', 'ventricular tachycardia', 'vee tach'], ar: ['تسارع بطيني', 'في تي', 'تسارع بطيني بدون نبض'] },
    asystole: { en: ['asystole', 'asystolic', 'flatline', 'flat line'], ar: ['اسيستول', 'اسيستوول', 'خط مستقيم', 'فلات لاين', 'اسستول', 'اسيستولي'] },
    pea: { en: ['pea', 'pulseless electrical activity', 'organized rhythm no pulse'], ar: ['نشاط كهربايي بدون نبض', 'نشاط كهربايي بلا نبض', 'نشاط كهربايي من غير نبض'] },
    nonShockable: { en: ['non shockable', 'nonshockable', 'not shockable', 'non shockable rhythm'], ar: ['غير قابل للصدمه', 'مو قابل للصدمه', 'مب قابل للصدمه', 'ايقاع غير قابل للصدمه'] },
    shock: {
      en: ['shock', 'shocked', 'shocking', 'defib', 'defibrillated', 'shock delivered', 'clear shock'],
      ar: ['صدمه', 'صعقه', 'صعق', 'شوك', 'شوكنا', 'صدمنا', 'صدمناه', 'انصدم', 'ديفيب', 'انصعق'],
    },
    defibPrep: {
      en: ['prepare for defibrillation', 'prepare to defibrillate', 'prepare to shock', 'prepare the defibrillator', 'prepare the defib', 'prep the defib', 'get the defib ready', 'get the defibrillator ready', 'defib pads on', 'pads on', 'attach the pads'],
      ar: ['جهزو الصدمه', 'جهزوا الصدمه', 'جهزو الديفيب', 'جهزوا الديفيب', 'حضرو الصدمه', 'حضروا الصدمه', 'حطو اللصقات', 'ركبو اللصقات', 'جهزو جهاز الصدمات'],
    },
    charging: { en: ['charging', 'charge', 'charged'], ar: ['شحن', 'اشحنو', 'نشحن', 'شحنو', 'شحنا', 'جاري الشحن'] },
    iv: {
      en: ['iv access', 'io access', 'iv in', 'io in', 'iv is in', 'io is in', 'iv line in', 'line in', 'got access', 'access established', 'cannula in', 'iv established', 'io established', 'intraosseous in'],
      ar: ['تامين الوريد', 'تم تامين الوريد', 'كانيولا', 'خط وريدي', 'مدخل وريدي', 'خط عظمي', 'ركبنا كانيولا'],
    },
    airway: {
      en: ['intubated', 'tube in', 'tube is in', 'airway secured', 'advanced airway placed', 'lma in', 'lma placed'],
      ar: ['نبيبنا', 'نببنا', 'تم التنبيب', 'تم تنبيب', 'تامين المجري الهوايي', 'الانبوب داخل'],
    },
    rosc: {
      en: ['rosc', 'pulse is back', 'pulse back', 'got a pulse', 'we have a pulse', 'has a pulse', 'return of spontaneous circulation', 'palpable pulse', 'pulse is palpable', 'we got a pulse'],
      ar: ['عاد النبض', 'رجع النبض', 'رجعنا النبض', 'عوده النبض', 'روسك', 'نبض راجع', 'فيه نبض', 'حصلنا نبض', 'لقينا نبض', 'النبض رجع', 'النبض عاد'],
    },
    death: { en: ['time of death', 'calling time of death'], ar: ['وقت الوفاه', 'اعلان الوفاه', 'نعلن الوفاه'] },
    end: {
      en: ['stop the code', 'end code', 'code ended', 'terminate resuscitation', 'stop resuscitation', 'terminate the code', 'end the code'],
      ar: ['نوقف الانعاش', 'اوقفو الكود', 'انهاء الكود', 'ننهي الكود', 'نوقف الكود', 'اوقفوا الكود', 'اوقفو الانعاش', 'اوقفوا الانعاش', 'انهو الكود', 'ننهي الانعاش'],
    },
  };

  const UNIT_RE = '(mg|mgs|milligrams?|mcg|micrograms?|j|joules?|meq|ml|g|grams?|ملغ|ملغم|ملجم|ملغرام|مليجرام|مليغرام|ميكروغرام|جول|مل|غرام|جرام)';
  // spoken relative times: "2 minutes ago", "قبل ٣ دقايق", "30 seconds"
  const TIME_RE = new RegExp('(?:قبل\\s+)?(?:\\d+(?:\\.\\d+)?|a|an)\\s+(?:minutes?|mins?|min|seconds?|secs?|sec|دقيقه|دقيقتين|دقايق|دقائق|ثانيه|ثواني)(?:\\s+(?:ago|back|earlier|later|قبل))?', 'g');
  const TIME_RE2 = /(?:^|\s)(?:قبل\s+)?(?:دقيقه|دقيقتين)(?=\s|$)/g;

  /* ------------------------------------------------------------------ */
  function lev(a, b) {
    const m = a.length, n = b.length;
    if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  function fuzzyDrugSpans(text) {
    const out = [];
    let pos = 0;
    text.split(' ').forEach((tok) => {
      const start = text.indexOf(tok, pos); pos = start + tok.length;
      if (tok.length < 7 || /[^a-z]/.test(tok)) return;
      for (const nm of FUZZY_EN) if (lev(tok, nm) <= 2) { out.push({ name: nm, start, end: start + tok.length }); break; }
    });
    return out;
  }

  function quantities(t) {
    const out = [];
    const re = new RegExp('(\\d+(?:\\.\\d+)?)\\s*' + UNIT_RE + '(?=\\s|$)', 'g');
    let m;
    while ((m = re.exec(t))) {
      const u = m[2];
      let unit = 'mg';
      if (/^(mcg|micro|ميكرو)/.test(u)) unit = 'mcg';
      else if (/^(j$|joule|جول)/.test(u)) unit = 'J';
      else if (/^meq/.test(u)) unit = 'mEq';
      else if (/^(ml|مل$)/.test(u)) unit = 'ml';
      else if (/^(g$|gram|غرام|جرام)/.test(u)) unit = 'g';
      out.push({ value: parseFloat(m[1]), unit, start: m.index, end: m.index + m[0].length, unitStated: true });
    }
    // bare numbers (no unit) – kept with unit null; never assumed
    const reb = /(^|\s)(\d+(?:\.\d+)?)(?=\s|$)/g;
    while ((m = reb.exec(t))) {
      const start = m.index + m[1].length;
      if (out.some((q) => start >= q.start && start < q.end)) continue;
      out.push({ value: parseFloat(m[2]), unit: null, start, end: start + m[2].length, unitStated: false });
    }
    return out.sort((a, b) => a.start - b.start);
  }

  /* Negation must govern the phrase: walking back from the phrase, only "filler" words
   * (verbs, articles) may sit between the negator and the phrase.
   * "don't give epi" -> negated;  "no pulse, give epi" -> not negated. */
  const NEG_SET = new Set(['dont', 'no', 'not', 'never', 'cancel', 'didnt', 'havent', 'hasnt', 'wasnt', 'without', 'nobody', 'none', 'hold',
    'لا', 'ما', 'مو', 'مب', 'ماهو', 'بدون', 'الغو', 'الغي', 'ولا', 'مافي', 'مافيه', 'بلاش']);
  const FILLER = new Set(['تجهزون', 'تحضرون', 'تجهز', 'تحضر', 'prepare', 'prep', 'draw', 'up', 'ready', 'get', 'حضر', 'حضرو', 'حضروا', 'جهز', 'جهزو', 'جهزوا', 'give', 'push', 'gave', 'giving', 'the', 'any', 'more', 'another', 'that', 'this', 'a', 'an', 'yet', 'it', 'deliver',
    'delivering', 'administer', 'on', 'off', 'do', 'did', 'have', 'has', 'was', 'we', 'you', 'be', 'been', 'need', 'to', 'further', 'extra',
    'تعطون', 'تعطوه', 'تعطيه', 'تعطي', 'اعطاء', 'عطيناه', 'اعطيناه', 'اعطينا', 'عطينا', 'انعطي', 'انعطى', 'حطينا', 'حطيناه', 'تحطون', 'تصدمون', 'نصدم',
    'تصدمونه', 'يا', 'شي', 'اي', 'ابد', 'للحين', 'لسا', 'عاد', 'فيه', 'في',
    'نبي', 'نبغى', 'نبغي', 'نبا', 'راح', 'نعطيه', 'نعطي', 'تعطونه', 'تدفعون', 'تدفعونه', 'زياده']);
  function negated(text, start, end) {
    const toks = text.slice(0, start).trim().split(' ').filter(Boolean);
    for (let k = toks.length - 1, steps = 0; k >= 0 && steps < 4; k--, steps++) {
      const tk = toks[k];
      if (NEG_SET.has(tk)) return true;
      if (/^ما(عطي|اعطي|انعط|حطي|دخل|صدم)/.test(tk) || /^لا(تعط|تحط|تصدم)/.test(tk)) return true;
      if (!FILLER.has(tk)) break;
    }
    const after = text.slice(end).trim().split(' ').filter(Boolean).slice(0, 3).join(' ');
    if (after && rx(NEG_AFTER_EN, false).test(after)) return true;
    return false;
  }
  // spoken transcripts have no "?": skip leading filler ("okay, did we give…", «يلا متى…») before reading the first word
  const LEAD_FILLER = new Set(['now', 'okay', 'ok', 'please', 'team', 'quickly', 'go', 'right', 'guys', 'so', 'and', 'um', 'uh', 'hey',
    'يلا', 'تمام', 'بسرعه', 'يا', 'شباب', 'خلاص', 'الحين', 'لو', 'سمحت', 'طيب', 'اوكي', 'زين']);
  let Q_START_AR_N = null;   // normalised once («متى» → «متي»), so it matches normalised text
  function isQuestion(raw, text) {
    if (!Q_START_AR_N) Q_START_AR_N = Q_START_AR.map(norm);
    if (/[?؟]/.test(raw)) return true;
    const toks = text.split(' ').filter(Boolean); let k = 0;
    while (k < toks.length - 1 && LEAD_FILLER.has(toks[k])) k++;
    const first = toks[k] || '';
    return Q_START_EN.includes(first) || Q_START_AR_N.includes(first);
  }

  /* ------------------------------------------------------------------ */
  /* Main resuscitation parser                                           */
  /* ------------------------------------------------------------------ */
  function parse(input) {
    const raw = String(input == null ? '' : input);
    const lang = detectLang(raw);
    let text = wordsToDigits(norm(raw));
    const flags = { question: false, negated: [], timeReference: null, fuzzy: false };
    const events = [];
    if (!text) return { lang, norm: text, events, flags, confidence: 0 };

    if (isQuestion(raw, text)) {
      flags.question = true;
      return { lang, norm: text, events, flags, confidence: 0 };
    }

    // remove relative-time phrases before reading doses
    const tm = text.match(TIME_RE) || text.match(TIME_RE2);
    if (tm) { flags.timeReference = tm[0].trim(); text = text.replace(TIME_RE, ' ').replace(TIME_RE2, ' ').replace(/\s+/g, ' ').trim(); }

    const quants = quantities(text);
    const used = new Set();

    /* --- drugs ------------------------------------------------------ */
    let mentions = [];
    for (const [name, d] of Object.entries(DRUGS)) {
      const s = firstSpan(text, d.en, d.ar);
      if (s) mentions.push({ name, start: s.start, end: s.end, fuzzy: false });
    }
    if (!mentions.length && lang === 'en') {
      mentions = fuzzyDrugSpans(text).map((f) => ({ name: f.name, start: f.start, end: f.end, fuzzy: true }));
      if (mentions.length) flags.fuzzy = true;
    }
    mentions.sort((a, b) => a.start - b.start);
    mentions.forEach((d, i) => {
      const prevEnd = i ? mentions[i - 1].end : 0;
      const nextStart = i < mentions.length - 1 ? mentions[i + 1].start : text.length;
      const back = text.slice(prevEnd, d.start);
      const fwd = text.slice(d.end, nextStart);
      const fwdTrim = fwd.trim();
      if (negated(text, d.start, d.end) || (fwdTrim && rx(NEG_AFTER_EN, false).test(fwdTrim))) {
        flags.negated.push({ type: 'drug', drug: d.name }); return;
      }
      const adminStrong = test(fwd, ADMIN_EN, ADMIN_AR) || test(back, ADMIN_EN, ADMIN_AR) ||
        (i === mentions.length - 1 && ADMIN_END_RE.test(fwdTrim));      // "epi 1 mg in" at end of utterance
      const adminWeak = !adminStrong && (weakAdmin(fwd) || weakAdmin(back));
      const order = test(back, ORDER_EN, ORDER_AR) || test(fwd, ORDER_EN, ORDER_AR);
      const prep = test(back, PREP_EN, PREP_AR) || test(fwd, PREP_EN, PREP_AR);
      const orderStrong = test(back, ORDER_EN.filter((w) => w !== 'get'), ORDER_AR) || test(fwd, ORDER_EN.filter((w) => w !== 'get'), ORDER_AR);
      let status = 'mention', conf = 0.9;
      if (adminStrong && !order) { status = 'administration_stated'; conf = 0.9; }
      else if (adminStrong && order) { status = 'administration_stated'; conf = 0.6; }   // conflicting cues
      else if (adminWeak) { status = 'administration_stated'; conf = 0.7; }
      else if (prep && !orderStrong) { status = 'preparation'; conf = 0.85; }   // 'get the epi ready' is preparation
      else if (order) { status = 'order'; conf = 0.85; }
      if (d.fuzzy) conf = Math.min(conf, 0.6);
      if (flags.timeReference) conf = Math.min(conf, 0.7);
      // dose: nearest quantity after the drug (before next drug), else nearest before (after previous drug)
      // "1 of epi": a quantity followed by "of"/"من" belongs to the drug after it
      const preBound = (q) => /^\s*(of|من)\s/.test(text.slice(q.end) + ' ');
      const inFwd = quants.filter((q) => q.start >= d.end && q.start < nextStart && q.unit !== 'J' && !used.has(q) && !preBound(q));
      const inBack = quants.filter((q) => q.start >= prevEnd && q.end <= d.start && q.unit !== 'J' && !used.has(q));
      const backPre = inBack.filter(preBound);
      const q = backPre[backPre.length - 1] || inFwd[0] || inBack[inBack.length - 1] || null;
      const ev = { type: 'drug', drug: d.name, status, confidence: conf };
      if (d.fuzzy) ev.fuzzy = true;
      if (q) { used.add(q); ev.dose = q.value; ev.unit = q.unit; ev.unitStated = q.unitStated; }
      events.push(ev);
    });

    // "epi and amio given" / "give epi and amio": a bare mention joined only by "and"/"و" (and doses)
    // inherits the explicit status of its neighbour, at reduced confidence.
    const drugEvs = events.filter((e) => e.type === 'drug');
    const live = mentions.filter((d) => !flags.negated.some((n) => n.type === 'drug' && n.drug === d.name));
    const joinOnly = (a, b) => /^(?:\s|and|و|of|\d+(?:\.\d+)?|mg|mcg|ml|g|ملغ|مل)*$/.test(text.slice(a.end, b.start));
    for (let k = 0; k < live.length; k++) {
      const ev = drugEvs[k]; if (!ev || ev.status !== 'mention') continue;
      const nxt = drugEvs[k + 1], prv = drugEvs[k - 1];
      if (nxt && nxt.status === 'administration_stated' && joinOnly(live[k], live[k + 1])) { ev.status = 'administration_stated'; ev.confidence = 0.7; ev.inherited = true; }
      else if (prv && prv.status === 'order' && joinOnly(live[k - 1], live[k])) { ev.status = 'order'; ev.confidence = 0.7; ev.inherited = true; }
    }

    /* --- rhythm check vs CPR ---------------------------------------- */
    const rc = firstSpan(text, T.rhythmCheck.en, T.rhythmCheck.ar);
    const resumeWord = test(text, T.resume.en, T.resume.ar);
    const cprSpan = firstSpan(text, T.cpr.en, T.cpr.ar);
    const pauseWord = /(^|\s)(pause|hold|stop|وقف\S*)(?=\s|$)/.test(text);
    if (rc && !(resumeWord && cprSpan && !pauseWord)) events.push({ type: 'rhythmcheck', confidence: 0.9 });
    else if (cprSpan && !negated(text, cprSpan.start, cprSpan.end)) events.push({ type: 'cpr', confidence: 0.85 });

    /* --- start -------------------------------------------------------- */
    if (test(text, T.start.en, T.start.ar)) {
      events.unshift({ type: 'start', confidence: 0.9 });
      if (test(text, null, ['بدينا الانعاش', 'بدا الانعاش', 'ابدا الانعاش']) && !events.some((e) => e.type === 'cpr')) events.push({ type: 'cpr', confidence: 0.8 });
    }

    /* --- rhythm statement (documentation only) ----------------------- */
    let rhythm = null, rspan = null;
    const order = [['nonshockable', T.nonShockable], ['pea', T.pea], ['asystole', T.asystole], ['vt', T.vt], ['vf', T.vf], ['shockable', T.shockable]];
    for (const [id, voc] of order) {
      const s = firstSpan(text, voc.en, voc.ar);
      if (s) { rhythm = id; rspan = s; break; }
    }
    if (rhythm && !(rhythm !== 'nonshockable' && negated(text, rspan.start, rspan.end))) events.push({ type: 'rhythm', rhythm, confidence: 0.85 });

    /* --- shock / charging ------------------------------------------- */
    const dpSpan = firstSpan(text, T.defibPrep.en, T.defibPrep.ar);
    if (dpSpan && !negated(text, dpSpan.start, dpSpan.end)) events.push({ type: 'defibprep', confidence: 0.85 });
    const shockSpans = spans(text, T.shock.en, T.shock.ar).filter((s) => {
      // "shockable" / "قابل للصدمه" belong to rhythm, not to a shock
      if (rspan && s.start >= rspan.start && s.start < rspan.end) return false;
      // "prepare to shock" / "prep the defib" is preparation, not a shock
      if (dpSpan && s.start >= dpSpan.start && s.start < dpSpan.end) return false;
      return true;
    });
    const shockSpan = shockSpans[0];
    const chargeSpan = firstSpan(text, T.charging.en, T.charging.ar);
    const energy = () => {
      const j = quants.find((x) => x.unit === 'J');
      if (j) return { energy: j.value, energyUnitStated: true };
      const b = quants.find((x) => x.unit === null && !used.has(x) && x.value >= 50 && x.value <= 400 && Number.isInteger(x.value));
      return b ? { energy: b.value, energyUnitStated: false } : {};
    };
    if (shockSpan) {
      if (negated(text, shockSpan.start, shockSpan.end)) flags.negated.push({ type: 'shock' });
      else events.push(Object.assign({ type: 'shock', confidence: 0.85 }, energy()));
    } else if (chargeSpan && !negated(text, chargeSpan.start, chargeSpan.end)) {
      events.push(Object.assign({ type: 'charging', confidence: 0.85 }, energy()));
    }

    /* --- access, airway --------------------------------------------- */
    const iv = firstSpan(text, T.iv.en, T.iv.ar);
    if (iv) { if (negated(text, iv.start, iv.end)) flags.negated.push({ type: 'iv' }); else events.push({ type: 'iv', confidence: 0.85 }); }
    const aw = firstSpan(text, T.airway.en, T.airway.ar);
    if (aw) { if (negated(text, aw.start, aw.end)) flags.negated.push({ type: 'airway' }); else events.push({ type: 'airway', confidence: 0.85 }); }

    /* --- outcome ----------------------------------------------------- */
    const ro = firstSpan(text, T.rosc.en, T.rosc.ar);
    if (ro) {
      const negAr = /(^|\s)(ما|مافي|مافيه|لسا|للحين ما)(?=\s|$)/.test(text.slice(0, ro.start));
      if (negated(text, ro.start, ro.end) || negAr || /(^|\s)no pulse(?=\s|$)/.test(text)) flags.negated.push({ type: 'rosc' });
      else events.push({ type: 'rosc', confidence: 0.85 });
    }
    if (test(text, T.death.en, T.death.ar)) events.push({ type: 'end', outcome: 'deceased', confidence: 0.85 });
    else if (test(text, T.end.en, T.end.ar)) events.push({ type: 'end', outcome: 'terminated', confidence: 0.85 });
    if (events.some((e) => e.type === 'end')) for (let i = events.length - 1; i >= 0; i--) if (events[i].type === 'cpr') events.splice(i, 1);

    const out = { lang, norm: text, events, flags, confidence: 0 };
    // clauses for the model: split on spoken-pause punctuation before normalisation removed it
    out.clauses = raw.split(/[,\u060C;\u061B.!?\u061F]+/).map((c) => wordsToDigits(norm(c))).filter(Boolean);
    scoreWithModel(out);
    delete out.clauses;
    out.confidence = events.length ? Math.min.apply(null, events.map((e) => e.confidence)) : 0;
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* AI layer: the trained intent classifier (model.js) scores each      */
  /* event the rules found. It sets the confidence, marks low-confidence */
  /* or conflicting readings as UNCLEAR and explains its decision.       */
  /* It can never add, remove, upgrade or confirm an event: the rules    */
  /* above stay the safety layer and every entry waits for a clinician.  */
  /* ------------------------------------------------------------------ */
  const CLAUSE_RE = /\s(?:and|then|ثم|بعدين|وبعدين)\s/;
  function modelReady() { const R = typeof globalThis !== 'undefined' ? globalThis.MUSAIF || {} : {}; return R.model && R.nluModel ? R : null; }
  function scoreWithModel(out) {
    const R = modelReady(); if (!R || !out.norm) return;
    const M = R.model, W = R.nluModel, aliases = DRUG_ALIASES;
    const whole = M.predict(W, out.norm, aliases);
    const parts = new Set(out.norm.split(CLAUSE_RE).filter(Boolean));
    (out.clauses || []).forEach((c) => c.split(CLAUSE_RE).filter(Boolean).forEach((x) => parts.add(x)));
    // several events in one breath with no pause ("code blue starting compressions"): also score short word windows,
    // so each event is judged on its own words rather than on the whole sentence
    if (out.events.length > 1) {
      const tk = out.norm.split(' ').filter(Boolean);
      for (let n = 2; n <= 4; n++) for (let i = 0; i + n <= tk.length; i++) parts.add(tk.slice(i, i + n).join(' '));
    }
    const clauses = [...parts].map((c) => M.predict(W, c, aliases));
    out.ai = { label: whole.label, prob: whole.prob, words: whole.words, top: whole.ranked.slice(0, 3).map(([l, p]) => ({ label: l, prob: p })), model: W.type };
    if (!out.events.length) {
      // the model heard an action the rules did not accept: shown for transparency, never recorded
      if (!['chatter', 'question', 'negation'].includes(whole.label) && whole.prob >= M.UNCLEAR_BELOW) out.flags.modelOnly = whole.label;
      return;
    }
    const blocking = ['negation', 'question'];
    out.events.forEach((ev) => {
      const intent = M.intentOf(ev); if (!intent) return;
      const best = [whole].concat(clauses).reduce((a, p) => (p.probs[intent] > a.probs[intent] ? p : a));
      const p = best.probs[intent];
      ev.ruleConfidence = ev.confidence;
      ev.modelProb = +p.toFixed(3);
      ev.modelLabel = best.label;
      ev.modelWords = best.words;
      // final confidence = the model's probability, never higher than the rules' own certainty for this reading
      ev.confidence = +Math.min(p, ev.ruleConfidence).toFixed(3);
      const conflict = best.label !== intent && (blocking.includes(whole.label) || best.prob >= 0.6);
      if (p < M.UNCLEAR_BELOW || conflict) { ev.unclear = true; ev.unclearReason = conflict ? 'model_disagrees' : 'low_confidence'; }
    });
    if (out.events.some((e) => e.unclear)) out.flags.unclear = true;
  }

  /* ------------------------------------------------------------------ */
  /* Operating-room count parser                                         */
  /* ------------------------------------------------------------------ */
  const OR_ITEMS = {
    sponge: { en: ['sponge', 'sponges', 'gauze', 'gauzes', 'lap', 'laps', 'lap pad', 'lap pads', 'swab', 'swabs'], ar: ['شاش', 'اسفنج', 'اسفنجه', 'قطع شاش', 'كمادات'] },
    needle: { en: ['needle', 'needles', 'suture needle', 'suture needles'], ar: ['ابره', 'ابر', 'ابر خياطه'] },
    blade: { en: ['blade', 'blades', 'scalpel', 'scalpels'], ar: ['مشرط', 'مشارط', 'شفره', 'شفرات'] },
    instrument: { en: ['instrument', 'instruments', 'clamp', 'clamps', 'forceps', 'retractor', 'retractors'], ar: ['اداه', 'ادوات', 'مقص', 'ملقط', 'ملاقط', 'مباعد'] },
  };
  function parseOR(input) {
    const raw = String(input == null ? '' : input);
    const lang = detectLang(raw);
    const text = wordsToDigits(norm(raw));
    const events = [];
    if (isQuestion(raw, text)) return { lang, norm: text, events, flags: { question: true }, confidence: 0 };
    let item = null;
    for (const [id, v] of Object.entries(OR_ITEMS)) { if (test(text, v.en, v.ar)) { item = id; break; } }
    const nm = text.match(/(?:^|\s)(\d+)(?=\s|$)/);
    const n = nm ? parseInt(nm[1], 10) : null;
    const add = test(text, ['added', 'add', 'opened', 'another', 'extra', 'more', 'plus', 'additional'], ['ضفنا', 'زودنا', 'فتحنا', 'اضافه', 'ضيفو', 'زياده', 'اضفنا']);
    const fin = test(text, ['final', 'final count', 'closing count', 'closing', 'end count'], ['نهايي', 'العد النهايي', 'عد الاغلاق', 'عد نهايي']);
    const open = test(text, ['opening count', 'initial count', 'start count', 'first count', 'baseline', 'starting with'], ['عد البدايه', 'العد الاولي', 'العد الاول', 'بدينا ب']);
    if (item && n != null) {
      let action = null;
      if (open && !add && !fin) action = 'opening';
      else if (add && !fin) action = 'add';
      else if (fin) action = 'final';
      if (action) events.push({ type: 'orcount', action, item, n, confidence: 0.85 });
    }
    if (test(text, ['time out', 'timeout'], ['وقت مستقطع', 'الوقت المستقطع', 'تايم اوت', 'التايم اوت'])) events.push({ type: 'orstep', step: 'timeout', confidence: 0.85 });
    if (test(text, ['sign in', 'signin'], ['ساين ان', 'تسجيل الدخول'])) events.push({ type: 'orstep', step: 'signin', confidence: 0.85 });
    if (test(text, ['sign out', 'signout'], ['ساين اوت', 'تسجيل الخروج'])) events.push({ type: 'orstep', step: 'signout', confidence: 0.85 });
    return { lang, norm: text, events, flags: {}, confidence: events.length ? 0.85 : 0 };
  }

  /* ------------------------------------------------------------------ */
  /* explain(): how the parser read a phrase, token by token.            */
  /* Used by the interface to show its reasoning. Read-only: it reuses   */
  /* the same vocabulary as parse() and never changes a decision.        */
  /* ------------------------------------------------------------------ */
  function explain(input) {
    const raw = String(input == null ? '' : input);
    const text = wordsToDigits(norm(raw));
    const result = parse(raw);
    const roles = new Array(text.length).fill(null);
    const mark = (list, role) => list.forEach((s) => { for (let i = s.start; i < s.end; i++) if (!roles[i]) roles[i] = role; });
    const allDrugEn = [], allDrugAr = [];
    Object.values(DRUGS).forEach((d) => { allDrugEn.push(...d.en); allDrugAr.push(...d.ar); });
    // order matters: earlier roles win
    const tm = []; let m; const re = new RegExp(TIME_RE.source, 'g');
    while ((m = re.exec(text))) tm.push({ start: m.index, end: m.index + m[0].length });
    mark(tm, 'time');
    mark(spans(text, allDrugEn, allDrugAr), 'drug');
    mark(spans(text, ADMIN_EN, ADMIN_AR).concat(spans(text, null, ADMIN_WEAK_AR).filter((x) => text.slice(x.start, x.end).trim().replace(/^و/, '') === 'تم')), 'admin');
    mark(spans(text, ORDER_EN, ORDER_AR), 'order');
    mark(spans(text, PREP_EN, PREP_AR), 'prep');
    const cmdEn = [], cmdAr = [];
    Object.values(T).forEach((v) => { cmdEn.push(...v.en); cmdAr.push(...v.ar); });
    mark(spans(text, cmdEn, cmdAr), 'cmd');
    const qre = new RegExp('(\\d+(?:\\.\\d+)?)\\s*' + UNIT_RE + '(?=\\s|$)', 'g');
    while ((m = qre.exec(text))) { const ns = m.index, ne = ns + m[1].length; for (let i = ns; i < ne; i++) if (!roles[i]) roles[i] = 'number'; for (let i = ne; i < m.index + m[0].length; i++) if (!roles[i] && text[i] !== ' ') roles[i] = 'unit'; }
    const nre = /(^|\s)(\d+(?:\.\d+)?)(?=\s|$)/g;
    while ((m = nre.exec(text))) { const s = m.index + m[1].length; for (let i = s; i < s + m[2].length; i++) if (!roles[i]) roles[i] = 'number'; }
    // tokens
    const tokens = []; let pos = 0;
    text.split(' ').forEach((tok, k) => {
      const start = text.indexOf(tok, pos); pos = start + tok.length;
      let role = null;
      for (let i = start; i < start + tok.length; i++) if (roles[i]) { role = roles[i]; break; }
      if (!role && NEG_SET.has(tok)) role = 'neg';
      if (!role && /^(ما|لا)(عطي|اعطي|انعط|حطي|دخل|صدم|تعط|تحط|تصدم)/.test(tok)) role = 'neg';
      if (!role && k === 0 && (Q_START_EN.includes(tok) || Q_START_AR.map(norm).includes(tok))) role = 'question';
      tokens.push({ t: tok, role: role || 'other' });
    });
    if (/[?؟]/.test(raw)) tokens.push({ t: '?', role: 'question' });
    return { raw, norm: text, lang: result.lang, tokens, result };
  }

  const DRUG_ALIASES = [...new Set(Object.values(DRUGS).flatMap((d) => d.en.concat(d.ar)).map(norm))];
  return { norm, detectLang, wordsToDigits, parse, parseOR, explain, quantities, lev, DRUG_IDS: Object.keys(DRUGS), DRUG_ALIASES };
});
