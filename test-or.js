/* OR count workflow tests. */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(req ? require('../src/rules/or.js') : root.MUSAIF.or);
  (root.MUSAIF = root.MUSAIF || {}).testOR = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (OR) {
  'use strict';
  const title = 'OR count workflow';
  function run() {
    const out = [];
    const check = (name, fn) => { try { fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, err: e.message }); } };
    const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
    const base = () => { const o = OR.createOR(); o.step('signin'); o.step('timeout'); o.addCount('opening', 'sponge', 20); o.addCount('add', 'sponge', 10); return o; };

    check('Checklist incomplete and no closing count -> INCOMPLETE, never RECONCILED', () => {
      const o = OR.createOR(); o.addCount('opening', 'sponge', 20); const g = o.gate(); assert(g.state === 'incomplete', g.state);
    });
    check('Counts match and time out done -> COUNT RECONCILED', () => {
      const o = base(); o.addCount('final', 'sponge', 30); assert(o.gate().state === 'reconciled', o.gate().state);
    });
    check('Counts mismatch -> HOLD with reason and an escalation record', () => {
      const o = base(); o.addCount('final', 'sponge', 29); const g = o.gate();
      assert(g.state === 'hold' && /short by 1/.test(g.reasons[0].en) && g.escalation && !g.escalation.ack, JSON.stringify(g.reasons));
    });
    check('Escalation can be acknowledged and is logged', () => {
      const o = base(); o.addCount('final', 'sponge', 29); o.gate(); o.ackEscalation();
      assert(o.gate().escalation.ack && o.store.list((e) => e.kind === 'note').length === 1, 'not logged');
    });
    check('Discrepancy corrected by a recount: HOLD clears and the earlier entry stays in the record', () => {
      const o = base(); o.addCount('final', 'sponge', 29); o.gate(); o.addCount('final', 'sponge', 30);
      const g = o.gate(); assert(g.state === 'reconciled', g.state);
      assert(o.store.list((e) => e.kind === 'or_count' && e.data.action === 'final').length === 2, 'history lost');
      assert(g.escalation.resolvedAt, 'escalation not marked resolved');
    });
    check('Voice/typed count entries wait for confirmation and block RECONCILED until confirmed', () => {
      const o = base(); const r = o.ingest('Closing count thirty sponges', { source: 'voice', channel: 'speech-webspeech' });
      assert(r.added[0].status === 'pending', r.added[0].status);
      assert(o.gate().state === 'incomplete', 'reconciled with an unconfirmed entry');
      o.confirm(r.added[0].id); assert(o.gate().state === 'reconciled', 'not reconciled after confirmation');
    });
    check('Ambiguous count phrase (no opening/closing word) is not logged', () => {
      const o = OR.createOR(); assert(o.ingest('thirty sponges').added.length === 0, 'logged an ambiguous count');
    });
    check('Out-of-order checklist stage is flagged', () => {
      const o = OR.createOR(); const e = o.step('signout'); assert(e.data.outOfOrder === true, 'not flagged');
    });
    check('Sign out cannot be recorded while a count is on HOLD (button or voice)', () => {
      const o = base(); o.addCount('final', 'sponge', 29);
      assert(o.gate().state === 'hold', o.gate().state);
      assert(o.step('signout') === null && !o.stepsDone().signout, 'sign out recorded during HOLD');
      const r = o.ingest('Sign out complete', { source: 'voice' });
      assert(!o.stepsDone().signout && r.added.length === 0, 'voice sign out recorded during HOLD');
      o.addCount('final', 'sponge', 30); assert(o.step('signout') && o.stepsDone().signout, 'sign out still blocked after recount');
    });
    check('Tray scan results are labelled simulation', () => {
      const o = OR.createOR(); const e = o.scanTray('problems'); assert(e.source === 'simulation' && e.data.issues.length >= 2, JSON.stringify(e.data));
    });
    return out;
  }
  return { title, run };
});
