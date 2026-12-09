/*
 * Musa’if / tests/test-traycount.js – the EXPERIMENTAL camera sponge count (image processing, no trained model).
 * Synthetic frames: a dark tray with light rectangles, with noise, a lighting gradient, low contrast, touching pieces.
 */
(function (root, factory) {
  const api = factory(root);
  (root.MUSAIF = root.MUSAIF || {}).testTraycount = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const TC = () => (typeof module === 'object' && module.exports && typeof require === 'function') ? require('../src/inputs/traycount.js') : root.MUSAIF.traycount;
  function frame(w, h, rects, o, seed) {
    o = o || {}; let s = seed || 7; const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const d = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = (o.bg == null ? 35 : o.bg) + (o.grad == null ? 25 : o.grad) * x / w + (rnd() - 0.5) * (o.noise || 18);
      for (let k = 0; k < rects.length; k++) { const r = rects[k]; if (x >= r[0] && x < r[0] + r[2] && y >= r[1] && y < r[1] + r[3]) v = (o.fg || 215) + (rnd() - 0.5) * (o.noise || 18) - (o.shade ? 30 * y / h : 0); }
      const i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, v)); d[i + 3] = 255;
    }
    return d;
  }
  const grid = (n) => { const r = []; for (let k = 0; k < n; k++) r.push([18 + (k % 5) * 42, 18 + Math.floor(k / 5) * 50, 28, 22]); return r; };
  function run() {
    const rows = [], W = 240, H = 135, tc = TC();
    const t = (name, fn) => { try { const r = fn(); rows.push({ name, ok: r === true, err: r === true ? '' : String(r) }); } catch (e) { rows.push({ name, ok: false, err: e.message }); } };
    const c = (rects, o, seed) => tc.count(frame(W, H, rects, o, seed), W, H);
    t('empty tray counts 0', () => { const r = c([]); return r.count === 0 || 'got ' + r.count; });
    [1, 3, 5, 7, 10].forEach((n) => t(n + ' separate sponges are counted as ' + n, () => { const r = c(grid(n)); return r.count === n || 'got ' + r.count; }));
    t('low contrast (grey tray, off-white sponges) still counts 5', () => { const r = c(grid(5), { bg: 70, fg: 170 }); return r.count === 5 || 'got ' + r.count; });
    t('uneven light and heavy noise still counts 6', () => { const r = c(grid(6), { noise: 40, shade: true }); return r.count === 6 || 'got ' + r.count; });
    t('two touching sponges are estimated as 2 (marked “merged”)', () => { const r = c([[30, 30, 28, 22], [58, 30, 28, 22], [140, 70, 28, 22], [190, 30, 26, 24]]); return (r.count === 4 && r.reason === 'merged') || 'got ' + r.count + ' ' + r.reason; });
    t('speckles smaller than a sponge are ignored', () => { const r = c(grid(3).concat([[100, 110, 2, 2], [200, 100, 3, 2]])); return r.count === 3 || 'got ' + r.count; });
    t('a light background is refused instead of guessed', () => { const r = c([], { bg: 200, fg: 230, grad: 0 }); return r.count === 0 || 'got ' + r.count; });
    t('the smoother ignores a one-frame glitch', () => { const s = tc.smoother(5); [5, 5, 5, 9, 5].forEach((n) => s(n)); return s(5) === 5 || 'not 5'; });
    t('every detection carries a confidence; clear separate pieces are high', () => { const r = c(grid(5)); return (r.blobs.every((b) => typeof b.conf === 'number') && r.unsure === 0 && r.sure === 5) || JSON.stringify([r.sure, r.unsure]); });
    t('touching pieces are counted but flagged as uncertain (overlap)', () => { const r = c([[30, 30, 28, 22], [58, 30, 28, 22], [140, 70, 28, 22], [190, 30, 26, 24]]); return (r.unsure >= 2 && r.blobs.some((b) => b.why === 'overlap')) || JSON.stringify([r.count, r.unsure]); });
    t('a piece cut by the tray edge is flagged as partly visible', () => { const r = tc.count(frame(W, H, grid(3).concat([[0, 60, 20, 22]])), W, H, { roi: { x: 0, y: 0, w: 1, h: 1 }, border: 0 }); return r.blobs.some((b) => b.why === 'edge') || 'no edge flag'; });
    t('objects outside the fixed tray area are ignored', () => { const r = tc.count(frame(W, H, grid(3).concat([[2, 2, 14, 10]])), W, H, { roi: { x: 0.06, y: 0.1, w: 0.88, h: 0.85 } }); return r.count === 3 || 'got ' + r.count; });
    return rows;
  }
  return { title: 'Camera sponge count (experimental)', run };
});
