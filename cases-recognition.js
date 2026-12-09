/*
 * Recognition test cases. Written by the project team (synthetic phrases, not clinical recordings).
 * t = transcript, e = expected events (each listed key must match). Empty e = must produce nothing.
 * Status vocabulary: 'mention' | 'order' | 'preparation' | 'administration_stated'. No dose/unit is ever assumed.
 * Preparation ('prepare', 'draw up', «جهّز») is its own status since M11: it is never an order or an administration.
 * Numbers in these phrases exist only to test that spoken numbers are parsed and bound correctly.
 * They are not dosing or energy guidance, and the demo scenario speaks none of them.
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).casesRecognition = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  const A = 'administration_stated';

  const core = [
    // ---- English ----
    { t: 'Code blue, starting compressions', e: [{ type: 'start' }, { type: 'cpr' }] },
    { t: 'Cardiac arrest, bed three', e: [{ type: 'start' }] },
    { t: 'Epinephrine one milligram given', e: [{ type: 'drug', drug: 'epinephrine', dose: 1, unit: 'mg', status: A }] },
    { t: 'Epi 1 mg in', e: [{ type: 'drug', drug: 'epinephrine', dose: 1, status: A }] },
    { t: 'Give epinephrine one milligram', e: [{ type: 'drug', drug: 'epinephrine', dose: 1, status: 'order' }] },
    { t: 'Draw up adrenaline', e: [{ type: 'drug', drug: 'epinephrine', status: 'preparation' }] },
    { t: 'Epinephrine ten milligrams given', e: [{ type: 'drug', drug: 'epinephrine', dose: 10, status: A }] },
    { t: 'Amiodarone 300 milligrams in', e: [{ type: 'drug', drug: 'amiodarone', dose: 300, status: A }] },
    { t: 'Push amiodarone three hundred', e: [{ type: 'drug', drug: 'amiodarone', dose: 300, unit: null, status: 'order' }] },
    { t: 'Amio one fifty given', e: [{ type: 'drug', drug: 'amiodarone', dose: 150, unit: null, status: A }] },
    { t: 'Lidocaine given', e: [{ type: 'drug', drug: 'lidocaine', status: A }] },
    { t: 'Sodium bicarb given', e: [{ type: 'drug', drug: 'bicarbonate', status: A }] },
    { t: 'Rhythm check', e: [{ type: 'rhythmcheck' }] },
    { t: 'Pause compressions, pulse check', e: [{ type: 'rhythmcheck' }] },
    { t: 'Rhythm is V fib', e: [{ type: 'rhythm', rhythm: 'vf' }] },
    { t: 'Pulseless VT', e: [{ type: 'rhythm', rhythm: 'vt' }] },
    { t: 'Asystole', e: [{ type: 'rhythm', rhythm: 'asystole' }] },
    { t: 'Flat line on the monitor', e: [{ type: 'rhythm', rhythm: 'asystole' }] },
    { t: 'PEA, organized rhythm no pulse', e: [{ type: 'rhythm', rhythm: 'pea' }] },
    { t: 'Non shockable rhythm', e: [{ type: 'rhythm', rhythm: 'nonshockable' }] },
    { t: 'Charging to 200 joules', e: [{ type: 'charging', energy: 200 }] },
    { t: 'Shock delivered', e: [{ type: 'shock' }] },
    { t: 'Shocking at 200 joules', e: [{ type: 'shock', energy: 200 }] },
    { t: 'Resume compressions', e: [{ type: 'cpr' }] },
    { t: 'Continue CPR', e: [{ type: 'cpr' }] },
    { t: 'IV access established', e: [{ type: 'iv' }] },
    { t: 'IO is in', e: [{ type: 'iv' }] },
    { t: 'Patient intubated, tube in', e: [{ type: 'airway' }] },
    { t: 'ROSC, we have a pulse', e: [{ type: 'rosc' }] },
    { t: 'Time of death 14 20', e: [{ type: 'end', outcome: 'deceased' }] },
    { t: 'Stop the code', e: [{ type: 'end', outcome: 'terminated' }] },
    { t: 'Check rhythm, V fib, charging to 200', e: [{ type: 'rhythmcheck' }, { type: 'rhythm', rhythm: 'vf' }, { type: 'charging', energy: 200 }] },
    { t: 'Shock delivered, resume compressions', e: [{ type: 'shock' }, { type: 'cpr' }] },
    { t: 'Epinephrin one milligram given', e: [{ type: 'drug', drug: 'epinephrine', dose: 1, status: A }] },
    { t: 'Clear, shock delivered at 200 joules', e: [{ type: 'shock', energy: 200 }] },
    { t: 'Back on the chest', e: [{ type: 'cpr' }] },
    { t: 'Pulse is back, ROSC', e: [{ type: 'rosc' }] },
    // ---- Arabic ----
    { t: 'كود بلو بدأنا الضغطات', e: [{ type: 'start' }, { type: 'cpr' }] },
    { t: 'توقف قلب في السرير ثلاثة', e: [{ type: 'start' }] },
    { t: 'أدرينالين ١ ملغ انعطى', e: [{ type: 'drug', drug: 'epinephrine', dose: 1, status: A }] },
    { t: 'اعطوه أدرينالين واحد ملغ', e: [{ type: 'drug', drug: 'epinephrine', dose: 1, status: 'order' }] },
    { t: 'جهزو ادرينالين', e: [{ type: 'drug', drug: 'epinephrine', status: 'preparation' }] },
    { t: 'ادرينالين عشرة ملغ تم', e: [{ type: 'drug', drug: 'epinephrine', dose: 10, status: A }] },
    { t: 'اميودارون ٣٠٠ ملغ دخل', e: [{ type: 'drug', drug: 'amiodarone', dose: 300, status: A }] },
    { t: 'فحص النبض', e: [{ type: 'rhythmcheck' }] },
    { t: 'وقفو الضغطات', e: [{ type: 'rhythmcheck' }] },
    { t: 'الإيقاع رجفان بطيني', e: [{ type: 'rhythm', rhythm: 'vf' }] },
    { t: 'اسيستول', e: [{ type: 'rhythm', rhythm: 'asystole' }] },
    { t: 'نشحن على ٢٠٠ جول', e: [{ type: 'charging', energy: 200 }] },
    { t: 'صدمة ٢٠٠ جول', e: [{ type: 'shock', energy: 200 }] },
    { t: 'كملو الضغطات', e: [{ type: 'cpr' }] },
    { t: 'تم تأمين الوريد', e: [{ type: 'iv' }] },
    { t: 'نبّبنا المريض', e: [{ type: 'airway' }] },
    { t: 'عاد النبض', e: [{ type: 'rosc' }] },
    { t: 'نوقف الانعاش', e: [{ type: 'end', outcome: 'terminated' }] },
    { t: 'صدمة وكملو الضغطات', e: [{ type: 'shock' }, { type: 'cpr' }] },
    // ---- chatter: must produce nothing ----
    { t: 'Please pass me the gloves', e: [] },
    { t: 'The family is waiting outside', e: [] },
    { t: 'Good morning everyone', e: [] },
    { t: 'twenty one milligrams', e: [] },
    { t: 'لو سمحتي عطيني القفازات', e: [] },
    { t: 'اهل المريض ينتظرون بالخارج', e: [] },
  ];

  // Safety cases from the audit. These are the ones that failed in the HALO prototype.
  const safety = [
    // gaps found by the AI model's synthetic dataset (M15) and fixed in the rules
    { t: 'ادرينالين تمام', e: [{ type: 'drug', drug: 'epinephrine', status: 'mention' }] },
    { t: 'تمام ليدوكاين على الطاوله', e: [{ type: 'drug', drug: 'lidocaine', status: 'mention' }] },
    { t: 'بلاش ادرينالين', e: [] },
    { t: 'ما نبي اميودارون', e: [] },
    { t: 'تمام لا تدفعون المغنيسيوم', e: [] },
    { t: 'okay did we give lidocaine', e: [] },
    { t: 'متى اخر ادرينالين', e: [] },
    // ---- preparation (M11): getting a drug ready is never an order or an administration ----
    { id: 'P1', why: 'Preparation is its own status, never an administration.', t: 'Prepare epinephrine', e: [{ type: 'drug', drug: 'epinephrine', status: 'preparation' }] },
    { id: 'P2', why: '"get … ready" is preparation, not an order.', t: 'Get the epi ready', e: [{ type: 'drug', drug: 'epinephrine', status: 'preparation' }] },
    { id: 'P3', why: 'An explicit instruction to give wins over preparation.', t: 'Prepare and give epinephrine', e: [{ type: 'drug', drug: 'epinephrine', status: 'order' }] },
    { id: 'P4', why: 'Negated preparation is not logged.', t: "Don't prepare epinephrine", e: [] },
    { id: 'P5', why: 'Arabic negated preparation is not logged.', t: 'لا تجهزون ادرينالين', e: [] },
    { id: 'P6', why: 'Rhythm check wording.', t: 'Check the rhythm', e: [{ type: 'rhythmcheck' }] },
    { id: 'P7', why: 'Defibrillator preparation is not a shock.', t: 'Prepare for defibrillation', e: [{ type: 'defibprep' }] },
    { id: 'P8', why: '"defib" inside a preparation phrase is not a shock.', t: 'Prep the defib', e: [{ type: 'defibprep' }] },
    { id: 'S1', t: 'Epinephrine', e: [{ type: 'drug', drug: 'epinephrine', status: 'mention' }], why: 'A drug name alone is a mention, never an administration.' },
    { id: 'S2', t: 'ادرينالين', e: [{ type: 'drug', drug: 'epinephrine', status: 'mention' }], why: 'Arabic drug name alone is a mention.' },
    { id: 'S3', t: 'Amiodarone is in the cart', e: [{ type: 'drug', drug: 'amiodarone', status: 'mention' }], why: '"is in the cart" is not administration.' },
    { id: 'S4', t: "Don't give epinephrine", e: [], why: 'Negated order must not be logged.' },
    { id: 'S5', t: 'لا تعطون ادرينالين', e: [], why: 'Arabic negation must not be logged (HALO logged it as GIVEN).' },
    { id: 'S6', t: 'Hold the epi', e: [], why: '"Hold" negates the drug (HALO logged it as GIVEN).' },
    { id: 'S7', t: 'No shock', e: [], why: 'Negated shock must not be logged or reset the cycle.' },
    { id: 'S8', t: 'Do not shock', e: [], why: 'Negated shock.' },
    { id: 'S9', t: 'Did we give epi?', e: [], why: 'Questions are not events.' },
    { id: 'S10', t: 'is the IV in', e: [], why: 'Questions without "?" from speech-to-text are not events.' },
    { id: 'S11', t: 'هل اعطيناه ادرينالين', e: [], why: 'Arabic question.' },
    { id: 'S12', t: 'Epi given 2 minutes ago', e: [{ type: 'drug', drug: 'epinephrine', status: A, dose: undefined }], why: 'A spoken time is not a dose.' },
    { id: 'S13', t: 'Amiodarone 300 and epi 1 mg given', e: [{ type: 'drug', drug: 'amiodarone', dose: 300, unit: null }, { type: 'drug', drug: 'epinephrine', dose: 1, unit: 'mg' }], why: 'Each drug keeps its own dose.' },
    { id: 'S14', t: 'Give 1 of epi and 300 of amio', e: [{ type: 'drug', drug: 'epinephrine', dose: 1, status: 'order' }, { type: 'drug', drug: 'amiodarone', dose: 300, status: 'order' }], why: 'Dose binding in a joined order.' },
    { id: 'S15', t: 'No IV access yet', e: [], why: 'Negated access.' },
    { id: 'S16', t: 'Still no pulse', e: [], why: '"no pulse" is not ROSC.' },
    { id: 'S17', t: 'ما رجع النبض', e: [], why: 'Arabic negated ROSC.' },
    { id: 'S18', t: 'No pulse, give epinephrine', e: [{ type: 'drug', drug: 'epinephrine', status: 'order' }], why: 'A nearby "no" must not negate an unrelated order.' },
    { id: 'S19', t: 'Hold compressions, epi given', e: [{ type: 'rhythmcheck' }, { type: 'drug', drug: 'epinephrine', status: A }], why: '"Hold compressions" must not negate the drug.' },
    { id: 'S20', t: 'Epi 1', e: [{ type: 'drug', drug: 'epinephrine', status: 'mention', dose: 1, unit: null }], why: 'Unit is never assumed; bare mention with number stays a mention.' },
    { id: 'S21', t: 'Where is the amiodarone', e: [], why: 'Question.' },
    { id: 'S22', t: 'Epinephrine not given', e: [], why: 'Negation after the drug.' },
    { id: 'S23', t: 'Code blue', e: [{ type: 'start' }], why: 'Start is recognised, but the parser never starts a session itself (tested in engine tests).' },
  ];

  return { core, safety };
});
