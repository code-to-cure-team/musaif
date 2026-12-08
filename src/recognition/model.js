/*
 * Musa’if / recognition/model.js
 * A small trained AI model: a multinomial Naive Bayes intent classifier for clinical-room utterances
 * (English and Gulf Arabic). Pure JavaScript, no libraries.
 *
 *   - Trained offline by tools/train-nlu.js on SYNTHETIC sentences (data/nlu-dataset.js); the learned counts ship
 *     in data/nlu-model.js. Training is deterministic: the test suite retrains and checks the shipped file matches.
 *   - Features: word unigrams and bigrams, start/end markers, Arabic prefix-stripped words, and word-start (3 and 4
 *     letters) and word-end (2 letters) pieces, a light stemming that lets «حضري» share evidence with «حضرو». Drug names are masked
 *     as DRUG and numbers as NUM, so the model learns the intent wording ("given", «انعطى», "prepare"), not the drug.
 *   - Output: a probability for each of 18 intents (temperature-calibrated on a validation split of the training
 *     data) and the words that pushed the decision most (explainability).
 *
 * SAFETY: the model only scores. It cannot create, confirm or upgrade an entry. The deterministic rules in nlu.js
 * decide what may be proposed (negations and questions record nothing; a mention can never become an
 * administration), and every proposal still waits for a clinician.
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).model = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const NUMW = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'twenty', 'thirty', 'fifty', 'hundred', 'half',
    'واحد', 'اثنين', 'ثلاث', 'ثلاثه', 'اربع', 'اربعه', 'خمس', 'خمسه', 'عشره', 'عشرين', 'ميه', 'نص']);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  let aliasRe = null, aliasKey = '';
  function maskDrugs(s, aliases) {
    const key = aliases.length + ':' + (aliases[0] || '');
    if (key !== aliasKey) {
      const sorted = aliases.slice().sort((a, b) => b.length - a.length).map(esc);
      aliasRe = new RegExp('(^|\\s)(?:وال|ال|و|بال|لل)?(?:' + sorted.join('|') + ')(?=\\s|$)', 'g'); aliasKey = key;
    }
    return s.replace(aliasRe, '$1DRUG');
  }
  /** text must already be normalised (nlu.norm). */
  function tokens(normText, aliases) {
    const s = maskDrugs(' ' + normText + ' ', aliases || []).trim();
    return s.split(' ').filter(Boolean).map((t) => (/^\d+(\.\d+)?$/.test(t) || NUMW.has(t) ? 'NUM' : t));
  }
  function strip(t) { let w = t; if (/^[؀-ۿ]/.test(w)) { if (w.length > 3 && w[0] === 'و') w = w.slice(1); if (w.length > 4 && w.startsWith('ال')) w = w.slice(2); } return w; }
  function features(toks) {
    const f = [];
    toks.forEach((t, i) => {
      f.push('w:' + t); const st = strip(t); if (st !== t) f.push('s:' + st);
      if (t !== 'DRUG' && t !== 'NUM' && st.length >= 4) { f.push('p3:' + st.slice(0, 3)); f.push('p4:' + st.slice(0, 4)); f.push('x2:' + st.slice(-2)); }
      if (i) f.push('b:' + toks[i - 1] + '_' + t);
    });
    if (toks.length) { f.push('b:^_' + toks[0]); f.push('b:' + toks[toks.length - 1] + '_$'); }
    return f;
  }
  /** train(samples[[normText,label]], aliases, {alpha}) -> counts model (plain JSON) */
  function train(samples, aliases, opt) {
    opt = opt || {}; const alpha = opt.alpha == null ? 0.5 : opt.alpha;
    const classes = [...new Set(samples.map((s) => s[1]))].sort();
    const prior = {}, counts = {}, totals = {}, vocab = new Set();
    classes.forEach((c) => { prior[c] = 0; counts[c] = {}; totals[c] = 0; });
    samples.forEach(([text, c]) => {
      prior[c]++;
      features(tokens(text, aliases)).forEach((f) => { counts[c][f] = (counts[c][f] || 0) + 1; totals[c]++; vocab.add(f); });
    });
    // sort keys so the JSON is deterministic
    const sorted = {}; classes.forEach((c) => { sorted[c] = {}; Object.keys(counts[c]).sort().forEach((k) => { sorted[c][k] = counts[c][k]; }); });
    return { type: 'multinomial-naive-bayes', alpha, classes, prior, counts: sorted, totals, vocabSize: vocab.size, n: samples.length, temperature: opt.temperature || 1 };
  }
  const cache = new WeakMap();
  function prepared(M) {
    let P = cache.get(M); if (P) return P;
    const V = M.vocabSize, logPrior = {}, logDen = {};
    M.classes.forEach((c) => { logPrior[c] = Math.log(M.prior[c] / M.n); logDen[c] = Math.log(M.totals[c] + M.alpha * V); });
    P = { logPrior, logDen }; cache.set(M, P); return P;
  }
  const lp = (M, P, c, f) => Math.log((M.counts[c][f] || 0) + M.alpha) - P.logDen[c];
  /** predict(model, normText, aliases) -> { label, prob, probs{}, ranked[[label,p]], words[] } */
  function predict(M, normText, aliases, opt) {
    const P = prepared(M), toks = tokens(normText, aliases), feats = features(toks);
    const known = feats.filter((f) => M.classes.some((c) => M.counts[c][f]));
    const raw = {}; M.classes.forEach((c) => { raw[c] = P.logPrior[c] + known.reduce((s, f) => s + lp(M, P, c, f), 0); });
    const T = (opt && opt.temperature) || M.temperature || 1;
    const mx = Math.max(...Object.values(raw)); let z = 0; const probs = {};
    M.classes.forEach((c) => { probs[c] = Math.exp((raw[c] - mx) / T); z += probs[c]; });
    M.classes.forEach((c) => { probs[c] /= z; });
    const ranked = M.classes.map((c) => [c, probs[c]]).sort((a, b) => b[1] - a[1]);
    const [top, second] = [ranked[0][0], ranked[1][0]];
    // explainability: words whose evidence favours the top intent over the runner-up the most
    const contrib = {};
    feats.forEach((f) => { if (!f.startsWith('w:')) return; const w = f.slice(2); contrib[w] = (contrib[w] || 0) + lp(M, P, top, f) - lp(M, P, second, f); });
    const words = Object.entries(contrib).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([w]) => (w === 'DRUG' ? '[drug]' : w === 'NUM' ? '[number]' : w));
    return { label: top, prob: ranked[0][1], probs, ranked, words, known: known.length };
  }
  /** event (from nlu.parse) -> intent class used by the model */
  function intentOf(ev) {
    if (ev.type === 'drug') return { mention: 'drug_mention', preparation: 'drug_prep', order: 'drug_order', administration_stated: 'drug_admin' }[ev.status];
    return { start: 'code_start', cpr: 'cpr', rhythmcheck: 'rhythm_check', rhythm: 'rhythm', defibprep: 'defib_prep', charging: 'charging', shock: 'shock', iv: 'access', airway: 'airway', rosc: 'rosc', end: 'end_code' }[ev.type];
  }
  const LABEL = {
    drug_mention: ['Medication mention', 'ذِكر دواء'], drug_prep: ['Preparation', 'تحضير'], drug_order: ['Order', 'طلب'], drug_admin: ['Administration stated', 'إعطاء منطوق'],
    question: ['Question', 'سؤال'], negation: ['Negation', 'نفي'], code_start: ['Code called', 'إعلان كود'], cpr: ['Compressions', 'ضغطات'], rhythm_check: ['Rhythm check', 'فحص الإيقاع'],
    rhythm: ['Rhythm stated', 'إيقاع منطوق'], defib_prep: ['Defibrillator preparation', 'تجهيز جهاز الصدمات'], charging: ['Charging', 'شحن'], shock: ['Shock', 'صدمة'],
    access: ['Vascular access', 'مدخل وريدي'], airway: ['Airway', 'مجرى هوائي'], rosc: ['ROSC', 'عودة النبض'], end_code: ['End of code', 'إنهاء الكود'], chatter: ['Chatter', 'كلام عام'],
  };
  return { tokens, features, train, predict, intentOf, LABEL, UNCLEAR_BELOW: 0.55 };
});
