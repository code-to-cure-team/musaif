/*
 * Musa’if / rules/or.js
 * Operating-room count workflow on the same unified event store.
 *  - Checklist stages (sign in / time out / sign out) with out-of-order detection.
 *  - Count entries are append-only events (opening / added / closing). The latest non-rejected
 *    entry wins; earlier ones stay in the record. Voice/typed entries wait for confirmation.
 *  - Gate: HOLD when any count does not reconcile; INCOMPLETE while data or confirmations are
 *    missing; COUNT RECONCILED only when every used item matches and every entry is confirmed.
 *  - A reconciled count is never presented as proof that no item remains in the patient.
 *  - Tray readiness comes only from clearly labelled SIMULATED scan events.
 */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(req ? require('../recognition/nlu.js') : root.MUSAIF.nlu, req ? require('../events/store.js') : root.MUSAIF.store,
    req ? require('../events/clock.js') : root.MUSAIF.clock, req ? require('../report/labels.js') : root.MUSAIF.labels);
  (root.MUSAIF = root.MUSAIF || {}).or = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (nlu, storeMod, clockMod, LB) {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  const ITEMS = ['sponge', 'needle', 'blade', 'instrument'];
  const STEPS = ['signin', 'timeout', 'signout'];
  const TRAY_REQ = [
    { id: 'ps65x45', name: M('Pedicle screw 6.5 × 45 mm', 'برغي ساقي 6.5 × 45 مم'), qty: 4 },
    { id: 'rod55', name: M('Rod 5.5 mm × 80', 'قضيب 5.5 مم × 80'), qty: 2 },
    { id: 'setscrew', name: M('Set screw', 'برغي تثبيت'), qty: 4 },
    { id: 'tap65', name: M('Tap 6.5 mm', 'قالب لولبة 6.5 مم'), qty: 1 },
  ];
  const SCANS = {
    complete: [{ id: 'ps65x45', qty: 5, sterile: true }, { id: 'rod55', qty: 2, sterile: true }, { id: 'setscrew', qty: 6, sterile: true }, { id: 'tap65', qty: 1, sterile: true }],
    problems: [{ id: 'ps65x45', qty: 3, sterile: true }, { id: 'ps65x45', qty: 1, sterile: false }, { id: 'rod55', qty: 2, sterile: true }, { id: 'setscrew', qty: 3, sterile: true }],
  };

  function createOR(opts) {
    opts = opts || {};
    const clock = opts.clock || clockMod.createClock({ mode: 'live' });
    // opts.store: share the event store of a unified session (one timeline); otherwise the OR view keeps its own
    const store = opts.store || storeMod.createStore({ now: () => clock.now(), operator: opts.operator || 'Circulating nurse' });
    const caseInfo = Object.assign({ id: 'SIM-OR-07', label: M('Lumbar fixation L4–L5 (fictional)', 'تثبيت قطني L4–L5 (خيالية)') }, opts.caseInfo || {});
    let t0 = null, escalation = null, lastGate = null;
    const live = (e) => e.status !== 'rejected';
    const touch = () => { if (t0 == null) t0 = clock.now(); };

    function addCount(action, item, n, meta) {
      touch();
      return store.add(Object.assign({ kind: 'or_count', data: { action, item, n }, source: 'manual', channel: 'form' }, meta || {}));
    }
    /** Counts that don't match right now (HOLD). Sign out cannot be recorded while any exist. */
    function discrepant() { return counts().filter((r) => r.status === 'missing' || r.status === 'extra'); }
    function canStep(id) { return !(id === 'signout' && discrepant().length); }
    function step(id, meta) {
      touch();
      if (!canStep(id)) return null;
      if (store.list((e) => e.kind === 'or_step' && e.data.step === id && live(e)).length) return null;
      const done = STEPS.filter((s) => store.list((e) => e.kind === 'or_step' && e.data.step === s && live(e)).length);
      const idx = STEPS.indexOf(id);
      const outOfOrder = STEPS.slice(0, idx).some((s) => !done.includes(s));
      return store.add(Object.assign({ kind: 'or_step', data: { step: id, outOfOrder }, source: 'manual', channel: 'button' }, meta || {}));
    }
    function ingest(text, meta) {
      meta = Object.assign({ source: 'manual', channel: 'typed' }, meta || {});
      const parsed = nlu.parseOR(text);
      const added = [];
      let blocked = null;
      parsed.events.forEach((pe) => {
        const m = { source: meta.source, channel: meta.channel, raw: text, confidence: pe.confidence, autoConfirm: false };
        if (pe.type === 'orcount') added.push(addCount(pe.action, pe.item, pe.n, m));
        else if (pe.type === 'orstep') { if (!canStep(pe.step)) blocked = 'hold'; const e = step(pe.step, m); if (e) added.push(e); }
      });
      return { parsed, added, ignored: added.length ? null : (blocked || (parsed.flags && parsed.flags.question ? 'question' : 'no_command')) };
    }
    function scanTray(kind) {
      touch();
      const available = SCANS[kind];
      const ok = [], issues = [];
      TRAY_REQ.forEach((r) => {
        const have = available.filter((a) => a.id === r.id);
        const sterile = have.filter((a) => a.sterile).reduce((s, a) => s + a.qty, 0);
        const unsterile = have.filter((a) => !a.sterile).reduce((s, a) => s + a.qty, 0);
        if (sterile >= r.qty) ok.push(r.id);
        else issues.push({ id: r.id, kind: unsterile && sterile + unsterile >= r.qty ? 'unsterile' : (have.length ? 'short' : 'missing'), short: r.qty - sterile });
      });
      return store.add({ kind: 'or_tray', data: { scan: kind, ok, issues }, source: 'simulation', channel: 'script' });
    }

    function counts() {
      const ev = store.byTime().filter((e) => e.kind === 'or_count' && live(e));
      return ITEMS.map((item) => {
        const mine = ev.filter((e) => e.data.item === item);
        const lastOf = (a) => mine.filter((e) => e.data.action === a).slice(-1)[0] || null;
        const op = lastOf('opening'), fin = lastOf('final');
        const adds = mine.filter((e) => e.data.action === 'add');
        const added = adds.reduce((s, e) => s + e.data.n, 0);
        const expected = op ? op.data.n + added : null;
        let status = 'pending', diff = null;
        if (!op && !fin && !adds.length) status = 'unused';
        else if (op && fin) { diff = fin.data.n - expected; status = diff === 0 ? 'ok' : (diff < 0 ? 'missing' : 'extra'); }
        const used = [op, fin].concat(adds).filter(Boolean);
        return { item, opening: op ? op.data.n : null, added, expected, final: fin ? fin.data.n : null, diff, status, unverified: used.filter((e) => !store.isVerified(e)).length, entries: mine.length };
      });
    }
    function stepsDone() {
      const out = {};
      STEPS.forEach((s) => { const e = store.list((x) => x.kind === 'or_step' && x.data.step === s && live(x))[0]; out[s] = e ? { at: e.t, status: e.status, outOfOrder: e.data.outOfOrder, id: e.id } : null; });
      return out;
    }
    function gate() {
      const rows = counts().filter((r) => r.status !== 'unused');
      const st = stepsDone();
      const reasons = [];
      const discrepancies = rows.filter((r) => r.status === 'missing' || r.status === 'extra');
      let state;
      if (discrepancies.length) {
        state = 'hold';
        discrepancies.forEach((r) => reasons.push(r.status === 'missing'
          ? M(LB.OR_ITEM[r.item].en + ': short by ' + Math.abs(r.diff) + ' (expected ' + r.expected + ', counted ' + r.final + ').', LB.OR_ITEM[r.item].ar + ': ناقص ' + Math.abs(r.diff) + ' (المتوقع ' + r.expected + '، المعدود ' + r.final + ').')
          : M(LB.OR_ITEM[r.item].en + ': ' + r.diff + ' over expected (expected ' + r.expected + ', counted ' + r.final + '). Recount and check the added-items log.', LB.OR_ITEM[r.item].ar + ': زائد ' + r.diff + ' (المتوقع ' + r.expected + '، المعدود ' + r.final + '). يحتاج إعادة عدّ ومراجعة سجل الإضافات.')));
      } else {
        if (!rows.length) reasons.push(M('No counts entered yet.', 'لم يُدخل أي عدّ بعد.'));
        rows.filter((r) => r.opening == null).forEach((r) => reasons.push(M(LB.OR_ITEM[r.item].en + ': opening count missing.', LB.OR_ITEM[r.item].ar + ': عدّ البداية غير موجود.')));
        rows.filter((r) => r.opening != null && r.final == null).forEach((r) => reasons.push(M(LB.OR_ITEM[r.item].en + ': closing count not entered.', LB.OR_ITEM[r.item].ar + ': لم يُدخل عدّ الإغلاق.')));
        rows.filter((r) => r.unverified).forEach((r) => reasons.push(M(LB.OR_ITEM[r.item].en + ': ' + r.unverified + ' count entr' + (r.unverified > 1 ? 'ies' : 'y') + ' waiting for confirmation.', LB.OR_ITEM[r.item].ar + ': ' + r.unverified + ' إدخال بانتظار التأكيد.')));
        if (!st.timeout) reasons.push(M('Time out not recorded.', 'لم يُسجَّل الوقت المستقطع.'));
        state = reasons.length ? 'incomplete' : 'reconciled';
      }
      if (state === 'hold' && lastGate !== 'hold') escalation = { raisedAt: clock.now(), ack: null, reasons: reasons.slice() };
      if (state !== 'hold' && escalation && !escalation.resolvedAt) escalation.resolvedAt = clock.now();
      lastGate = state;
      return { state, reasons, rows: counts(), steps: st, escalation };
    }
    function ackEscalation() {
      if (!escalation || escalation.ack) return escalation;
      escalation.ack = { at: clock.now(), by: store.operator };
      store.add({ kind: 'note', data: { text: 'Count discrepancy escalation acknowledged' }, source: 'manual', channel: 'button' });
      return escalation;
    }
    function reset() { store.reset(); t0 = null; escalation = null; lastGate = null; }
    const secOf = (t) => (t0 == null ? 0 : (t - t0) / 1000);
    return {
      store, clock, caseInfo, addCount, step, canStep, ingest, scanTray, counts, stepsDone, gate, ackEscalation, reset, secOf,
      confirm: (id) => store.confirm(id), reject: (id, r) => store.reject(id, r),
      get trayRequired() { return TRAY_REQ; }, get lastTray() { return store.list((e) => e.kind === 'or_tray').slice(-1)[0] || null; },
    };
  }
  return { createOR, ITEMS, STEPS };
});
