/*
 * Musa’if / rules/ruleset.js
 * PLACEHOLDER RULESET – NOT CLINICALLY REVIEWED.
 *
 * These are workflow and documentation reminders for an educational simulation. They contain
 * no doses, no defibrillation energies and no treatment instructions, and they are not tied to any
 * specific medication. Every time value below is a neutral placeholder chosen for demo pacing. None
 * has been verified against a clinical guideline, and none is clinical guidance. A qualified clinical
 * reviewer must replace them (with source and version) before any real use.
 * The ruleset id and version are stored with every session and printed on every Code Sheet.
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).ruleset = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const M = (en, ar) => ({ en, ar });

  const RULESET = {
    id: 'MUSAIF-SIM-PLACEHOLDER',
    version: '0.1.0',
    status: M('PLACEHOLDER values – not verified against any clinical guideline, not clinical guidance. Simulation only.', 'قيم مؤقتة – غير متحقَّق منها مقابل أي إرشاد سريري، وليست توجيهاً سريرياً. للمحاكاة فقط.'),
    clinicalSource: null,      // to be supplied by a clinical reviewer
    reviewedBy: null,
    reviewedOn: null,
    rules: {
      'R-CYCLE': {
        label: M('Compression-interval reminder', 'تذكير فترة الضغطات'),
        thresholdSec: 120, warnBeforeSec: 15, placeholder: true,
        basis: M('Time since compressions were last recorded (started or resumed).', 'الوقت منذ آخر تسجيل لبدء أو استئناف الضغطات.'),
      },
      'R-MED-INTERVAL': {
        label: M('Repeat-medication interval reminder', 'تذكير فترة تكرار الدواء'),
        thresholdSec: 180, drugs: 'all', placeholder: true,
        basis: M('Time since the last CONFIRMED administration of the same medication.', 'الوقت منذ آخر إعطاء مؤكَّد لنفس الدواء.'),
      },
      'R-MED-SOON': {
        label: M('Repeat administration sooner than interval', 'تكرار إعطاء قبل انتهاء الفترة'),
        thresholdSec: 180, placeholder: true,
        basis: M('A second administration of the same medication recorded before the placeholder interval.', 'تسجيل إعطاء ثانٍ لنفس الدواء قبل انتهاء الفترة المؤقتة.'),
      },
      'R-DOSE-CHANGE': {
        label: M('Dose differs from previous record', 'جرعة مختلفة عن السابقة'),
        placeholder: false,
        basis: M('Consistency check only: the stated dose differs from the previous recorded dose of the same medication. No dose knowledge is used.', 'فحص اتساق فقط: الجرعة المنطوقة تختلف عن آخر جرعة مسجّلة لنفس الدواء. لا يستخدم أي معرفة بالجرعات.'),
      },
      'R-UNIT': {
        label: M('Dose recorded without a unit', 'جرعة بدون وحدة'),
        placeholder: false,
        basis: M('A number was heard without a unit. Units are never assumed.', 'سُمع رقم بدون وحدة. لا يتم افتراض الوحدة أبداً.'),
      },
      'R-ORDER-OPEN': {
        label: M('Order not followed by an administration', 'أمر بدون إعطاء مسجّل'),
        thresholdSec: 45, placeholder: true,
        basis: M('A spoken order has no matching administration record after the placeholder interval.', 'أمر منطوق بدون سجل إعطاء مطابق بعد الفترة المؤقتة.'),
      },
      'R-PENDING-AGE': {
        label: M('Unconfirmed events waiting', 'أحداث بانتظار التأكيد'),
        thresholdSec: 60, placeholder: true,
        basis: M('Clinically significant events have waited for confirmation longer than the placeholder interval.', 'أحداث مهمة انتظرت التأكيد أكثر من الفترة المؤقتة.'),
      },
      'R-DUP': {
        label: M('Possible duplicate entry', 'احتمال تسجيل مكرر'),
        thresholdSec: 10, placeholder: true,
        basis: M('The same event was recorded twice within a few seconds.', 'نفس الحدث سُجّل مرتين خلال ثوانٍ.'),
      },
      'R-SHOCK-NORHYTHM': {
        label: M('Shock without a recorded rhythm', 'صدمة بدون إيقاع مسجّل'),
        placeholder: false,
        basis: M('Documentation completeness: no rhythm statement was recorded since the last rhythm check.', 'اكتمال التوثيق: لم يُسجَّل الإيقاع منذ آخر فحص.'),
      },
      'R-ALLERGY': {
        label: M('Medication matches a recorded allergy', 'دواء يطابق حساسية مسجّلة'),
        placeholder: false,
        basis: M('Record match only: a medication heard in the room (mentioned, prepared, ordered or stated as given) appears in the patient profile’s allergy list. It is not a recommendation; the team decides.', 'مطابقة سجل فقط: دواء سُمع في الغرفة (ذُكر أو حُضّر أو طُلب أو قيل إنه أُعطي) موجود في قائمة الحساسية في ملف المريض. ليست توصية؛ القرار للفريق.'),
      },
      'R-ACCESS': {
        label: M('No vascular access recorded', 'لا يوجد مدخل وريدي مسجّل'),
        thresholdSec: 120, placeholder: true,
        basis: M('Documentation reminder: no IV/IO access has been recorded since the session started.', 'تذكير توثيق: لم يُسجَّل مدخل وريدي/عظمي منذ بداية الجلسة.'),
      },
    },
  };

  return { RULESET };
});
