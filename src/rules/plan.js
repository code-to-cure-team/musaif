/*
 * Musa’if / rules/plan.js – pre-session plan and plan-vs-actual comparison.
 *
 * Before a session the team can review a plan: the protocol template, team roles, known risks and the checkpoints
 * they expect to document. After (or during) the session the plan is compared with what was actually recorded.
 *
 * Wording rule: a step that was not recorded is "not documented"; something done outside the plan is a
 * "documented deviation". Neither is called an error – clinical teams adapt to the patient, and the decision is theirs.
 * The checkpoints below are a documentation structure, not clinical guidance.
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).plan = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  const ROLES = [
    { id: 'leader', label: M('Team leader', 'قائد الفريق') },
    { id: 'compressions', label: M('Compressions', 'الضغطات') },
    { id: 'airway', label: M('Airway', 'مجرى الهواء') },
    { id: 'meds', label: M('Medications', 'الأدوية') },
    { id: 'recorder', label: M('Recorder', 'المسجّل') },
  ];
  const STEPS = [
    { id: 'cpr', kinds: ['cpr', 'code_called'], label: M('Compressions documented', 'توثيق الضغطات') },
    { id: 'access', kinds: ['access'], label: M('Vascular access documented', 'توثيق المدخل الوريدي') },
    { id: 'rhythm', kinds: ['rhythm_check', 'rhythm'], label: M('Rhythm check documented', 'توثيق فحص الإيقاع') },
    { id: 'meds', kinds: ['drug_admin'], label: M('Medication administration documented', 'توثيق إعطاء دواء') },
    { id: 'airway', kinds: ['airway'], label: M('Airway documented', 'توثيق مجرى الهواء') },
    { id: 'outcome', kinds: ['rosc', 'code_end'], label: M('Outcome documented', 'توثيق النتيجة') },
  ];
  const STATE = {
    done: M('Documented', 'موثّق'), pending: M('Recorded, awaiting confirmation', 'مسجّل، بانتظار التأكيد'),
    not_documented: M('Not documented', 'غير موثّق'),
  };
  function defaultPlan(patient, protocol) {
    const risks = [];
    if (patient) {
      (patient.allergies || []).forEach((a) => risks.push(M('Allergy on profile: ' + (a.text.en || a.drug), 'حساسية في الملف: ' + (a.text.ar || a.drug))));
      if (patient.weightKg == null) risks.push(M('Weight not documented', 'الوزن غير موثّق'));
    } else risks.push(M('No patient profile selected', 'لم يُختر ملف مريض'));
    return {
      protocol: protocol && protocol.template ? protocol.template.id + ' v' + protocol.template.version : null,
      roles: ROLES.map((r) => ({ id: r.id, label: r.label, who: '' })),
      risks, steps: STEPS.map((s) => s.id), reviewed: false,
    };
  }
  /** compare(plan, events, startedAt) -> { rows:[{id,label,state,t}], deviations:[event] } */
  function compare(plan, events, startedAt) {
    const live = events.filter((e) => e.status !== 'rejected');
    const rows = STEPS.filter((s) => !plan || plan.steps.includes(s.id)).map((s) => {
      const hits = live.filter((e) => s.kinds.includes(e.kind));
      const ok = hits.find((e) => e.status === 'confirmed' || e.status === 'corrected');
      const h = ok || hits[0];
      return { id: s.id, label: s.label, state: ok ? 'done' : h ? 'pending' : 'not_documented', sec: h && startedAt != null ? Math.round((h.t - startedAt) / 1000) : null };
    });
    const deviations = live.filter((e) => e.kind === 'decision');
    return { rows, deviations };
  }
  return { ROLES, STEPS, STATE, defaultPlan, compare };
});
