/*
 * Musa'if / ui/lab.js
 * "Phrase lab" and "signal path": show, live, how the real parser reads a phrase and what it decides.
 * Everything shown is computed by nlu.explain()/parse() (rules + the trained model's reading) and the event-kind table.
 * Nothing is staged.
 */
(function () {
  'use strict';
  const MU = window.MUSAIF;
  const LB = MU.labels;
  const U = () => MU.ui, A = () => MU.app;
  const t = (k) => U().t(k), esc = (s) => U().esc(s);

  const EXAMPLES = {
    en: ['Epinephrine given', 'Amiodarone is in the cart', "Don't give epinephrine", 'Did we give epi?', 'Rhythm is V fib', 'Shock delivered, resume compressions', 'Epi given 2 minutes ago', 'Pass me the gloves'],
    ar: ['أدرينالين انعطى', 'الأميودارون موجود بالعربة', 'لا تعطون ادرينالين', 'هل اعطيناه ادرينالين؟', 'الإيقاع رجفان بطيني', 'تمت الصدمة وكملو الضغطات', 'جهزو ادرينالين', 'عطيني القفازات'],
  };
  const KIND_OF = { start: 'code_called', cpr: 'cpr', rhythmcheck: 'rhythm_check', rhythm: 'rhythm', charging: 'charging', shock: 'shock', iv: 'access', airway: 'airway', rosc: 'rosc', end: 'code_end', defibprep: 'defib_prep' };

  /** Parsed event -> what would happen in the record (same mapping as the RESUS engine). */
  function outcomeOf(pe) {
    let kind = KIND_OF[pe.type], data = {};
    if (pe.type === 'drug') { kind = pe.status === 'administration_stated' ? 'drug_admin' : (pe.status === 'order' ? 'drug_order' : (pe.status === 'preparation' ? 'drug_prep' : 'drug_mention')); data = { drug: pe.drug, dose: pe.dose == null ? null : pe.dose, unit: pe.unit || null }; }
    else if (pe.type === 'rhythm') data = { rhythm: pe.rhythm };
    else if (pe.type === 'shock' || pe.type === 'charging') data = { energy: pe.energy == null ? null : pe.energy, energyUnitStated: !!pe.energyUnitStated };
    else if (pe.type === 'end') data = { outcome: pe.outcome };
    const spec = MU.store.KINDS[kind] || {};
    const status = kind === 'drug_mention' ? 'mention' : (spec.sig ? 'pending' : 'detected');
    return { kind, data, status, confidence: pe.confidence };
  }

  function tokensHTML(ex) {
    return '<div class="toks" dir="auto">' + ex.tokens.map((k, i) => '<span class="tok r-' + k.role + '" style="--i:' + i + '" title="' + esc(t('role_' + k.role)) + '">' + esc(k.t) + (k.role !== 'other' ? '<small>' + esc(t('role_' + k.role)) + '</small>' : '') + '</span>').join('') + '</div>';
  }
  /** What the trained model read: top intent, probability and the words that decided it. */
  function aiHTML(r) {
    if (!r.ai) return '';
    const ar = A().lang === 'ar', lab = (k) => (MU.model.LABEL[k] || [k, k])[ar ? 1 : 0];
    return '<div class="ai-read" dir="auto"><span class="ai-tag">AI</span><b>' + esc(t('ai_read')) + ':</b> ' + esc(lab(r.ai.label)) + ' · <span class="num">' + Math.round(r.ai.prob * 100) + '%</span>'
      + (r.ai.words && r.ai.words.length ? '<span class="muted"> · ' + esc(t('ai_words')) + ': ' + r.ai.words.map((w) => '<code>' + esc(w) + '</code>').join(' ') + '</span>' : '') + '</div>';
  }
  function unclearHTML(pe) { return pe.unclear ? ' <span class="st unclear" title="' + esc(t(pe.unclearReason === 'model_disagrees' ? 'unclear_dis' : 'unclear_low')) + '">' + esc(t('unclear')) + '</span>' : ''; }
  function decisionHTML(ex) {
    return aiHTML(ex.result) + decisionCore(ex);
  }
  function decisionCore(ex) {
    const r = ex.result;
    if (r.flags.question) return '<div class="dec none"><b>' + esc(t('lab_out_q')) + '</b></div>';
    if (!r.events.length) return '<div class="dec none"><b>' + esc(r.flags.negated.length ? t('lab_out_neg') : t('lab_out_none')) + '</b>' + (r.flags.modelOnly ? '<span>' + esc(t('ai_only')) + '</span>' : '') + '</div>';
    return r.events.map((pe) => {
      const o = outcomeOf(pe), lang = A().lang;
      const desc = LB.describe({ kind: o.kind, data: o.data }, lang);
      const tag = o.status === 'mention' ? t('lab_mention') : (o.status === 'pending' ? t('lab_wait') : t('lab_note'));
      return '<div class="dec ' + o.status + '"><b>' + esc(desc) + '</b><span>' + esc(tag) + (o.confidence != null ? ' · ' + Math.round(o.confidence * 100) + '%' : '') + '</span>' + unclearHTML(pe) + '</div>';
    }).join('') + (r.flags.timeReference ? '<div class="dec info"><span>' + esc(t('lab_time')) + '</span></div>' : '');
  }
  function stage(n, label, body, state) {
    return '<li class="stg ' + (state || '') + '"><div class="stg-h"><i>' + n + '</i><span>' + esc(label) + '</span></div><div class="stg-b">' + body + '</div></li>';
  }

  /** Four-stage signal path for one phrase. alerts: reminders the engine raised (session view only). */
  function pathHTML(text, opts) {
    opts = opts || {};
    const ex = MU.nlu.explain(text);
    const r = ex.result;
    const logged = !r.flags.question && r.events.length > 0;
    const src = opts.source ? '<em>' + esc(U().L(LB.SOURCE[opts.source])) + (opts.channel && LB.CHANNEL[opts.channel] ? ' · ' + esc(U().L(LB.CHANNEL[opts.channel])) : '') + '</em>' : '';
    let rec;
    if (!logged) rec = '<span class="nil">' + esc(t('lab_nothing')) + '</span>';
    else rec = r.events.map((pe) => { const o = outcomeOf(pe); return '<span class="st ' + (o.status === 'mention' ? 'detected' : o.status) + '">' + esc(o.status === 'mention' ? U().L(LB.STATUS.detected) : U().L(LB.STATUS[o.status])) + '</span>'; }).join(' ');
    if (opts.alerts) rec += '<div class="rules">' + esc(t('lab_rules')) + ': ' + (opts.alerts.length ? opts.alerts.map((a) => '<b class="' + a.level + '">' + esc(U().L(a.label)) + '</b>').join(', ') : esc(t('lab_norules'))) + '</div>';
    return '<ol class="path">'
      + stage(1, t('st1'), '<q dir="auto">' + esc(text) + '</q>' + src, 'done')
      + stage(2, t('st2'), tokensHTML(ex), 'done')
      + stage(3, t('st3'), decisionHTML(ex), logged ? 'done' : 'stop')
      + stage(4, t('st4'), rec, logged ? 'done' : 'stop')
      + '</ol>';
  }

  /* ---------------- hero lab ---------------- */
  let timer = 0, idx = 0, touched = false;
  function mountLab(box) {
    const lang = A().lang, ex = EXAMPLES[lang];
    box.innerHTML = '<div class="lab-h"><span class="dot"></span><div><b>' + esc(t('lab_title')) + '</b><p>' + esc(t('lab_sub')) + '</p></div></div>'
      + '<div class="lab-in"><input type="text" id="labIn" dir="auto" autocomplete="off" spellcheck="false" placeholder="' + esc(t('lab_ph')) + '"><kbd>↵</kbd></div>'
      + '<div class="lab-ex">' + ex.map((e, i) => '<button type="button" data-ex="' + i + '" dir="auto">' + esc(e) + '</button>').join('') + '</div>'
      + '<div id="labOut" aria-live="polite"></div>'
      + '<div class="legend">' + ['drug', 'admin', 'order', 'cmd', 'neg', 'question', 'number', 'time'].map((r) => '<span class="tok r-' + r + '">' + esc(t('role_' + r)) + '</span>').join('') + '</div>';
    const inp = box.querySelector('#labIn'), out = box.querySelector('#labOut');
    const show = (v, i) => {
      out.innerHTML = v.trim() ? pathHTML(v) : '';
      box.querySelectorAll('[data-ex]').forEach((b) => b.classList.toggle('on', +b.dataset.ex === i));
    };
    const stop = () => { touched = true; clearInterval(timer); };
    inp.addEventListener('input', () => { stop(); show(inp.value, -1); });
    inp.addEventListener('focus', stop);
    box.querySelectorAll('[data-ex]').forEach((b) => b.addEventListener('click', () => { stop(); inp.value = ex[+b.dataset.ex]; show(inp.value, +b.dataset.ex); }));
    clearInterval(timer);
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    idx = idx % ex.length;
    inp.value = ex[idx]; show(ex[idx], idx);
    if (!touched && !reduce) timer = setInterval(() => {
      if (!box.isConnected) { clearInterval(timer); return; }
      idx = (idx + 1) % ex.length; inp.value = ex[idx]; show(ex[idx], idx);
    }, 4200);
  }

  MU.lab = { pathHTML, mountLab, explain: (s) => MU.nlu.explain(s), EXAMPLES };
})();
