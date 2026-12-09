/*
 * Musa’if / report/exporter.js – the one place where files leave the app.
 *
 *  saveFile(name, text, mime)  JSON / TXT. Desktop: a normal download (anchor + Blob, kept alive long enough for
 *                              the browser to start it). iPad / iPhone: the system share sheet ("Save to Files"),
 *                              because iOS often ignores the download attribute. No pop-up windows are used.
 *  printReport(html, opts)     PDF. Puts the report alone into a print-only area of THIS page and opens the
 *                              browser's print dialog, where "Save as PDF" is offered (desktop Chrome, iPad Safari).
 *                              No new window, so nothing can be silently blocked. Layout, tables and RTL/LTR are kept.
 * Every function returns a Promise that resolves { ok, method } or rejects with a readable Error.
 */
(function (root) {
  'use strict';
  const isIOS = () => {
    const n = root.navigator || {};
    return /iPad|iPhone|iPod/.test(n.userAgent || '') || (n.platform === 'MacIntel' && n.maxTouchPoints > 1);
  };
  const DISCLAIMER = {
    en: 'Musa’if hackathon prototype · synthetic data only · not a medical device and not a clinical record.',
    ar: 'نموذج مسعف للهاكاثون · بيانات مصطنعة فقط · ليس جهازاً طبياً وليس سجلاً سريرياً.',
  };

  async function saveFile(name, text, mime) {
    if (typeof Blob !== 'function') throw new Error('This browser cannot create files.');
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    if (isIOS() && root.navigator.canShare && typeof File === 'function') {
      try {
        const file = new File([blob], name, { type: blob.type });
        if (root.navigator.canShare({ files: [file] })) { await root.navigator.share({ files: [file], title: name }); return { ok: true, method: 'share' }; }
      } catch (e) {
        if (e && e.name === 'AbortError') return { ok: false, method: 'share', cancelled: true };
        /* fall through to a download link */
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener'; a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    // keep the URL alive: revoking immediately cancels the download in some browsers
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 60000);
    return { ok: true, method: 'download' };
  }

  function printReport(html, opts) {
    opts = opts || {};
    return new Promise((resolve, reject) => {
      if (typeof root.print !== 'function') return reject(new Error('Printing is not available in this browser.'));
      const lang = opts.lang === 'ar' ? 'ar' : 'en';
      let area = document.getElementById('printArea');
      if (!area) { area = document.createElement('div'); area.id = 'printArea'; document.body.appendChild(area); }
      area.setAttribute('dir', lang === 'ar' ? 'rtl' : 'ltr'); area.setAttribute('lang', lang);
      area.innerHTML = html + '<p class="print-disc">' + DISCLAIMER[lang] + '</p>';
      const prevTitle = document.title;
      if (opts.title) document.title = opts.title;   // becomes the suggested PDF file name
      document.body.classList.add('print-report');
      let done = false;
      const cleanup = () => {
        if (done) return; done = true;
        document.body.classList.remove('print-report'); document.title = prevTitle;
        root.removeEventListener('afterprint', cleanup);
      };
      root.addEventListener('afterprint', cleanup);
      // give the browser one frame to lay out the print area before opening the dialog
      setTimeout(() => {
        try { root.print(); } catch (e) { document.body.classList.remove('print-report'); document.title = prevTitle; return reject(new Error('The print dialog could not be opened: ' + e.message)); }
        // print() blocks until the dialog closes on desktop; iPad Safari returns at once. The print-only class has no
        // effect on screen, so it is safe to leave it until afterprint (or the next export) clears it.
        resolve({ ok: true, method: 'print' });
      }, 60);
    });
  }
  (root.MUSAIF = root.MUSAIF || {}).exporter = { saveFile, printReport, isIOS, DISCLAIMER };
})(typeof window !== 'undefined' ? window : globalThis);
