/*
 * SIM-MON-01 – simulated patient-monitor feed for the demo scenario.
 * Entirely synthetic. Musa’if is NOT connected to any monitor: this file stands in for what a future device
 * integration would supply, so the demo can show how device readings appear next to the spoken record.
 * Values are illustrative display numbers for a fictional patient, not clinical reference values.
 * Each frame applies from its `t` (session seconds) until the next frame.
 *   hr, rr: per minute · spo2: % · sys/dia: mmHg · temp: °C · null = no reliable reading
 */
(function (root) {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  const FEED = {
    id: 'SIM-MON-01',
    source: M('Simulated monitor feed (synthetic). Not connected to any device.', 'بث مونيتر محاكى (مصطنع). غير متصل بأي جهاز.'),
    frames: [
      // stable pre-event frame, shown during an operation demo before the scripted arrest
      { t: -600, rhythm: M('Sinus rhythm (synthetic)', 'إيقاع جيبي (مصطنع)'), hr: 76, spo2: 98, sys: 124, dia: 78, rr: 14, temp: 36.7 },
      { t: 0, rhythm: M('Not assessed · CPR artefact', 'غير مقيَّم · تشويش الضغطات'), hr: null, spo2: null, sys: null, dia: null, rr: null, temp: 36.6 },
      { t: 128, rhythm: M('VF (as stated by team)', 'رجفان بطيني (كما ذكر الفريق)'), hr: null, spo2: null, sys: null, dia: null, rr: null, temp: 36.6 },
      { t: 141, rhythm: M('CPR artefact', 'تشويش الضغطات'), hr: null, spo2: null, sys: null, dia: null, rr: null, temp: 36.6 },
      { t: 172, rhythm: M('CPR artefact', 'تشويش الضغطات'), hr: null, spo2: null, sys: null, dia: null, rr: 10, temp: 36.5 },
      { t: 268, rhythm: M('Organised rhythm', 'إيقاع منتظم'), hr: 118, spo2: 91, sys: 96, dia: 60, rr: 12, temp: 36.5 },
      { t: 300, rhythm: M('Organised rhythm', 'إيقاع منتظم'), hr: 122, spo2: 94, sys: 94, dia: 58, rr: 12, temp: 36.5 },
      { t: 330, rhythm: M('Organised rhythm', 'إيقاع منتظم'), hr: 138, spo2: 93, sys: 76, dia: 44, rr: 12, temp: 36.4 },
      { t: 380, rhythm: M('Organised rhythm', 'إيقاع منتظم'), hr: 126, spo2: 95, sys: 92, dia: 56, rr: 12, temp: 36.4 },
    ],
  };
  (root.MUSAIF = root.MUSAIF || {}).vitalsSim = FEED;
  if (typeof module === 'object' && module.exports) module.exports = FEED;
})(typeof globalThis !== 'undefined' ? globalThis : this);
