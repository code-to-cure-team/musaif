/*
 * Musa’if / report/codesheet.js
 * Draft Code Sheet built ONLY from the unified event store (the same source as the timeline).
 * Confirmed/corrected events form the record. Pending, detected and observation entries are listed
 * separately and are never presented as confirmed. Every export carries the DEMO – SYNTHETIC DATA mark.
 */
(function (root, factory) {
  const req = typeof require === 'function';
  const api = factory(req ? require('./labels.js') : root.MUSAIF.labels, req ? require('../events/clock.js') : root.MUSAIF.clock);
  (root.MUSAIF = root.MUSAIF || {}).codesheet = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (LB, CK) {
  'use strict';
  const WATERMARK = 'DEMO – SYNTHETIC DATA';
  const HIDE = new Set(['session_start', 'session_end']);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** build(engine) -> plain data object (also the JSON export). */
  function build(E) {
    const store = E.store, sess = E.session, rs = E.ruleset, clock = E.clock;
    const all = store.byTime();
    const sec = (t) => E.secOf(t);
    const row = (ev) => ({
      id: ev.id, sessionTime: CK.mmss(sec(ev.t)), sessionSec: Math.round(sec(ev.t)), clockTime: CK.clockTime(ev.t),
      kind: ev.kind, data: ev.data, description: { en: LB.describe(ev, 'en'), ar: LB.describe(ev, 'ar') },
      source: ev.source, channel: ev.channel, raw: ev.raw, confidence: ev.confidence, status: ev.status,
      confirmedBy: ev.confirmedBy, confirmedAt: ev.confirmedAt ? CK.clockTime(ev.confirmedAt) : null,
      correction: ev.status === 'corrected' ? (ev.history.filter((h) => h.action === 'corrected').slice(-1)[0] || null) : null,
      flags: ev.flags, links: ev.links,
    });
    const clinical = all.filter((e) => !HIDE.has(e.kind));
    const confirmed = clinical.filter((e) => store.isVerified(e));
    const unconfirmed = clinical.filter((e) => e.status === 'pending' || e.status === 'detected');
    const rejected = clinical.filter((e) => e.status === 'rejected');
    const firstOf = (k) => { const e = confirmed.find((x) => x.kind === k); return e ? CK.mmss(sec(e.t)) : null; };
    const medsConfirmed = {};
    confirmed.filter((e) => e.kind === 'drug_admin').forEach((e) => { (medsConfirmed[e.data.drug] = medsConfirmed[e.data.drug] || []).push(CK.mmss(sec(e.t)) + ' · ' + LB.doseText(e.data, 'en')); });
    const outcomeEv = confirmed.filter((e) => e.kind === 'rosc' || e.kind === 'code_end').slice(-1)[0];
    const orders = clinical.filter((e) => e.kind === 'drug_order' && e.status !== 'rejected').map((o) => {
      const adm = o.links.fulfilledBy ? store.get(o.links.fulfilledBy) : null;
      return { order: row(o), administration: adm ? { id: adm.id, status: adm.status, sessionTime: CK.mmss(sec(adm.t)) } : null };
    });
    return {
      document: 'Draft Code Sheet', product: "Musa’if – Clinical Room Intelligence", watermark: WATERMARK,
      notice: 'Hackathon prototype. Synthetic data only. Not a medical device. Not a clinical record.',
      scenario: { id: E.scenario.id, title: E.scenario.title, patientLabel: E.scenario.patientLabel },
      mode: clock.mode, simulationSpeed: clock.mode === 'simulation' ? clock.speed : null, timeZone: CK.TZ_LABEL,
      ruleset: { id: rs.id, version: rs.version, status: rs.status, clinicalSource: rs.clinicalSource, reviewedBy: rs.reviewedBy },
      session: {
        started: sess.startedAt ? CK.fullStamp(sess.startedAt) : null, ended: sess.endedAt ? CK.fullStamp(sess.endedAt) : null,
        duration: sess.startedAt ? CK.mmss(((sess.endedAt || clock.now()) - sess.startedAt) / 1000) : null, state: sess.state,
      },
      approval: sess.approvedAt ? { approved: true, by: sess.approvedBy, at: CK.fullStamp(sess.approvedAt), note: sess.reviewNote } : { approved: false },
      generatedAt: CK.fullStamp(clock.now()),
      summary: {
        confirmedEvents: confirmed.length, unconfirmedEvents: unconfirmed.length, rejectedEvents: rejected.length,
        firstCompressions: firstOf('cpr'), access: firstOf('access'), airway: firstOf('airway'),
        shocksConfirmed: confirmed.filter((e) => e.kind === 'shock').length, medicationsConfirmed: medsConfirmed,
        outcome: outcomeEv ? { sessionTime: CK.mmss(sec(outcomeEv.t)), description: { en: LB.describe(outcomeEv, 'en'), ar: LB.describe(outcomeEv, 'ar') } } : null,
      },
      context: (function () {
        const pt = E.patient, pr = E.protocol ? E.protocol() : null;
        return {
          patient: pt ? { id: pt.id, source: pt.source, age: pt.ageText, weight: pt.weightKg == null ? null : pt.weightKg, allergies: (pt.allergies || []).map((x) => x.text), conditions: pt.conditions || [], medications: pt.medications || [] } : null,
          protocol: pr ? { template: pr.template ? { id: pr.template.id, version: pr.template.version, title: pr.template.title, status: pr.template.status } : null, reason: pr.reason,
            checkpoints: pr.checkpoints.map((c) => ({ id: c.id, label: c.label, state: c.state })) } : null,
        };
      })(),
      confirmed: confirmed.map(row), unconfirmed: unconfirmed.map(row), rejected: rejected.map(row), orders,
      reminders: E.alerts.map((a) => ({ id: a.id, ruleId: a.ruleId, rule: a.label, placeholder: a.placeholder, reason: a.reason, sessionTime: CK.mmss(a.sessionSec),
        sourceEventIds: a.sourceEventIds, basedOnUnconfirmed: a.basedOnUnconfirmed, acknowledged: a.ack ? { by: a.ack.by, at: CK.clockTime(a.ack.at) } : null })),
      audit: store.audit.map((a) => ({ at: CK.clockTime(a.at), action: a.action, eventId: a.eventId, by: a.by, note: a.reason || a.note || null })),
    };
  }

  const H = {
    en: { title: 'Draft Code Sheet', sub: 'Resuscitation event record', scen: 'Scenario', pt: 'Synthetic patient', start: 'Session start', end: 'Session end', dur: 'Duration', mode: 'Clock mode', rules: 'Ruleset',
      sum: 'Summary (confirmed events only)', conf: 'Confirmed record', unconf: 'Unconfirmed items and observations – NOT part of the confirmed record', orders: 'Spoken orders', rem: 'Reminders raised', rej: 'Rejected entries', audit: 'Audit trail',
      time: 'Time', clock: 'Clock', ev: 'Event', src: 'Source', st: 'Status', conf_: 'Conf.', by: 'Confirmed by', none: 'None', draft: 'DRAFT – NOT APPROVED', appr: 'APPROVED (DEMO)', ack: 'Acknowledged', notack: 'Not acknowledged',
      first: 'First compressions', acc: 'IV/IO access', aw: 'Advanced airway', shocks: 'Shocks', meds: 'Medications', outcome: 'Outcome', notconf: 'not confirmed', ordAdm: 'Administration', ordNone: 'no administration recorded',
      ctx: 'Patient context and protocol template', ptSrc: 'Profile', wt: 'Weight', notdoc: 'not documented', alg: 'Allergies', cond: 'Conditions', medsList: 'Current medications', tpl: 'Template', noPt: 'No patient profile was used in this session.', cps: 'Checkpoints at sheet generation', sig: 'Team leader review / signature', sig2: 'Recorder', disc: 'Generated by Musa’if from the event store. Hackathon prototype, synthetic data only, not a medical device and not a clinical record. Reminder thresholds are placeholders that have not been clinically reviewed. Times shown in ' },
    ar: { title: 'مسودة سجل الإنعاش', sub: 'سجل أحداث الإنعاش', scen: 'السيناريو', pt: 'مريض مصطنع', start: 'بداية الجلسة', end: 'نهاية الجلسة', dur: 'المدة', mode: 'وضع الساعة', rules: 'القواعد',
      sum: 'ملخص (الأحداث المؤكدة فقط)', conf: 'السجل المؤكد', unconf: 'عناصر غير مؤكدة وملاحظات – ليست جزءاً من السجل المؤكد', orders: 'الأوامر المنطوقة', rem: 'التذكيرات', rej: 'إدخالات مرفوضة', audit: 'سجل التدقيق',
      time: 'الوقت', clock: 'الساعة', ev: 'الحدث', src: 'المصدر', st: 'الحالة', conf_: 'الثقة', by: 'أكّده', none: 'لا يوجد', draft: 'مسودة – غير معتمدة', appr: 'معتمد (عرض تجريبي)', ack: 'تم الاستلام', notack: 'لم يُستلم',
      first: 'أول ضغطات', acc: 'مدخل وريدي', aw: 'مجرى هوائي', shocks: 'الصدمات', meds: 'الأدوية', outcome: 'النتيجة', notconf: 'غير مؤكد', ordAdm: 'الإعطاء', ordNone: 'لم يُسجَّل إعطاء',
      ctx: 'سياق المريض وقالب البروتوكول', ptSrc: 'الملف', wt: 'الوزن', notdoc: 'غير موثق', alg: 'الحساسية', cond: 'الأمراض', medsList: 'الأدوية الحالية', tpl: 'القالب', noPt: 'لم يُستخدم ملف مريض في هذه الجلسة.', cps: 'نقاط المتابعة عند إنشاء السجل', sig: 'مراجعة وتوقيع قائد الفريق', sig2: 'المسجّل', disc: 'أُنشئ بواسطة مُسعِف من مخزن الأحداث. نموذج أولي لهاكاثون، بيانات مصطنعة فقط، ليس جهازاً طبياً وليس سجلاً سريرياً. قيم التذكير مؤقتة وغير مراجَعة سريرياً. الأوقات بتوقيت ' },
  };

  const STATE = { done: M2('done', 'تم'), due: M2('due', 'قادم'), overdue: M2('overdue', 'متأخر'), waiting: M2('waiting for confirmation', 'بانتظار التأكيد'), needed: M2('needed', 'مطلوب'), flagged: M2('flagged', 'مُنبَّه'), clear: M2('no match', 'لا تطابق'), idle: M2('not started', 'لم يبدأ'), unavailable: M2('not available', 'غير متاح') };
  function M2(en, ar) { return { en, ar }; }
  function ctxHTML(d, h, L) {
    const c = d.context; if (!c) return '';
    if (!c.patient) return '<h2>' + h.ctx + '</h2><p>' + h.noPt + '</p>' + (c.protocol ? '<p><small>' + esc(L(c.protocol.reason)) + '</small></p>' : '');
    const p = c.patient, pr = c.protocol;
    return '<h2>' + h.ctx + '</h2><div class="meta" style="margin-top:0"><div><b>' + h.ptSrc + '</b>' + esc(p.id) + '<br><small>' + esc(L(p.source)) + '</small></div><div><b>' + h.wt + '</b>' + (p.weight == null ? h.notdoc : esc(p.weight + ' kg')) + '</div>'
      + '<div><b>' + h.alg + '</b>' + (p.allergies.length ? p.allergies.map((x) => esc(L(x))).join('<br>') : h.none) + '</div><div><b>' + h.cond + '</b>' + p.conditions.map((x) => esc(L(x))).join('<br>') + '</div>'
      + '<div><b>' + h.medsList + '</b>' + p.medications.map((x) => esc(L(x))).join('<br>') + '</div>'
      + '<div><b>' + h.tpl + '</b>' + (pr && pr.template ? esc(pr.template.id + ' v' + pr.template.version) + '<br><small>' + esc(L(pr.template.status)) + '</small>' : esc(pr ? L(pr.reason) : '—')) + '</div></div>'
      + (pr && pr.checkpoints.length ? '<p><small><b>' + h.cps + ':</b> ' + pr.checkpoints.map((k) => esc(L(k.label)) + ' – ' + esc(L(STATE[k.state] || M2(k.state, k.state)))).join(' · ') + '</small></p>' : '');
  }

  function renderHTML(E, lang) {
    lang = lang || 'en';
    const d = build(E), h = H[lang] || H.en, L = (m) => LB.L(m, lang);
    const src = (r) => L(LB.SOURCE[r.source]) + (r.channel && LB.CHANNEL[r.channel] ? ' · ' + L(LB.CHANNEL[r.channel]) : '');
    const st = (r) => L(LB.STATUS[r.status]) + (r.correction && r.correction.note ? ' (' + r.correction.note + ')' : '');
    const table = (rows, withBy) => rows.length ? '<table><thead><tr><th>' + h.time + '</th><th>' + h.clock + '</th><th>' + h.ev + '</th><th>' + h.src + '</th><th>' + h.conf_ + '</th><th>' + h.st + '</th>' + (withBy ? '<th>' + h.by + '</th>' : '') + '</tr></thead><tbody>'
      + rows.map((r) => '<tr><td class="num">' + r.sessionTime + '</td><td class="num">' + r.clockTime + '</td><td>' + esc(r.description[lang] || r.description.en) + (r.raw ? '<br><small dir="auto">“' + esc(r.raw) + '”</small>' : '') + '</td><td>' + esc(src(r)) + '</td><td>' + (r.confidence == null ? '–' : Math.round(r.confidence * 100) + '%') + '</td><td>' + esc(st(r)) + '</td>' + (withBy ? '<td>' + esc(r.confirmedBy || '') + (r.confirmedAt ? ' · ' + r.confirmedAt : '') + '</td>' : '') + '</tr>').join('') + '</tbody></table>'
      : '<p>' + h.none + '</p>';
    const s = d.summary;
    const meds = Object.keys(s.medicationsConfirmed);
    // summary lines rendered in the sheet's language (the JSON keeps English)
    const medLines = {};
    d.confirmed.filter((r) => r.kind === 'drug_admin').forEach((r) => { (medLines[r.data.drug] = medLines[r.data.drug] || []).push(r.sessionTime + ' · ' + LB.doseText(r.data, lang)); });
    return '<article class="sheet" dir="' + (lang === 'ar' ? 'rtl' : 'ltr') + '"><div class="wm" aria-hidden="true"><span>' + WATERMARK + '</span></div>'
      + '<div class="hdr"><div><h1>' + h.title + '</h1><div style="font-size:13px;color:#5A6676">' + h.sub + ' · Musa’if</div></div><div class="stamp' + (d.approval.approved ? ' ok' : '') + '">' + (d.approval.approved ? h.appr + '<br>' + esc(d.approval.by) + ' · ' + esc(d.approval.at) : h.draft) + '<br>' + WATERMARK + '</div></div>'
      + '<div class="meta"><div><b>' + h.scen + '</b>' + esc(d.scenario.id) + ' – ' + esc(L(d.scenario.title)) + '</div><div><b>' + h.pt + '</b>' + esc(d.scenario.patientLabel) + '</div>'
      + '<div><b>' + h.start + '</b>' + esc(d.session.started || '—') + '</div><div><b>' + h.end + '</b>' + esc(d.session.ended || '—') + '</div><div><b>' + h.dur + '</b><span class="num">' + esc(d.session.duration || '—') + '</span></div>'
      + '<div><b>' + h.mode + '</b>' + (d.mode === 'simulation' ? (lang === 'ar' ? 'محاكاة ×' : 'SIMULATION ×') + d.simulationSpeed : (lang === 'ar' ? 'مباشر (وقت حقيقي)' : 'LIVE (real time)')) + '</div><div><b>' + h.rules + '</b>' + esc(d.ruleset.id + ' v' + d.ruleset.version) + '<br><small>' + esc(L(d.ruleset.status)) + '</small></div></div>'
      + '<h2>' + h.sum + '</h2><div class="meta" style="margin-top:0"><div><b>' + h.first + '</b>' + (s.firstCompressions || h.notconf) + '</div><div><b>' + h.acc + '</b>' + (s.access || h.notconf) + '</div><div><b>' + h.aw + '</b>' + (s.airway || h.notconf) + '</div><div><b>' + h.shocks + '</b>' + s.shocksConfirmed + '</div>'
      + '<div><b>' + h.meds + '</b>' + (meds.length ? meds.map((m) => esc(L(LB.DRUG[m])) + ': ' + esc(medLines[m].join('؛ '.replace('؛', lang === 'ar' ? '؛' : ';')))).join('<br>') : h.none) + '</div><div><b>' + h.outcome + '</b>' + (s.outcome ? s.outcome.sessionTime + ' · ' + esc(s.outcome.description[lang] || s.outcome.description.en) : h.notconf) + '</div></div>'
      + ctxHTML(d, h, L)
      + '<h2>' + h.conf + ' (' + d.confirmed.length + ')</h2>' + table(d.confirmed, true)
      + '<h2>' + h.unconf + ' (' + d.unconfirmed.length + ')</h2><div class="unconf">' + table(d.unconfirmed, false) + '</div>'
      + '<h2>' + h.orders + ' (' + d.orders.length + ')</h2>' + (d.orders.length ? '<table><tbody>' + d.orders.map((o) => '<tr><td class="num">' + o.order.sessionTime + '</td><td>' + esc(o.order.description[lang] || o.order.description.en) + '</td><td>' + h.ordAdm + ': ' + (o.administration ? o.administration.sessionTime + ' · ' + esc(L(LB.STATUS[o.administration.status])) : h.ordNone) + '</td></tr>').join('') + '</tbody></table>' : '<p>' + h.none + '</p>')
      + '<h2>' + h.rem + ' (' + d.reminders.length + ')</h2>' + (d.reminders.length ? '<table><tbody>' + d.reminders.map((r) => '<tr><td class="num">' + r.sessionTime + '</td><td>' + esc(L(r.reason)) + '<br><small>' + esc(r.ruleId) + (r.placeholder ? ' · placeholder' : '') + (r.basedOnUnconfirmed ? ' · ' + (lang === 'ar' ? 'مبني على حدث غير مؤكد' : 'based on unconfirmed event') : '') + '</small></td><td>' + (r.acknowledged ? h.ack + ' · ' + esc(r.acknowledged.by) + ' · ' + r.acknowledged.at : h.notack) + '</td></tr>').join('') + '</tbody></table>' : '<p>' + h.none + '</p>')
      + '<h2>' + h.rej + ' (' + d.rejected.length + ')</h2>' + table(d.rejected, false)
      + '<h2>' + h.audit + ' (' + d.audit.length + ')</h2><table><tbody>' + d.audit.map((a) => '<tr><td class="num">' + a.at + '</td><td>' + esc(a.action) + '</td><td class="num">' + esc(a.eventId || '') + '</td><td>' + esc(a.by) + (a.note ? ' · ' + esc(a.note) : '') + '</td></tr>').join('') + '</tbody></table>'
      + '<div class="foot"><div class="sig">' + h.sig + '</div><div class="sig">' + h.sig2 + ': ' + esc(E.store.operator) + '</div></div>'
      + '<p class="disc">' + h.disc + esc(d.timeZone) + '. ' + (lang === 'ar' ? 'أُنشئ: ' : 'Generated: ') + esc(d.generatedAt) + '</p></article>';
  }

  function toText(E, lang) {
    const d = build(E); lang = lang || 'en'; const h = H[lang] || H.en; const L = (m) => LB.L(m, lang);
    const line = (r) => '  ' + r.sessionTime + '  ' + r.clockTime + '  ' + (r.description[lang] || r.description.en) + '  [' + L(LB.SOURCE[r.source]) + ' · ' + L(LB.STATUS[r.status]) + (r.confirmedBy ? ' · ' + r.confirmedBy : '') + ']';
    const out = [];
    out.push('*** ' + WATERMARK + ' ***', h.title.toUpperCase() + ' – Musa’if', (d.approval.approved ? h.appr + ': ' + d.approval.by + ' ' + d.approval.at : h.draft), '');
    out.push(h.scen + ': ' + d.scenario.id + ' – ' + L(d.scenario.title), h.pt + ': ' + d.scenario.patientLabel, h.start + ': ' + d.session.started, h.end + ': ' + (d.session.ended || '—'), h.dur + ': ' + d.session.duration,
      h.mode + ': ' + (d.mode === 'simulation' ? 'SIMULATION x' + d.simulationSpeed : 'LIVE'), h.rules + ': ' + d.ruleset.id + ' v' + d.ruleset.version + ' – ' + L(d.ruleset.status), '');
    if (d.context && d.context.patient) { const p = d.context.patient, pr = d.context.protocol;
      out.push(h.ctx + ':', '  ' + h.ptSrc + ': ' + p.id + ' – ' + L(p.source), '  ' + h.wt + ': ' + (p.weight == null ? h.notdoc : p.weight + ' kg'), '  ' + h.alg + ': ' + (p.allergies.map(L).join(', ') || h.none),
        '  ' + h.tpl + ': ' + (pr && pr.template ? pr.template.id + ' v' + pr.template.version + ' – ' + L(pr.template.status) : (pr ? L(pr.reason) : '—')), ''); }
    else if (d.context) out.push(h.ctx + ': ' + h.noPt, '');
    out.push(h.conf + ' (' + d.confirmed.length + '):'); d.confirmed.forEach((r) => out.push(line(r))); if (!d.confirmed.length) out.push('  ' + h.none);
    out.push('', h.unconf + ' (' + d.unconfirmed.length + '):'); d.unconfirmed.forEach((r) => out.push(line(r))); if (!d.unconfirmed.length) out.push('  ' + h.none);
    out.push('', h.rem + ' (' + d.reminders.length + '):'); d.reminders.forEach((r) => out.push('  ' + r.sessionTime + '  ' + L(r.reason) + '  [' + r.ruleId + (r.acknowledged ? ' · ' + h.ack : ' · ' + h.notack) + ']'));
    out.push('', h.rej + ' (' + d.rejected.length + '):'); d.rejected.forEach((r) => out.push(line(r)));
    out.push('', h.audit + ':'); d.audit.forEach((a) => out.push('  ' + a.at + '  ' + a.action + '  ' + (a.eventId || '') + '  ' + a.by + (a.note ? '  ' + a.note : '')));
    out.push('', h.disc + d.timeZone + '.', '*** ' + WATERMARK + ' ***');
    return out.join('\n');
  }

  function download(E, fmt, lang) {
    const id = (E.scenario.id + '-code-sheet-' + (E.session.approvedAt ? 'approved' : 'draft')).toLowerCase();
    const data = fmt === 'json' ? JSON.stringify(build(E), null, 2) : toText(E, lang);
    const name = id + (fmt === 'json' ? '.json' : '.txt');
    try {
      const blob = new Blob([data], { type: fmt === 'json' ? 'application/json' : 'text/plain;charset=utf-8' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    } catch (e) {
      const w = window.open('', '_blank'); if (w) { w.document.title = name; w.document.body.innerHTML = '<pre></pre>'; w.document.querySelector('pre').textContent = data; }
    }
    return name;
  }

  return { build, renderHTML, toText, download, WATERMARK };
});
