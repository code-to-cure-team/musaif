# Musa’if intent classifier – model card

**Model:** multinomial Naive Bayes (pure JavaScript, `src/recognition/model.js`), 18 intents, 3326 features, Laplace smoothing α = 0.05, temperature 4.5 (α and temperature chosen on a template-grouped validation split of the training data; validation accuracy 77.5%).

**Data:** 2043 training and 340 test sentences in English and Gulf Arabic, all synthetic, written by the team from templates (`tools/nlu-dataset.js`). Every 4th template of each intent is held out for the test set, so test sentences use wording the model never saw. Drug names are masked as DRUG and numbers as NUM.

**Held-out test results:** accuracy **74.1%** (252/340), macro-F1 74.1%, English 69.4%, Arabic 79.6%.

**What these numbers are not:** they come from synthetic, template-based sentences. They are not a measure of accuracy with real clinicians, accents, overlapping speech or speech-to-text errors. That needs consented real recordings.

**Role in the product:** the model scores each phrase and explains which words drove its decision. Deterministic safety rules decide what may be proposed (negations and questions record nothing; a mention can never become an administration), and every proposal waits for a clinician. Confidence below 55.00000000000001% is shown as “Unclear”.

## Per-intent results (held-out test set)

| Intent | Support | Precision | Recall | F1 |
|---|---|---|---|---|
| Vascular access | 16 | 80% | 100% | 89% |
| Airway | 16 | 86% | 75% | 80% |
| Charging | 12 | 100% | 83% | 91% |
| Chatter | 18 | 40% | 11% | 17% |
| Code called | 16 | 71% | 75% | 73% |
| Compressions | 18 | 89% | 89% | 89% |
| Defibrillator preparation | 16 | 100% | 100% | 100% |
| Administration stated | 27 | 59% | 48% | 53% |
| Medication mention | 27 | 77% | 63% | 69% |
| Order | 27 | 62% | 89% | 73% |
| Preparation | 27 | 80% | 89% | 84% |
| End of code | 12 | 77% | 83% | 80% |
| Negation | 24 | 74% | 71% | 72% |
| Question | 22 | 53% | 41% | 46% |
| Rhythm stated | 18 | 73% | 89% | 80% |
| Rhythm check | 16 | 82% | 88% | 85% |
| ROSC | 12 | 63% | 100% | 77% |
| Shock | 16 | 75% | 75% | 75% |

## Confusion matrix (rows = true intent, columns = predicted)

| | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1. Vascular access | 16 | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · |
| 2. Airway | · | 12 | · | · | 2 | · | · | · | · | · | · | · | · | · | · | · | 2 | · |
| 3. Charging | · | · | 10 | · | · | 2 | · | · | · | · | · | · | · | · | · | · | · | · |
| 4. Chatter | · | · | · | 2 | 1 | · | · | 2 | 2 | 1 | · | 3 | · | 3 | 1 | 1 | · | 2 |
| 5. Code called | · | 1 | · | · | 12 | · | · | · | · | · | 2 | · | · | · | · | · | 1 | · |
| 6. Compressions | · | · | · | · | · | 16 | · | · | · | · | · | · | · | · | · | · | · | 2 |
| 7. Defibrillator preparation | · | · | · | · | · | · | 16 | · | · | · | · | · | · | · | · | · | · | · |
| 8. Administration stated | 3 | · | · | · | · | · | · | 13 | 3 | 8 | · | · | · | · | · | · | · | · |
| 9. Medication mention | · | · | · | 1 | · | · | · | 3 | 17 | 3 | · | · | · | · | 3 | · | · | · |
| 10. Order | · | · | · | · | · | · | · | · | · | 24 | · | · | · | 3 | · | · | · | · |
| 11. Preparation | · | · | · | · | · | · | · | · | · | · | 24 | · | 3 | · | · | · | · | · |
| 12. End of code | · | · | · | · | 2 | · | · | · | · | · | · | 10 | · | · | · | · | · | · |
| 13. Negation | · | · | · | · | · | · | · | 1 | · | · | 4 | · | 17 | · | · | 2 | · | · |
| 14. Question | · | · | · | 2 | · | · | · | 3 | · | 3 | · | · | 3 | 9 | 2 | · | · | · |
| 15. Rhythm stated | · | · | · | · | · | · | · | · | · | · | · | · | · | · | 16 | · | 2 | · |
| 16. Rhythm check | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | 14 | 2 | · |
| 17. ROSC | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | · | 12 | · |
| 18. Shock | 1 | 1 | · | · | · | · | · | · | · | · | · | · | · | 2 | · | · | · | 12 |

