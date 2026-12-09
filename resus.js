/*
 * Musa’if / rules/resus.js
 * RESUS session engine: explicit session lifecycle, transcript ingestion into the unified event
 * store, deterministic placeholder reminders with acknowledgement, and status for the display.
 * It never starts a session by itself, never marks anything confirmed on its own, and never
 * turns a medication mention into an administration.
 */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(
    req ? require('../recognition/nlu.js') : root.MUSAIF.nlu,
    req ? require('../events/store.js') : root.MUSAIF.store,
    req ? require('./ruleset.js') : root.MUSAIF.ruleset,
    req ? require('../report/labels.js') : root.MUSAIF.labels,
    req ? require('../events/clock.js') : root.MUSAIF.clock,
    req ? require('./protocol.js') : root.MUSAIF.protocol);
  (root.MUSAIF = root.MUSAIF || {}).resus = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (nlu, storeMod, rulesetMod, LB, clockMod, protocolMod) {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  const mmss = clockMod.mmss;
  const dn = (id) => LB.DRUG[id] || M(id, id);

  function createResus(opts) {
    opts = opts || {};
    const clock = opts.clock || clockMod.createClock({ mode: 'live' });
    const ruleset = opts.ruleset || rulesetMod.RULESET;
    const R = ruleset.rules;
    const scenario = Object.assign({ id: 'SIM-RESUS-01', patientLabel: 'SIM-PT-0417 (synthetic)', title: M('Synthetic scenario', 'سيناريو مصطنع') }, opts.scenario || {});
    const store = storeMod.createStore({ now: () => clock.now(), operator: opts.operator || 'Operator' });
    // Patient context (simulated profile). null = no profile: nothing is assumed.
    let patient = opts.patient || null;
    // mode 'resus' (default): the whole session is a resuscitation. mode 'operation': a surgical session in which the
    // resuscitation rules and template apply only while the team has switched on emergency mode.
    const mode = opts.mode === 'operation' ? 'operation' : 'resus';
    function setPatient(p) { if (S && S.state !== 'setup') throw new Error('The patient context is set before the session starts.'); patient = p || null; }

    let S = fresh();
    function fresh() {
      return { state: 'setup', startedAt: null, endedAt: null, approvedAt: null, approvedBy: null, reviewNote: null, alerts: [], fired: {}, aseq: 0, privacyAck: false, episodes: [] };
    }
    const live = (e) => e.status !== 'rejected';
    const verified = (e) => store.isVerified(e);
    const secOf = (t) => (S.startedAt == null ? 0 : (t - S.startedAt) / 1000);

    /* ---------------- alerts ---------------- */
    function raise(key, ruleId, level, reason, sourceEvents) {
      if (S.fired[key]) return null;
      const now = clock.now();
      S.fired[key] = now;
      const evs = (sourceEvents || []).filter(Boolean);
      const a = {
        id: 'A' + String(++S.aseq).padStart(3, '0'), ruleId, label: R[ruleId] ? R[ruleId].label : M(ruleId, ruleId),
        placeholder: R[ruleId] ? !!R[ruleId].placeholder : true, level, reason, triggeredAt: now, sessionSec: secOf(now),
        sourceEventIds: evs.map((e) => e.id), basedOnUnconfirmed: evs.some((e) => !verified(e)), ack: null,
        rulesetVersion: ruleset.id + ' v' + ruleset.version,
      };
      S.alerts.push(a);
      return a;
    }
    function ack(alertId) {
      const a = S.alerts.find((x) => x.id === alertId);
      if (!a || a.ack) return a || null;
      a.ack = { at: clock.now(), by: store.operator };
      return a;
    }

    /* ---------------- lifecycle ---------------- */
    function acknowledgePrivacy() { S.privacyAck = true; }
    function start() {
      if (S.state !== 'setup') throw new Error('Session already started.');
      if (!S.privacyAck) throw new Error('Confirm the privacy / synthetic-data notice before starting.');
      S.state = 'active'; S.startedAt = clock.now();
      store.add({ kind: 'session_start', source: 'manual', channel: 'button', data: { mode: clock.mode, speed: clock.speed } });
    }
    function end() {
      if (S.state !== 'active') throw new Error('No active session.');
      S.state = 'ended'; S.endedAt = clock.now();
      store.add({ kind: 'session_end', source: 'manual', channel: 'button' });
    }
    /* ---------------- emergency mode (operation sessions) ---------------- */
    const activeEp = () => { const e = S.episodes[S.episodes.length - 1]; return e && e.endedAt == null ? e : null; };
    function startEmergency(o) {
      o = o || {};
      if (S.state !== 'active') throw new Error('No active session.');
      if (activeEp()) return activeEp();
      const ev = store.add({ kind: 'emergency_start', source: 'manual', channel: o.channel || 'button', data: { trigger: o.trigger || 'manual', triggerText: o.triggerText || null } });
      const ep = { startedAt: ev.t, endedAt: null, trigger: o.trigger || 'manual', startId: ev.id };
      S.episodes.push(ep);
      return ep;
    }
    function endEmergency(note) {
      const ep = activeEp(); if (!ep) return null;
      const ev = store.add({ kind: 'emergency_end', source: 'manual', channel: 'button', data: { note: note || null } });
      ep.endedAt = ev.t; ep.endId = ev.id;
      return ep;
    }
    // rules and template run for the whole session in RESUS mode, and only inside emergency mode in an operation
    const rulesOn = () => mode === 'resus' || !!activeEp();
    const rulesFrom = () => (mode === 'resus' ? S.startedAt : (activeEp() ? activeEp().startedAt : S.startedAt));
    function unresolved() { return store.list((e) => e.status === 'pending'); }
    function approve(note) {
      if (S.state !== 'ended') throw new Error('End the session before approving the Code Sheet.');
      S.state = 'approved'; S.approvedAt = clock.now(); S.approvedBy = store.operator; S.reviewNote = note || null;
    }
    function reset() { store.reset(); S = fresh(); }

    /* ---------------- event intake ---------------- */
    const KIND_OF = { start: 'code_called', cpr: 'cpr', rhythmcheck: 'rhythm_check', rhythm: 'rhythm', charging: 'charging', shock: 'shock', iv: 'access', airway: 'airway', rosc: 'rosc', end: 'code_end', defibprep: 'defib_prep' };
    function toInput(pe, parsed, meta) {
      let kind = KIND_OF[pe.type], data = {};
      if (pe.type === 'drug') {
        kind = pe.status === 'administration_stated' ? 'drug_admin' : (pe.status === 'order' ? 'drug_order' : (pe.status === 'preparation' ? 'drug_prep' : 'drug_mention'));
        data = { drug: pe.drug, dose: pe.dose == null ? null : pe.dose, unit: pe.unit == null ? null : pe.unit, unitStated: !!pe.unitStated };
      } else if (pe.type === 'rhythm') data = { rhythm: pe.rhythm };
      else if (pe.type === 'shock' || pe.type === 'charging') data = { energy: pe.energy == null ? null : pe.energy, energyUnitStated: !!pe.energyUnitStated };
      else if (pe.type === 'end') data = { outcome: pe.outcome };
      const conf = [pe.confidence, meta.sttConfidence].filter((x) => typeof x === 'number');
      return {
        kind, data, source: meta.source, channel: meta.channel, raw: meta.raw,
        confidence: conf.length ? Math.min.apply(null, conf) : null, sttConfidence: meta.sttConfidence,
        autoConfirm: false,   // anything interpreted by the machine waits for a human
        flags: { timeReference: parsed.flags.timeReference || null, fuzzy: !!pe.fuzzy, inherited: !!pe.inherited, unclear: !!pe.unclear, unclearReason: pe.unclearReason || null, modelIntent: pe.modelLabel || null, modelProb: pe.modelProb == null ? null : pe.modelProb, modelWords: pe.modelWords || null },
      };
    }

    /** ingest(text, { source:'voice'|'manual'|'simulation', channel, sttConfidence }) */
    function ingest(text, meta) {
      meta = Object.assign({ source: 'manual', channel: 'typed' }, meta || {});
      const parsed = nlu.parse(text);
      const res = { parsed, added: [], alerts: [], ignored: null };
      if (S.state !== 'active') { res.ignored = 'no_active_session'; return res; }
      if (parsed.flags.question) { res.ignored = 'question'; return res; }
      parsed.events.forEach((pe) => {
        const ev = store.add(toInput(pe, parsed, Object.assign({ raw: text }, meta)));
        res.added.push(ev);
        afterAdd(ev).forEach((a) => res.alerts.push(a));
      });
      if (!parsed.events.length) res.ignored = parsed.flags.negated.length ? 'negated' : 'no_command';
      return res;
    }

    /** Manual (button / form) entry. Medication administrations still need confirm(). */
    function addManual(kind, data, extra) {
      if (S.state !== 'active') throw new Error('No active session.');
      const ev = store.add(Object.assign({ kind, data: data || {}, source: 'manual', channel: (extra && extra.channel) || 'button' }, extra || {}));
      return { ev, alerts: afterAdd(ev) };
    }
    /** Vision observation (camera pixel-change zone indicator). Low significance, never confirmed automatically. */
    function addVision(state, extra) {
      if (S.state !== 'active') return null;
      return store.add(Object.assign({ kind: 'vision_obs', data: { state }, source: 'vision', channel: 'camera' }, extra || {}));
    }

    function afterAdd(ev) {
      const out = [];
      const push = (a) => { if (a) out.push(a); };
      const all = store.list(live);
      const d = ev.data;
      // duplicate (same kind and drug within a few seconds, from interpreted input)
      if (ev.source !== 'manual' || ev.channel === 'typed') {
        const prev = all.filter((e) => e.id !== ev.id && e.kind === ev.kind && (e.data.drug || null) === (d.drug || null) && Math.abs(e.t - ev.t) <= R['R-DUP'].thresholdSec * 1000);
        if (prev.length && !['drug_mention', 'vision_obs', 'session_start', 'session_end'].includes(ev.kind))
          push(raise('dup@' + ev.id, 'R-DUP', 'reminder', M('Possible duplicate: "' + LB.describe(ev, 'en') + '" was recorded twice within ' + R['R-DUP'].thresholdSec + ' s. If it’s a repeat, reject one of them.',
            'احتمال تكرار: «' + LB.describe(ev, 'ar') + '» سُجّل مرتين خلال ' + R['R-DUP'].thresholdSec + ' ثوانٍ. إذا كان تكراراً، يكفي رفض أحدهما.'), [prev[prev.length - 1], ev]));
      }
      if ((ev.kind === 'drug_order' || ev.kind === 'drug_admin') && d.dose != null && !d.unit)
        push(raise('unit@' + ev.id, 'R-UNIT', 'reminder', M(dn(d.drug).en + ': "' + d.dose + '" was heard without a unit. Please confirm or correct the unit.', dn(d.drug).ar + ': سُمع «' + d.dose + '» بدون وحدة. يحتاج تأكيد الوحدة أو تصحيحها.'), [ev]));
      // allergy cross-check against the (simulated) profile: a record match, never a recommendation
      if (/^drug_/.test(ev.kind) && patient && (patient.allergies || []).some((a) => a.drug === d.drug))
        push(raise('allergy@' + d.drug, 'R-ALLERGY', 'attention', M(dn(d.drug).en + ' was heard (' + LB.L(LB.KIND[ev.kind], 'en').toLowerCase() + ') and matches an allergy in the patient profile (' + patient.id + '). Please verify with the team.',
          'سُمع ' + dn(d.drug).ar + ' (' + LB.L(LB.KIND[ev.kind], 'ar') + ') وهو مطابق لحساسية في ملف المريض (' + patient.id + '). يحتاج تحقّق الفريق.'), [ev]));
      if (ev.kind === 'drug_admin') {
        // link to the oldest open order of the same drug (closed loop)
        const order = all.filter((e) => e.kind === 'drug_order' && e.data.drug === d.drug && !e.links.fulfilledBy).sort((a, b) => a.t - b.t)[0];
        if (order) { order.links.fulfilledBy = ev.id; ev.links.orderId = order.id; }
        const prior = all.filter((e) => e.id !== ev.id && e.kind === 'drug_admin' && e.data.drug === d.drug && e.t <= ev.t).sort((a, b) => a.t - b.t);
        const last = prior[prior.length - 1];
        if (last) {
          const gap = (ev.t - last.t) / 1000;
          if (gap < R['R-MED-SOON'].thresholdSec)
            push(raise('soon@' + ev.id, 'R-MED-SOON', 'attention', M(dn(d.drug).en + ' administration recorded ' + mmss(gap) + ' after the previous one (placeholder interval ' + mmss(R['R-MED-SOON'].thresholdSec) + '). Worth a quick check.',
              'تسجيل إعطاء ' + dn(d.drug).ar + ' بعد ' + mmss(gap) + ' من السابق (الفترة المؤقتة ' + mmss(R['R-MED-SOON'].thresholdSec) + '). يحتاج تحقّقاً من الفريق.'), [last, ev]));
          if (d.dose != null && last.data.dose != null && (d.dose !== last.data.dose || (d.unit && last.data.unit && d.unit !== last.data.unit)))
            push(raise('dose@' + ev.id, 'R-DOSE-CHANGE', 'attention', M(dn(d.drug).en + ' dose recorded as ' + LB.doseText(d, 'en') + '; the previous record was ' + LB.doseText(last.data, 'en') + '. Worth checking the dose and concentration.',
              'جرعة ' + dn(d.drug).ar + ' سُجّلت ' + LB.doseText(d, 'ar') + '، والسجل السابق ' + LB.doseText(last.data, 'ar') + '. يحتاج تحقّقاً من الجرعة والتركيز.'), [last, ev]));
        }
      }
      if (ev.kind === 'shock') {
        const checks = all.filter((e) => e.kind === 'rhythm_check' && e.t <= ev.t).sort((a, b) => a.t - b.t);
        const since = checks.length ? checks[checks.length - 1].t : -Infinity;
        const rh = all.some((e) => e.kind === 'rhythm' && e.t >= since && e.t <= ev.t);
        if (!rh) push(raise('norh@' + ev.id, 'R-SHOCK-NORHYTHM', 'reminder', M('A shock was recorded but no rhythm was called since the last check. Worth documenting the rhythm.', 'سُجّلت صدمة بدون ذكر الإيقاع منذ آخر فحص. يُستحسن توثيق الإيقاع.'), [ev]));
      }
      return out;
    }

    /** Reject an event. A rejected administration no longer fulfils its order, so the order is open again. */
    function rejectEvent(id, reason) {
      const ev = store.reject(id, reason);
      if (ev.kind === 'drug_admin' && ev.links.orderId) {
        const order = store.get(ev.links.orderId);
        if (order && order.links.fulfilledBy === ev.id) {
          order.links.fulfilledBy = null;
          const later = store.list((e) => e.kind === 'drug_admin' && e.id !== ev.id && e.status !== 'rejected' && e.data.drug === order.data.drug && e.t >= order.t && !e.links.orderId).sort((a, b) => a.t - b.t)[0];
          if (later) { order.links.fulfilledBy = later.id; later.links.orderId = order.id; }
          delete S.fired['oo@' + order.id];   // the open-order reminder may fire again
        }
      }
      return ev;
    }

    /* ---------------- time-based reminders ---------------- */
    function stopped(all, t) { return all.some((e) => (e.kind === 'rosc' || e.kind === 'code_end') && e.t >= t); }
    function tick() {
      const out = [];
      if (S.state !== 'active') return out;
      const push = (a) => { if (a) out.push(a); };
      const now = clock.now();
      const all = store.list(live);
      // compression interval
      const cprs = all.filter((e) => e.kind === 'cpr').sort((a, b) => a.t - b.t);
      const lastCpr = cprs[cprs.length - 1];
      if (lastCpr && !stopped(all, lastCpr.t) && !all.some((e) => e.kind === 'rhythm_check' && e.t > lastCpr.t)) {
        const el = (now - lastCpr.t) / 1000, r = R['R-CYCLE'];
        if (el >= r.thresholdSec - r.warnBeforeSec && el < r.thresholdSec)
          push(raise('cw@' + lastCpr.id, 'R-CYCLE', 'reminder', M('Compression-interval reminder in ' + r.warnBeforeSec + ' s (placeholder ' + mmss(r.thresholdSec) + ').', 'تذكير فترة الضغطات بعد ' + r.warnBeforeSec + ' ثانية (قيمة مؤقتة ' + mmss(r.thresholdSec) + ').'), [lastCpr]));
        if (el >= r.thresholdSec)
          push(raise('cd@' + lastCpr.id, 'R-CYCLE', 'reminder', M(mmss(el) + ' since compressions were last recorded (placeholder interval ' + mmss(r.thresholdSec) + '). Over to the team for the next step.', 'مرّ ' + mmss(el) + ' منذ آخر تسجيل للضغطات (الفترة المؤقتة ' + mmss(r.thresholdSec) + '). القرار للفريق في الخطوة التالية.'), [lastCpr]));
      }
      // repeat-medication interval (confirmed administrations only)
      const mi = R['R-MED-INTERVAL'];
      const miDrugs = mi.drugs === 'all' ? [...new Set(all.filter((e) => e.kind === 'drug_admin' && verified(e)).map((e) => e.data.drug))] : mi.drugs;
      miDrugs.forEach((drug) => {
        const adm = all.filter((e) => e.kind === 'drug_admin' && e.data.drug === drug && verified(e)).sort((a, b) => a.t - b.t);
        const last = adm[adm.length - 1];
        if (!last || stopped(all, last.t)) return;
        const later = all.some((e) => e.kind === 'drug_admin' && e.data.drug === drug && e.t > last.t);
        const el = (now - last.t) / 1000;
        if (!later && el >= mi.thresholdSec)
          push(raise('mi@' + last.id, 'R-MED-INTERVAL', 'reminder', M(mmss(el) + ' since the last confirmed ' + dn(drug).en + ' administration (placeholder interval ' + mmss(mi.thresholdSec) + '). Worth a quick check by the team.', 'مرّ ' + mmss(el) + ' منذ آخر إعطاء مؤكَّد لـ' + dn(drug).ar + ' (الفترة المؤقتة ' + mmss(mi.thresholdSec) + '). يحتاج تحقّقاً من الفريق.'), [last]));
      });
      // open orders
      all.filter((e) => e.kind === 'drug_order' && !e.links.fulfilledBy).forEach((o) => {
        const el = (now - o.t) / 1000;
        if (el >= R['R-ORDER-OPEN'].thresholdSec)
          push(raise('oo@' + o.id, 'R-ORDER-OPEN', 'reminder', M(dn(o.data.drug).en + ' was ordered ' + mmss(el) + ' ago; no administration has been recorded.', 'طُلب ' + dn(o.data.drug).ar + ' قبل ' + mmss(el) + '، ولم يُسجَّل إعطاء.'), [o]));
      });
      // pending confirmations waiting
      const pend = store.list((e) => e.status === 'pending').sort((a, b) => a.recordedAt - b.recordedAt);
      if (pend.length && (now - pend[0].recordedAt) / 1000 >= R['R-PENDING-AGE'].thresholdSec)
        push(raise('pa@' + pend[0].id, 'R-PENDING-AGE', 'reminder', M(pend.length + ' event(s) waiting for confirmation. Anything left unconfirmed stays out of the confirmed record.', pend.length + ' حدث بانتظار التأكيد. ما لم يُؤكَّد لن يدخل السجل المؤكد.'), [pend[0]]));
      // access documentation
      const accEl = (now - rulesFrom()) / 1000;
      if (rulesOn() && accEl >= R['R-ACCESS'].thresholdSec && !all.some((e) => e.kind === 'access' && e.t >= rulesFrom()))
        push(raise('acc', 'R-ACCESS', 'reminder', M('No IV/IO access recorded after ' + mmss(secOf(now)) + ' (placeholder ' + mmss(R['R-ACCESS'].thresholdSec) + ').', 'لم يُسجَّل مدخل وريدي/عظمي بعد ' + mmss(secOf(now)) + ' (قيمة مؤقتة ' + mmss(R['R-ACCESS'].thresholdSec) + ').'), []));
      return out;
    }

    /* ---------------- status for the wall display ---------------- */
    function status() {
      const now = clock.now();
      const all = store.list(live);
      const el = S.startedAt == null ? 0 : ((S.endedAt || now) - S.startedAt) / 1000;
      const cprs = all.filter((e) => e.kind === 'cpr').sort((a, b) => a.t - b.t);
      const lastCpr = cprs[cprs.length - 1];
      let cycle = null;
      if (lastCpr && S.state === 'active' && !stopped(all, lastCpr.t)) {
        const paused = all.some((e) => e.kind === 'rhythm_check' && e.t > lastCpr.t);
        const since = (now - lastCpr.t) / 1000;
        cycle = { since, remaining: R['R-CYCLE'].thresholdSec - since, paused, threshold: R['R-CYCLE'].thresholdSec, basedOnUnconfirmed: !verified(lastCpr) };
      }
      const meds = {};
      Object.keys(LB.DRUG).forEach((drug) => {
        const adm = all.filter((e) => e.kind === 'drug_admin' && e.data.drug === drug);
        const conf = adm.filter(verified).sort((a, b) => a.t - b.t);
        if (!adm.length) return;
        const last = conf[conf.length - 1];
        meds[drug] = { confirmed: conf.length, unconfirmed: adm.length - conf.length, lastConfirmedSince: last ? (now - last.t) / 1000 : null, lastDose: last ? last.data : null };
      });
      const ev = store.list();
      return {
        state: S.state, startedAt: S.startedAt, endedAt: S.endedAt, elapsed: el, cycle, meds,
        threshold: R['R-MED-INTERVAL'].thresholdSec,
        counts: {
          total: ev.length, pending: ev.filter((e) => e.status === 'pending').length,
          confirmed: ev.filter(verified).length, rejected: ev.filter((e) => e.status === 'rejected').length,
          shocks: all.filter((e) => e.kind === 'shock').length, shocksConfirmed: all.filter((e) => e.kind === 'shock' && verified(e)).length,
        },
        lastRhythm: (all.filter((e) => e.kind === 'rhythm').sort((a, b) => a.t - b.t).slice(-1)[0] || null),
        outcome: (all.filter((e) => e.kind === 'rosc' || e.kind === 'code_end').sort((a, b) => a.t - b.t).slice(-1)[0] || null),
        alertsOpen: S.alerts.filter((a) => !a.ack).length,
      };
    }

    /* ---------------- GUIDE & REMIND: protocol template + checkpoints ---------------- */
    function allergyAcked() { const al = S.alerts.filter((a) => a.ruleId === 'R-ALLERGY'); return al.length > 0 && al.every((a) => a.ack); }
    function protocol() {
      if (mode === 'operation' && !S.episodes.length) return { template: null, reason: M('Operation session: the emergency template opens only when the team switches on emergency mode.', 'جلسة عملية: قالب الطوارئ يُفتح فقط عندما يفعّل الفريق وضع الطوارئ.'), checkpoints: [], next: null };
      const ep = S.episodes[S.episodes.length - 1];
      const arrestKnown = mode === 'operation' || store.list(live).some((e) => e.kind === 'code_called' || e.kind === 'cpr');
      const pt = mode === 'operation' && patient ? Object.assign({}, patient, { encounter: 'arrest' }) : patient;
      const sel = protocolMod.select(pt, arrestKnown);
      const from = mode === 'operation' ? ep.startedAt : S.startedAt;
      const evs = store.list(live).filter((e) => e.t >= from && (mode === 'resus' || ep.endedAt == null || e.t <= ep.endedAt));
      const list = S.state === 'setup' ? [] : protocolMod.checkpoints({ now: clock.now(), startedAt: from, events: evs, verified, R, patient: pt, template: sel.template });
      return { template: sel.template, reason: sel.reason, checkpoints: list, next: S.state === 'active' && (mode === 'resus' || (S.episodes.length && S.episodes[S.episodes.length - 1].endedAt == null)) ? protocolMod.next(list, { skip: allergyAcked() ? ['CP-ALLERGY'] : [] }) : null };
    }

    return {
      store, clock, ruleset, scenario, protocol, setPatient, mode, startEmergency, endEmergency,
      get emergency() { return activeEp(); }, get episodes() { return S.episodes.slice(); },
      get patient() { return patient; },
      acknowledgePrivacy, start, end, approve, reset, unresolved,
      ingest, addManual, addVision, tick, status, ack,
      confirm: (id, note) => store.confirm(id, note),
      reject: rejectEvent,
      correct: (id, patch, note) => store.correct(id, patch, note),
      acknowledge: (id) => store.acknowledge(id),
      get alerts() { return S.alerts.slice(); },
      get state() { return S.state; },
      get session() { return { startedAt: S.startedAt, endedAt: S.endedAt, approvedAt: S.approvedAt, approvedBy: S.approvedBy, reviewNote: S.reviewNote, privacyAck: S.privacyAck, state: S.state }; },
      secOf,
    };
  }
  return { createResus };
});
