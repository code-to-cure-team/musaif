/* RESUS engine + event store tests (deterministic fake clock). */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(req ? require('../src/rules/resus.js') : root.MUSAIF.resus, req ? require('../src/events/clock.js') : root.MUSAIF.clock);
  (root.MUSAIF = root.MUSAIF || {}).testEngine = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RS, C) {
  'use strict';
  const title = 'RESUS engine & event store';
  function mk() {
    let r = 0; const w = Date.UTC(2026, 11, 5, 18, 0, 0);
    const clock = C.createClock({ mode: 'live', realNow: () => r, wallNow: () => w + r });
    const s = RS.createResus({ clock });
    return { s, adv: (sec) => { r += sec * 1000; }, started: () => { s.acknowledgePrivacy(); s.start(); return s; } };
  }
  const kinds = (s, k) => s.store.list((e) => e.kind === k);
  function run() {
    const out = [];
    const check = (name, fn) => { try { fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, err: e.message }); } };
    const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };

    check('Nothing is logged before a session is started', () => {
      const { s } = mk(); const r = s.ingest('Epinephrine one milligram given', { source: 'voice', channel: 'speech-webspeech' });
      assert(r.ignored === 'no_active_session' && s.store.size === 0, 'logged before start');
    });
    check('"Code blue" does not start the session by itself', () => {
      const { s } = mk(); s.ingest('Code blue', { source: 'voice' }); assert(s.state === 'setup', 'state ' + s.state);
    });
    check('Session cannot start until the privacy / synthetic-data notice is confirmed', () => {
      const { s } = mk(); let threw = false; try { s.start(); } catch (e) { threw = true; } assert(threw, 'started without notice');
    });
    check('SAFETY: a drug mention alone never creates a confirmed administration', () => {
      const { started } = mk(); const s = started();
      s.ingest('Epinephrine', { source: 'voice' }); s.ingest('ادرينالين', { source: 'voice' }); s.ingest('Amiodarone is in the cart', { source: 'voice' });
      assert(kinds(s, 'drug_admin').length === 0, 'administration created from a mention');
      const m = kinds(s, 'drug_mention'); assert(m.length === 3, 'mentions ' + m.length);
      assert(m.every((e) => e.status === 'detected'), 'mention status');
      let threw = 0; m.forEach((e) => { try { s.confirm(e.id); } catch (x) { threw++; } });
      assert(threw === 3, 'a mention could be confirmed');
      assert(s.store.list((e) => e.kind === 'drug_admin' && s.store.isVerified(e)).length === 0, 'confirmed admin exists');
    });
    check('SAFETY: explicit administration wording stays PENDING until a human confirms', () => {
      const { started } = mk(); const s = started();
      const r = s.ingest('Epinephrine one milligram given', { source: 'voice', channel: 'speech-webspeech' });
      const ev = r.added[0]; assert(ev.kind === 'drug_admin' && ev.status === 'pending', 'status ' + ev.status);
      s.confirm(ev.id); assert(s.store.get(ev.id).status === 'confirmed' && s.store.get(ev.id).confirmedBy, 'not confirmed');
    });
    check('Typed commands are interpreted, so they also wait for confirmation (source = manual/typed)', () => {
      const { started } = mk(); const s = started();
      const ev = s.ingest('Shock delivered', { source: 'manual', channel: 'typed' }).added[0];
      assert(ev.source === 'manual' && ev.channel === 'typed' && ev.status === 'pending', JSON.stringify([ev.source, ev.channel, ev.status]));
    });
    check('Simulated input is labelled simulation, never voice', () => {
      const { started } = mk(); const s = started();
      const ev = s.ingest('Rhythm check', { source: 'simulation', channel: 'script' }).added[0]; assert(ev.source === 'simulation', ev.source);
    });
    check('Negated and question utterances log nothing', () => {
      const { started } = mk(); const s = started(); const n0 = s.store.size;
      assert(s.ingest("Don't give epinephrine", { source: 'voice' }).ignored === 'negated', 'negated');
      assert(s.ingest('Did we give epi?', { source: 'voice' }).ignored === 'question', 'question');
      assert(s.store.size === n0, 'something was logged');
    });
    check('Closed loop: an administration links to the open order of the same drug', () => {
      const { started, adv } = mk(); const s = started();
      const o = s.ingest('Give epinephrine one milligram', { source: 'voice' }).added[0]; adv(8);
      const a = s.ingest('Epinephrine one milligram given', { source: 'voice' }).added[0];
      assert(a.links.orderId === o.id && s.store.get(o.id).links.fulfilledBy === a.id, 'not linked');
    });
    check('Open order raises a reminder after the placeholder interval', () => {
      const { started, adv } = mk(); const s = started();
      s.ingest('Give epinephrine', { source: 'voice' }); adv(50); const al = s.tick();
      assert(al.some((a) => a.ruleId === 'R-ORDER-OPEN'), 'no reminder');
    });
    check('Dose-consistency check: 1 mg then 10 mg is flagged (no dose knowledge used)', () => {
      const { started, adv } = mk(); const s = started();
      s.ingest('Epinephrine one milligram given', { source: 'voice' }); adv(200);
      const r = s.ingest('Epinephrine ten milligrams given', { source: 'voice' });
      assert(r.alerts.some((a) => a.ruleId === 'R-DOSE-CHANGE' && a.level === 'attention'), 'not flagged');
    });
    check('Repeat sooner than placeholder interval is flagged', () => {
      const { started, adv } = mk(); const s = started();
      s.ingest('Epinephrine one milligram given', { source: 'voice' }); adv(60);
      assert(s.ingest('Epinephrine one milligram given', { source: 'voice' }).alerts.some((a) => a.ruleId === 'R-MED-SOON'), 'not flagged');
    });
    check('Repeat-medication interval reminder counts only CONFIRMED administrations', () => {
      const { started, adv } = mk(); const s = started();
      const ev = s.ingest('Epinephrine one milligram given', { source: 'voice' }).added[0]; adv(200);
      assert(!s.tick().some((a) => a.ruleId === 'R-MED-INTERVAL'), 'fired on an unconfirmed administration');
      s.confirm(ev.id); assert(s.tick().some((a) => a.ruleId === 'R-MED-INTERVAL'), 'did not fire after confirmation');
    });
    check('Compression-interval reminder fires at the placeholder threshold and can be acknowledged', () => {
      const { started, adv } = mk(); const s = started();
      s.ingest('Starting compressions', { source: 'voice' }); adv(121);
      const a = s.tick().find((x) => x.ruleId === 'R-CYCLE' && /since compressions/.test(x.reason.en));
      assert(a && a.placeholder && a.ack === null && a.rulesetVersion, 'missing reminder/metadata');
      s.ack(a.id); assert(s.alerts.find((x) => x.id === a.id).ack.by, 'not acknowledged');
    });
    check('Every alert carries reason, rule, source events, timestamp and ack state', () => {
      const { started, adv } = mk(); const s = started();
      s.ingest('Shock delivered', { source: 'voice' }); adv(1);
      const a = s.alerts[0]; assert(a && a.reason.en && a.reason.ar && a.ruleId && a.sourceEventIds.length && a.triggeredAt && 'ack' in a, JSON.stringify(a));
    });
    check('Correction keeps before/after history and marks CORRECTED', () => {
      const { started } = mk(); const s = started();
      const ev = s.ingest('Epi 1 given', { source: 'voice' }).added[0];
      s.correct(ev.id, { data: { unit: 'mg' } }, 'unit confirmed by team leader');
      const e = s.store.get(ev.id); const h = e.history.find((x) => x.action === 'corrected');
      assert(e.status === 'corrected' && h.before.data.unit === null && h.after.data.unit === 'mg', 'history');
    });
    check('Rejected events are kept (audit) but ignored by reminders', () => {
      const { started, adv } = mk(); const s = started();
      const ev = s.ingest('Starting compressions', { source: 'voice' }).added[0]; s.reject(ev.id, 'misheard');
      adv(130); assert(!s.tick().some((a) => a.ruleId === 'R-CYCLE'), 'rejected event triggered a reminder');
      assert(s.store.get(ev.id).status === 'rejected' && s.store.audit.some((a) => a.action === 'rejected'), 'not kept');
    });
    check('Manual medication entry still requires a separate confirmation', () => {
      const { started } = mk(); const s = started();
      const { ev } = s.addManual('drug_admin', { drug: 'epinephrine', dose: 1, unit: 'mg' }, { channel: 'form' });
      assert(ev.status === 'pending', ev.status);
    });
    check('Possible duplicate within seconds is flagged', () => {
      const { started, adv } = mk(); const s = started();
      s.ingest('Shock delivered', { source: 'voice' }); adv(3);
      assert(s.ingest('Shock delivered', { source: 'voice' }).alerts.some((a) => a.ruleId === 'R-DUP'), 'no duplicate alert');
    });
    check('Approval is only possible after the session ends', () => {
      const { started } = mk(); const s = started(); let threw = false;
      try { s.approve(); } catch (e) { threw = true; } assert(threw, 'approved during session');
      s.end(); s.approve('reviewed'); assert(s.state === 'approved', s.state);
    });
    check('Rejecting an administration re-opens the order it fulfilled (open-order reminder can fire)', () => {
      const { started, adv } = mk(); const s = started();
      s.ingest('Give amiodarone', { source: 'voice' }); adv(5);
      const adm = s.ingest('Amiodarone given', { source: 'voice' }).added[0];
      const ord = kinds(s, 'drug_order')[0];
      assert(ord.links.fulfilledBy === adm.id, 'order not linked');
      s.reject(adm.id, 'misheard');
      assert(!ord.links.fulfilledBy, 'order still points at a rejected administration');
      adv(400); assert(s.tick().some((a) => a.ruleId === 'R-ORDER-OPEN'), 'open-order reminder did not fire');
    });
    return out;
  }
  return { title, run };
});
