/*
 * Synthetic patients and procedures for operation sessions. ENTIRELY FICTIONAL.
 * Patients: stand-ins for what a future read-only hospital-record integration would supply.
 * Procedures: workflow structure only. Phases follow the WHO Surgical Safety Checklist (2009) as a documentation
 * structure (Sign In, Time Out, Sign Out). The clinical protocol itself must be the hospital's approved protocol,
 * which is NOT part of this prototype. Tray lists and suggested opening counts are invented demo values; the team
 * always enters or confirms the real count.
 */
(function (root) {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  const SRC = M('Simulated hospital-record profile (synthetic). Not connected to any hospital system.', 'ملف مريض محاكى (مصطنع). غير متصل بأي نظام مستشفى.');
  const PATIENTS = [
    { id: 'SIM-PT-0417', source: SRC, ageGroup: 'adult', ageText: M('Adult (synthetic)', 'بالغ (مصطنع)'), weightKg: null, encounter: 'surgery',
      encounterText: M('Scheduled surgery (synthetic)', 'عملية مجدولة (مصطنع)'),
      allergies: [{ drug: 'amiodarone', text: M('Amiodarone (synthetic entry)', 'أميودارون (إدخال مصطنع)') }],
      conditions: [M('Hypertension (synthetic)', 'ارتفاع ضغط الدم (مصطنع)'), M('Type 2 diabetes (synthetic)', 'السكري من النوع الثاني (مصطنع)')],
      medications: [M('Metformin (synthetic entry)', 'ميتفورمين (إدخال مصطنع)'), M('Amlodipine (synthetic entry)', 'أملوديبين (إدخال مصطنع)')] },
    { id: 'SIM-PT-0522', source: SRC, ageGroup: 'adult', ageText: M('Adult (synthetic)', 'بالغ (مصطنع)'), weightKg: 82, encounter: 'surgery',
      encounterText: M('Scheduled surgery (synthetic)', 'عملية مجدولة (مصطنع)'),
      allergies: [], conditions: [M('Asthma (synthetic)', 'ربو (مصطنع)')], medications: [M('Salbutamol inhaler (synthetic entry)', 'بخاخ سالبوتامول (إدخال مصطنع)')] },
    { id: 'SIM-PT-0638', source: SRC, ageGroup: 'adult', ageText: M('Adult (synthetic)', 'بالغ (مصطنع)'), weightKg: 67, encounter: 'surgery',
      encounterText: M('Scheduled surgery (synthetic)', 'عملية مجدولة (مصطنع)'),
      allergies: [{ drug: null, text: M('Latex (synthetic entry)', 'اللاتكس (إدخال مصطنع)') }], conditions: [], medications: [] },
  ];
  const WHO = M('Phases follow the WHO Surgical Safety Checklist (2009) as workflow structure only.', 'المراحل تتبع قائمة منظمة الصحة العالمية للسلامة الجراحية (2009) كهيكل لسير العمل فقط.');
  const PROTOCOL = M('Hospital-approved protocol: supplied by the hospital. Not loaded in this prototype.', 'بروتوكول المستشفى المعتمد: يزوّده المستشفى. غير محمّل في هذا النموذج.');
  const TRAY = M('Synthetic tray list and suggested counts (demo values). The team enters or confirms the real count.', 'قائمة صينية وأعداد مقترحة مصطنعة (قيم للعرض). الفريق يُدخل العدد الحقيقي أو يؤكده.');
  const PROCEDURES = [
    { id: 'PROC-LAP-APP', name: M('Laparoscopic appendectomy (synthetic case)', 'استئصال الزائدة بالمنظار (حالة مصطنعة)'), structure: WHO, protocol: PROTOCOL, trayNote: TRAY,
      counts: { sponge: 10, needle: 4, blade: 2, instrument: 28 } },
    { id: 'PROC-HERNIA', name: M('Open inguinal hernia repair (synthetic case)', 'إصلاح فتق إربي مفتوح (حالة مصطنعة)'), structure: WHO, protocol: PROTOCOL, trayNote: TRAY,
      counts: { sponge: 15, needle: 6, blade: 2, instrument: 34 } },
    { id: 'PROC-LUMBAR', name: M('Lumbar fixation L4–L5 (synthetic case)', 'تثبيت قطني L4–L5 (حالة مصطنعة)'), structure: WHO, protocol: PROTOCOL, trayNote: TRAY,
      counts: { sponge: 20, needle: 8, blade: 3, instrument: 46 } },
  ];
  const D = { PATIENTS, PROCEDURES };
  (root.MUSAIF = root.MUSAIF || {}).sessionSim = D;
  if (typeof module === 'object' && module.exports) module.exports = D;
})(typeof globalThis !== 'undefined' ? globalThis : this);
