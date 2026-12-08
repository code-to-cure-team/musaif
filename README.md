# Musa’if (مُسعِف) — Clinical Room Intelligence

*Clarity in Critical Moments.*

**Team:** Code to Cure · **Track:** Track 3 – Healthcare Operations and Health Informatics

**Live website:** https://batoolhaffar1-create.github.io/musaif/  
**Demo video:** `Code to Cure_Demo` (in the team folder)  
**Presentation:** `Code to Cure_Presentation` (in the team folder)

> Hackathon prototype. Synthetic data only. Not a clinically validated or regulated medical device. Musa’if never diagnoses, chooses treatment, orders or gives medication. Clinicians confirm every entry.

## Team members

| Member | Role |
|---|---|
| Batoul Mohammed | Team lead: product idea, system design and integration |
| Joud Terkawi | Pitch and presentation, clinical problem and research |
| Baraah Nader | Live demo and user experience |
| Hala Aladas | AI model, code and testing |

## Problem statement

During a cardiac arrest, orders, actions and times are spoken once, in seconds, often by several people at the same time. One team member is pulled away from the patient to write, and the record is often reconstructed afterwards. That causes missing or approximate times, and gaps such as a repeated medication or an order never carried out are found late. In the operating room, surgical counts are manual, and a mismatch must stop the close until it is resolved.

## Solution summary

Musa’if is a human-supervised room assistant for resuscitation (RESUS) and the operating room (OR).

1. **Listen.** It hears the team in English and Gulf Arabic, using the browser’s speech-to-text.
2. **Read.** Our AI model, a Naive Bayes intent classifier we trained, reads the intent of each phrase. It shows its confidence and the words that decided it, and marks uncertain readings as **Unclear**.
3. **Decide safely.** Fixed safety rules decide what may be proposed:
   - a medication *mention*, a *preparation*, an *order* and a *stated administration* are kept apart;
   - a negation or a question records nothing;
   - no dose or unit is ever assumed.
4. **Confirm.** A clinician confirms, corrects or rejects every entry.
5. **Document.** Confirmed entries build one time-stamped timeline, placeholder reminders, a *Next checkpoint* panel and a draft Code Sheet that is exported only after sign-off.
6. **OR.** Any count mismatch puts the room on **HOLD** until a recount matches. An experimental camera count shows how many sponges it sees on the tray beside the team’s count.

**Product vision:** a ceiling-mounted room unit (microphone, camera, speaker) with a screen beside it. Today we show a working simulation of its software on a screen; the hardware is not built yet.

## Tools and AI models used

| Part | What we used |
|---|---|
| AI model | Our own multinomial Naive Bayes intent classifier, written in JavaScript with no libraries (`src/recognition/model.js`): 18 intents, English and Gulf Arabic, 2,043 training phrases and 340 held-out test phrases. Probabilities are calibrated, and the deciding words are shown for every reading |
| Safety layer | Rule-based parser (`src/recognition/nlu.js`) that the model cannot override |
| Speech-to-text | Browser Web Speech API (Chrome/Edge), `en-US` and `ar-SA` |
| Microphone and camera | `getUserMedia` with browser noise suppression, echo cancellation and auto gain; Web Audio level meter; camera preview with pixel-change zone |
| Spoken reminders | Browser speech synthesis reads new reminders aloud (can be switched off); voice input pauses while it speaks |
| Camera sponge count (experimental) | Image processing in JavaScript (Otsu threshold, morphological clean-up, connected regions) counts light sponges on a dark tray and shows the number beside the team’s count. Approximate; it never changes the record or HOLD |
| Reference source | Checkpoints and reminders are designed to take timings and wording from the hospital’s approved protocol + UpToDate (licensed). Not connected in the prototype: placeholder timings are used and labelled |
| App | HTML, CSS, vanilla JavaScript; one self-contained file; no server, no accounts, no cloud AI |
| Training and tests | Node.js (standard library only) |
| Build | Python 3 (`build.py`) |

## Data source (no real patient data)