## Misclassified test sentences

- “amio vial on the table team”: expected Medication mention, predicted Chatter (40%)
- “okay one box of adrenaline left”: expected Medication mention, predicted Order (74%)
- “one box of calcium left”: expected Medication mention, predicted Order (68%)
- “one box of magnesium left”: expected Medication mention, predicted Order (68%)
- “خلاص الابينفرين جنب الشاشه”: expected Medication mention, predicted Rhythm stated (79%)
- “الاميو جنب الشاشه”: expected Medication mention, predicted Rhythm stated (61%)
- “الليدوكاين جنب الشاشه الحين”: expected Medication mention, predicted Rhythm stated (70%)
- “لو سمحت لقيت الليدوكاين”: expected Medication mention, predicted Administration stated (49%)
- “لقيت البيكربونات تمام”: expected Medication mention, predicted Administration stated (49%)
- “لقيت الابينفرين لو سمحت”: expected Medication mention, predicted Administration stated (24%)
- “لو سمحت تقدر تجهز ليدوكاين”: expected Preparation, predicted Negation (48%)
- “تقدر تجهز كالسيوم خلاص”: expected Preparation, predicted Negation (35%)
- “بسرعه تقدر تجهز ابينفرين”: expected Preparation, predicted Negation (51%)
- “go lets give bicarb”: expected Order, predicted Question (40%)
- “team lets give adrenaline”: expected Order, predicted Question (51%)
- “now lets give calcium”: expected Order, predicted Question (40%)
- “now amio pushed”: expected Administration stated, predicted Order (55%)
- “right now lidocaine pushed”: expected Administration stated, predicted Order (69%)
- “please pushed the calcium”: expected Administration stated, predicted Order (90%)
- “pushed the epinephrine now”: expected Administration stated, predicted Order (77%)
- “team pushed the bicarb”: expected Administration stated, predicted Order (65%)
- “the lidocaine went in”: expected Administration stated, predicted Medication mention (36%)
- “the amio went in go”: expected Administration stated, predicted Medication mention (41%)
- “the epi went in”: expected Administration stated, predicted Medication mention (36%)
- “pushed adrenaline okay”: expected Administration stated, predicted Order (78%)
- “pushed calcium”: expected Administration stated, predicted Order (69%)
- “pushed bicarb now”: expected Administration stated, predicted Order (76%)
- “حطينا الادرينالين”: expected Administration stated, predicted Vascular access (36%)
- “حطينا الاميو”: expected Administration stated, predicted Vascular access (36%)
- “حطينا الكالسيوم”: expected Administration stated, predicted Vascular access (36%)
- “right now was lidocaine given”: expected Question, predicted Administration stated (91%)
- “was epinephrine given now”: expected Question, predicted Administration stated (94%)
- “was bicarb given quickly”: expected Question, predicted Administration stated (95%)
- “is he in vf please”: expected Question, predicted Rhythm stated (27%)
- “is he in vf right now”: expected Question, predicted Rhythm stated (70%)
- “did someone call the doctor”: expected Question, predicted Chatter (69%)
- “did someone call the doctor team”: expected Question, predicted Chatter (76%)
- “are we giving adrenaline”: expected Question, predicted Negation (95%)
- “are we giving bicarb”: expected Question, predicted Negation (95%)
- “are we giving amiodarone please”: expected Question, predicted Negation (73%)
- “هل نعطيه مغنيسيوم”: expected Question, predicted Order (53%)
- “يلا هل نعطيه مغنيسيوم”: expected Question, predicted Order (49%)
- “هل نعطيه ادرينالين”: expected Question, predicted Order (53%)
- “please dont prepare adrenaline”: expected Negation, predicted Preparation (88%)
- “dont draw up calcium quickly”: expected Negation, predicted Preparation (83%)
- “dont draw up epinephrine quickly”: expected Negation, predicted Preparation (83%)
- “dont draw up epinephrine”: expected Negation, predicted Preparation (84%)
- “يا شباب وقفو الكالسيوم”: expected Negation, predicted Administration stated (21%)
- “وقفو الادرينالين الحين”: expected Negation, predicted Rhythm check (26%)
- “وقفو المغنيسيوم”: expected Negation, predicted Rhythm check (15%)
- “he arrested go”: expected Code called, predicted ROSC (29%)
- “he arrested right now”: expected Code called, predicted Airway (39%)
- “ابدو الكود بسرعه”: expected Code called, predicted Preparation (55%)
- “بسرعه ابدو الكود”: expected Code called, predicted Preparation (31%)
- “please continue cpr”: expected Compressions, predicted Shock (60%)
- “quickly resuming cpr now”: expected Compressions, predicted Shock (52%)
- “تمام نشيك النبض”: expected Rhythm check, predicted ROSC (40%)
- “لو سمحت نشيك النبض”: expected Rhythm check, predicted ROSC (60%)
- “we have vt no pulse quickly”: expected Rhythm stated, predicted ROSC (91%)
- “okay we have vt no pulse”: expected Rhythm stated, predicted ROSC (68%)
- “charging everyone stay on the chest”: expected Charging, predicted Compressions (87%)
- “please charging everyone stay on the chest”: expected Charging, predicted Compressions (86%)
- “shock given”: expected Shock, predicted Question (87%)
- “please shock given”: expected Shock, predicted Question (95%)
- “تمام تم الصعق”: expected Shock, predicted Airway (18%)
- “تم الصعق”: expected Shock, predicted Vascular access (22%)
- “we have an airway”: expected Airway, predicted ROSC (43%)
- “team we have an airway”: expected Airway, predicted ROSC (61%)
- “الحين تامن التنفس”: expected Airway, predicted Code called (16%)
- “تامن التنفس الحين”: expected Airway, predicted Code called (14%)
- “quickly code ended”: expected End of code, predicted Code called (74%)
- “code ended”: expected End of code, predicted Code called (78%)
- “turn on the light please”: expected Chatter, predicted Medication mention (25%)
- “turn on the light”: expected Chatter, predicted Medication mention (28%)
- “good job team”: expected Chatter, predicted Administration stated (10%)
- “now good job team”: expected Chatter, predicted Rhythm stated (12%)
- “grab the step stool”: expected Chatter, predicted End of code (16%)
- “grab the step stool okay”: expected Chatter, predicted End of code (24%)
- “where is the suction quickly”: expected Chatter, predicted Question (99%)
- “where is the suction right now”: expected Chatter, predicted Question (98%)
- “dim the lights now”: expected Chatter, predicted End of code (15%)
- “dim the lights right now”: expected Chatter, predicted Rhythm check (14%)
- “ابعد الطاوله”: expected Chatter, predicted Shock (29%)
- “ابعد الطاوله يلا”: expected Chatter, predicted Shock (33%)
- “لو سمحت احد يجيب البطانيه”: expected Chatter, predicted Order (15%)
- “احد يجيب البطانيه بسرعه”: expected Chatter, predicted Question (15%)
- “جيب كرسي بسرعه”: expected Chatter, predicted Code called (12%)
- “جيب كرسي”: expected Chatter, predicted Administration stated (6%)

Retrain: `node tools/nlu-dataset.js && node tools/train-nlu.js`.
