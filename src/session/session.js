/*
 * Musa’if / session/session.js – one operation session.
 *
 * Ties the existing engines together WITHOUT changing what they decide:
 *   - one session ID, one clock, one event store (one timeline)
 *   - the RESUS engine runs in 'operation' mode: its resuscitation rules and template apply only while the team has
 *     switched on emergency mode, and it records every clinical statement for the whole operation
 *   - the OR engine shares the same store: opening count, added items, WHO checklist phases, closing count
 *   - speech/typed input goes to both interpreters; each keeps its own safety rules
 *
 * Emergency mode is started and ended by a person. A spoken "code blue" or a monitor change can only OFFER it
 * (see suggestEmergency); nothing here switches it on by itself.
 */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(req ? require('../rules/resus.js') : root.MUSAIF.resus, req ? require('../rules/or.js') : root.MUSAIF.or, req ? require('../events/clock.js') : root.MUSAIF.clock);
  (root.MUSAIF = root.MUSAIF || {}).session = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RS, OR, CK) {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  function newId(now) { return 'SES-' + new Date(now).toISOString().slice(0, 10).replace(/-/g, '') + '-' + Math.floor(now / 1000).toString(36).toUpperCase().slice(-5); }

  /**
   * createSession({ clock, patient, procedure, operator })
   * returns { id, E (RESUS engine, operation mode), OR (count engine on the same store), start(opening), ingest, ... }
   */
  function createSession(o) {
    o = o || {};
    const clock = o.clock || CK.createClock({ mode: 'live' });
    const proc = o.procedure || null;
    const id = o.id || newId(clock.now());
    const E = RS.createResus({ clock, mode: 'operation', patient: o.patient || null, operator: o.operator,
      scenario: { id, title: proc ? proc.name : M('Operation session', 'جلسة عملية'), patientLabel: o.patient ? o.patient.id + ' (synthetic)' : '—', sessionType: 'operation', procedureId: proc ? proc.id : null } });
    const ORE = OR.createOR({ clock, store: E.store, operator: o.operator, caseInfo: { id, label: proc ? proc.name : M('Operation session', 'جلسة عملية') } });

    /** start(opening) – opening: { sponge: n, ... } entered or confirmed by the team; recorded as their entries */
    function start(opening) {
      E.start();
      Object.keys(opening || {}).forEach((item) => {
        const n = opening[item];
        if (n != null && n !== '' && !isNaN(+n)) ORE.addCount('opening', item, Math.max(0, Math.round(+n)), { source: 'manual', channel: 'form' });
      });
    }
    /** Speech or typed text: clinical events (RESUS interpreter) and count / checklist events (OR interpreter). */
    function ingest(text, meta) {
      const r = E.ingest(text, meta);
      if (E.state !== 'active') return r;
      const r2 = ORE.ingest(text, Object.assign({}, meta));
      if (r2.added.length) { r.added = r.added.concat(r2.added); r.ignored = null; }
      r.suggestEmergency = suggestFrom(r, text);
      return r;
    }
    // An OFFER only: the team decides. Triggered by a recorded "code called" or compressions while not in emergency mode.
    function suggestFrom(r, text) {
      if (E.emergency) return null;
      const hit = (r.added || []).find((e) => e.kind === 'code_called' || e.kind === 'cpr');
      return hit ? { trigger: 'voice', eventId: hit.id, text: M('“' + text + '” was heard', '«' + text + '» سُمع') } : null;
    }
    return {
      id, clock, E, OR: ORE, procedure: proc, get patient() { return E.patient; },
      acknowledgePrivacy: () => E.acknowledgePrivacy(), start, ingest,
      startEmergency: (opts) => E.startEmergency(opts), endEmergency: (note) => E.endEmergency(note),
      get emergency() { return E.emergency; }, get state() { return E.state; },
      phases: () => ORE.stepsDone(), counts: () => ORE.counts(),
    };
  }
  return { createSession, newId };
});
