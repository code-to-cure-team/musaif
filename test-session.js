/* Unified operation session: one ID, one store, emergency mode inside the operation. */
(function (root, factory) {
  const req = typeof require === 'function';
  const g = (p, k) => (req ? require(p) : root.MUSAIF[k]);
  const api = factory(g('../src/session/session.js', 'session'), g('../src/events/clock.js', 'clock'), g('../data/session-sim.js', 'sessionSim'));
  (root.MUSAIF = root.MUSAIF || {}).testSession = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (SE, C, SIM) {
  'use strict';
  const title = 'Unified operation session';
  function mk(pt) {
    let r = 0; const w = Date.UTC(2026, 11, 9, 9, 0, 0);
    const clock = C.createClock({ mode: 'live', realNow: () => r, wallNow: () => w + r });
    const s = SE.createSession({ clock, patient: pt === undefined ? SIM.PATIENTS[0] : pt, procedure: SIM.PROCEDURES[0] });
    s.acknowledgePrivacy(); s.start({ sponge: 10, needle: 4 });
    return { s, adv: (sec) => { r += sec * 1000; } };
  }
  function run() {
    const out = [];
    const check = (name, fn) => { try { fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, err: e.message }); } };
    const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
    check('One session: counts, clinical events and checklist phases share one store and one session ID', () => {
      const { s } = mk();
      assert(/^SES-/.test(s.id) && s.E.scenario.id === s.id && s.OR.caseInfo.id === s.id, 'id');
      assert(s.OR.store === s.E.store, 'separate stores');
      s.ingest('Time out complete', { source: 'manual', channel: 'typed' });
      s.ingest('IV access established', { source: 'voice' });
      const kinds = s.E.store.list(() => true).map((e) => e.kind);
      ['session_start', 'or_count', 'access'].forEach((k) => assert(kinds.includes(k), 'missing ' + k + ' in ' + kinds.join(',')));
      assert(s.counts().find((c) => c.item === 'sponge').opening === 10, 'opening count');
    });
    check('Opening counts entered by the team are recorded as their confirmed entries', () => {
      const { s } = mk(); const oc = s.E.store.list((e) => e.kind === 'or_count');
      assert(oc.length === 2 && oc.every((e) => e.status === 'confirmed'), 'statuses ' + oc.map((e) => e.status));
    });
    check('Outside emergency mode, resuscitation reminders and the emergency template stay off', () => {
      const { s, adv } = mk(); adv(900); const a = s.E.tick();
      assert(!a.some((x) => x.ruleId === 'R-ACCESS'), 'R-ACCESS fired during a normal operation');
      assert(s.E.protocol().template === null, 'template shown outside emergency');
    });
    check('SAFETY: a spoken "code blue" only OFFERS emergency mode; it never switches it on', () => {
      const { s } = mk(); const r = s.ingest('Code blue, starting compressions', { source: 'voice' });
      assert(r.suggestEmergency && !s.emergency, 'emergency switched on by speech');
      assert(s.E.store.list((e) => e.kind === 'emergency_start').length === 0, 'emergency event created');
    });
    check('Emergency mode uses the same engine and store: template and timed reminders start from the emergency', () => {
      const { s, adv } = mk(); adv(600); s.startEmergency({ trigger: 'manual' });
      assert(s.emergency && s.E.protocol().template, 'no template in emergency');
      adv(30); assert(!s.E.tick().some((x) => x.ruleId === 'R-ACCESS'), 'access reminder counted from session start');
      adv(400); assert(s.E.tick().some((x) => x.ruleId === 'R-ACCESS'), 'no access reminder in emergency');
    });
    check('SAFETY: in emergency mode a medication question or mention is still never an administration', () => {
      const { s } = mk(); s.startEmergency({}); s.ingest('Should we give epinephrine?', { source: 'voice' }); s.ingest('Epinephrine', { source: 'voice' });
      assert(s.E.store.list((e) => e.kind === 'drug_admin').length === 0, 'admin created');
    });
    check('Returning to the operation keeps the whole timeline, the patient and the counts', () => {
      const { s, adv } = mk(); s.ingest('IV access established', { source: 'voice' }); adv(60);
      s.startEmergency({}); s.ingest('Starting compressions', { source: 'voice' }); adv(120); s.endEmergency('ROSC, back to the operation');
      const before = s.E.store.size; adv(10); s.ingest('Two more sponges added', { source: 'manual' });
      assert(!s.emergency && s.E.store.size > before, 'cannot record after returning');
      assert(s.E.patient && s.E.patient.id === 'SIM-PT-0417', 'patient lost');
      assert(s.E.store.list((e) => e.kind === 'emergency_start').length === 1 && s.E.store.list((e) => e.kind === 'emergency_end').length === 1, 'episode events');
      assert(s.E.store.list((e) => e.kind === 'access').length === 1 && s.counts().find((c) => c.item === 'sponge').opening === 10, 'earlier events lost');
      assert(s.E.protocol().next === null, 'emergency next-step still shown after return');
    });
    check('Allergy cross-check works for the whole operation, not only in emergency mode', () => {
      const { s } = mk(); const r = s.ingest('Prepare amiodarone', { source: 'voice' });
      assert(s.E.alerts.some((a) => a.ruleId === 'R-ALLERGY'), 'no allergy alert');
    });
    check('Synthetic procedures carry structure only: WHO phases note and an empty hospital-protocol slot', () => {
      SIM.PROCEDURES.forEach((p) => { assert(/WHO/.test(p.structure.en) && /not loaded/i.test(p.protocol.en), p.id); assert(!p.steps && !p.drugs, 'clinical content in ' + p.id); });
      assert(SIM.PATIENTS.every((p) => /synthetic/i.test(p.source.en)), 'unlabelled patient');
    });
    check('Arabic 11–19 counts are read as one number (إحدى عشر = 11, not 10)', () => {
      const NLU = typeof require === 'function' ? require('../src/recognition/nlu.js') : globalThis.MUSAIF.nlu;
      const a = NLU.parseOR('عدّ الإغلاق إحدى عشر شاش').events[0], b = NLU.parseOR('عد البداية اثنا عشر شاش').events[0];
      assert(a && a.n === 11 && a.action === 'final', 'got ' + JSON.stringify(a)); assert(b && b.n === 12, 'got ' + JSON.stringify(b));
    });
    check('The operation record lists counts, emergency episodes and only confirmed entries as the record', () => {
      const OP = typeof require === 'function' ? (require('../src/report/labels.js'), require('../src/report/codesheet.js'), require('../src/report/opreport.js')) : globalThis.MUSAIF.opreport;
      const { s, adv } = mk(); s.startEmergency({}); s.ingest('Epinephrine one milligram given', { source: 'voice' }); adv(60); s.endEmergency('back');
      s.OR.addCount('final', 'sponge', 9); s.OR.addCount('final', 'needle', 4);
      s.E.end();
      const html = OP.renderHTML(s, 'en'), j = OP.toJSON(s);
      assert(/COUNT NOT RECONCILED/.test(html) && j.countGate.state === 'hold', 'count hold missing');
      assert(j.emergencies.length === 1 && j.emergencies[0].to != null, 'episode missing');
      const conf = /Medications and interventions confirmed by the team \((\d+)\)/.exec(html); assert(conf && conf[1] === '0', 'unconfirmed drug listed as given: ' + (conf && conf[1]));
      assert(/Not confirmed – not part of the record \([1-9]/.test(html), 'pending entry not listed apart');
      assert(/DRAFT/.test(html) && j.synthetic === true, 'draft/synthetic');
    });
    return out;
  }
  return { run, title };
});
