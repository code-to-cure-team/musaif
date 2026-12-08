/*
 * SIM-RESUS-01 – one complete synthetic resuscitation scenario for the demo.
 * Fictional. No real patient, no real clinical conversation. Times are simulated session seconds.
 * The script only "speaks" lines; every confirmation is done by the human operator during playback.
 * Lines marked (safety) exist to demonstrate a guard: a question, a mention, a negation, a repeated administration.
 * CLINICAL VALUES: the script deliberately speaks NO doses and NO defibrillation energies. Musa’if contains no
 * dosing knowledge, and no value in this file is clinical guidance. Drug names are used only so the recogniser
 * can be shown on realistic phrases.
 */
(function (root) {
  'use strict';
  const SCENARIO = {
    id: 'SIM-RESUS-01',
    patientLabel: 'SIM-PT-0417 (synthetic)',
    title: { en: 'Synthetic adult in-hospital arrest, ward bay 4', ar: 'توقف قلب مصطنع لبالغ داخل المستشفى، سرير ٤' },
    summary: {
      en: 'Fictional teaching scenario. A team runs a resuscitation while Musa’if builds the event record. Includes a preparation step, a medication mention that matches the simulated allergy record, a question, a negated order and a repeated administration so the safety guards can be shown. No doses or energies are spoken.',
      ar: 'سيناريو تعليمي خيالي. فريق يدير إنعاشاً بينما يبني مُسعِف سجل الأحداث. يتضمن خطوة تحضير وذِكر دواء يطابق الحساسية في الملف المحاكى وسؤالاً وأمراً منفياً وإعطاءً مكرراً لعرض حراس السلامة. لا تُنطق أي جرعات أو طاقات.',
    },
    defaultSpeed: 5,
    script: {
      en: [
        [0, 'Code blue, starting compressions'],
        [12, 'IV access established'],
        [16, 'Prepare epinephrine'],                      // preparation: never an order or an administration
        [20, 'Give epinephrine'],
        [34, 'Epinephrine given'],
        [46, 'Where is the amiodarone?'],                 // (safety) question: not logged
        [58, 'Amiodarone is in the cart'],                // (safety) mention: never an administration
        [124, 'Rhythm check'],
        [128, 'Rhythm is V fib'],
        [130, 'Prepare for defibrillation'],              // defibrillator preparation: not a shock
        [133, 'Charging'],
        [139, 'Shock delivered'],
        [141, 'Resume compressions'],
        [156, "Don't give epinephrine yet"],              // (safety) negation: not logged
        [172, 'Patient intubated, tube in'],
        [196, 'Epinephrine given'],                       // (safety) repeat sooner than the placeholder interval
        [262, 'Rhythm check'],
        [267, 'Pulse is back, ROSC'],
      ],
      ar: [
        [0, 'كود بلو بدأنا الضغطات'],
        [12, 'تم تأمين الوريد'],
        [16, 'جهزو ادرينالين'],
        [20, 'اعطوه أدرينالين'],
        [34, 'أدرينالين انعطى'],
        [46, 'وين الأميودارون؟'],
        [58, 'الأميودارون موجود بالعربة'],
        [124, 'فحص النبض'],
        [128, 'الإيقاع رجفان بطيني'],
        [130, 'جهزو الصدمة'],
        [133, 'نشحن'],
        [139, 'تمت الصدمة'],
        [141, 'كملو الضغطات'],
        [156, 'لا تعطون ادرينالين للحين'],
        [172, 'نبّبنا المريض'],
        [196, 'ادرينالين انعطى'],
        [262, 'فحص النبض'],
        [267, 'رجع النبض'],
      ],
    },
  };
  (root.MUSAIF = root.MUSAIF || {}).scenario = SCENARIO;
  if (typeof module === 'object' && module.exports) module.exports = SCENARIO;
})(typeof globalThis !== 'undefined' ? globalThis : this);