All data is **synthetic** and written by our team:
- the intent training and test phrases, generated from templates (`tools/nlu-dataset.js`);
- a scripted resuscitation scenario (`data/scenario-resus-01.js`);
- one fictional patient profile, `SIM-PT-0417` (`data/patient-sim.js`).

No real patients, recordings or hospital data were used, and no hospital system is connected.

## How to run the code

**Website:** open the live website link above in Chrome or Edge.

**Locally:** download this repository and open `index.html` in Chrome or Edge. Nothing needs to be installed.

**Demo:**
1. Choose **Simulation** and tick the synthetic-data notice.
2. Press **Start and play the demo scenario**, and confirm the cards as they arrive.
3. Try the phrase lab (for example *Epinephrine given*, *Don’t give epinephrine*, *أدرينالين انعطى*).
4. Open the **OR** tab and the **Tests** tab.

The step-by-step guide is in `docs/03-Demo-Guide.pdf`.

**Developer commands** (Node.js 18+, Python 3):
```bash
node tests/run.js                                       # 191 automated checks
node tools/nlu-dataset.js && node tools/train-nlu.js    # rebuild the dataset, retrain and evaluate the model
python3 build.py                                        # bundle into dist/musaif.html
```

## Comparison with existing tools or a baseline

**Against baselines, on the same 340 held-out synthetic phrases:**

| System | Intent accuracy | Unsafe results on 91 risky phrases (negations, questions, mentions, chatter) |
|---|---|---|
| Majority-class baseline | 7.9% | — |
| Keyword rules only | 71.8% | 0 |
| AI model alone | 74.1% | 16 read as an order or administration |
| **Musa’if (AI model + safety rules)** | **74.1% model reading, rules decide** | **0** |

The AI model reads intent better than keyword rules alone and explains itself, but on its own it would turn 16 risky phrases into orders or administrations. Musa’if keeps the model’s confidence and explanations, and the rules allow zero unsafe entries. Full per-intent results and the confusion matrix are in `docs/06-AI-Model-Card.pdf`.

**Against existing tools:**

| | Paper code sheet | Manual tablet or app entry | Ambient scribes for clinic visits | **Musa’if** |
|---|---|---|---|---|
| Recorder can stay with the patient | No | No | Yes | **Yes** |
| Built for fast resuscitation events | Yes | Partly | No (built for consultations) | **Yes** |
| Medication mention / order / administration kept apart | Manual | Manual | Not designed for it | **Yes, with safety tests** |
| Gulf Arabic | Handwritten | Rarely | Rarely | **Yes** |
| Every entry confirmed by a clinician | n/a | n/a | Reviewed after the visit | **Yes, live** |
| Cost | Low | Licence | Licence | **Runs in a browser on existing devices** |

All figures come from synthetic data. They are not clinical validation; accuracy with real teams, accents and room noise is the next step.

## Repository structure

```
index.html          the application (built, self-contained) – also served as the website
src/                source code (recognition, AI model, events, rules, report, inputs, UI)
data/               synthetic scenario, patient profile, dataset and trained model
tools/              dataset generator and training / evaluation script
tests/              191 automated checks (node tests/run.js)
docs/               project, technical, demo, safety, testing and model documentation (PDF)
build.py            bundles src/ + data/ into one HTML file
```

## Links

- **Code:** https://github.com/batoolhaffar1-create/musaif
- **Website:** https://batoolhaffar1-create.github.io/musaif/
- **Demo video:** `Code to Cure_Demo` in the team folder

## Limitations

- **Data and accuracy.** All data is synthetic. The model’s 74.1% is measured on synthetic phrases, not real clinical speech.
- **Scope of recognition.** Recognition covers a declared set of phrases. It does not understand open conversation.
- **Reminders.** Reminder timings are labelled placeholders, not clinical guidance. The protocol template is structure-only.
- **Camera.** The camera does not recognise people, instruments or clinical actions. The experimental sponge count only counts light items on a dark tray and is approximate.
- **Integrations.** There is no monitor, defibrillator or EHR integration. A clinical reference link such as UpToDate is future work and would need a hospital licence.
- **Speech audio.** In Chrome, speech audio is processed by Google’s speech service and needs internet.
