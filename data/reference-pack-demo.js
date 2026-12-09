/*
 * REF-PACK-DEMO – a SYNTHETIC hospital reference pack used only to demonstrate how Clinical Exception Mode retrieves
 * and cites a reference. It is written by the team for the demo, it is NOT a real hospital policy, and it holds only
 * operational / documentation steps (who to tell, what to record). It contains no treatment, drug or dose content.
 * A real deployment would load the hospital's own approved documents in its place.
 */
(function (root) {
  'use strict';
  const M = (en, ar) => ({ en, ar });
  const PACK = {
    id: 'REF-PACK-DEMO', version: '0.1-demo', owner: M('Team Code to Cure (synthetic demo content)', 'فريق Code to Cure (محتوى تجريبي مصطنع)'),
    status: M('Synthetic demo document. Not a hospital policy. Not clinically reviewed.', 'وثيقة تجريبية مصطنعة. ليست سياسة مستشفى. لم تُراجع سريرياً.'),
    docs: [
      { id: 'DEMO-OPS-ALLERGY', title: M('Allergy alert during an emergency: communication and documentation', 'تنبيه حساسية أثناء الطوارئ: التواصل والتوثيق'),
        triggers: ['allergy'], section: '2.1',
        points: [M('Say the allergy aloud to the team leader.', 'أبلغ قائد الفريق بالحساسية بصوت واضح.'),
          M('The team leader makes and states the decision.', 'قائد الفريق يتخذ القرار ويعلنه.'),
          M('Record the decision and the reason in the event record.', 'سجّل القرار وسببه في سجل الأحداث.')] },
      { id: 'DEMO-OPS-MONITOR', title: M('Unexpected monitor change: communication and documentation', 'تغيّر غير متوقع في المونيتر: التواصل والتوثيق'),
        triggers: ['monitor'], section: '3.4',
        points: [M('Confirm the reading on the monitor itself; the monitor’s own alarms take priority.', 'تحقق من القراءة على المونيتر نفسه؛ إنذارات المونيتر لها الأولوية.'),
          M('State the change to the team leader.', 'أبلغ قائد الفريق بالتغيّر.'),
          M('Record the time and the team’s decision.', 'سجّل الوقت وقرار الفريق.')] },
      { id: 'DEMO-OPS-DEVIATION', title: M('Deviation from a planned workflow: documentation', 'الانحراف عن سير العمل المخطط: التوثيق'),
        triggers: ['team', 'allergy', 'monitor'], section: '1.2',
        points: [M('A deviation is documented with its reason; it is not recorded as an error.', 'يُوثَّق الانحراف مع سببه؛ ولا يُسجَّل كخطأ.'),
          M('The decision belongs to the responsible clinician.', 'القرار للطبيب المسؤول.')] },
    ],
  };
  (root.MUSAIF = root.MUSAIF || {}).referencePack = PACK;
  if (typeof module === 'object' && module.exports) module.exports = PACK;
})(typeof globalThis !== 'undefined' ? globalThis : this);
