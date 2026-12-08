/* Content-safety tests: the shipped demo and ruleset carry no clinical dosing or energy guidance. */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(
    req ? require('../src/recognition/nlu.js') : root.MUSAIF.nlu,
    req ? require('../data/scenario-resus-01.js') : root.MUSAIF.scenario,
    req ? require('../src/rules/ruleset.js') : root.MUSAIF.ruleset,
    req ? require('../src/rules/resus.js') : root.MUSAIF.resus,
    req ? require('../src/events/clock.js') : root.MUSAIF.clock);
  (root.MUSAIF = root.MUSAIF || {}).testSafetyContent = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (nlu, SC, RSET, RS, C) {
  'use strict';
  const title = 'Content safety (no clinical values)';
  function run() {
    const out = [];
    const check = (name, fn) => { try { fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, err: e.message }); } };
    const assert = (c, m) => { if (!c) throw new Error(m || 'assertion failed'); };
    check('Demo scenario speaks no medication doses (EN + AR)', () => {
      ['en', 'ar'].forEach((l) => SC.script[l].forEach(([, line]) => {
        nlu.parse(line).events.forEach((e) => assert(e.dose == null, l + ': dose found in "' + line + '"'));
      }));
    });
    check('Demo scenario speaks no defibrillation energies (EN + AR)', () => {
      ['en', 'ar'].forEach((l) => SC.script[l].forEach(([, line]) => {
        nlu.parse(line).events.forEach((e) => assert(e.energy == null, l + ': energy found in "' + line + '"'));
        assert(!/\d/.test(line.replace(/[٠-٩]/g, '1')), l + ': number spoken in "' + line + '"');
      }));
    });
    check('Ruleset holds no dose, unit or energy values and is not tied to a specific drug', () => {
      const txt = JSON.stringify(RSET.RULESET);
      assert(!/\b(mg|mcg|joule|dose[A-Z_]|doseMg|energy)\b/i.test(txt.replace(/dose differs|stated dose|previous recorded dose|dose knowledge|Dose differs|Dose recorded|dose and/gi, '')), 'dose/energy value present');
      assert(RSET.RULESET.rules['R-MED-INTERVAL'].drugs === 'all', 'medication interval rule is drug-specific');
    });
    check('Ruleset is labelled as unverified placeholder values, not clinical guidance', () => {
      const r = RSET.RULESET;
      assert(/not verified/i.test(r.status.en) && /not clinical guidance/i.test(r.status.en), r.status.en);
      assert(r.clinicalSource === null && r.reviewedBy === null, 'claims a clinical source or reviewer');
      Object.keys(r.rules).forEach((id) => { if (r.rules[id].thresholdSec != null) assert(r.rules[id].placeholder === true, id + ' time value not marked placeholder'); });
    });
    check('Scenario still demonstrates a guard: the repeated administration is flagged for verification', () => {
      let rt = 0; const w = Date.UTC(2026, 11, 5, 18, 0, 0);
      const clock = C.createClock({ mode: 'simulation', realNow: () => rt, wallNow: () => w + rt });
      const s = RS.createResus({ clock }); s.acknowledgePrivacy(); s.start();
      const alerts = [];
      let prev = 0;
      SC.script.en.forEach(([sec, line]) => { rt += (sec - prev) * 1000; prev = sec; s.ingest(line, { source: 'simulation', channel: 'script' }).alerts.forEach((a) => alerts.push(a)); });
      assert(alerts.some((a) => a.ruleId === 'R-MED-SOON' && a.level === 'attention'), 'no repeat-administration flag');
      assert(!alerts.some((a) => a.ruleId === 'R-DOSE-CHANGE' || a.ruleId === 'R-UNIT'), 'dose-related reminder raised by a dose-free script');
    });
    return out;
  }
  return { title, run };
});
