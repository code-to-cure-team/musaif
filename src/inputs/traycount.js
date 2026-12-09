/*
 * Musa’if / inputs/traycount.js
 * EXPERIMENTAL camera count of light items (sponges / gauze) on a dark tray.
 *
 * How it works (classic image processing, no trained model):
 *   1. a camera frame is reduced to 240 px wide and turned to grey;
 *   2. an automatic threshold (Otsu’s method) separates light items from the dark background;
 *   3. a light clean-up removes speckles;
 *   4. connected light regions are counted; a region much larger than the typical item is counted as
 *      round(area / typical area), because touching pieces merge.
 *
 * Limits, shown on screen: it needs light items, spread apart, on a dark, evenly lit background. It cannot
 * identify instruments, cannot see inside the patient and does not replace the manual count. It never changes the
 * count record or the HOLD gate; it only shows a number beside the team’s count.
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).traycount = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function otsu(grey) {
    const hist = new Array(256).fill(0); for (let i = 0; i < grey.length; i++) hist[grey[i]]++;
    const total = grey.length; let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sumB = 0, wB = 0, best = 0, thr = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t]; if (!wB) continue; const wF = total - wB; if (!wF) break;
      sumB += t * hist[t]; const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; thr = t; }
    }
    return thr;
  }

  /**
   * count(rgba, w, h) -> { count, blobs:[{x,y,w,h,area,n}], threshold, ok, reason }
   * rgba: Uint8ClampedArray/Array of length w*h*4.
   */
  function count(rgba, w, h, opt) {
    opt = opt || {};
    const border = Math.round(Math.min(w, h) * (opt.border == null ? 0.04 : opt.border));
    const grey = new Uint8Array(w * h);
    for (let i = 0, j = 0; j < grey.length; i += 4, j++) grey[j] = (rgba[i] * 3 + rgba[i + 1] * 6 + rgba[i + 2]) / 10 | 0;
    const thr = otsu(grey);
    // contrast check: the two classes must be clearly apart, and light pixels must not fill the frame
    let fg = 0, fgSum = 0, bgSum = 0;
    for (let k = 0; k < grey.length; k++) { if (grey[k] > thr) { fg++; fgSum += grey[k]; } else bgSum += grey[k]; }
    const bg = grey.length - fg;
    if (!fg || !bg) return { count: 0, blobs: [], threshold: thr, ok: false, reason: 'no_contrast' };
    const gap = fgSum / fg - bgSum / bg, frac = fg / grey.length;
    if (gap < (opt.minGap || 55)) return { count: 0, blobs: [], threshold: thr, ok: true, reason: 'empty' };   // nothing light on the tray (or contrast too low)
    if (frac > 0.6) return { count: 0, blobs: [], threshold: thr, ok: false, reason: 'background_light' };
    // binary mask, then one erosion + one dilation (opening) to drop speckles
    // fixed tray area (fractions of the frame); everything outside it is ignored
    const roi = opt.roi || { x: 0, y: 0, w: 1, h: 1 };
    const rx0 = Math.max(border, Math.round(roi.x * w)), ry0 = Math.max(border, Math.round(roi.y * h));
    const rx1 = Math.min(w - border, Math.round((roi.x + roi.w) * w)), ry1 = Math.min(h - border, Math.round((roi.y + roi.h) * h));
    let m = new Uint8Array(w * h);
    for (let y = ry0; y < ry1; y++) for (let x = rx0; x < rx1; x++) m[y * w + x] = grey[y * w + x] > thr ? 1 : 0;
    const morph = (src, keep) => {
      const out = new Uint8Array(w * h);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
        const i = y * w + x, s = src[i - 1] + src[i + 1] + src[i - w] + src[i + w] + src[i];
        out[i] = keep(s) ? 1 : 0;
      }
      return out;
    };
    m = morph(morph(m, (s) => s === 5), (s) => s > 0);
    // connected components (4-neighbour, iterative)
    const lab = new Int32Array(w * h), blobs = [], stack = [];
    for (let i = 0; i < m.length; i++) {
      if (!m[i] || lab[i]) continue;
      const id = blobs.length + 1; let area = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
      stack.push(i); lab[i] = id;
      while (stack.length) {
        const p = stack.pop(), x = p % w, y = (p / w) | 0; area++;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        const nb = [p - 1, p + 1, p - w, p + w];
        for (let k = 0; k < 4; k++) { const q = nb[k]; if (q >= 0 && q < m.length && m[q] && !lab[q] && Math.abs((q % w) - x) <= 1) { lab[q] = id; stack.push(q); } }
      }
      blobs.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, area });
    }
    const minArea = Math.max(12, w * h * (opt.minFrac || 0.0015));
    const items = blobs.filter((b) => b.area >= minArea);
    if (!items.length) return { count: 0, blobs: [], threshold: thr, ok: true, reason: 'empty' };
    // typical item = median area; a much larger region is counted as several touching pieces
    const areas = items.map((b) => b.area).sort((a, b) => a - b), med = areas[areas.length >> 1];
    let n = 0, unsure = 0;
    items.forEach((b) => {
      b.n = items.length >= 2 && b.area > 1.7 * med ? Math.round(b.area / med) : 1; n += b.n;
      // confidence per detection: a clear, typical-sized, fully visible piece is high; anything else needs a look
      const ratio = items.length >= 2 ? b.area / med : 1, fill = b.area / (b.w * b.h);
      const edge = b.x <= rx0 + 1 || b.y <= ry0 + 1 || b.x + b.w >= rx1 - 1 || b.y + b.h >= ry1 - 1;
      let c = 0.95, why = null;
      if (b.n > 1) { c = 0.45; why = 'overlap'; }
      else if (edge) { c = 0.5; why = 'edge'; }
      else if (ratio < 0.55) { c = 0.55; why = 'small'; }
      else if (fill < 0.35) { c = 0.6; why = 'shape'; }
      else if (ratio > 1.35) { c = 0.7; why = 'large'; }
      b.conf = c; b.why = why; b.level = c >= 0.8 ? 'high' : 'low';
      if (b.level === 'low') unsure += b.n;
    });
    return { count: n, sure: n - unsure, unsure, blobs: items, threshold: thr, ok: true, roi: { x: rx0, y: ry0, w: rx1 - rx0, h: ry1 - ry0 }, reason: items.some((b) => b.n > 1) ? 'merged' : unsure ? 'uncertain' : 'ok' };
  }

  /** Smooths a stream of counts: the most frequent value of the last few frames. */
  function smoother(size) {
    const buf = [];
    return (n) => { buf.push(n); if (buf.length > (size || 7)) buf.shift(); const f = {}; buf.forEach((v) => (f[v] = (f[v] || 0) + 1)); return +Object.keys(f).sort((a, b) => f[b] - f[a] || b - a)[0]; };
  }

  /** Browser controller: camera -> canvas -> count, every `ms`. */
  function createTrayCounter(cb) {
    cb = cb || {};
    const fire = (k, ...a) => { try { cb[k] && cb[k](...a); } catch (e) { /* ui errors never stop counting */ } };
    let stream = null, video = null, timer = 0, smooth = smoother(7), last = null, state = 'off', hist = [];
    const ROI = { x: 0.1, y: 0.12, w: 0.8, h: 0.76 };   // the fixed tray area drawn on screen
    const W = 240;
    const can = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    const supported = !!(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    async function start(videoEl) {
      if (!supported) { state = 'unavailable'; fire('onState', state); return false; }
      state = 'requesting'; fire('onState', state);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      } catch (e) {
        state = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'denied' : 'error'; fire('onState', state, e && e.message); return false;
      }
      video = videoEl; video.srcObject = stream; video.muted = true; video.playsInline = true;
      const p = video.play(); if (p && p.catch) p.catch(() => {});
      state = 'live'; fire('onState', state); smooth = smoother(7); hist = [];
      timer = setInterval(tick, 400);
      return true;
    }
    function tick() {
      if (!video || video.readyState < 2 || !can) return;
      const h = Math.round(W * (video.videoHeight || 3) / (video.videoWidth || 4)) || 135;
      can.width = W; can.height = h;
      const g = can.getContext('2d', { willReadFrequently: true });
      try { g.drawImage(video, 0, 0, W, h); } catch (e) { return; }
      const r = count(g.getImageData(0, 0, W, h).data, W, h, { roi: ROI });
      r.stable = smooth(r.count); r.w = W; r.h = h;
      hist.push(r.count); if (hist.length > 7) hist.shift();
      r.steady = hist.length >= 5 && hist.every((v) => v === r.stable);   // same count over the last frames: nothing moving
      last = r;
      fire('onCount', r);
    }
    function stop() {
      clearInterval(timer); timer = 0;
      if (stream) stream.getTracks().forEach((t) => t.stop());
      stream = null; if (video) video.srcObject = null; last = null;
      state = 'off'; fire('onState', state);
    }
    return { start, stop, ROI, get state() { return state; }, get last() { return last; }, get supported() { return supported; } };
  }

  return { count, otsu, smoother, createTrayCounter };
});
