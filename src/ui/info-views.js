/* Musa’if / ui/info-views.js – live test summary and the About page (feature matrix, safety, ruleset, future concepts, team). */
(function () {
  'use strict';
  const MU = window.MUSAIF;
  const $ = (id) => document.getElementById(id);
  const U = () => MU.ui, A = () => MU.app;
  const t = (k) => U().t(k), L = (m) => U().L(m), esc = (s) => U().esc(s);

  const TEAM = ['Batoul Mohammed', 'Hala Aladas', 'Joud Terkawi', 'Baraah Nader'];

  function runAll() {
    const E = MU.evaluate, C = MU.casesRecognition;
    const core = E.evaluate(MU.nlu.parse, C.core), safety = E.evaluate(MU.nlu.parse, C.safety);
    const suites = [
      { name: { en: 'Recognition – core phrases', ar: 'التعرف – العبارات الأساسية' }, rows: core.rows.map((r) => ({ name: r.t, ok: r.ok })) },
      { name: { en: 'Recognition – safety cases', ar: 'التعرف – حالات السلامة' }, rows: safety.rows.map((r) => ({ name: r.id + ' “' + r.t + '” – ' + r.why, ok: r.ok })) },
      { name: { en: 'Clock (live vs simulation)', ar: 'الساعة (مباشر/محاكاة)' }, rows: MU.testClock.run() },
      { name: { en: 'RESUS engine & event store', ar: 'محرك الإنعاش ومخزن الأحداث' }, rows: MU.testEngine.run() },
      { name: { en: 'Guidance: patient context, protocol & checkpoints', ar: 'الإرشاد: سياق المريض والبروتوكول ونقاط المتابعة' }, rows: MU.testGuidance.run() },
      { name: { en: 'Code Sheet', ar: 'سجل الإنعاش' }, rows: MU.testReport.run() },
      { name: { en: 'OR count workflow', ar: 'عدّ العمليات' }, rows: MU.testOR.run() },
      { name: { en: 'Content safety (no clinical values)', ar: 'سلامة المحتوى (بدون قيم سريرية)' }, rows: MU.testSafetyContent.run() },
      { name: { en: 'AI model – classifier and safety layer', ar: 'نموذج الذكاء الاصطناعي – المصنّف وطبقة السلامة' }, rows: MU.testModel.run() },
      { name: { en: 'Camera sponge count (experimental)', ar: 'عدّ الشاش بالكاميرا (تجريبي)' }, rows: MU.testTraycount.run() },
      { name: { en: 'Monitor, exception mode, plan & reports', ar: 'المونيتر ووضع الاستثناء والخطة والتقارير' }, rows: MU.testVision.run() },
      { name: { en: 'Unified operation session', ar: 'جلسة العملية الموحّدة' }, rows: MU.testSession.run() },
    ];
    return suites;
  }
  /** Held-out accuracy and confusion matrix of the trained model, recomputed live in this browser. */
  function modelHTML(ar) {
    const e = MU.testModel.evaluateHeldOut(), W = MU.nluModel, lab = (k) => (MU.model.LABEL[k] || [k, k])[ar ? 1 : 0];
    const mx = Math.max.apply(null, e.confusion.map((r) => Math.max.apply(null, r)));
    return '<section class="panel" style="margin-top:14px"><header><h2>' + esc(t('ai_cm')) + '</h2></header><div class="body">'
      + '<div class="tests" style="margin-bottom:12px"><div class="panel tcard"><div class="small muted">' + esc(t('ai_acc')) + '</div><div class="n num">' + (e.accuracy * 100).toFixed(1) + '%</div><div class="small">' + e.correct + ' / ' + e.n + ' · ' + esc(t('ai_acc_sub')) + '</div></div>'
      + '<div class="panel tcard"><div class="small muted">' + esc(ar ? 'بيانات التدريب' : 'Training phrases') + '</div><div class="n num">' + e.trainSize + '</div><div class="small">' + esc(ar ? 'اصطناعية · إنجليزي وعربي' : 'synthetic · English and Arabic') + '</div></div>'
      + '<div class="panel tcard"><div class="small muted">' + esc(ar ? 'النموذج' : 'Model') + '</div><div class="n num" style="font-size:18px">Naive Bayes</div><div class="small">' + W.classes.length + (ar ? ' نية · ' : ' intents · ') + W.vocabSize + (ar ? ' خاصية' : ' features') + '</div></div></div>'
      + '<p class="small muted" style="max-width:90ch">' + esc(t('ai_cm_note')) + '</p><div class="tblwrap"><table class="cm"><thead><tr><th></th>' + e.classes.map((c, i) => '<th title="' + esc(lab(c)) + '">' + (i + 1) + '</th>').join('') + '</tr></thead><tbody>'
      + e.confusion.map((row, i) => '<tr><th dir="auto">' + (i + 1) + '. ' + esc(lab(e.classes[i])) + '</th>' + row.map((v, j) => '<td class="num' + (i === j ? ' diag' : (v ? ' off' : '')) + '" style="--a:' + (v / mx).toFixed(2) + '">' + (v || '') + '</td>').join('') + '</tr>').join('')
      + '</tbody></table></div></div></section>';
  }
  function renderTests() {
    const s = runAll(), ar = A().lang === 'ar';
    const total = s.reduce((a, x) => a + x.rows.length, 0), ok = s.reduce((a, x) => a + x.rows.filter((r) => r.ok).length, 0);
    $('testsBody').innerHTML = '<div class="row" style="justify-content:space-between;margin-bottom:12px"><div><h1 style="font-size:22px">' + esc(t('tests_title')) + '</h1><p class="small muted" style="max-width:80ch">' + esc(t('tests_sub')) + '</p></div><button class="btn" id="tRerun">' + esc(t('rerun')) + '</button></div>'
      + '<div class="tests" style="margin-bottom:16px"><div class="panel tcard' + (ok === total ? '' : ' fail') + '"><div class="small muted">' + esc(ar ? 'المجموع' : 'All suites') + '</div><div class="n num">' + ok + ' / ' + total + '</div><div class="small">' + esc(t('passed')) + '</div></div>'
      + s.map((x) => { const p = x.rows.filter((r) => r.ok).length; return '<div class="panel tcard' + (p === x.rows.length ? '' : ' fail') + '"><div class="small muted">' + esc(L(x.name)) + '</div><div class="n num">' + p + ' / ' + x.rows.length + '</div></div>'; }).join('') + '</div>'
      + s.map((x) => '<details class="panel" style="margin-bottom:10px"' + (x.rows.some((r) => !r.ok) || /safety|RESUS/.test(x.name.en) ? ' open' : '') + '><summary style="padding:12px 16px;font-weight:650;cursor:pointer">' + esc(L(x.name)) + '</summary><div class="body">'
        + x.rows.map((r) => '<div class="case" style="grid-template-columns:26px minmax(0,1fr)"><span class="' + (r.ok ? 'ok' : 'no') + '">' + (r.ok ? '✓' : '✗') + '</span><span dir="auto">' + esc(r.name) + (r.err ? ' <span style="color:var(--alert)">– ' + esc(r.err) + '</span>' : '') + '</span></div>').join('') + '</div></details>').join('');
    $('testsBody').insertAdjacentHTML('beforeend', modelHTML(ar));
    $('tRerun').onclick = renderTests;
  }

  function renderAbout() {
    const ar = A().lang === 'ar', rs = MU.ruleset.RULESET;
    const M = (en, a) => (ar ? a : en);
    const rows = [
      [M('Browser microphone + live input-level meter', 'ميكروفون المتصفح + مؤشر مستوى صوت حقيقي'), 'live', M('getUserMedia + Web Audio. Visible permission states.', 'getUserMedia وWeb Audio. حالات إذن ظاهرة.')],
      [M('Speech-to-text (English / Arabic)', 'تحويل الكلام لنص (إنجليزي / عربي)'), 'live', M('Browser Web Speech API (Chrome/Edge; audio sent to the browser vendor’s speech service). UNAVAILABLE elsewhere.', 'Web Speech API في المتصفح (Chrome/Edge؛ يُرسَل الصوت لخدمة الشركة). غير متاح في غيرها.')],
      [M('AI intent model (trained classifier)', 'نموذج ذكاء اصطناعي لفهم النية (مصنّف مدرَّب)'), 'live', M('Naive Bayes trained on synthetic EN/AR phrases. Confidence, deciding words and the Unclear flag. Held-out accuracy 74.1%, synthetic data only.', 'Naive Bayes مدرَّب على عبارات اصطناعية بالعربي والإنجليزي. نسبة الثقة والكلمات الحاسمة وعلامة «غير واضح». الدقة على عبارات لم يرها 74.1%، بيانات اصطناعية فقط.')],
      [M('Safety rules on top of the model', 'قواعد سلامة فوق النموذج'), 'live', M('Fixed rules. Mention ≠ administration, negation, questions, per-drug doses, no assumed units. The model cannot override them.', 'قواعد ثابتة. الذِكر ≠ الإعطاء، النفي، الأسئلة، جرعة لكل دواء، بدون افتراض وحدات. النموذج لا يستطيع تجاوزها.')],
      [M('Camera preview', 'معاينة الكاميرا'), 'live', M('getUserMedia video with permission states.', 'فيديو getUserMedia مع حالات الإذن.')],
      [M('Camera zone activity indicator', 'مؤشر النشاط في منطقة الكاميرا'), 'live', M('Pixel change in a fixed zone. Not CPR detection and not any clinical observation.', 'تغيّر البكسلات في منطقة ثابتة. ليس كشفاً للضغطات ولا أي ملاحظة سريرية.')],
      [M('Human confirmation, correction, rejection, audit', 'التأكيد والتصحيح والرفض والتدقيق'), 'live', M('Append-only event store; every change keeps history.', 'مخزن أحداث لا يُمسح؛ كل تغيير يحفظ السجل.')],
      [M('Reminders', 'التذكيرات'), 'sim', M('Placeholder ruleset ' + rs.id + ' v' + rs.version + ', not clinically reviewed. No doses or treatment instructions.', 'قواعد مؤقتة ' + rs.id + ' v' + rs.version + ' غير مراجَعة سريرياً. بدون جرعات أو تعليمات علاج.')],
      [M('Draft Code Sheet + print/PDF/JSON/text export', 'مسودة سجل الإنعاش + طباعة/PDF/JSON/نص'), 'live', M('Generated from the event store after human approval; watermarked.', 'من مخزن الأحداث بعد الاعتماد البشري؛ بعلامة مائية.')],
      [M('Resuscitation scenario SIM-RESUS-01', 'سيناريو SIM-RESUS-01'), 'sim', M('Scripted synthetic phrases on a labelled simulation clock. Confirmations are done by the operator.', 'عبارات مصطنعة مكتوبة على ساعة محاكاة موسومة. التأكيد يقوم به المشغّل.')],
      [M('OR count reconciliation, HOLD, escalation', 'مطابقة العدّ، الإيقاف، التصعيد'), 'live', M('Manual/typed entry. Does not prove absence of retained items.', 'إدخال يدوي/مكتوب. لا يثبت عدم بقاء عناصر.')],
      [M('OR tray scanning', 'مسح صينية العمليات'), 'sim', M('No scanner. Buttons inject labelled simulated scans.', 'لا يوجد ماسح. الأزرار تضيف مسحاً محاكى موسوماً.')],
      [M('Preparation vs order vs stated action', 'التحضير والأمر والفعل المنطوق'), 'live', M('“Prepare / draw up / get … ready” is recorded as preparation and waits for confirmation. It never counts as an order or an administration. Defibrillator preparation is not a shock.', '«جهزو / حضّروا» يُسجَّل تحضيراً وينتظر التأكيد، ولا يُحسب أمراً ولا إعطاءً. تجهيز جهاز الصدمات ليس صدمة.')],
      [M('Patient context (hospital record)', 'سياق المريض (سجل المستشفى)'), 'sim', M('One synthetic profile (SIM-PT-0417) stands in for a future hospital-system connection. No hospital system is connected. Weight is left undocumented on purpose to show safe handling of missing data. The profile can be switched off.', 'ملف مصطنع واحد (SIM-PT-0417) يمثّل ربطاً مستقبلياً بنظام المستشفى. لا يوجد أي ربط حالي. الوزن متروك غير موثق عمداً لعرض التعامل الآمن مع النقص. يمكن إيقاف الملف.')],
      [M('Protocol template + next checkpoint', 'قالب البروتوكول + نقطة المتابعة التالية'), 'sim', M('Selected from the profile (adult, in-hospital arrest). Structure only: documentation and timing checkpoints from the placeholder ruleset, no treatment steps, no drug choices, no doses. With missing context, no template is selected and the screen says why. An institution would replace it with its approved protocol.', 'يُختار من الملف (بالغ، توقف قلب داخل المستشفى). هيكل فقط: نقاط توثيق وتوقيت من القواعد المؤقتة، بدون خطوات علاج أو اختيار أدوية أو جرعات. عند نقص السياق لا يُختار قالب وتظهر السبب. المؤسسة تستبدله ببروتوكولها المعتمد.')],
      [M('Allergy cross-check', 'مطابقة الحساسية'), 'live', M('Rule R-ALLERGY: compares medications heard in the room with the profile’s allergy list and asks the team to verify. A record match only, never a recommendation. The profile it reads is simulated.', 'القاعدة R-ALLERGY: تقارن الأدوية المسموعة بقائمة الحساسية في الملف وتطلب تحقّق الفريق. مطابقة سجل فقط وليست توصية. الملف الذي تقرأه محاكى.')],
      [M('Monitor / defibrillator / EHR integration', 'الربط مع الأجهزة والسجل الصحي'), 'none', M('Not implemented.', 'غير منفّذ.')],
      [M('OR instrument tracking by camera (in/out of the field)', 'تتبع أدوات العمليات بالكاميرا'), 'none', M('Future work. The camera cannot identify instruments today; OR counts are entered by the team.', 'عمل مستقبلي. الكاميرا لا تتعرف على الأدوات حالياً؛ العدّ يُدخله الفريق.')],
      [M('Clinical computer vision (CPR quality, people, medication)', 'رؤية حاسوبية سريرية'), 'none', M('Not implemented.', 'غير منفّذ.')],
      [M('Ceiling-mounted room unit (shown in the launch film)', 'جهاز سقفي في الغرفة (يظهر في الفيلم التعريفي)'), 'none', M('Concept visualisation only. Not built; this prototype runs in a browser on a laptop.', 'تصوّر مفاهيمي فقط. غير مبني؛ هذا النموذج يعمل في المتصفح على لابتوب.')],
      [M('Clinical reference source (UpToDate)', 'مصدر المرجع السريري (UpToDate)'), 'none', M('Future integration. Checkpoints and reminders are designed to take their timings and wording from a reference source: the hospital’s approved protocol plus UpToDate under the hospital’s licence. Today they use a structure-only template with placeholder timings, shown on screen as the reference source. Not connected; the clinician always decides.', 'تكامل مستقبلي. نقاط التحقق والتذكيرات مصمَّمة لتأخذ توقيتاتها وصياغتها من مصدر مرجعي: بروتوكول المستشفى المعتمد مع UpToDate باشتراك المستشفى. اليوم تستخدم قالباً هيكلياً بتوقيتات تجريبية، ويظهر ذلك على الشاشة كمصدر المرجع. غير مربوط، والقرار دائماً للطبيب.')],
      [M('Spoken reminders', 'التذكير بالصوت'), 'live', M('New reminders are read aloud with the browser’s speech synthesis (can be switched off). Voice input pauses while it speaks.', 'التذكيرات الجديدة تُقرأ بصوت المتصفح (يمكن إطفاؤها). يتوقف إدخال الصوت أثناء الكلام.')],
      [M('Camera sponge count (experimental)', 'عدّ الشاش بالكاميرا (تجريبي)'), 'live', M('Counts light items on a dark tray by image processing (threshold + connected regions) and shows the number beside the team’s count. Approximate; never changes the record or HOLD. Not instrument recognition.', 'يعدّ القطع الفاتحة على صينية غامقة بمعالجة الصور ويعرض الرقم بجانب عدّ الفريق. تقريبي، ولا يغيّر السجل أو التوقّف. ليس تعرّفاً على الأدوات.')],
      [M('Ward module / silent speech for ventilated patients', 'وحدة الأجنحة / الكلام الصامت'), 'none', M('Future concept only (see below).', 'فكرة مستقبلية فقط (انظر أدناه).')],
    ];
    const tag = { live: ['live', M('LIVE', 'مباشر')], sim: ['simulated', M('SIMULATED', 'محاكاة')], none: ['unavailable', M('UNAVAILABLE', 'غير متاح')] };
    $('aboutBody').innerHTML = '<div class="stack" style="max-width:1100px">'
      + '<div class="prose"><h1 style="font-size:24px">' + esc(t('brand')) + ' – ' + esc(t('descriptor')) + '</h1><p style="font-size:16.5px">' + esc(M('We built Musa’if around one idea: during a resuscitation, the team should be with the patient, not with a pen. It listens for the moments that matter, turns them into proposed entries, and builds a time-stamped record and a draft Code Sheet, but only a person can make an entry count.', 'بنينا مُسعِف حول فكرة واحدة: أثناء الإنعاش، مكان الفريق عند المريض، لا عند الورقة والقلم. يستمع للحظات المهمة، ويحوّلها إلى إدخالات مقترحة، ويبني سجلاً زمنياً ومسودة سجل إنعاش، لكن لا شيء يُحتسب إلا بتأكيد إنسان.')) + '</p><p>' + esc(t('how_body')) + '</p><p class="muted">' + esc(t('tagline')) + '</p></div>'
      + '<div id="underBox">' + underHTML() + '</div>'
      + '<section class="panel"><header><h2>' + esc(t('about_title')) + '</h2></header><div class="body tblwrap"><table class="matrix"><thead><tr><th>' + esc(M('Capability', 'القدرة')) + '</th><th>' + esc(M('State', 'الحالة')) + '</th><th>' + esc(M('How', 'كيف')) + '</th></tr></thead><tbody>'
      + rows.map((r) => '<tr><td><b>' + esc(r[0]) + '</b></td><td><span class="pill onlight ' + tag[r[1]][0] + '">' + esc(tag[r[1]][1]) + '</span></td><td class="small">' + esc(r[2]) + '</td></tr>').join('') + '</tbody></table></div></section>'
      + '<section class="panel"><header><h2>' + esc(M('How we keep it safe', 'كيف نحافظ على السلامة والخصوصية')) + '</h2></header><div class="body prose"><ul>'
      + [M('Hackathon prototype. Not a clinically validated or regulated medical device.', 'نموذج أولي لهاكاثون. ليس جهازاً طبياً معتمداً أو مُتحقَّقاً سريرياً.'),
        M('Synthetic data only. No real patients, conversations or identifiable health information.', 'بيانات مصطنعة فقط. لا مرضى حقيقيين ولا محادثات ولا معلومات صحية معرّفة.'),
        M('It never diagnoses, selects treatment, orders or administers medication, or controls a defibrillator.', 'لا يشخّص ولا يختار علاجاً ولا يطلب أو يعطي أدوية ولا يتحكم بجهاز الصدمات.'),
        M('A medication mention is never an administration. Administrations need explicit wording or a form entry, then a human confirmation.', 'ذِكر الدواء ليس إعطاءً أبداً. الإعطاء يحتاج صياغة صريحة أو إدخال نموذج ثم تأكيداً بشرياً.'),
        M('Unconfirmed items are shown separately and never as confirmed in the Code Sheet.', 'العناصر غير المؤكدة تظهر منفصلة ولا تظهر كمؤكدة في سجل الإنعاش.'),
        M('Musa’if itself uploads nothing: camera frames and the level meter stay in the browser. Speech-to-text is the browser’s engine; in Chrome (and typically Edge) speech audio is sent to the browser vendor’s cloud service, outside Musa’if’s control. A confirmation is shown before listening starts.', 'مُسعِف نفسه لا يرفع شيئاً: إطارات الكاميرا ومؤشر الصوت تبقى في المتصفح. تحويل الكلام لنص هو محرك المتصفح؛ في Chrome (وغالباً Edge) يُرسَل الصوت لخدمة سحابية تابعة لشركة المتصفح خارج تحكم مُسعِف. يظهر تأكيد قبل بدء الاستماع.'),
        M('The AI model is a small intent classifier trained on synthetic phrases, not a clinically validated medical device. Its accuracy has not been measured with real clinical speech, and it does not understand open conversation.', 'نموذج الذكاء الاصطناعي مصنّف نوايا صغير مدرَّب على عبارات اصطناعية، وليس جهازاً طبياً معتمداً سريرياً. لم تُقَس دقته على كلام سريري حقيقي، ولا يفهم المحادثة المفتوحة.'),
        M('The camera feature is a live preview plus basic pixel-change detection. It does not detect CPR, medication administration, people or patient condition.', 'ميزة الكاميرا معاينة مباشرة مع كشف بسيط لتغيّر البكسلات. لا تكشف الضغطات أو إعطاء الأدوية أو الأشخاص أو حالة المريض.'),
        M('No API keys or secrets are used or stored.', 'لا تُستخدم أو تُخزَّن أي مفاتيح أو أسرار.')].map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div></section>'
      + '<section class="panel"><header><h2>' + esc(M('The reminder rules', 'قواعد التذكير')) + ' – ' + esc(rs.id + ' v' + rs.version) + '</h2><span class="tiny muted">' + esc(L(rs.status)) + '</span></header><div class="body tblwrap"><table class="matrix"><thead><tr><th>ID</th><th>' + esc(M('Rule', 'القاعدة')) + '</th><th>' + esc(M('Threshold', 'الحد')) + '</th><th>' + esc(M('Basis', 'الأساس')) + '</th></tr></thead><tbody>'
      + Object.keys(rs.rules).map((id) => { const r = rs.rules[id]; return '<tr><td class="num">' + id + '</td><td><b>' + esc(L(r.label)) + '</b></td><td class="num">' + (r.thresholdSec != null ? MU.clock.mmss(r.thresholdSec) + (r.placeholder ? ' <span class="tiny muted">(' + esc(t('placeholder')) + ')</span>' : '') : '—') + '</td><td class="small">' + esc(L(r.basis)) + '</td></tr>'; }).join('')
      + '</tbody></table><p class="tiny muted" style="margin-top:8px">' + esc(M('These values are placeholders for the demo. No clinical source has been supplied and no clinician has reviewed them yet; before any real use, a qualified reviewer would need to replace them, with a source and a version.', 'هذه القيم مؤقتة لأغراض العرض. لم يُقدَّم لها مصدر سريري ولم يراجعها طبيب بعد؛ وقبل أي استخدام فعلي يجب أن يستبدلها مراجع سريري مؤهل مع ذكر المصدر والإصدار.')) + '</p></div></section>'
      + '<section class="panel"><header><h2>' + esc(M('Where we want to take it next (not built yet)', 'إلى أين نريد أن نأخذه لاحقاً (لم يُبنَ بعد)')) + '</h2></header><div class="body prose"><ul>'
      + '<li><b>' + esc(M('Ward module', 'وحدة الأجنحة')) + ':</b> ' + esc(M('continuous support for validated observational pain scales (for example BPS or PAINAD) for patients who cannot speak, with nurse acknowledgement and escalation. Requires validated vision models, ethics review and clinical study.', 'دعم مستمر لمقاييس الألم الملاحظة المعتمدة (مثل BPS أو PAINAD) للمرضى غير القادرين على الكلام، مع استلام وتصعيد للممرض. يحتاج نماذج رؤية متحقَّقة ومراجعة أخلاقية ودراسة سريرية.')) + '</li>'
      + '<li><b>' + esc(M('Silent voice', 'الصوت الصامت')) + ':</b> ' + esc(M('a small vocabulary of mouthed words (pain, suction, water, yes, no) for ventilated patients, always confirmed by the patient before alerting staff. Research direction only.', 'مفردات قليلة يقولها المريض بشفتيه (ألم، شفط، ماء، نعم، لا) لمرضى أجهزة التنفس، مع تأكيد المريض قبل تنبيه الطاقم. اتجاه بحثي فقط.')) + '</li>'
      + '<li><b>' + esc(M('Integrations', 'الربط')) + ':</b> ' + esc(M('standards-based export (for example HL7 FHIR) and device feeds, subject to vendor agreements and approvals.', 'تصدير بمعايير (مثل HL7 FHIR) وبيانات الأجهزة، حسب اتفاقيات الشركات والموافقات.')) + '</li></ul></div></section>'
      + '<section class="panel"><header><h2>' + esc(M('The team behind it', 'الفريق')) + '</h2></header><div class="body"><p>' + TEAM.map(esc).join(' · ') + '</p><p class="tiny muted" style="margin-top:6px">' + esc(M('We built this for a university AI-in-healthcare hackathon. There was no official brief, so we scoped it the way a healthcare hackathon entry is usually judged: a working core, honest limits, and safety first.', 'بنيناه لهاكاثون جامعي للذكاء الاصطناعي في الصحة. لم تكن هناك إرشادات رسمية، فحدّدنا نطاقه كما تُقيَّم مشاريع هاكاثونات الصحة عادةً: نواة تعمل فعلاً، وحدود واضحة بصراحة، والسلامة أولاً.')) + '</p></div></section>'
      + '</div>';
  }
  /* ---------------- Under the hood: the real module map ---------------- */
  const LAYERS = [
    { id: 'in', en: 'Inputs', ar: 'المدخلات', files: ['src/inputs/mic.js', 'src/inputs/camera.js', 'src/inputs/inputs-ui.js'] },
    { id: 'nlu', en: 'Understanding', ar: 'الفهم', files: ['src/recognition/nlu.js'] },
    { id: 'rec', en: 'The record', ar: 'السجل', files: ['src/events/store.js', 'src/events/clock.js'] },
    { id: 'rules', en: 'Rules', ar: 'القواعد', files: ['src/rules/ruleset.js', 'src/rules/protocol.js', 'src/rules/resus.js', 'src/rules/or.js'] },
    { id: 'out', en: 'Output', ar: 'المخرجات', files: ['src/report/codesheet.js', 'src/report/labels.js'] },
  ];
  const SIDE = [
    { en: 'Interface', ar: 'الواجهة', files: ['src/ui/app.js', 'src/ui/or-view.js', 'src/ui/lab.js', 'src/ui/palette.js', 'src/ui/info-views.js', 'src/ui/i18n.js', 'src/ui/styles.css', 'src/ui/theme.css'] },
    { en: 'Proof', ar: 'الإثبات', files: ['tests/cases-recognition.js', 'tests/evaluate.js', 'tests/test-engine.js', 'tests/test-guidance.js', 'tests/test-report.js', 'tests/test-or.js', 'tests/test-clock.js', 'tests/test-safety-content.js', 'data/scenario-resus-01.js', 'data/patient-sim.js'] },
  ];
  const ROLE = {
    'src/inputs/mic.js': ['Microphone, live level meter and speech-to-text adapter (browser engine).', 'الميكروفون ومؤشر الصوت ومحوّلات تحويل الكلام لنص (محرك المتصفح).'],
    'src/inputs/traycount.js': ['Experimental camera sponge count: Otsu threshold, clean-up and connected regions on a dark tray.', 'عدّ الشاش التجريبي بالكاميرا: عتبة Otsu وتنظيف ومناطق متصلة على صينية غامقة.'],
    'src/inputs/camera.js': ['Camera preview and the pixel-change zone indicator. No computer vision.', 'معاينة الكاميرا ومؤشر تغيّر البكسلات في المنطقة. لا رؤية حاسوبية.'],
    'src/inputs/inputs-ui.js': ['Input panels, permission states and the privacy confirmation before listening.', 'لوحات المدخلات وحالات الإذن وتأكيد الخصوصية قبل الاستماع.'],
    'src/recognition/nlu.js': ['Reads a transcript against a declared EN/AR phrase list: mention, order or administration; negation; questions; no assumed doses.', 'يقرأ النص مقابل قائمة عبارات محددة بالعربي والإنجليزي: ذكر أو طلب أو إعطاء، والنفي والأسئلة، بدون افتراض جرعات.'],
    'src/events/store.js': ['Append-only event store. Every confirmation, correction and rejection is kept with its history.', 'مخزن أحداث لا يُمسح منه شيء. كل تأكيد وتصحيح ورفض محفوظ مع سجله.'],
    'src/events/clock.js': ['Live versus simulation clock, with an explicit time zone.', 'ساعة مباشرة أو محاكاة، مع منطقة زمنية صريحة.'],
    'src/rules/ruleset.js': ['Placeholder reminder values, versioned and labelled as unverified.', 'قيم تذكير مؤقتة، بإصدار واضح ووسم «غير متحقَّق منها».'],
    'src/rules/protocol.js': ['Structure-only protocol template selection from patient context, and the checkpoint list behind “Next checkpoint”. No treatment steps or doses.', 'اختيار قالب بروتوكول هيكلي من سياق المريض، وقائمة نقاط المتابعة. بدون خطوات علاج أو جرعات.'],
    'data/patient-sim.js': ['The synthetic patient profile (SIM-PT-0417). Stands in for a future hospital-system connection.', 'ملف المريض المصطنع (SIM-PT-0417). يمثّل ربطاً مستقبلياً بنظام المستشفى.'],
    'src/rules/resus.js': ['Resuscitation session engine: intake, reminders, status. Never confirms anything itself.', 'محرك جلسة الإنعاش: الاستقبال والتذكيرات والحالة. لا يؤكد أي شيء بنفسه.'],
    'src/rules/or.js': ['Operating-room count workflow: HOLD, escalation, recount history.', 'سير عمل عدّ العمليات: التوقف والتصعيد وسجل إعادة العد.'],
    'src/report/codesheet.js': ['Builds the Code Sheet from the event store: confirmed record, open items, audit trail.', 'يبني سجل الإنعاش من مخزن الأحداث: السجل المؤكد والعناصر المفتوحة وسجل التدقيق.'],
    'src/report/labels.js': ['Bilingual labels for every event, status and source.', 'تسميات بلغتين لكل حدث وحالة ومصدر.'],
  };
  let underSel = 'src/recognition/nlu.js';
  function underHTML() {
    const B = MU.build || { files: {}, modules: 0, lines: 0, dependencies: 0 };
    const ar = A().lang === 'ar', N = (x) => Number(x).toLocaleString(ar ? 'ar-SA' : 'en-US');
    const total = runAll().reduce((a, s) => a + s.rows.length, 0);
    const mod = (f, big) => '<button class="mod' + (f === underSel ? ' on' : '') + (big ? ' big' : '') + '" data-mod="' + esc(f) + '"><b>' + esc(f.split('/').pop()) + '</b><span>' + N(B.files[f] || 0) + ' ' + esc(ar ? 'سطر' : 'lines') + '</span></button>';
    const role = ROLE[underSel];
    return '<section class="panel under"><header><h2>' + esc(t('under_title')) + '</h2><span class="tiny muted">' + esc(t('under_sub')) + '</span></header><div class="body">'
      + '<div class="ustats">' + [[B.modules, 'under_mods'], [B.lines, 'under_lines'], [B.dependencies, 'under_deps'], [total, 'under_tests']].map(([v, k]) => '<div><b class="num">' + N(v) + '</b><span>' + esc(t(k)) + '</span></div>').join('') + '</div>'
      + '<div class="flow">' + LAYERS.map((L) => '<div class="layer"><h4>' + esc(ar ? L.ar : L.en) + '</h4>' + L.files.map((f) => mod(f, true)).join('') + '</div>').join('<div class="arrow" aria-hidden="true"></div>') + '</div>'
      + '<div class="mod-detail">' + (role ? '<b>' + esc(underSel) + '</b><p>' + esc(ar ? role[1] : role[0]) + '</p>' : '') + '</div>'
      + '<div class="side">' + SIDE.map((S) => '<div><h4>' + esc(ar ? S.ar : S.en) + '</h4><div class="chips">' + S.files.map((f) => '<span>' + esc(f.split('/').pop()) + ' <em>' + N(B.files[f] || 0) + '</em></span>').join('') + '</div></div>').join('') + '</div>'
      + '</div></section>';
  }
  function bindUnder() {
    document.querySelectorAll('[data-mod]').forEach((b) => b.addEventListener('click', () => { underSel = b.dataset.mod; const box = document.getElementById('underBox'); if (box) { box.innerHTML = underHTML(); bindUnder(); } }));
  }

  MU.testsView = { render: renderTests, runAll };
  MU.aboutView = { render: () => {
    renderAbout(); bindUnder();
    const ar = MU.app.lang === 'ar', box = document.getElementById('aboutBody');
    const b = document.createElement('p'); b.innerHTML = '<button class="btn" id="goTests">' + (ar ? 'عرض الاختبارات الآلية' : 'View automated tests') + '</button>';
    box.firstChild.appendChild(b); document.getElementById('goTests').onclick = () => MU.showTab('tests');
  } };
})();
