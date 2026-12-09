/*
 * Musa’if / report/opreport.js – the operation record (one surgical session).
 *
 * Built only from what the session recorded: the shared event store (speech, typed and button entries with their
 * history), the OR count engine on that same store, the synthetic patient and procedure, and alerts. Nothing is
 * generated or inferred. Unconfirmed entries are listed apart and are not part of the record. The outcome and any
 * cause of death appear only as stated by a clinician.
 */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(req ? require('./codesheet.js') : root.MUSAIF.codesheet, req ? require('./labels.js') : root.MUSAIF.labels);
  (root.MUSAIF = root.MUSAIF || {}).opreport = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (CS, LB) {
  'use strict';
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = {
    en: { title: 'Operation record', draft: 'DRAFT – not signed', signed: 'SIGNED', sid: 'Session', pt: 'Patient', proc: 'Procedure', start: 'Started', end: 'Ended', dur: 'Duration',
      safety: 'Patient safety information', alg: 'Allergies', cond: 'Conditions', meds: 'Current medications', none: 'None recorded', synth: 'Synthetic profile – not a real patient',
      phases: 'WHO checklist phases', ph_no: 'not recorded', protocol: 'Approved protocol', counts: 'Count reconciliation', item: 'Item', opening: 'Opening', added: 'Added', expected: 'Expected', closing: 'Closing', status: 'Status',
      st_ok: 'Matches', st_missing: 'Short', st_extra: 'Over', st_pending: 'Closing count not recorded', reconciled: 'Counts reconciled by the team', hold: 'COUNT NOT RECONCILED', incomplete: 'Count incomplete',
      emg: 'Emergency episodes', emg_none: 'No emergency mode during this session', from: 'from', to: 'to', ongoing: 'still active at end', trig: 'activated by',
      given: 'Medications and interventions confirmed by the team', medst: 'All medication statements and their verification status', alerts: 'Safety alerts', decisions: 'Clinical decisions (documented deviations)', vitals: 'Monitoring alerts and changes (source: simulated monitor feed)',
      timeline: 'Timeline (confirmed entries)', unconf: 'Not confirmed – not part of the record', rej: 'Rejected entries', outcome: 'Outcome', outcome_none: 'No outcome stated',
      note: 'Clinician note', signoff: 'Review and sign-off', by: 'Signed by', at: 'at', unsigned: 'Awaiting clinician sign-off', ack: 'acknowledged', open: 'open',
      disc: 'Musa’if hackathon prototype. Synthetic data only. Not a medical device and not a clinical record. Entries were suggested from speech or entered by the team; only confirmed entries form the record.' },
    ar: { title: 'سجل العملية', draft: 'مسودة – غير معتمد', signed: 'معتمد', sid: 'الجلسة', pt: 'المريض', proc: 'الإجراء', start: 'البداية', end: 'النهاية', dur: 'المدة',
      safety: 'معلومات سلامة المريض', alg: 'الحساسية', cond: 'الحالات المرضية', meds: 'الأدوية الحالية', none: 'لا يوجد مسجّل', synth: 'ملف مصطنع – ليس مريضاً حقيقياً',
      phases: 'مراحل قائمة منظمة الصحة العالمية', ph_no: 'لم تُسجَّل', protocol: 'البروتوكول المعتمد', counts: 'مطابقة العدّ', item: 'الصنف', opening: 'البداية', added: 'المضاف', expected: 'المتوقع', closing: 'الإغلاق', status: 'الحالة',
      st_ok: 'مطابق', st_missing: 'ناقص', st_extra: 'زائد', st_pending: 'لم يُسجَّل عدّ الإغلاق', reconciled: 'تمت مطابقة العدّ من الفريق', hold: 'العدّ غير مطابق', incomplete: 'العدّ غير مكتمل',
      emg: 'نوبات الطوارئ', emg_none: 'لم يُفعَّل وضع الطوارئ في هذه الجلسة', from: 'من', to: 'إلى', ongoing: 'ما زال مفعّلاً عند النهاية', trig: 'التفعيل',
      given: 'الأدوية والتدخلات المؤكدة من الفريق', medst: 'كل العبارات الدوائية وحالة التحقق منها', alerts: 'تنبيهات السلامة', decisions: 'القرارات السريرية (انحرافات موثّقة)', vitals: 'تنبيهات وتغيّرات المراقبة (المصدر: بث مونيتر محاكى)',
      timeline: 'الخط الزمني (الإدخالات المؤكدة)', unconf: 'غير مؤكد – ليس جزءاً من السجل', rej: 'إدخالات مرفوضة', outcome: 'النتيجة', outcome_none: 'لم تُذكر نتيجة',
      note: 'ملاحظة الطبيب', signoff: 'المراجعة والاعتماد', by: 'اعتمده', at: 'في', unsigned: 'بانتظار اعتماد الطبيب', ack: 'تمت الملاحظة', open: 'مفتوح',
      disc: 'نموذج مسعف للهاكاثون. بيانات مصطنعة فقط. ليس جهازاً طبياً وليس سجلاً سريرياً. الإدخالات اقتُرحت من الكلام أو أدخلها الفريق، والمؤكد منها فقط يشكّل السجل.' },
  };
  const TRIG = { manual: { en: 'team (Emergency button)', ar: 'الفريق (زر الطوارئ)' }, voice: { en: 'team, after a spoken-code suggestion', ar: 'الفريق، بعد اقتراح من الكلام' }, monitor: { en: 'team, after a monitor-change suggestion', ar: 'الفريق، بعد اقتراح من تغيّر المونيتر' }, suggested: { en: 'team, after a suggestion', ar: 'الفريق، بعد اقتراح' } };
  const CLIN = ['drug_admin', 'shock', 'access', 'airway', 'cpr', 'rhythm', 'rhythm_check', 'rosc', 'code_end', 'code_called'];

  /** data(session, lang) -> plain object used by HTML/text */
  function data(S) {
    const E = S.E, OR = S.OR, d = CS.build(E);
    const all = E.store.list(() => true), live = (e) => e.status === 'confirmed' || e.status === 'corrected';
    const startT = E.session.startedAt, sec = (t) => Math.max(0, Math.round((t - startT) / 1000));
    const steps = {}; all.filter((e) => e.kind === 'or_step' && live(e)).forEach((e) => { steps[e.data.step] = sec(e.t); });
    const eps = (E.episodes || []).map((ep) => ({ from: sec(ep.startedAt), to: ep.endedAt == null ? null : sec(ep.endedAt), trigger: ep.trigger }));
    return { d, E, OR, all, sec, steps, eps, counts: OR.counts().filter((r) => r.status !== 'unused'), gate: OR.gate(),
      clinical: all.filter((e) => CLIN.includes(e.kind) && live(e)), decisions: all.filter((e) => e.kind === 'decision' && live(e)),
      vitals: all.filter((e) => e.kind === 'monitor_obs'), alerts: (E.alerts || []).filter((a) => a.ruleId !== 'R-PENDING-AGE') };   // the 'entries waiting' nudge is a screen reminder, not a safety alert
  }
  const mm = (s0) => { const s = Math.max(0, Math.round(s0 || 0)), m = Math.floor(s / 60), x = s % 60; return (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x; };

  function renderHTML(S, lang) {
    lang = lang === 'ar' ? 'ar' : 'en';
    const h = T[lang], L = (m) => LB.L(m, lang), x = data(S), E = S.E, P = E.patient, d = x.d;
    const desc = (e) => esc(LB.describe(e, lang));
    const ok = E.state === 'approved';
    const list = (arr) => (arr && arr.length ? arr.map((a) => esc(L(a.text || a))).join(lang === 'ar' ? '، ' : ', ') : h.none);
    const stTxt = (r) => (r.status === 'ok' ? h.st_ok : r.status === 'missing' ? h.st_missing + ' ' + Math.abs(r.diff) : r.status === 'extra' ? h.st_extra + ' ' + r.diff : h.st_pending);
    const gateTxt = x.gate.state === 'reconciled' ? h.reconciled : x.gate.state === 'hold' ? h.hold : h.incomplete;
    const rows = (evs) => evs.length ? '<table><tbody>' + evs.map((e) => '<tr><td class="num">' + mm(x.sec(e.t)) + '</td><td>' + desc(e) + (e.raw ? '<br><small dir="auto">“' + esc(e.raw) + '”</small>' : '') + '</td><td>' + esc(L(LB.STATUS[e.status])) + (e.confirmedBy ? ' · ' + esc(e.confirmedBy) : '') + '</td></tr>').join('') + '</tbody></table>' : '<p>' + h.none + '</p>';
    const outcome = x.all.filter((e) => (e.kind === 'code_end' || e.kind === 'rosc') && e.status !== 'rejected').slice(-1)[0];
    return '<article class="sheet opr" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '">'
      + '<div class="hdr"><div><h1>' + h.title + '</h1><div class="sub">' + esc(L(S.procedure.name)) + ' · ' + esc(S.id) + '</div></div><div class="stamp' + (ok ? ' ok' : '') + '">' + (ok ? h.signed + '<br>' + esc(E.session.approvedBy || '') : h.draft) + '</div></div>'
      + '<div class="meta"><div><b>' + h.pt + '</b>' + esc(P ? P.id : '—') + '<br><small>' + h.synth + '</small></div><div><b>' + h.proc + '</b>' + esc(L(S.procedure.name)) + '</div>'
      + '<div><b>' + h.start + '</b>' + esc(d.session.started || '—') + '</div><div><b>' + h.end + '</b>' + esc(d.session.ended || '—') + '</div><div><b>' + h.dur + '</b><span class="num">' + esc(d.session.duration || '—') + '</span></div>'
      + '<div><b>' + h.protocol + '</b>' + esc(L(S.procedure.protocol)) + '</div></div>'
      + '<h2>' + h.safety + '</h2><div class="meta"><div class="alg"><b>' + h.alg + '</b>' + list(P && P.allergies) + '</div><div><b>' + h.cond + '</b>' + list(P && P.conditions) + '</div><div><b>' + h.meds + '</b>' + list(P && P.medications) + '</div></div>'
      + '<h2>' + h.phases + '</h2><div class="meta">' + ['signin', 'timeout', 'signout'].map((k) => '<div><b>' + esc(L(LB.OR_STEP[k])) + '</b>' + (x.steps[k] == null ? h.ph_no : '<span class="num">' + mm(x.steps[k]) + '</span>') + '</div>').join('') + '</div>'
      + '<h2>' + h.counts + ' · <span class="' + (x.gate.state === 'hold' ? 'bad' : x.gate.state === 'reconciled' ? 'good' : 'warnc') + '">' + gateTxt + '</span></h2>'
      + (x.counts.length ? '<table><thead><tr><th>' + h.item + '</th><th>' + h.opening + '</th><th>' + h.added + '</th><th>' + h.expected + '</th><th>' + h.closing + '</th><th>' + h.status + '</th></tr></thead><tbody>'
        + x.counts.map((r) => '<tr' + (r.status === 'missing' || r.status === 'extra' ? ' class="bad"' : '') + '><td>' + esc(L(LB.OR_ITEM[r.item])) + '</td><td class="num">' + (r.opening == null ? '—' : r.opening) + '</td><td class="num">' + (r.added || 0) + '</td><td class="num">' + (r.expected == null ? '—' : r.expected) + '</td><td class="num">' + (r.final == null ? '—' : r.final) + '</td><td>' + stTxt(r) + '</td></tr>').join('') + '</tbody></table>'
        + (x.gate.reasons.length && x.gate.state !== 'reconciled' ? '<ul>' + x.gate.reasons.map((r) => '<li>' + esc(L(r)) + '</li>').join('') + '</ul>' : '') : '<p>' + h.none + '</p>')
      + '<h2>' + h.emg + '</h2>' + (x.eps.length ? '<ul>' + x.eps.map((ep) => '<li>' + h.from + ' <span class="num">' + mm(ep.from) + '</span> ' + h.to + ' ' + (ep.to == null ? h.ongoing : '<span class="num">' + mm(ep.to) + '</span>') + ' · ' + h.trig + ': ' + esc((TRIG[ep.trigger] || TRIG.manual)[lang]) + '</li>').join('') + '</ul>' : '<p>' + h.emg_none + '</p>')
      + '<h2>' + h.given + ' (' + x.clinical.length + ')</h2>' + rows(x.clinical)
      + '<h2>' + h.medst + '</h2>' + rows(x.all.filter((e) => /^drug_/.test(e.kind)))
      + '<h2>' + h.alerts + ' (' + x.alerts.length + ')</h2>' + (x.alerts.length ? '<table><tbody>' + x.alerts.map((a) => '<tr><td class="num">' + mm(a.sessionSec || 0) + '</td><td>' + esc(L(a.reason || a.label)) + '</td><td>' + (a.ack ? h.ack : h.open) + '</td></tr>').join('') + '</tbody></table>' : '<p>' + h.none + '</p>')
      + (x.decisions.length ? '<h2>' + h.decisions + '</h2>' + rows(x.decisions) : '')
      + (x.vitals.length ? '<h2>' + h.vitals + '</h2>' + rows(x.vitals) : '')
      + '<h2>' + h.outcome + '</h2><p>' + (outcome ? desc(outcome) + ' <small>(' + esc(L(LB.STATUS[outcome.status])) + ')</small>' : h.outcome_none) + '</p>'
      + '<h2>' + h.timeline + ' (' + d.confirmed.length + ')</h2>' + rows(x.all.filter((e) => live(e) && e.kind !== 'monitor_obs'))
      + '<h2>' + h.unconf + ' (' + d.unconfirmed.length + ')</h2><div class="unconf">' + rows(x.all.filter((e) => e.status === 'pending' || e.status === 'detected').filter((e) => e.kind !== 'monitor_obs')) + '</div>'
      + (d.rejected.length ? '<h2>' + h.rej + ' (' + d.rejected.length + ')</h2>' + rows(x.all.filter((e) => e.status === 'rejected')) : '')
      + '<h2>' + h.signoff + '</h2>' + (E.session.reviewNote ? '<p><b>' + h.note + ':</b> ' + esc(E.session.reviewNote) + '</p>' : '')
      + '<p>' + (ok ? h.by + ': ' + esc(E.session.approvedBy) + ' ' + h.at + ' ' + esc(new Date(E.session.approvedAt).toISOString().replace('T', ' ').slice(0, 16)) + ' UTC' : h.unsigned) + '</p>'
      + '<p class="disc">' + h.disc + '</p></article>';
    function live(e) { return e.status === 'confirmed' || e.status === 'corrected'; }
  }
  function toText(S, lang) {
    const tmp = (typeof document !== 'undefined') ? document.createElement('div') : null;
    if (tmp) { tmp.innerHTML = renderHTML(S, lang).replace(/<\/(h1|h2|p|tr|li|div)>/g, '\n').replace(/<td/g, '  <td'); return tmp.textContent.replace(/\n{3,}/g, '\n\n'); }
    return renderHTML(S, lang).replace(/<[^>]+>/g, ' ');
  }
  function toJSON(S) {
    const x = data(S);
    return { type: 'operation-record', sessionId: S.id, procedure: S.procedure.id, patient: S.E.patient ? S.E.patient.id : null, synthetic: true,
      approval: { approved: S.E.state === 'approved', by: S.E.session.approvedBy || null, at: S.E.session.approvedAt || null, note: S.E.session.reviewNote || null },
      phases: x.steps, counts: x.counts, countGate: { state: x.gate.state }, emergencies: x.eps, events: x.all, alerts: x.alerts };
  }
  return { renderHTML, toText, toJSON, data };
});
