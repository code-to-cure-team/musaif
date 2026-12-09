/*
 * Musa’if / events/store.js
 * Unified, append-only event store. One schema for voice, manual, vision and simulation events.
 * Nothing is overwritten: confirmations, corrections and rejections are added to each event's
 * history and to the store-wide audit log. The timeline and the Code Sheet both read from here.
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).store = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SOURCES = ['voice', 'manual', 'vision', 'simulation', 'monitor'];
  const STATUSES = ['detected', 'pending', 'confirmed', 'corrected', 'rejected'];
  const VERIFIED = new Set(['confirmed', 'corrected']);

  // Event kinds and whether they are clinically significant (significant => enters as PENDING).
  const KINDS = {
    session_start: { sig: false }, session_end: { sig: false },
    code_called: { sig: true }, cpr: { sig: true }, rhythm_check: { sig: false }, rhythm: { sig: true },
    charging: { sig: false }, shock: { sig: true },
    drug_mention: { sig: false, noConfirm: true }, drug_order: { sig: true }, drug_admin: { sig: true }, drug_prep: { sig: true }, defib_prep: { sig: true },
    access: { sig: true }, airway: { sig: true }, rosc: { sig: true }, code_end: { sig: true },
    note: { sig: false }, vision_obs: { sig: false, noConfirm: true },
    or_step: { sig: true }, or_count: { sig: true }, or_tray: { sig: false },
    decision: { sig: true },
    tray_estimate: { sig: false, noConfirm: true },   // camera ESTIMATE flagged for a manual recount; never a count
    emergency_start: { sig: false }, emergency_end: { sig: false },   // emergency mode inside an operation session (manual, recorded as entered)                      // team decision documented in Clinical Exception Mode (a deviation, not an error)
    monitor_obs: { sig: false, noConfirm: true }, // monitor change from a device feed (today: simulated); acknowledge or dismiss only
  };

  /**
   * createStore({ now, operator })
   *  now()     – clock function (epoch ms)
   *  operator  – label recorded on confirmations (placeholder role; no real identity)
   */
  function createStore(opts) {
    opts = opts || {};
    const now = opts.now || (() => Date.now());
    let operator = opts.operator || 'Operator';
    let events = [];
    let audit = [];
    let seq = 0;
    const listeners = [];

    const emit = (type, ev) => listeners.forEach((fn) => { try { fn(type, ev); } catch (e) { /* listener errors never break logging */ } });
    const clone = (o) => JSON.parse(JSON.stringify(o));
    function logAudit(action, ev, extra) {
      const a = Object.assign({ at: now(), action, eventId: ev ? ev.id : null, by: operator }, extra || {});
      audit.push(a);
      return a;
    }

    /**
     * add({ kind, data, source, channel, raw, confidence, t, flags, links })
     * Manual entries are deliberate human input and are recorded as CONFIRMED by the operator,
     * except drug administrations which always need a separate confirm() call.
     */
    function add(input) {
      if (!KINDS[input.kind]) throw new Error('Unknown event kind: ' + input.kind);
      if (!SOURCES.includes(input.source)) throw new Error('Unknown source: ' + input.source);
      const spec = KINDS[input.kind];
      const at = now();
      let status = spec.sig ? 'pending' : 'detected';
      const manualConfirm = input.source === 'manual' && input.kind !== 'drug_admin' && !spec.noConfirm && input.autoConfirm !== false;
      if (manualConfirm) status = 'confirmed';
      const ev = {
        id: 'E' + String(++seq).padStart(4, '0'),
        seq,
        kind: input.kind,
        data: clone(input.data || {}),
        source: input.source,
        channel: input.channel || null,
        raw: input.raw || null,
        confidence: input.confidence == null ? null : input.confidence,
        sttConfidence: input.sttConfidence == null ? null : input.sttConfidence,
        significant: !!spec.sig,
        status,
        t: input.t != null ? input.t : at,          // when it happened (editable by correction)
        recordedAt: at,                              // when it was recorded (never changes)
        confirmedBy: manualConfirm ? operator : null,
        confirmedAt: manualConfirm ? at : null,
        flags: clone(input.flags || {}),
        links: clone(input.links || {}),
        history: [{ at, action: 'created', by: input.source === 'manual' ? operator : 'system', status }],
      };
      if (manualConfirm) ev.history.push({ at, action: 'confirmed', by: operator, note: 'manual entry' });
      events.push(ev);
      logAudit('created', ev, { kind: ev.kind, source: ev.source, status });
      emit('add', ev);
      return ev;
    }

    function get(id) { return events.find((e) => e.id === id) || null; }
    function must(id) { const e = get(id); if (!e) throw new Error('No event ' + id); return e; }

    function confirm(id, note) {
      const ev = must(id);
      if (KINDS[ev.kind].noConfirm) throw new Error(ev.kind === 'drug_mention' ? 'A medication mention cannot be confirmed as an administration. Use "Record administration" to enter one explicitly.' : 'Observations can only be acknowledged or dismissed, not confirmed as clinical events.');
      if (ev.status === 'rejected') throw new Error('Rejected events cannot be confirmed. Add a new event instead.');
      if (VERIFIED.has(ev.status)) return ev;
      const at = now();
      ev.history.push({ at, action: 'confirmed', by: operator, from: ev.status, note: note || null });
      ev.status = 'confirmed'; ev.confirmedBy = operator; ev.confirmedAt = at;
      logAudit('confirmed', ev);
      emit('update', ev);
      return ev;
    }
    /** Acknowledge an observation (mention / vision) without turning it into a clinical event. */
    function acknowledge(id) {
      const ev = must(id);
      const at = now();
      ev.history.push({ at, action: 'acknowledged', by: operator });
      ev.flags.acknowledged = true;
      logAudit('acknowledged', ev);
      emit('update', ev);
      return ev;
    }
    function reject(id, reason) {
      const ev = must(id);
      const at = now();
      ev.history.push({ at, action: 'rejected', by: operator, from: ev.status, note: reason || null });
      ev.status = 'rejected';
      logAudit('rejected', ev, { reason: reason || null });
      emit('update', ev);
      return ev;
    }
    /** correct(id, { data?, t? }, note) – keeps before/after in history; status becomes CORRECTED. */
    function correct(id, patch, note) {
      const ev = must(id);
      if (ev.status === 'rejected') throw new Error('Rejected events cannot be corrected.');
      if (KINDS[ev.kind].noConfirm) throw new Error('Mentions cannot be corrected into events. Record a new administration instead.');
      const at = now();
      const before = { data: clone(ev.data), t: ev.t };
      if (patch.data) Object.assign(ev.data, clone(patch.data));
      if (patch.t != null) ev.t = patch.t;
      const after = { data: clone(ev.data), t: ev.t };
      ev.history.push({ at, action: 'corrected', by: operator, from: ev.status, before, after, note: note || null });
      ev.status = 'corrected'; ev.confirmedBy = operator; ev.confirmedAt = at;
      logAudit('corrected', ev, { before, after, note: note || null });
      emit('update', ev);
      return ev;
    }

    const isVerified = (ev) => VERIFIED.has(ev.status);
    function list(filter) { return filter ? events.filter(filter) : events.slice(); }
    function byTime() { return events.slice().sort((a, b) => a.t - b.t || a.seq - b.seq); }
    function pending() { return events.filter((e) => e.status === 'pending' || (e.status === 'detected' && !e.flags.acknowledged)); }

    return {
      add, get, confirm, acknowledge, reject, correct, list, byTime, pending, isVerified,
      on: (fn) => listeners.push(fn),
      setOperator: (name) => { operator = name || 'Operator'; },
      get operator() { return operator; },
      get audit() { return audit.slice(); },
      get size() { return events.length; },
      reset: () => { events = []; audit = []; seq = 0; },
      toJSON: () => ({ events: clone(events), audit: clone(audit) }),
    };
  }

  return { createStore, SOURCES, STATUSES, KINDS, VERIFIED };
});
