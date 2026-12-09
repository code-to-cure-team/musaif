# Musa’if (مُسعِف) – Clinical Room Intelligence

**Team Code to Cure** · Batoul Mohammed (team lead), Joud Terkawi, Baraah Nader, Hala Aladas
**Track 3:** Healthcare Operations and Health Informatics

**Live prototype:** https://code-to-cure-team.github.io/musaif/
**Code:** https://github.com/code-to-cure-team/musaif

## The problem
During an operation the team is under pressure: an emergency can interrupt the planned workflow, instruments or sponges can be left behind, steps get missed, and documentation is written afterwards from memory.

## The solution
Musa’if is an intelligent clinical room assistant that follows one operation session from preparation to the final record:

**Prepare → Live operation → Emergency response → Counts → Close → Final report**

- **Prepare:** synthetic patient with allergies and conditions, the planned procedure (WHO Surgical Safety Checklist phases as workflow structure), and the opening count.
- **Live operation:** the team speaks naturally. Musa’if turns clinical statements into timestamped events on one shared timeline and ignores unrelated conversation.
- **Emergency:** a spoken “code blue” switches to emergency mode, with an undo; there is also a manual Emergency button. A suspected deterioration from the (simulated) monitor is flagged and suggested, never declared automatically. Resuscitation timers and protocol structure appear, allergy alerts come from the patient record, and everything stays in the same session.
- **Counts:** one counting section for opening, added and closing counts with full history. Any mismatch puts closing on HOLD until the team reconciles. An experimental tray camera gives an estimate with a confidence per item; it never confirms a count.
- **Final report:** a complete operation record covering patient safety, phases, count reconciliation, emergency episodes, medication statements with their verification status, and the timeline. The clinician reviews and signs it, then exports PDF, JSON or TXT; it is saved in Reports.

## Safety by design
- Musa’if never diagnoses, prescribes or gives medication. The clinician decides.
- A question, a negation, a suggestion or a drug mention is never recorded as an administration.
- Uncertain or medication entries wait for human verification; confirmed and unverified information are kept apart.
- No invented protocols: the hospital-approved protocol slot is shown as “not loaded”.

## AI and rules
- A small intent classifier (multinomial Naive Bayes, 18 intents, English and Arabic) reads each statement and shows its confidence and the deciding words. It scores **74.1 %** on 340 held-out phrases.
- Deterministic safety rules sit on top, so the model can never add or upgrade an event. Combined, they give 0 unsafe results out of 91 risky phrases, compared with 16 for the model alone.
- **220 automated tests pass.** They run in the browser (About → View automated tests) and with `node tests/run.js`.

## Implemented vs simulated vs future
| Implemented | Simulated (labelled) | Future integration |
|---|---|---|
| Speech-to-events with safety rules, one session and timeline, emergency mode with return, allergy cross-check, counts with HOLD, tray camera estimate (experimental), operation record with export and history, Arabic and English | Synthetic patients and procedures, monitor feed, ceiling light ring, demo scenario | Hospital record (EHR) integration, certified monitor integration, ceiling device hardware, hospital protocols and UpToDate (licence), validated tray vision |

## How to run
Open the live link in **Chrome or Edge** on a laptop or iPad.
1. Choose a patient and procedure and check the opening count.
2. Tick the notice and press **Run the scripted demo** (no microphone needed), or **Start session** to speak.

To build from source: `python3 build.py` writes `dist/musaif.html`. Tests: `node tests/run.js`.

## Limits
This is a hackathon prototype with **synthetic data only**. It is not a medical device and has not been clinically validated. Reminder timings and monitor criteria are placeholders. Speech recognition uses the browser’s own service (Chrome and Edge, internet required), and it cannot separate overlapping speakers.
