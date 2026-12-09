/*
 * Musa’if / rules/exception.js – Clinical Exception Mode.
 *
 * When something unexpected happens (a monitor change, a medication on the allergy list, or the team flags it),
 * Musa’if runs a fixed six-step workflow and shows each step on screen:
 *
 *   1. EVENT       what triggered it, when, and from which input
 *   2. CONTEXT     relevant patient information, every item with its source
 *   3. PLAN        where the session is in the protocol template and what differs from the plan
 *   4. EVIDENCE    searches every reference source it knows; each result shows source, version, section and
 *                  limitations; unavailable sources are listed as unavailable (never silently skipped)
 *   5. DECISION    the clinician decides, in their own words, with a reason
 *   6. RECORD      the decision is saved as a documented deviation (not an error) with the sources that were shown
 *
 * SAFETY: this module never proposes, ranks or chooses a treatment. The only reference content in the prototype is a
 * SYNTHETIC demo pack of communication/documentation steps. It never blocks or delays anything: the panel is optional.
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).exception = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  const TRIGGERS = {
    monitor: M('Monitor reading changed', 'تغيّر في قراءة المونيتر'),
    allergy: M('Medication on the allergy list', 'دواء موجود في قائمة الحساسية'),
    team: M('Team flagged an unexpected event', 'الفريق أبلغ عن حدث غير متوقع'),
  };
  const REFERENCES = [
    { id: 'hospital', name: M('Hospital-approved protocol', 'بروتوكول المستشفى المعتمد'), status: 'not_loaded', note: M('Supplied by the hospital. Not loaded in this prototype.', 'يزوّده المستشفى. غير محمّل في هذا النموذج.') },
    { id: 'uptodate', name: M('UpToDate', 'UpToDate'), status: 'licence', note: M('Institutional licence required. Not connected.', 'يتطلب اشتراك المؤسسة. غير مربوط.') },
    { id: 'guideline', name: M('Clinical guideline', 'دليل إرشادي سريري'), status: 'not_loaded', note: M('Source and version chosen by the hospital. Not loaded.', 'المصدر والإصدار يحددهما المستشفى. غير محمّل.') },
  ];
  const REASONS = {
    condition: M('Patient condition changed', 'تغيّرت حالة المريض'),
    judgement: M('Clinical judgement', 'تقدير سريري'),
    not_applicable: M('Planned step not applicable', 'الخطوة المخطط لها لا تنطبق'),
    information: M('New information', 'معلومة جديدة'),
    other: M('Other', 'أخرى'),
  };

  const R = (globalThis.MUSAIF || {});
  /**
   * retrieve(trigger, { patient, events, drug, pack }) -> [{ source, ref, status:'found'|'none'|'unavailable', items, limitation }]
   * Searches each known source in a fixed order. Nothing is invented: a source either returns its own stored text or is
   * reported as unavailable with the reason.
   */
  function retrieve(trigger, o) {
    o = o || {}; const out = [], p = o.patient, pack = o.pack || R.referencePack || null;
    // 1. patient record (simulated EHR)
    if (p) {
      const items = trigger === 'allergy' ? (p.allergies || []).filter((a) => !o.drug || a.drug === o.drug).map((a) => a.text)
        : (p.conditions || []).concat(p.medications || []);
      out.push({ source: M('Patient record (simulated EHR)', 'سجل المريض (سجل صحي محاكى)'), ref: p.id, status: items.length ? 'found' : 'none', items,
        limitation: M('Synthetic profile. A real record may be incomplete or out of date.', 'ملف مصطنع. السجل الحقيقي قد يكون ناقصاً أو غير محدّث.') });
    } else out.push({ source: M('Patient record (simulated EHR)', 'سجل المريض (سجل صحي محاكى)'), ref: null, status: 'unavailable', items: [], limitation: M('No patient profile selected for this session.', 'لم يُختر ملف مريض لهذه الجلسة.') });
    // 2. this session's own timeline
    const ev = (o.events || []).filter((e) => e.status !== 'rejected' && (o.drug ? e.data && e.data.drug === o.drug : e.kind === 'monitor_obs'));
    out.push({ source: M('This session’s event record', 'سجل أحداث هذه الجلسة'), ref: 'event store', status: ev.length ? 'found' : 'none',
      items: ev.map((e) => ({ en: e.id + ' · ' + e.kind + ' · ' + e.status, ar: e.id + ' · ' + e.kind + ' · ' + e.status })),
      limitation: M('Speech-derived entries may be pending until a person confirms them.', 'المدخلات المستخرجة من الكلام قد تبقى معلّقة حتى يؤكدها شخص.') });
    // 3. reference pack (today: synthetic demo pack)
    if (pack) {
      const docs = pack.docs.filter((d) => d.triggers.includes(trigger));
      out.push({ source: M('Hospital reference pack', 'حزمة مراجع المستشفى'), ref: pack.id + ' v' + pack.version, status: docs.length ? 'found' : 'none',
        items: docs.map((d) => ({ en: '§' + d.section + ' ' + d.title.en, ar: '§' + d.section + ' ' + d.title.ar, doc: d.id })), docs, limitation: pack.status });
    }
    // 4. external references: listed by status, never faked
    REFERENCES.forEach((r) => out.push({ source: r.name, ref: r.id, status: 'unavailable', items: [], limitation: r.note }));
    return out;
  }
  /**
   * build({ trigger, detail, sec, patient, protocol, plan, frame }) -> exception case (plain data, no advice)
   * detail: { en, ar } text describing what happened
   */
  function build(o) {
    const p = o.patient, items = [];
    if (p) {
      (p.allergies || []).forEach((a) => items.push({ k: M('Allergy', 'حساسية'), v: a.text, src: M(p.id + ' · allergy list', p.id + ' · قائمة الحساسية'), flag: o.trigger === 'allergy' }));
      (p.conditions || []).forEach((c) => items.push({ k: M('Condition', 'حالة مرضية'), v: c, src: M(p.id + ' · problem list', p.id + ' · قائمة الحالات') }));
      (p.medications || []).forEach((m) => items.push({ k: M('Current medication', 'دواء حالي'), v: m, src: M(p.id + ' · medication list', p.id + ' · قائمة الأدوية') }));
      if (p.weightKg == null) items.push({ k: M('Weight', 'الوزن'), v: M('not documented', 'غير موثّق'), src: p.id, missing: true });
    }
    if (o.frame) items.push({ k: M('Monitor', 'المونيتر'), v: o.frameText || M('see monitor panel', 'انظر لوحة المونيتر'), src: o.feedId || 'monitor feed' });
    const pr = o.protocol || {};
    const position = pr.template
      ? { template: pr.template.id + ' v' + pr.template.version, next: pr.next ? pr.next.label || null : null, drug: pr.next ? pr.next.drug || null : null }
      : { template: null, reason: pr.reason || null };
    const discrepancy = o.trigger === 'allergy' ? M('A medication heard in the room matches the profile’s allergy list.', 'دواء سُمع في الغرفة يطابق قائمة الحساسية في الملف.')
      : o.trigger === 'monitor' ? M('A reading moved outside its previous range. The plan does not describe this situation.', 'قراءة خرجت عن نطاقها السابق. الخطة لا تصف هذا الوضع.')
        : M('The team reported a situation outside the planned workflow.', 'الفريق أبلغ عن وضع خارج سير العمل المخطط.');
    return {
      trigger: o.trigger, title: TRIGGERS[o.trigger] || TRIGGERS.team, detail: o.detail || null, sec: o.sec || 0,
      context: items, position, discrepancy, references: REFERENCES.slice(), plan: o.plan || null,
      evidence: retrieve(o.trigger, { patient: p, events: o.events, drug: o.drug, pack: o.pack }), drug: o.drug || null,
      notice: M('Musa’if does not suggest treatment. Do not delay care to read this. The team decides.', 'مسعف لا يقترح علاجاً. الرعاية لا تنتظر هذه الشاشة. القرار للفريق.'),
      deviationNote: M('A deviation from the plan is documented, not treated as an error.', 'الانحراف عن الخطة يُوثَّق، ولا يُعامل كخطأ.'),
    };
  }

  /** record(engine, case, { decision, reason }) -> event. The decision text is the team's own words. */
  function record(engine, c, d) {
    const text = String((d && d.decision) || '').trim();
    if (!text) throw new Error('Write the team’s decision before documenting it.');
    const reason = REASONS[d.reason] ? d.reason : 'other';
    const shown = (c.evidence || []).map((x) => ({ source: x.source.en, ref: x.ref, status: x.status }));
    const r = engine.addManual('decision', { text, reason, trigger: c.trigger, detail: c.detail, deviation: true, sourcesShown: shown, by: (d && d.by) || null }, { channel: 'exception' });
    return r && r.ev ? r.ev : r;
  }
  return { TRIGGERS, REFERENCES, REASONS, build, record, retrieve };
});
