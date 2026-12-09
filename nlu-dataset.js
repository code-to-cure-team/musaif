#!/usr/bin/env node
/*
 * Musa'if / tools/nlu-dataset.js
 * Builds the SYNTHETIC training and test sets for the intent classifier (data/nlu-dataset.js).
 * Every sentence is written by the team from templates; no real patient, recording or clinical conversation is used.
 * Drug names are filled from the recogniser's own vocabulary; the classifier later masks them as DRUG, so it learns
 * the intent wording, not the drug.
 * HONEST SPLIT: every 4th template of each class is held out for the test set only, so test sentences use intent
 * wording the model never saw in training. Neutral fillers ("now", «الحين») appear in both splits.
 */
'use strict';
const fs = require('fs'), path = require('path');
const EN_D = ['epinephrine', 'epi', 'adrenaline', 'amiodarone', 'amio', 'lidocaine', 'bicarb', 'calcium', 'magnesium'];
const AR_D = ['ادرينالين', 'ابينفرين', 'اميودارون', 'اميو', 'ليدوكاين', 'بيكربونات', 'كالسيوم', 'مغنيسيوم'];
const T = {
  drug_mention: {
    en: ['{D}', '{D} is in the cart', 'we have {D} here', 'the {D} is on the tray', '{D} is in the drawer', 'there is {D} in the crash cart', 'the {D} box is open', '{D} vial on the table', 'I see {D} on the trolley', '{D} syringes are in the top drawer', 'spare {D} in the cart', '{D} is on the counter', '{D} is here', 'the {D} is next to the monitor', '{D} on the cart', 'one box of {D} left', '{D} ampoules on the tray', 'there is more {D} in the cart', 'found the {D}', '{D} is on the shelf'],
    ar: ['{D}', '{D} موجود بالعربه', 'عندنا {D} هنا', '{D} على الصينيه', '{D} بالدرج', 'فيه {D} بالعربه', 'علبه ال{D} مفتوحه', '{D} على الطاوله', 'شفت {D} بالعربه', 'ابر ال{D} بالدرج الفوق', '{D} هنا', 'ال{D} جنب الشاشه', '{D} على العربه', 'باقي علبه {D}', 'امبولات {D} على الصينيه', 'لقيت ال{D}', 'ال{D} على الرف', 'فيه {D} زياده بالعربه'],
  },
  drug_prep: {
    en: ['prepare {D}', 'prep {D}', 'draw up {D}', 'get the {D} ready', 'drawing up {D}', '{D} drawn up', 'preparing {D} now', 'set up {D}', 'have {D} ready', 'pull up {D}', 'get {D} ready please', 'prepare the next {D}', 'prepare another {D}', 'can you prep {D}', 'draw up the {D} please', 'start preparing {D}', 'get a syringe of {D} ready', 'prep the {D} for the next cycle', 'please prepare {D}', 'make {D} ready'],
    ar: ['جهزو {D}', 'جهز {D}', 'حضرو {D}', 'حضري {D}', 'نجهز {D}', 'جهزي {D}', 'خلو ال{D} جاهز', 'حضرو ال{D} الحين', 'نحضر {D}', 'جهزو ال{D} الثاني', 'جهزو {D} ثاني', 'تقدر تجهز {D}', 'حضرو ابره {D}', 'ابدو جهزو {D}', 'جهزو ال{D} للدوره الجايه', 'جهزي ال{D} لو سمحتي', 'خلو {D} جاهز', 'حضرو ال{D}'],
  },
  drug_order: {
    en: ['give {D}', 'push {D}', 'give {D} now', 'lets give {D}', 'next dose {D}', 'push {D} please', 'hang {D}', 'go ahead and give {D}', 'give one milligram of {D}', 'we need {D} now', 'order {D}', 'give another {D}', 'give the {D}', 'give {D} please', 'push the {D} now', 'lets push {D}', 'time to give {D}', 'give a dose of {D}', 'push one of {D}', 'please give {D} now'],
    ar: ['اعطوه {D}', 'عطوه {D}', 'اعطيه {D}', 'اعطوه {D} الحين', 'عطيه {D}', 'نعطيه {D}', 'اعطوه جرعه {D}', 'عطوه {D} بسرعه', 'ابي {D} الحين', 'اعطوه {D} مره ثانيه', 'اعطوه ال{D}', 'عطوه {D} لو سمحتو', 'اعطوه {D} يلا', 'ادفعو ال{D}', 'وقت ال{D} اعطوه', 'اعطوه جرعه ال{D}', 'عطوه ال{D} الحين', 'ابيكم تعطونه {D}'],
  },
  drug_admin: {
    en: ['{D} given', '{D} is given', '{D} has been given', '{D} pushed', 'gave {D}', '{D} administered', '{D} in', 'pushed the {D}', '{D} was given', '{D} flushed', 'just gave the {D}', 'second {D} given', '{D} is in', 'we gave {D}', '{D} given and flushed', 'the {D} went in', 'i gave the {D}', '{D} just given', '{D} done', 'pushed {D}'],
    ar: ['{D} انعطى', 'انعطى {D}', 'اعطيناه {D}', 'عطيناه {D}', 'تم اعطاء {D}', '{D} انحط', 'حطيناه {D}', 'اعطيته {D}', 'عطيته {D}', 'ال{D} انعطى', 'ال{D} دخل', 'عطيناه ال{D}', '{D} انعطى وانغسل', 'اعطيت ال{D}', '{D} خلص انعطى', 'حطينا ال{D}', 'تم اعطاء ال{D}', 'اعطيناه ال{D} الحين'],
  },
  question: {
    en: ['did we give {D}', 'where is the {D}', 'is the iv in', 'was {D} given', 'how long since the last {D}', 'who has the {D}', 'do we have {D}', 'is he in vf', 'should we shock', 'whats the rhythm', 'is there a pulse', 'did someone call the doctor', 'did anyone give {D}', 'how much {D} did we give', 'when was the last {D}', 'are we giving {D}', 'is it time for {D}', 'has the {D} been given', 'can we shock', 'what time is it'],
    ar: ['هل اعطيناه {D}', 'وين ال{D}', 'هل الوريد شغال', 'متى اخر {D}', 'مين معه ال{D}', 'وش الايقاع', 'هل نصعق', 'كم صار له', 'احد اعطاه {D}', 'كم {D} اعطيناه', 'متى اعطيناه {D}', 'هل نعطيه {D}', 'جا وقت ال{D}', 'هل انعطى ال{D}', 'نقدر نصعق', 'كم الساعه'],
  },
  negation: {
    en: ['dont give {D}', 'do not give {D}', 'hold the {D}', 'no {D}', 'dont give {D} yet', 'dont shock', 'no shock', 'dont prepare {D}', 'do not push {D}', 'no more {D}', 'dont shock yet', 'do not give any {D}', 'dont push {D}', 'stop the {D}', 'no {D} for now', 'hold off on {D}', 'we are not giving {D}', 'dont give any more {D}', 'no shock now', 'dont draw up {D}'],
    ar: ['لا تعطون {D}', 'لا تعطوه {D}', 'لا تجهزون {D}', 'لا تصعقون', 'بلاش {D}', 'لا تعطون {D} للحين', 'لا تعطيه {D}', 'لا تصدمون', 'لا تحضرون {D}', 'ما نبي {D}', 'لا تعطونه {D}', 'وقفو ال{D}', 'لا {D} الحين', 'ما راح نعطيه {D}', 'لا تعطونه {D} زياده', 'لا تصعقونه', 'لا تحضرون ال{D}', 'لا تدفعون ال{D}'],
  },
  code_start: {
    en: ['code blue', 'cardiac arrest', 'call a code', 'code blue bed four', 'we have an arrest', 'patient is in arrest', 'code blue in bay two', 'he arrested', 'arrest arrest', 'call code blue', 'code blue room twelve', 'we have a cardiac arrest', 'patient not breathing no pulse', 'start the code', 'this is a code', 'call the code team', 'unresponsive no pulse', 'code blue now'],
    ar: ['كود بلو', 'توقف قلب', 'عندنا توقف قلب', 'كود بلو سرير اربعه', 'المريض وقف قلبه', 'كود بلو بسرعه', 'توقف قلب بالسرير الثاني', 'نادو كود بلو', 'كود بلو غرفه اثنعش', 'عندنا كود', 'المريض ما يتنفس وما فيه نبض', 'ابدو الكود', 'نادو فريق الكود', 'ما يستجيب وما فيه نبض', 'كود بلو الحين', 'صار عنده توقف قلب'],
  },
  cpr: {
    en: ['start compressions', 'starting compressions', 'resume compressions', 'continue cpr', 'back on the chest', 'start cpr', 'compressions started', 'resuming cpr now', 'continue compressions', 'get back on the chest', 'compressions resumed', 'start chest compressions', 'back to compressions', 'push hard and fast', 'keep compressing', 'switch compressors and continue', 'chest compressions now', 'resume cpr', 'continue chest compressions', 'on the chest again'],
    ar: ['بدانا الضغطات', 'كملو الضغطات', 'ابدا الضغطات', 'ارجعو للضغطات', 'كمل الضغطات', 'بدينا الضغط على الصدر', 'رجعنا للضغطات', 'ابدو الضغطات الحين', 'رجعو للضغط', 'اضغطو بقوه وبسرعه', 'استمرو بالضغط', 'بدلو اللي يضغط وكملو', 'ضغطات على الصدر', 'رجعو للانعاش', 'كملو الضغط على الصدر', 'ارجعو على الصدر'],
  },
  rhythm_check: {
    en: ['rhythm check', 'pulse check', 'check the rhythm', 'check for a pulse', 'lets check the rhythm', 'time for a rhythm check', 'rhythm and pulse check', 'checking the rhythm now', 'pause for a pulse check', 'quick rhythm check', 'hold compressions for rhythm check', 'stop for a pulse check', 'lets check rhythm', 'pause compressions check pulse', 'rhythm check now', 'check the monitor rhythm', 'two minutes rhythm check', 'everyone off check rhythm'],
    ar: ['فحص النبض', 'فحص الايقاع', 'وقفو الضغطات', 'نشيك النبض', 'خلونا نشوف الايقاع', 'وقت فحص الايقاع', 'نفحص النبض الحين', 'شيكو الايقاع', 'وقفو الضغط نشوف الايقاع', 'وقفو نفحص النبض', 'نشوف الايقاع', 'وقفو الضغطات وافحصو النبض', 'فحص ايقاع الحين', 'شوفو الايقاع على الشاشه', 'دقيقتين فحص الايقاع', 'ابعدو نشيك الايقاع'],
  },
  rhythm: {
    en: ['rhythm is vf', 'its v fib', 'pulseless vt', 'asystole', 'pea', 'rhythm is asystole', 'looks like vf', 'we have vt no pulse', 'the rhythm is pea', 'ventricular fibrillation', 'still in vf', 'rhythm is pulseless vt', 'rhythm is vt', 'it looks like asystole', 'monitor shows vf', 'rhythm pea', 'vf on the monitor', 'flat line asystole', 'rhythm is v fib', 'pulseless electrical activity'],
    ar: ['الايقاع رجفان بطيني', 'رجفان بطيني', 'اسيستول', 'تسرع بطيني بدون نبض', 'نشاط كهربائي بدون نبض', 'الايقاع اسيستول', 'باين رجفان بطيني', 'للحين رجفان بطيني', 'الايقاع تسرع بطيني', 'الشاشه رجفان بطيني', 'خط مستقيم اسيستول', 'الايقاع نشاط كهربائي بدون نبض', 'رجفان بطيني على الشاشه', 'باين اسيستول', 'الايقاع رجفان', 'صار اسيستول'],
  },
  defib_prep: {
    en: ['prepare for defibrillation', 'pads on', 'prep the defib', 'get the defibrillator ready', 'attach the pads', 'set up the defib', 'prepare to shock', 'put the pads on', 'defib pads on the chest', 'get the pads ready', 'get ready to defibrillate', 'pads are on', 'bring the defibrillator', 'connect the pads', 'defibrillator ready', 'place the pads', 'prepare the defibrillator', 'pads on now'],
    ar: ['جهزو الصدمه', 'ركبو اللصقات', 'جهزو جهاز الصدمات', 'حطو اللصقات', 'جهزو الديفيب', 'ركبو لصقات الصدمه', 'جهز جهاز الصدمه', 'حطو اللصقات على الصدر', 'جيبو جهاز الصدمات', 'اللصقات انحطت', 'وصلو اللصقات', 'جهاز الصدمات جاهز', 'حطو لصقات الجهاز', 'جهزو الجهاز للصدمه', 'ركبو اللصقات الحين', 'جهزو للصدمه'],
  },
  charging: {
    en: ['charging', 'charging the defibrillator', 'charging now', 'charging to two hundred joules', 'defib charging', 'charging up', 'its charging', 'charging the defib now', 'defibrillator charging', 'charging to one fifty', 'charge the defib', 'charging everyone stay on the chest', 'start charging', 'charging two hundred'],
    ar: ['نشحن', 'جاري الشحن', 'شحن الجهاز', 'نشحن الجهاز', 'الجهاز يشحن', 'نشحن الحين', 'الجهاز قاعد يشحن', 'اشحن الجهاز', 'ابدا الشحن', 'نشحن على ميتين', 'شحن الحين', 'اشحنو الجهاز'],
  },
  shock: {
    en: ['shock delivered', 'shocking now', 'everyone clear shocking', 'shock given', 'delivered a shock', 'clear shocking', 'shock delivered resume', 'shocked once', 'stand clear shocking now', 'one shock delivered', 'shock delivered continue cpr', 'delivering shock', 'all clear shock', 'shock is delivered', 'i shocked', 'shock now everyone clear', 'shock done', 'second shock delivered'],
    ar: ['تمت الصدمه', 'صدمنا', 'ابتعدو صدمه', 'تم الصعق', 'صعقنا', 'الصدمه تمت', 'ابعدو بنصدم', 'صدمه وحده تمت', 'انعطت الصدمه', 'صدمه الحين ابعدو', 'صعقناه', 'الصدمه الثانيه تمت', 'صدمته', 'خلصت الصدمه', 'تم اعطاء الصدمه', 'صدمه وكملو الضغط'],
  },
  access: {
    en: ['iv access established', 'iv is in', 'line is in', 'io in', 'we have access', 'iv established', 'got iv access', 'io access established', 'cannula is in', 'we have a line', 'iv in place', 'access is established', 'we got a line', 'io placed', 'the iv is working', 'line established', 'iv secured', 'io needle in'],
    ar: ['تم تامين الوريد', 'ركبنا كانيولا', 'فيه خط وريدي', 'الخط الوريدي شغال', 'دخلنا الوريد', 'تم تركيب الكانيولا', 'عندنا خط وريدي', 'ركبنا خط بالعظم', 'الوريد جاهز', 'حطينا كانيولا', 'عندنا مدخل وريدي', 'ركبنا ابره العظم', 'الكانيولا شغاله', 'تم تركيب الخط', 'دخلنا خط وريدي', 'الخط جاهز'],
  },
  airway: {
    en: ['patient intubated', 'tube in', 'airway secured', 'tube is in', 'intubation done', 'et tube placed', 'we intubated', 'airway is secured', 'tube confirmed', 'patient is intubated', 'he is intubated', 'tube placed and confirmed', 'airway in', 'intubated successfully', 'tube is secured', 'we have an airway', 'laryngeal mask in', 'et tube in'],
    ar: ['نببنا المريض', 'الانبوب داخل', 'تم التنبيب', 'تامن مجرى الهواء', 'دخلنا الانبوب', 'تم تامين مجرى الهواء', 'نببناه', 'الانبوب بمكانه', 'تم تنبيب المريض', 'الانبوب تثبت', 'مجرى الهواء جاهز', 'نببناه بنجاح', 'ثبتنا الانبوب', 'دخلنا قناع الحنجره', 'الانبوب داخل ومثبت', 'تامن التنفس'],
  },
  rosc: {
    en: ['rosc', 'pulse is back', 'we have rosc', 'return of spontaneous circulation', 'got a pulse', 'pulse back', 'we have a pulse', 'he has a pulse now', 'pulse returned', 'we have return of circulation', 'strong pulse now', 'rosc achieved', 'the pulse is back', 'he has rosc'],
    ar: ['رجع النبض', 'فيه نبض الحين', 'النبض رجع', 'رجع له النبض', 'عندنا نبض', 'الحمدلله رجع النبض', 'النبض رجع قوي', 'صار فيه نبض', 'رجعت الدوره الدمويه', 'رجع النبض الحين', 'فيه نبض قوي', 'رجع له نبض'],
  },
  end_code: {
    en: ['stop the code', 'time of death', 'were stopping resuscitation', 'terminate the code', 'end the code', 'lets stop the resuscitation', 'calling the code', 'resuscitation stopped', 'we are calling it', 'end resuscitation', 'stopping the code now', 'code ended', 'terminate resuscitation', 'no further resuscitation'],
    ar: ['نوقف الانعاش', 'وقت الوفاه', 'خلاص نوقف الانعاش', 'وقفنا الانعاش', 'ننهي الانعاش', 'انتهى الانعاش', 'ننهي الكود', 'خلاص انتهينا', 'وقفو الانعاش', 'الكود انتهى', 'نوقف الكود', 'انتهى الكود'],
  },
  chatter: {
    en: ['pass me the gloves', 'can someone move the stretcher', 'watch the line', 'turn on the light', 'pass me some gauze', 'open the door', 'thank you everyone', 'good job team', 'i need more hands', 'move the table back', 'who is recording', 'grab the step stool', 'can you hand me that', 'someone get the blanket', 'close the curtain', 'where is the suction', 'lower the bed', 'is the family outside', 'bring a chair', 'dim the lights'],
    ar: ['عطني القفازات', 'حرك السرير', 'افتح الباب', 'شغل الضوء', 'يعطيكم العافيه', 'وين الشفاط', 'عطني شاش', 'ابعد الطاوله', 'نحتاج ناس زياده', 'مين يسجل', 'عطني هذا', 'احد يجيب البطانيه', 'سكر الستاره', 'نزل السرير', 'اهله برا', 'جيب كرسي', 'طفو الضوء', 'مين عنده القلم'],
  },
};
const FILL = { en: ['', '', '', 'now', 'please', 'okay', 'team', 'right now', 'quickly', 'go'], ar: ['', '', '', 'الحين', 'بسرعه', 'يا شباب', 'تمام', 'لو سمحت', 'يلا', 'خلاص'] };
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const train = [], test = [];
Object.keys(T).forEach((label) => ['en', 'ar'].forEach((lang) => {
  const tpls = T[label][lang], drugs = lang === 'en' ? EN_D : AR_D, fills = FILL[lang];
  tpls.forEach((tpl, ti) => {
    const held = ti % 4 === 3; const out = held ? test : train;
    const n = tpl.includes('{D}') ? (held ? 3 : 5) : (held ? 2 : 4);
    const seen = new Set();
    for (let k = 0; k < n * 3 && seen.size < n; k++) {
      const fi = Math.floor(rnd() * fills.length);   // fillers are not intent wording: shared by both splits
      let s = tpl.replace('{D}', pick(drugs)); const f = fills[fi];
      if (f) s = rnd() < 0.5 ? s + ' ' + f : f + ' ' + s;
      if (!seen.has(s)) { seen.add(s); out.push([s, label, lang, ti]); }
    }
  });
}));
const body = `/* GENERATED by tools/nlu-dataset.js – synthetic sentences only. Do not edit by hand. */
(function (root) {
  const D = ${JSON.stringify({ train, test })};
  (root.MUSAIF = root.MUSAIF || {}).nluDataset = D;
  if (typeof module === 'object' && module.exports) module.exports = D;
})(typeof globalThis !== 'undefined' ? globalThis : this);
`;
fs.writeFileSync(path.join(__dirname, '..', 'data', 'nlu-dataset.js'), body);
const by = (arr) => arr.reduce((m, [, l]) => ((m[l] = (m[l] || 0) + 1), m), {});
console.log('train', train.length, 'test', test.length, 'classes', Object.keys(T).length);
console.log(JSON.stringify(by(test)));
