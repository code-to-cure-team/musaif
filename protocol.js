/*
 * Musa’if / rules/protocol.js
 * GUIDE & REMIND: protocol template selection from the (simulated) patient context, and checkpoint states.
 *
 * SAFETY BOUNDARY
 *  - The template contains NO treatment steps, NO medication choices and NO doses. It only organises
 *    documentation and timing checkpoints, using the placeholder intervals of the simulation ruleset.
 *  - It is labelled "structure only": an institution would replace it with its own clinically approved
 *    protocol. Musa’if never claims the template is clinically verified.
 *  - When required context is missing, no template is selected and the panel says so, instead of guessing.
 *  - Timers start only from CONFIRMED events where the checkpoint concerns medication; unconfirmed events are
 *    shown as "waiting for confirmation".
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).protocol = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const M = (en, ar) => ({ en, ar });

  const TEMPLATES = [{
    id: 'TPL-ADULT-ARREST-STRUCTURE', version: '0.1.0',
    title: M('Adult in-hospital arrest: documentation and timing checkpoints', 'توقف قلب لبالغ داخل المستشفى: نقاط التوثيق والتوقيت'),
    status: M('Structure only. Placeholder intervals, no treatment steps. Replace with your institution’s clinically approved protocol before any clinical use.',
      'هيكل فقط. فترات مؤقتة بدون خطوات علاجية. يُستبدل ببروتوكول المؤسسة المعتمد سريرياً قبل أي استخدام سريري.'),
    requires: { ageGroup: 'adult', encounter: 'arrest' },
  }];

  /** select(patient, scenarioHasArrest) -> { template, reason } */
  function select(patient, arrestKnown) {
    if (!patient) return { template: null, reason: M('No patient profile available, so no protocol template is selected.', 'لا يوجد ملف مريض، فلم يُختر أي قالب بروتوكول.') };
    if (!patient.ageGroup) return { template: null, reason: M('Age group is not documented, so no protocol template is selected.', 'الفئة العمرية غير موثقة، فلم يُختر أي قالب.') };
    const enc = patient.encounter || (arrestKnown ? 'arrest' : null);
    if (!enc) return { template: null, reason: M('The situation is not documented yet (no code called), so no template is selected.', 'الحالة غير موثقة بعد (لم يُعلن الكود)، فلم يُختر قالب.') };
    const t = TEMPLATES.find((x) => x.requires.ageGroup === patient.ageGroup && x.requires.encounter === enc);
    if (!t) return { template: null, reason: M('The demo has no template for this age group or situation.', 'لا يوجد قالب في العرض لهذه الفئة أو الحالة.') };
    return { template: t, reason: M('Selected from the profile: adult, in-hospital arrest.', 'اختير من الملف: بالغ، توقف قلب داخل المستشفى.') };
  }

  /**
   * checkpoints(ctx) — ctx: { now, startedAt, events (live), verified(e), R (ruleset rules), patient, template }
   * returns [{ id, label, state: done|due|overdue|waiting|needed|flagged|clear|idle|unavailable, remaining?, why }]
   */
  function checkpoints(ctx) {
    const { now, events, verified, R, patient, template } = ctx;
    const out = [];
    const sorted = (k) => events.filter((e) => e.kind === k).sort((a, b) => a.t - b.t);
    const last = (k) => { const a = sorted(k); return a[a.length - 1] || null; };
    const stopped = events.some((e) => e.kind === 'rosc' || e.kind === 'code_end');
    if (!template) return out;
    // 1. compressions started
    const cpr = last('cpr');
    out.push({ id: 'CP-COMP', label: M('Compressions documented', 'توثيق الضغطات'), state: cpr ? (verified(cpr) ? 'done' : 'waiting') : 'needed',
      why: M('Event: compressions started or resumed.', 'الحدث: بدء الضغطات أو استئنافها.') });
    // 2. reassessment interval (placeholder R-CYCLE), runs while compressions are the latest phase
    const rc = last('rhythm_check');
    if (cpr && !stopped && !(rc && rc.t > cpr.t)) {
      const rem = R['R-CYCLE'].thresholdSec - (now - cpr.t) / 1000;
      out.push({ id: 'CP-REASSESS', label: M('Scheduled reassessment (rhythm check)', 'إعادة التقييم المجدولة (فحص الإيقاع)'), state: rem > 0 ? 'due' : 'overdue', remaining: rem,
        why: M('Rule R-CYCLE: placeholder interval since compressions were last documented.', 'القاعدة R-CYCLE: فترة مؤقتة منذ آخر توثيق للضغطات.') });
    } else out.push({ id: 'CP-REASSESS', label: M('Scheduled reassessment (rhythm check)', 'إعادة التقييم المجدولة (فحص الإيقاع)'), state: stopped ? 'done' : (rc ? 'done' : 'idle'),
      why: M('Starts when compressions are documented.', 'يبدأ عند توثيق الضغطات.') });
    // 3. rhythm documented after the last check
    if (rc) { const rh = events.some((e) => e.kind === 'rhythm' && e.t >= rc.t);
      out.push({ id: 'CP-RHYTHM', label: M('Rhythm documented after the check', 'توثيق الإيقاع بعد الفحص'), state: rh ? 'done' : 'needed',
        why: M('A rhythm check was recorded; the team states the rhythm. Musa’if does not interpret it.', 'سُجّل فحص إيقاع؛ الفريق يذكر الإيقاع، ومُسعِف لا يفسّره.') }); }
    // 4. vascular access documented (placeholder R-ACCESS)
    const acc = last('access');
    const sinceStart = (now - ctx.startedAt) / 1000;
    out.push({ id: 'CP-ACCESS', label: M('Vascular access documented', 'توثيق المدخل الوريدي'), state: acc ? (verified(acc) ? 'done' : 'waiting') : (R['R-ACCESS'].thresholdSec - sinceStart > 0 ? 'due' : 'overdue'),
      remaining: acc ? null : R['R-ACCESS'].thresholdSec - sinceStart, why: M('Rule R-ACCESS: placeholder time since session start.', 'القاعدة R-ACCESS: وقت مؤقت منذ بدء الجلسة.') });
    // 5. repeat-medication timing per drug: timer only from CONFIRMED administrations
    const drugs = [...new Set(events.filter((e) => e.kind === 'drug_admin').map((e) => e.data.drug))];
    drugs.forEach((d) => {
      const adm = events.filter((e) => e.kind === 'drug_admin' && e.data.drug === d).sort((a, b) => a.t - b.t);
      const conf = adm.filter(verified); const lc = conf[conf.length - 1];
      const label = M('Medication timing: ' + d, 'توقيت الدواء: ' + d);
      if (!lc) out.push({ id: 'CP-MED-' + d, drug: d, label, state: 'waiting', why: M('An administration was stated but not confirmed, so no timer starts.', 'ذُكر إعطاء لكن لم يُؤكَّد، فلا يبدأ أي مؤقت.') });
      else { const rem = R['R-MED-INTERVAL'].thresholdSec - (now - lc.t) / 1000;
        out.push({ id: 'CP-MED-' + d, drug: d, label, state: stopped ? 'done' : (rem > 0 ? 'due' : 'overdue'), remaining: rem,
          why: M('Rule R-MED-INTERVAL: placeholder interval since the last CONFIRMED administration.', 'القاعدة R-MED-INTERVAL: فترة مؤقتة منذ آخر إعطاء مؤكَّد.') }); }
    });
    // 6. items waiting for a clinician
    const pend = events.filter((e) => e.status === 'pending').length;
    out.push({ id: 'CP-PENDING', label: M('Entries awaiting confirmation', 'إدخالات بانتظار التأكيد'), state: pend ? 'waiting' : 'done', count: pend,
      why: M('Nothing enters the confirmed record until a clinician confirms it.', 'لا شيء يدخل السجل المؤكد حتى يؤكده أحد من الطاقم.') });
    // 7. allergy cross-check against the profile (record match, not a recommendation)
    const allergic = (patient && patient.allergies || []).map((a) => a.drug);
    const hits = [...new Set(events.filter((e) => /^drug_/.test(e.kind) && allergic.includes(e.data.drug)).map((e) => e.data.drug))];
    out.push({ id: 'CP-ALLERGY', label: M('Allergy cross-check against the profile', 'مطابقة الحساسية مع ملف المريض'), state: hits.length ? 'flagged' : 'clear', drugs: hits,
      why: M('Compares medications heard in the room with the profile’s allergy list.', 'يقارن الأدوية المسموعة في الغرفة بقائمة الحساسية في الملف.') });
    return out;
  }

  /** the single most relevant next checkpoint: needed > overdue > flagged (until acknowledged) > soonest due */
  function next(list, opts) {
    const pri = { needed: 0, overdue: 1, flagged: 2 };
    const skip = (opts && opts.skip) || [];
    const urgent = list.filter((c) => c.state in pri && !skip.includes(c.id)).sort((a, b) => pri[a.state] - pri[b.state]);
    if (urgent.length) return urgent[0];
    const due = list.filter((c) => c.state === 'due').sort((a, b) => a.remaining - b.remaining);
    return due[0] || null;
  }
  return { TEMPLATES, select, checkpoints, next };
});
