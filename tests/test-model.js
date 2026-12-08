/*
 * Musa’if / tests/test-model.js – the trained intent classifier (AI layer).
 * Checks: the shipped model is exactly what training produces, its held-out accuracy, and above all that the model
 * can never weaken a safety rule (it only scores; it cannot add, remove, upgrade or confirm an entry).
 */
(function (root, factory) {
  const api = factory(root);
  (root.MUSAIF = root.MUSAIF || {}).testModel = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  function deps() {
    if (isNode) return { nlu: require('../src/recognition/nlu.js'), model: require('../src/recognition/model.js'), W: require('../data/nlu-model.js'), D: require('../data/nlu-dataset.js') };
    const R = root.MUSAIF; return { nlu: R.nlu, model: R.model, W: R.nluModel, D: R.nluDataset };
  }
  /** held-out evaluation, recomputed live (also used by the Tests tab) */
  function evaluateHeldOut() {
    const { nlu, model, W, D } = deps(); const C = W.classes, cm = C.map(() => C.map(() => 0)); let ok = 0;
    D.test.forEach(([t, l]) => { const p = model.predict(W, nlu.norm(t), nlu.DRUG_ALIASES); cm[C.indexOf(l)][C.indexOf(p.label)]++; if (p.label === l) ok++; });
    return { accuracy: ok / D.test.length, correct: ok, n: D.test.length, classes: C, confusion: cm, trainSize: D.train.length };
  }
  function withoutModel(fn) { const R = root.MUSAIF, keep = R.nluModel; R.nluModel = null; try { return fn(); } finally { R.nluModel = keep; } }
  const shape = (r) => JSON.stringify(r.events.map((e) => [e.type, e.status || '', e.drug || '', e.rhythm || '', e.dose == null ? '' : e.dose]).concat([[r.flags.question, r.flags.negated.length]]));

  function run() {
    const { nlu, model, W, D } = deps(); const rows = [];
    const t = (name, fn) => { try { const r = fn(); rows.push({ name, ok: r === true, err: r === true ? '' : String(r) }); } catch (e) { rows.push({ name, ok: false, err: e.message }); } };
    const A = nlu.DRUG_ALIASES;

    t('shipped model = model retrained from the dataset (reproducible)', () => {
      const M = model.train(D.train.map(([s, l]) => [nlu.norm(s), l]), A, { alpha: W.alpha, temperature: W.temperature });
      return JSON.stringify(M.counts) === JSON.stringify(W.counts) && M.vocabSize === W.vocabSize || 'counts differ';
    });
    t('test sentences come from held-out templates only (no overlap with training)', () => {
      const tr = new Set(D.train.map((x) => nlu.norm(x[0]))); const dup = D.test.filter((x) => tr.has(nlu.norm(x[0])));
      return dup.length === 0 || dup.length + ' duplicates';
    });
    t('held-out accuracy matches the reported metric and is at least 70%', () => {
      const e = evaluateHeldOut(); return (Math.abs(e.accuracy - W.metrics.accuracy) < 1e-3 && e.accuracy >= 0.7) || 'accuracy ' + e.accuracy;
    });
    t('probabilities sum to 1 and are deterministic', () => {
      const a = model.predict(W, nlu.norm('epinephrine given'), A), b = model.predict(W, nlu.norm('epinephrine given'), A);
      const s = Object.values(a.probs).reduce((x, y) => x + y, 0);
      return (Math.abs(s - 1) < 1e-9 && JSON.stringify(a.probs) === JSON.stringify(b.probs)) || 'sum ' + s;
    });
    t('explainability: the deciding words are reported', () => {
      const p = model.predict(W, nlu.norm('adrenaline given'), A);
      return (p.label === 'drug_admin' && p.words.includes('given')) || JSON.stringify([p.label, p.words]);
    });
    t('Arabic: «الادرينالين انعطى» is read as administration stated', () => {
      const p = model.predict(W, nlu.norm('الادرينالين انعطى'), A); return p.label === 'drug_admin' || p.label;
    });

    // ---- safety: the model cannot change what the rules decide --------------------------------------------
    const cases = root.MUSAIF.casesRecognition || (isNode ? require('./cases-recognition.js') : null);
    const all = cases ? cases.core.concat(cases.safety).map((c) => c.t || c.text || c.input).filter(Boolean) : [];
    const extra = ['dont give epi', 'do not give adrenaline yet', 'لا تعطونه ادرينالين', 'no shock', 'did we give epi', 'was adrenaline given', 'هل اعطيناه ادرينالين',
      'adrenaline is in the cart', 'epi on the tray', 'ادرينالين على الصينيه', 'prepare epinephrine', 'جهزو ادرينالين', 'pass me the gloves', 'turn on the light', 'عطني القفازات'];
    t('same events with and without the model on every recognition case (' + (all.length + extra.length) + ' phrases)', () => {
      const bad = all.concat(extra).filter((s) => shape(nlu.parse(s)) !== withoutModel(() => shape(nlu.parse(s))));
      return bad.length === 0 || 'changed: ' + bad.slice(0, 3).join(' | ');
    });
    t('negations never become an order or administration, even if the model leans that way', () => {
      const neg = D.test.concat(D.train).filter((x) => x[1] === 'negation').map((x) => x[0]);
      const bad = neg.filter((s) => nlu.parse(s).events.some((e) => e.type === 'drug' && (e.status === 'order' || e.status === 'administration_stated') || e.type === 'shock'));
      return bad.length === 0 || bad.slice(0, 3).join(' | ');
    });
    t('questions record nothing', () => {
      const q = ['did we give epi?', 'was adrenaline given?', 'هل اعطيناه ادرينالين؟', 'is there a pulse?', 'وش الايقاع؟'];
      const bad = q.filter((s) => nlu.parse(s).events.length); return bad.length === 0 || bad.join(' | ');
    });
    t('a medication mention never becomes an administration', () => {
      const m = D.test.concat(D.train).filter((x) => x[1] === 'drug_mention').map((x) => x[0]);
      const bad = m.filter((s) => nlu.parse(s).events.some((e) => e.type === 'drug' && e.status === 'administration_stated'));
      return bad.length === 0 || bad.slice(0, 3).join(' | ');
    });
    t('general chatter creates no entry', () => {
      const c = D.test.concat(D.train).filter((x) => x[1] === 'chatter').map((x) => x[0]);
      const bad = c.filter((s) => nlu.parse(s).events.length); return bad.length === 0 || bad.slice(0, 3).join(' | ');
    });
    t('model confidence never exceeds the rules’ own certainty', () => {
      const bad = all.concat(extra).flatMap((s) => nlu.parse(s).events).filter((e) => e.ruleConfidence != null && e.confidence > e.ruleConfidence + 1e-9);
      return bad.length === 0 || bad.length + ' events';
    });
    t('low model confidence is shown as Unclear (and stays pending)', () => {
      const r = nlu.parse('epi pushed the thing maybe');
      const evs = r.events.filter((e) => e.modelProb != null);
      return evs.every((e) => (e.modelProb < model.UNCLEAR_BELOW) === !!e.unclear || e.unclearReason === 'model_disagrees') || JSON.stringify(evs);
    });
    t('a clear phrase is not marked Unclear', () => {
      const r = nlu.parse('epinephrine 1 mg given'); const e = r.events[0];
      return (e && !e.unclear && e.modelProb >= 0.55) || JSON.stringify(e);
    });
    return rows;
  }
  return { title: 'AI model – classifier and safety layer', run, evaluateHeldOut };
});
