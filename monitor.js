/*
 * Musa’if / rules/monitor.js
 * Reads a monitor feed (today: the SIMULATED feed SIM-MON-01) and reports what changed.
 *
 * Change rule (placeholder, not clinical alarm limits): a reading that appears, disappears, or moves by at least
 * CHANGE_PCT percent between consecutive frames is marked as a change worth a look. Musa’if never sets clinical
 * thresholds, never replaces the monitor’s own alarms, and never interprets a reading clinically.
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).monitor = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const CHANGE_PCT = 15;   // placeholder change rule, labelled on screen
  const SIGNALS = ['hr', 'spo2', 'sys', 'rr', 'temp'];
  const NAME = { hr: { en: 'Heart rate', ar: 'النبض' }, spo2: { en: 'SpO2', ar: 'تشبع الأكسجين' }, sys: { en: 'Blood pressure', ar: 'ضغط الدم' }, rr: { en: 'Resp. rate', ar: 'معدل التنفس' }, temp: { en: 'Temperature', ar: 'الحرارة' } };
  const UNIT = { hr: '/min', spo2: '%', sys: 'mmHg', rr: '/min', temp: '°C' };

  function frameAt(feed, sec) {
    if (!feed || !feed.frames || !feed.frames.length) return null;
    let f = null; for (const x of feed.frames) { if (x.t <= sec) f = x; else break; }
    return f;
  }
  const fmt = (f, k) => (f[k] == null ? '—' : k === 'sys' ? f.sys + '/' + f.dia : String(f[k]));

  /** changes between two frames -> [{ key, from, to, kind:'appeared'|'lost'|'up'|'down', pct }] */
  function changesBetween(a, b) {
    const out = []; if (!a || !b) return out;
    SIGNALS.forEach((k) => {
      const x = a[k], y = b[k];
      if (x == null && y == null) return;
      if (x == null) return out.push({ key: k, from: '—', to: fmt(b, k), kind: 'appeared' });
      if (y == null) return out.push({ key: k, from: fmt(a, k), to: '—', kind: 'lost' });
      const pct = Math.round(((y - x) / x) * 100);
      if (Math.abs(pct) >= CHANGE_PCT) out.push({ key: k, from: fmt(a, k), to: fmt(b, k), kind: pct > 0 ? 'up' : 'down', pct });
    });
    return out;
  }

  /** createMonitor(feed): step(sec) returns new change sets as the session clock passes each frame */
  function createMonitor(feed) {
    let lastIdx = -1;
    function step(sec) {
      const found = [];
      if (!feed) return found;
      for (let i = lastIdx + 1; i < feed.frames.length && feed.frames[i].t <= sec; i++) {
        if (i > 0) { const ch = changesBetween(feed.frames[i - 1], feed.frames[i]); if (ch.length) found.push({ t: feed.frames[i].t, frame: feed.frames[i], changes: ch }); }
        lastIdx = i;
      }
      return found;
    }
    return { step, current: (sec) => frameAt(feed, sec), reset: () => { lastIdx = -1; }, feed };
  }
  return { CHANGE_PCT, SIGNALS, NAME, UNIT, frameAt, changesBetween, createMonitor, fmt };
});
