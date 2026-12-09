/* Tests for the monitor feed, Clinical Exception Mode, pre-session plan and saved reports. */
(function (root, factory) {
  const req = typeof require === 'function';
  const g = (p, k) => (req ? require(p) : root.MUSAIF[k]);
  const api = factory(g('../src/rules/resus.js', 'resus'), g('../src/events/clock.js', 'clock'), g('../src/rules/monitor.js', 'monitor'),
    g('../src/rules/exception.js', 'exception'), g('../src/rules/plan.js', 'plan'), g('../data/vitals-sim.js', 'vitalsSim'), g('../data/patient-sim.js', 'patient'));
  (root.MUSAIF = root.MUSAIF || {}).testVision = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (RS, C, MON, EX, PL, FEED, PT) {
  'use strict';
  const title = 'Monitor, exception mode, plan & reports';
  function mk() {
    let r = 0; const w = Date.UTC(2026, 11, 5, 18, 0, 0);
    const clock = C.createClock({ mode: 'live', realNow: () => r, wallNow: () => w + r });
    const s = RS.createResus({ clock }); s.acknowledgePrivacy(); s.start();
    return { s, adv: (sec) => { r += sec * 1000; } };
  }
  const allText = (o) => JSON.stringify(o).toLowerCase();
  const ADVICE = /\b(give|administer|recommend|should|consider|mg\b|dose of|switch to|instead use)\b|أعط|ننصح|يُنصح|الجرعة/;
  function run() {
    const out = [];
    const check = (name, fn) => { try { fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, err: e.message }); } };
    const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };

    check('Monitor feed is labelled synthetic and not connected', () => {
      assert(/synthetic/i.test(FEED.source.en) && /not connected/i.test(FEED.source.en), 'label'); assert(FEED.frames.length >= 3, 'frames');
    });
    check('Monitor reads the frame that applies at a given second', () => {
      assert(MON.frameAt(FEED, 0).t === 0, 't0'); assert(MON.frameAt(FEED, 270).t === 268, 't268'); assert(MON.frameAt(FEED, 9999).t === FEED.frames[FEED.frames.length - 1].t, 'last');
    });
    check('Monitor reports a change only when a reading appears, is lost, or moves by the change rule', () => {
      const a = { hr: 100, spo2: 95, sys: 100, dia: 60, rr: 12, temp: 36.5 };
      assert(MON.changesBetween(a, Object.assign({}, a, { hr: 105 })).length === 0, 'small move flagged');
      const big = MON.changesBetween(a, Object.assign({}, a, { sys: 70, dia: 40 })); assert(big.length === 1 && big[0].kind === 'down', 'drop not flagged');
      assert(MON.changesBetween(Object.assign({}, a, { hr: null }), a)[0].kind === 'appeared', 'appeared');
    });
    check('Monitor steps through the feed once; each change set is reported a single time', () => {
      const m = MON.createMonitor(FEED); const first = m.step(400); const again = m.step(400);
      assert(first.length >= 2 && again.length === 0, 'first ' + first.length + ' again ' + again.length);
    });
    check('Monitor changes are observations: they cannot be confirmed as clinical events', () => {
      const { s } = mk(); const ev = s.store.add({ kind: 'monitor_obs', source: 'monitor', channel: 'feed', data: { summary: { en: 'x', ar: 'x' } } });
      let threw = false; try { s.confirm(ev.id); } catch (e) { threw = true; } assert(threw && ev.status === 'detected', 'confirmed');
    });
    check('SAFETY: exception mode gathers context with a source for every item', () => {
      const c = EX.build({ trigger: 'allergy', patient: PT, protocol: {}, sec: 50 });
      assert(c.context.length >= 5, 'items ' + c.context.length); assert(c.context.every((x) => x.src), 'item without source');
      assert(c.context.some((x) => x.flag), 'allergy not highlighted');
    });
    check('SAFETY: exception mode contains no treatment advice, in either language', () => {
      ['allergy', 'monitor', 'team'].forEach((tr) => {
        const c = EX.build({ trigger: tr, patient: PT, protocol: {}, sec: 10 }); const txt = allText([c.title, c.discrepancy, c.references, c.deviationNote]);
        assert(!ADVICE.test(txt), tr + ': advice-like text: ' + (txt.match(ADVICE) || [])[0]);
      });
      assert(/does not suggest treatment/i.test(EX.build({ trigger: 'team' }).notice.en), 'notice missing');
    });
    check('Evidence step searches every source and reports unavailable ones instead of skipping them', () => {
      const PK = typeof require === 'function' ? require('../data/reference-pack-demo.js') : globalThis.MUSAIF.referencePack;
      const c = EX.build({ trigger: 'allergy', drug: 'amiodarone', patient: PT, events: [], pack: PK });
      assert(c.evidence.length === 6, 'sources ' + c.evidence.length);
      assert(c.evidence[0].status === 'found' && c.evidence[2].status === 'found', 'record/pack not found');
      assert(c.evidence.filter((x) => x.status === 'unavailable').length === 3, 'unavailable count');
      assert(c.evidence.every((x) => x.limitation && x.limitation.en), 'missing limitation');
      assert(!ADVICE.test(JSON.stringify(PK).toLowerCase()), 'demo pack contains advice-like text');
    });
    check('References are shown by status only: UpToDate needs a licence, hospital protocol not loaded', () => {
      const r = EX.REFERENCES; assert(r.find((x) => x.id === 'uptodate').status === 'licence', 'uptodate'); assert(r.find((x) => x.id === 'hospital').status === 'not_loaded', 'hospital');
      assert(r.every((x) => !x.content && !x.url), 'reference content shipped');
    });
    check('A team decision is documented as a deviation, in the team\'s own words, with a reason', () => {
      const { s } = mk(); const c = EX.build({ trigger: 'team', patient: PT, protocol: s.protocol() });
      const ev = EX.record(s, c, { decision: 'Team leader decided to continue', reason: 'judgement' });
      assert(ev.kind === 'decision' && ev.data.deviation === true && ev.data.reason === 'judgement' && ev.data.text === 'Team leader decided to continue', 'decision event');
      assert(ev.status === 'confirmed' && ev.channel === 'exception', 'status ' + ev.status);
    });
    check('An empty decision cannot be documented', () => {
      const { s } = mk(); let threw = false; try { EX.record(s, EX.build({ trigger: 'team' }), { decision: '  ' }); } catch (e) { threw = true; } assert(threw, 'empty accepted');
    });
    check('Plan vs actual: a missing step is "not documented", an extra event is "documented deviation", never "error"', () => {
      const { s, adv } = mk(); s.addManual('cpr', {}); adv(30); s.addManual('access', {}); adv(5);
      EX.record(s, EX.build({ trigger: 'team' }), { decision: 'skipped planned airway', reason: 'not_applicable' });
      const cmp = PL.compare(PL.defaultPlan(), s.store.list(() => true), s.session.startedAt);
      assert(cmp.rows.find((r) => r.id === 'cpr').state === 'done', 'cpr');
      assert(cmp.rows.find((r) => r.id === 'airway').state === 'not_documented', 'airway');
      assert(cmp.deviations.length === 1, 'deviation count');
      assert(!/error|mistake|خطأ/i.test(JSON.stringify(cmp)), 'error wording');
    });
    check('Saved report is a frozen copy: full event history kept, later changes do not alter it', () => {
      const AR = typeof require === 'function' ? (require('../src/report/labels.js'), require('../src/report/codesheet.js'), require('../src/report/archive.js')) : globalThis.MUSAIF.archive;
      const { s, adv } = mk(); const r = s.addManual('cpr', {}); adv(10); s.end(); s.approve('ok');
      const rep = AR.snapshot(s, {}); const before = JSON.stringify(rep.events);
      s.store.list(() => true).forEach((e) => { e.history.push({ action: 'tamper' }); });
      assert(JSON.stringify(rep.events) === before, 'report changed with the store');
      assert(rep.events.find((e) => e.id === r.ev.id).history.length >= 2, 'history missing');
      assert(rep.approved && rep.storage === 'prototype-local' && rep.html.en && rep.html.ar, 'report fields');
    });
    check('Shipped demo reports are synthetic and keep corrected and rejected entries', () => {
      const D = typeof require === 'function' ? require('../data/demo-reports.js') : globalThis.MUSAIF.demoReports;
      assert(D.length === 2 && D.every((r) => r.demo), 'demo flag');
      const st = D[0].events.map((e) => e.status); assert(st.includes('rejected') && st.includes('corrected'), 'statuses ' + st.join(','));
      assert(D[0].summary.decisions === 1, 'decision kept');
    });
    return out;
  }
  return { run, title };
});
