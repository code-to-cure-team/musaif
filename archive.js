/*
 * Musa’if / report/archive.js – saved session reports.
 *
 * When a Code Sheet is signed off, a frozen copy of the session is saved: session information, the full event list
 * with every event's history (confirmed, pending, corrected, rejected), alerts, protocol and plan, review status,
 * and the rendered sheet in English and Arabic. The copy is never recomputed, so the original history is preserved.
 *
 * Storage: this browser only (localStorage), plus two synthetic demo sessions shipped with the app.
 * This is a prototype archive, NOT hospital-grade medical-record storage: no accounts, no encryption, no backup.
 */
(function (root, factory) {
  const api = factory(root);
  (root.MUSAIF = root.MUSAIF || {}).archive = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const KEY = 'musaif.reports.v1', MAX = 25;
  let memory = [];   // fallback when browser storage is blocked
  const R = () => root.MUSAIF || {};

  function readStore() {
    try { const s = root.localStorage && root.localStorage.getItem(KEY); return s ? JSON.parse(s) : memory; } catch (e) { return memory; }
  }
  function writeStore(list) {
    memory = list;
    try { if (root.localStorage) root.localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (e) { return false; }
  }
  function summarize(events) {
    const n = (f) => events.filter(f).length;
    return {
      events: events.length,
      confirmed: n((e) => e.status === 'confirmed'), corrected: n((e) => e.status === 'corrected'),
      pending: n((e) => e.status === 'pending'), rejected: n((e) => e.status === 'rejected'),
      decisions: n((e) => e.kind === 'decision'),
    };
  }
  /** snapshot(engine, extra) -> report object (plain JSON, frozen copy) */
  function snapshot(E, extra) {
    const CS = R().codesheet, OP = R().opreport, S = extra && extra.session;
    const data = S && OP ? OP.toJSON(S) : CS.build(E);
    const events = E.store.list(() => true).map((e) => JSON.parse(JSON.stringify(e)));
    return {
      id: 'RPT-' + (E.session.startedAt || Date.now()).toString(36).toUpperCase(),
      savedAt: Date.now(), demo: !!(extra && extra.demo),
      title: (extra && extra.title) || (E.scenario ? E.scenario.id : 'Session'),
      mode: E.clock.mode, startedAt: E.session.startedAt, endedAt: E.session.endedAt,
      approved: E.state === 'approved', approvedBy: E.session.approvedBy || null, approvedAt: E.session.approvedAt || null,
      patient: E.patient ? E.patient.id : null,
      plan: (extra && extra.plan) || null,
      alerts: (E.alerts || []).map((a) => JSON.parse(JSON.stringify(a))),
      summary: summarize(events),
      events, data,
      html: S && OP ? { en: OP.renderHTML(S, 'en'), ar: OP.renderHTML(S, 'ar') } : { en: CS.renderHTML(E, 'en'), ar: CS.renderHTML(E, 'ar') },
      text: S && OP ? { en: OP.toText(S, 'en'), ar: OP.toText(S, 'ar') } : { en: CS.toText(E, 'en'), ar: CS.toText(E, 'ar') },
      kind: S ? 'operation' : 'resuscitation', sessionId: S ? S.id : null,
      storage: 'prototype-local',
    };
  }
  function save(E, extra) {
    const rep = snapshot(E, extra);
    const list = readStore().filter((r) => r.id !== rep.id);
    list.unshift(rep);
    const ok = writeStore(list.slice(0, MAX));
    return { report: rep, persisted: ok };
  }
  function list() {
    const demos = (R().demoReports || []).map((r) => Object.assign({}, r, { demo: true }));
    return readStore().concat(demos);
  }
  const get = (id) => list().find((r) => r.id === id) || null;
  function remove(id) { writeStore(readStore().filter((r) => r.id !== id)); }
  return { KEY, snapshot, save, list, get, remove, summarize };
});
