/* Musa’if / report/labels.js – bilingual display labels shared by engine, UI and Code Sheet. */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).labels = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  const DRUG = {
    epinephrine: M('Epinephrine', 'أدرينالين'), amiodarone: M('Amiodarone', 'أميودارون'), lidocaine: M('Lidocaine', 'ليدوكايين'),
    bicarbonate: M('Sodium bicarbonate', 'بيكربونات الصوديوم'), calcium: M('Calcium', 'كالسيوم'), magnesium: M('Magnesium', 'ماغنيسيوم'),
  };
  const RHYTHM = {
    vf: M('VF (stated)', 'رجفان بطيني VF (منطوق)'), vt: M('Pulseless VT (stated)', 'تسارع بطيني بدون نبض (منطوق)'),
    asystole: M('Asystole (stated)', 'توقف كهربائي (منطوق)'), pea: M('PEA (stated)', 'نشاط كهربائي بدون نبض (منطوق)'),
    nonshockable: M('Non-shockable rhythm (stated)', 'إيقاع غير قابل للصدمة (منطوق)'), shockable: M('Shockable rhythm (stated)', 'إيقاع قابل للصدمة (منطوق)'),
  };
  const KIND = {
    session_start: M('Session started', 'بدء الجلسة'), session_end: M('Session ended', 'انتهاء الجلسة'),
    code_called: M('Code called', 'إعلان الكود'), cpr: M('Compressions started / resumed', 'بدء/استئناف الضغطات'),
    rhythm_check: M('Pause for rhythm / pulse check', 'توقف لفحص الإيقاع/النبض'), rhythm: M('Rhythm stated', 'الإيقاع المنطوق'),
    charging: M('Defibrillator charging', 'شحن جهاز الصدمات'), shock: M('Shock delivered (stated)', 'صدمة أُعطيت (منطوق)'),
    drug_mention: M('Medication mentioned', 'ذِكر دواء'), drug_order: M('Medication ordered (spoken)', 'طلب دواء (منطوق)'),
    drug_prep: M('Medication preparation (stated)', 'تحضير دواء (منطوق)'), defib_prep: M('Defibrillator preparation (stated)', 'تجهيز جهاز الصدمات (منطوق)'),
    drug_admin: M('Medication administration', 'إعطاء دواء'), access: M('IV / IO access recorded', 'تسجيل مدخل وريدي/عظمي'),
    airway: M('Advanced airway recorded', 'تسجيل مجرى هوائي متقدم'), rosc: M('ROSC stated', 'عودة النبض (منطوق)'),
    code_end: M('Resuscitation ended (stated)', 'إنهاء الإنعاش (منطوق)'), note: M('Note', 'ملاحظة'), decision: M('Team decision (documented deviation)', 'قرار الفريق (انحراف موثّق)'), tray_estimate: M('Tray camera estimate flagged for manual recount', 'تقدير كاميرا الصينية – طلب إعادة عدّ يدوي'), emergency_start: M('Emergency mode started', 'بدء وضع الطوارئ'), emergency_end: M('Returned to the operation', 'العودة إلى العملية'), monitor_obs: M('Monitor change', 'تغيّر في المونيتر'), vision_obs: M('Pixel change in camera zone', 'تغيّر بكسلات في منطقة الكاميرا'),
    or_step: M('Checklist stage', 'مرحلة القائمة'), or_count: M('Count entry', 'إدخال عدّ'), or_tray: M('Tray check (simulated scan)', 'فحص الصينية (مسح محاكاة)'),
  };
  const STATUS = {
    detected: M('DETECTED', 'مُلتقَط'), pending: M('LOGGED · NOT VERIFIED', 'مسجّل · غير متحقق منه'), confirmed: M('CONFIRMED', 'مؤكَّد'),
    corrected: M('CORRECTED', 'مُصحَّح'), rejected: M('REJECTED', 'مرفوض'),
  };
  const SOURCE = { voice: M('Voice', 'صوت'), manual: M('Manual', 'يدوي'), vision: M('Camera (pixel change)', 'كاميرا (تغيّر بكسلات)'), simulation: M('Simulation', 'محاكاة'), monitor: M('Monitor feed (simulated)', 'بث المونيتر (محاكى)') };
  const CHANNEL = {
    'speech-webspeech': M('browser speech-to-text', 'تحويل الكلام بالمتصفح'),
    typed: M('typed text', 'نص مكتوب'), button: M('button', 'زر'), form: M('form', 'نموذج'), script: M('scripted scenario', 'سيناريو مكتوب'), camera: M('zone indicator', 'مؤشر المنطقة'), exception: M('Clinical Exception Mode', 'وضع الاستثناء السريري'), corrected: M('corrected transcript', 'نص مصحَّح'), feed: M('device feed', 'بث الجهاز'),
  };
  const OUTCOME = { deceased: M('Time of death stated', 'إعلان وقت الوفاة (منطوق)'), terminated: M('Resuscitation stopped (stated)', 'إيقاف الإنعاش (منطوق)') };
  const OR_ITEM = { sponge: M('Sponges / gauze', 'شاش / إسفنج'), needle: M('Suture needles', 'إبر الخياطة'), blade: M('Blades', 'شفرات'), instrument: M('Instruments', 'أدوات') };
  const OR_STEP = { signin: M('Sign in', 'تسجيل الدخول'), timeout: M('Time out', 'الوقت المستقطع'), signout: M('Sign out', 'تسجيل الخروج') };

  function L(m, lang) { return m && typeof m === 'object' ? (m[lang] || m.en) : (m == null ? '' : String(m)); }
  // LTR isolate so a number and its unit never render reversed inside Arabic text
  const iso = (s) => '\u2066' + s + '\u2069';
  function doseText(d, lang) {
    if (d.dose == null) return lang === 'ar' ? 'الجرعة غير منطوقة' : 'dose not stated';
    if (!d.unit) return iso(String(d.dose)) + ' ' + (lang === 'ar' ? '(الوحدة غير منطوقة)' : '(unit not stated)');
    return lang === 'ar' ? iso(d.dose + ' ' + d.unit) : d.dose + ' ' + d.unit;
  }
  /** One-line human description of an event. */
  function describe(ev, lang) {
    const d = ev.data || {};
    const k = L(KIND[ev.kind], lang);
    switch (ev.kind) {
      case 'drug_mention': case 'drug_order': case 'drug_admin': case 'drug_prep':
        return k + ': ' + L(DRUG[d.drug] || d.drug, lang) + (ev.kind === 'drug_mention' && d.dose == null ? '' : ' · ' + doseText(d, lang));
      case 'rhythm': return k + ': ' + L(RHYTHM[d.rhythm] || d.rhythm, lang);
      case 'shock': case 'charging':
        return k + (d.energy ? ' · ' + (lang === 'ar' ? iso(d.energy + (d.energyUnitStated ? ' J' : '')) + (d.energyUnitStated ? '' : ' (جول، الوحدة غير منطوقة)') : d.energy + (d.energyUnitStated ? ' J' : ' (J, unit not spoken)')) : '');
      case 'code_end': return L(OUTCOME[d.outcome] || KIND.code_end, lang);
      case 'or_count': return L(OR_ITEM[d.item], lang) + ' – ' + ({ opening: lang === 'ar' ? 'عدّ البداية' : 'opening count', add: lang === 'ar' ? 'إضافة' : 'added', final: lang === 'ar' ? 'عدّ الإغلاق' : 'closing count' }[d.action]) + ': ' + (d.action === 'add' ? '+' : '') + d.n;
      case 'or_step': return k + ': ' + L(OR_STEP[d.step], lang);
      case 'vision_obs': return k + ': ' + (d.state === 'active' ? (lang === 'ar' ? 'بدأ' : 'started') : (lang === 'ar' ? 'توقف' : 'stopped'));
      case 'note': return k + ': ' + (d.text || '');
      case 'decision': return k + ': ' + (d.text || '');
      case 'tray_estimate': return k + ': ' + d.estimate + (lang === 'ar' ? ' (واضح ' + d.sure + '، غير مؤكد ' + d.unsure + ')' : ' (' + d.sure + ' clear, ' + d.unsure + ' uncertain)') + (d.team != null ? (lang === 'ar' ? ' · عدّ الفريق ' : ' · team count ') + d.team : '');
      case 'emergency_start': return k + (d.triggerText ? ' · ' + L(d.triggerText, lang) : '');
      case 'emergency_end': return k + (d.note ? ' · ' + d.note : '');
      case 'monitor_obs': return k + ': ' + (d.summary ? L(d.summary, lang) : '');
      default: return k;
    }
  }
  return { DRUG, RHYTHM, KIND, STATUS, SOURCE, CHANNEL, OUTCOME, OR_ITEM, OR_STEP, L, describe, doseText };
});
