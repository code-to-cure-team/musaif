/* Shared evaluator for recognition cases (Node and in-browser Test panel). */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).evaluate = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function matches(actual, exp) {
    return Object.keys(exp).every((k) => (exp[k] === undefined ? actual[k] === undefined : actual[k] === exp[k]));
  }
  function evalCase(parse, c) {
    const evs = parse(c.t).events;
    const missing = c.e.filter((x) => !evs.some((a) => matches(a, x)));
    const extra = c.e.length === 0 ? evs.slice() : evs.filter((a) => !c.e.some((x) => x.type === a.type));
    return { ok: missing.length === 0 && extra.length === 0, missing, extra, got: evs };
  }
  function evaluate(parse, cases) {
    const rows = cases.map((c) => Object.assign({ id: c.id, t: c.t, why: c.why, expected: c.e }, evalCase(parse, c)));
    const passed = rows.filter((r) => r.ok).length;
    return { total: rows.length, passed, rows, failures: rows.filter((r) => !r.ok) };
  }
  return { evaluate, evalCase, matches };
});
