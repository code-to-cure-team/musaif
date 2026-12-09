/*
 * SIM-PT-0417 – simulated hospital-record profile for the demo.
 * Entirely synthetic. Musa’if is NOT connected to any hospital information system: this file stands in for
 * what a future integration would supply, so the demo can show how patient context changes what is displayed.
 * Weight is deliberately left undocumented to demonstrate safe handling of missing information.
 * Nothing here is clinical guidance.
 */
(function (root) {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  const PATIENT = {
    id: 'SIM-PT-0417',
    source: M('Simulated hospital-record profile (synthetic). Not connected to any hospital system.', 'ملف مريض محاكى (مصطنع). غير متصل بأي نظام مستشفى.'),
    ageGroup: 'adult',
    ageText: M('Adult (synthetic)', 'بالغ (مصطنع)'),
    weightKg: null,
    encounter: 'arrest',
    encounterText: M('In-hospital cardiac arrest, ward bay 4 (synthetic scenario)', 'توقف قلب داخل المستشفى، سرير ٤ (سيناريو مصطنع)'),
    allergies: [{ drug: 'amiodarone', text: M('Amiodarone (synthetic entry)', 'أميودارون (إدخال مصطنع)') }],
    conditions: [M('Hypertension (synthetic)', 'ارتفاع ضغط الدم (مصطنع)'), M('Type 2 diabetes (synthetic)', 'السكري من النوع الثاني (مصطنع)')],
    medications: [M('Metformin (synthetic entry)', 'ميتفورمين (إدخال مصطنع)'), M('Amlodipine (synthetic entry)', 'أملوديبين (إدخال مصطنع)')],
    procedures: [M('None scheduled', 'لا يوجد إجراء مجدول')],
  };
  (root.MUSAIF = root.MUSAIF || {}).patient = PATIENT;
  if (typeof module === 'object' && module.exports) module.exports = PATIENT;
})(typeof globalThis !== 'undefined' ? globalThis : this);
