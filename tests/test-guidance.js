/* GUIDE & REMIND tests: preparation status, patient context, protocol template selection, checkpoints, allergy cross-check. */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(req ? require('../src/rules/resus.js') : root.MUSAIF.resus, req ? require('../src/events/clock.js') : root.MUSAIF.clock,
    req ? require('../data/patient-sim.js') : root.MUSAIF.patient);
  (root.MUSAIF = root.MUSAIF || {}).testGuidance = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RS, C, PATIENT) {
  'use strict';
  const title = 'Guidance: patient context, protocol & checkpoints';
  function mk(patient) {
    let r = 0; const w = Date.UTC(2026, 11, 6, 18, 0, 0);
    const clock = C.createClock({ mode: 'live', realNow: () => r, wallNow: () => w + r });
    const s = RS.createResus({ clock, patient });
    return { s, adv: (sec) => { r += sec * 1000; }, started: () => { s.acknowledgePrivacy(); s.start(); return s; } };
  }
  const cp = (s, id) => s.protocol().checkpoints.find((c) => c.id === id);
  function run() {
    const out = [];
    const check = (name, fn) => { try { fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, err: e.message }); } };
    const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };

    check('Preparation is logged as preparation, never as an order or administration', () => {
      const s = mk(PATIENT).started();
      s.ingest('Prepare epinephrine', { source: 'voice' }); s.ingest('جهزو ادرينالين', { source: 'voice' });
      assert(s.store.list((e) => e.kind === 'drug_prep').length === 2, 'prep count');
      assert(s.store.list((e) => e.kind === 'drug_admin' || e.kind === 'drug_order').length === 0, 'prep became order/admin');
      assert(s.store.list((e) => e.kind === 'drug_prep').every((e) => e.status === 'pending'), 'prep should wait for confirmation');
    });
    check('Defibrillator preparation is not a shock', () => {
      const s = mk(PATIENT).started();
      s.ingest('Prepare for defibrillation', { source: 'voice' });
      assert(s.store.list((e) => e.kind === 'defib_prep').length === 1, 'no defib_prep');
      assert(s.store.list((e) => e.kind === 'shock').length === 0, 'logged a shock');
    });
    check('No patient profile → no template selected, with a stated reason', () => {
      const s = mk(null).started(); const p = s.protocol();
      assert(p.template === null && /No patient profile/.test(p.reason.en), 'template chosen without profile');
      assert(p.checkpoints.length === 0, 'checkpoints without template');
    });
    check('Missing age group → no template (nothing is guessed)', () => {
      const s = mk(Object.assign({}, PATIENT, { ageGroup: null })).started();
      assert(s.protocol().template === null, 'template chosen without age');
    });
    check('Adult arrest profile selects the structure-only template', () => {
      const s = mk(PATIENT).started(); const p = s.protocol();
      assert(p.template && p.template.id === 'TPL-ADULT-ARREST-STRUCTURE', 'wrong template');
      assert(/Structure only/.test(p.template.status.en), 'template not labelled structure only');
    });
    check('Weight is undocumented in the profile and is never filled in', () => {
      const s = mk(PATIENT).started(); assert(s.patient.weightKg === null, 'weight invented');
    });
    check('Reassessment checkpoint counts down from compressions and becomes overdue', () => {
      const { s, adv, started } = mk(PATIENT); started();
      s.ingest('Start compressions', { source: 'voice' }); adv(30);
      let c = cp(s, 'CP-REASSESS'); assert(c.state === 'due' && Math.round(c.remaining) === 90, 'due ' + c.state + ' ' + c.remaining);
      adv(100); c = cp(s, 'CP-REASSESS'); assert(c.state === 'overdue', 'not overdue');
      assert(s.protocol().next.id === 'CP-RHYTHM' || s.protocol().next.state === 'overdue', 'next not urgent');
    });
    check('Medication timing starts only from a CONFIRMED administration', () => {
      const { s, adv, started } = mk(PATIENT); started();
      const a = s.ingest('Epinephrine given', { source: 'voice' }).added[0];
      assert(cp(s, 'CP-MED-epinephrine').state === 'waiting', 'timer started before confirmation');
      s.confirm(a.id); adv(60);
      const c = cp(s, 'CP-MED-epinephrine'); assert(c.state === 'due' && Math.round(c.remaining) === 120, c.state + ' ' + c.remaining);
    });
    check('Allergy cross-check: a heard medication that matches the profile raises R-ALLERGY once', () => {
      const s = mk(PATIENT).started();
      const r1 = s.ingest('Amiodarone is in the cart', { source: 'voice' });
      assert(r1.alerts.some((a) => a.ruleId === 'R-ALLERGY' && a.level === 'attention'), 'no allergy alert on mention');
      const r2 = s.ingest('Prepare amiodarone', { source: 'voice' });
      assert(!r2.alerts.some((a) => a.ruleId === 'R-ALLERGY'), 'allergy alert repeated');
      assert(cp(s, 'CP-ALLERGY').state === 'flagged', 'checkpoint not flagged');
    });
    check('Allergy flag leads "Next" until the reminder is acknowledged, then stays listed', () => {
      const s = mk(PATIENT).started();
      const al = s.ingest('Prepare amiodarone', { source: 'voice' }).alerts.find((a) => a.ruleId === 'R-ALLERGY');
      assert(s.protocol().next.id === 'CP-ALLERGY' || s.protocol().next.state === 'needed', 'allergy not prioritised');
      s.ack(al.id);
      assert(!s.protocol().next || s.protocol().next.id !== 'CP-ALLERGY', 'still next after acknowledgement');
      assert(cp(s, 'CP-ALLERGY').state === 'flagged', 'flag removed from list');
    });
    check('Allergy cross-check is silent without a profile and for non-matching drugs', () => {
      const s1 = mk(null).started(); assert(!s1.ingest('Prepare amiodarone', { source: 'voice' }).alerts.some((a) => a.ruleId === 'R-ALLERGY'), 'alert without profile');
      const s2 = mk(PATIENT).started(); assert(!s2.ingest('Prepare epinephrine', { source: 'voice' }).alerts.some((a) => a.ruleId === 'R-ALLERGY'), 'alert for non-allergen');
    });
    check('Patient context cannot be changed once the session has started', () => {
      const s = mk(PATIENT).started(); let threw = false; try { s.setPatient(null); } catch (e) { threw = true; } assert(threw, 'changed mid-session');
    });
    check('Template text carries no doses, energies or treatment steps', () => {
      const s = mk(PATIENT).started(); s.ingest('Start compressions', { source: 'voice' });
      const txt = JSON.stringify(s.protocol());
      assert(!/\b(mg|mcg|µg|joule|J)\b/i.test(txt.replace(/"id":"[^"]*"/g, '')), 'clinical value in template');
    });
    return out;
  }
  return { title, run };
});
