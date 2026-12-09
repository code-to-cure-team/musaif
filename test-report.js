/* Code Sheet tests: the record comes from the event store and never shows unconfirmed items as confirmed. */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(req ? require('../src/rules/resus.js') : root.MUSAIF.resus, req ? require('../src/events/clock.js') : root.MUSAIF.clock, req ? require('../src/report/codesheet.js') : root.MUSAIF.codesheet);
  (root.MUSAIF = root.MUSAIF || {}).testReport = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RS, C, CS) {
  'use strict';
  const title = 'Code Sheet';
  function session(patient) {
    let r = 0; const w = Date.UTC(2026, 11, 5, 18, 0, 0);
    const clock = C.createClock({ mode: 'live', realNow: () => r, wallNow: () => w + r });
    const s = RS.createResus({ clock, patient }); s.acknowledgePrivacy(); s.start();
    const adv = (x) => { r += x * 1000; };
    const say = (txt) => s.ingest(txt, { source: 'voice', channel: 'speech-webspeech' }).added;
    const cpr = say('Code blue, starting compressions'); adv(10);
    const mention = say('Amiodarone is in the cart')[0]; adv(5);
    const adm = say('Epinephrine one milligram given')[0]; adv(5);
    const shock = say('Shock delivered')[0]; adv(5);
    const wrong = say('Patient intubated')[0]; adv(5);
    const unit = say('Epi 1 given')[0];
    cpr.forEach((e) => s.confirm(e.id)); s.confirm(adm.id); s.reject(wrong.id, 'misheard');
    s.correct(unit.id, { data: { unit: 'mg' } }, 'unit confirmed');
    return { s, ids: { mention: mention.id, adm: adm.id, shock: shock.id, wrong: wrong.id, unit: unit.id } };
  }
  function run() {
    const out = [];
    const check = (name, fn) => { try { fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, err: e.message }); } };
    const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
    check('SAFETY: unconfirmed events never appear in the confirmed record', () => {
      const { s, ids } = session(); const d = CS.build(s);
      assert(!d.confirmed.some((r) => r.id === ids.shock), 'pending shock in confirmed record');
      assert(d.confirmed.every((r) => r.status === 'confirmed' || r.status === 'corrected'), 'non-verified row in confirmed');
      assert(d.unconfirmed.some((r) => r.id === ids.shock), 'pending shock missing from unconfirmed section');
    });
    check('SAFETY: a medication mention is listed only as an unconfirmed observation', () => {
      const { s, ids } = session(); const d = CS.build(s);
      assert(!d.confirmed.some((r) => r.id === ids.mention) && d.unconfirmed.some((r) => r.id === ids.mention && r.kind === 'drug_mention'), 'mention misplaced');
      assert(!Object.keys(d.summary.medicationsConfirmed).includes('amiodarone'), 'mention counted as administered');
    });
    check('Rejected entries are excluded from the record but kept in their own section and the audit', () => {
      const { s, ids } = session(); const d = CS.build(s);
      assert(!d.confirmed.some((r) => r.id === ids.wrong) && d.rejected.some((r) => r.id === ids.wrong), 'rejected misplaced');
      assert(d.audit.some((a) => a.action === 'rejected' && a.eventId === ids.wrong), 'not in audit');
    });
    check('Corrections are marked and keep their note', () => {
      const { s, ids } = session(); const r = CS.build(s).confirmed.find((x) => x.id === ids.unit);
      assert(r && r.status === 'corrected' && r.correction.note === 'unit confirmed' && r.data.unit === 'mg', 'correction');
    });
    check('Timeline and Code Sheet share one source: every event appears exactly once', () => {
      const { s } = session(); const d = CS.build(s);
      const sheetIds = d.confirmed.concat(d.unconfirmed, d.rejected).map((r) => r.id).sort();
      const storeIds = s.store.list((e) => e.kind !== 'session_start' && e.kind !== 'session_end').map((e) => e.id).sort();
      assert(JSON.stringify(sheetIds) === JSON.stringify(storeIds), 'mismatch ' + sheetIds.join(',') + ' vs ' + storeIds.join(','));
    });
    check('Draft is stamped NOT APPROVED; approval stamp only after end + approve', () => {
      const { s } = session(); assert(CS.toText(s).includes('DRAFT – NOT APPROVED'), 'draft stamp');
      s.end(); s.approve('ok'); const txt = CS.toText(s); assert(txt.includes('APPROVED (DEMO)') && CS.build(s).approval.approved, 'approval stamp');
    });
    check('Every export carries the DEMO – SYNTHETIC DATA watermark and explicit time zone', () => {
      const { s } = session(); const d = CS.build(s);
      assert(d.watermark === 'DEMO – SYNTHETIC DATA' && CS.toText(s).split('DEMO – SYNTHETIC DATA').length >= 3, 'watermark');
      assert(/UTC\+03:00/.test(d.session.started) && d.timeZone, 'time zone');
      assert(d.ruleset.id === 'MUSAIF-SIM-PLACEHOLDER', 'ruleset');
    });
    check('Code Sheet shows the patient context and template status; weight is "not documented", never guessed', () => {
      const P = (typeof require === 'function') ? require('../data/patient-sim.js') : globalThis.MUSAIF.patient;
      const { s } = session(P); const d = CS.build(s);
      assert(d.context.patient && d.context.patient.id === 'SIM-PT-0417' && d.context.patient.weight === null, 'patient context');
      assert(d.context.protocol.template && /Structure only/.test(d.context.protocol.template.status.en), 'template status');
      const html = CS.renderHTML(s, 'en'); assert(html.includes('not documented') && html.includes('Not connected to any hospital system'), 'html context');
      assert(CS.toText(s, 'ar').includes('غير موثق'), 'arabic text context');
    });
    check('Without a profile the Code Sheet says so explicitly', () => {
      const { s } = session(null); assert(CS.renderHTML(s, 'en').includes('No patient profile was used'), 'no-profile line');
    });
    check('Summary counts only confirmed events', () => {
      const { s } = session(); const d = CS.build(s);
      assert(d.summary.shocksConfirmed === 0, 'pending shock counted');
      assert(d.summary.medicationsConfirmed.epinephrine.length === 2, 'expected confirmed + corrected epinephrine, got ' + JSON.stringify(d.summary.medicationsConfirmed));
    });
    return out;
  }
  return { title, run };
});
