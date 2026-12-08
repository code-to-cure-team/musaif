/*
 * Musa’if / inputs/camera.js
 * Real camera preview plus ONE modest, demonstrable visual feature:
 *   a pixel-change activity indicator inside a fixed zone of the frame.
 * It measures how much of the zone changed between frames. It does NOT recognise people, CPR,
 * medication, rhythm or any clinical fact, and must never be described that way.
 * States: off | requesting | live | denied | error | unavailable
 */
(function (root) {
  'use strict';
  const ZONE = { x: 0.30, y: 0.28, w: 0.40, h: 0.50 };   // matches the dashed box drawn in the UI
  const W = 96, H = 60;

  function createCamera(cb) {
    cb = cb || {};
    const fire = (k, ...a) => { try { cb[k] && cb[k](...a); } catch (e) { /* ignore ui errors */ } };
    const supported = !!(root.navigator && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    let state = supported ? 'off' : 'unavailable', stream = null, video = null, timer = 0;
    let prev = null, zoneOn = false, zoneState = 'quiet', activeHits = 0, quietSince = 0, level = 0;
    const can = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    if (can) { can.width = W; can.height = H; }
    const setState = (s, d) => { state = s; fire('onState', s, d); };

    async function start(videoEl) {
      if (!supported) { setState('unavailable', 'navigator.mediaDevices.getUserMedia is not available (https or localhost required).'); return false; }
      if (stream) { if (videoEl) attach(videoEl); return true; }
      setState('requesting');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 640 }, height: { ideal: 400 } }, audio: false });
      } catch (e) {
        const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
        setState(denied ? 'denied' : (e && e.name === 'NotFoundError' ? 'unavailable' : 'error'), (e && (e.name + ': ' + e.message)) || 'Camera could not be opened');
        return false;
      }
      stream.getVideoTracks().forEach((tr) => tr.addEventListener('ended', () => { stop(); setState('error', 'Camera disconnected'); }));
      if (videoEl) attach(videoEl);
      setState('live', stream.getVideoTracks()[0] ? stream.getVideoTracks()[0].label : '');
      timer = setInterval(sample, 200);
      return true;
    }
    function attach(videoEl) {
      video = videoEl;
      if (video && stream) { video.srcObject = stream; video.muted = true; video.playsInline = true; const p = video.play(); if (p && p.catch) p.catch(() => {}); }
    }
    function stop() {
      clearInterval(timer); timer = 0;
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      stream = null; prev = null; level = 0;
      if (video) video.srcObject = null;
      if (zoneState !== 'quiet') { zoneState = 'quiet'; fire('onZone', 'quiet', 0); }
      if (state !== 'unavailable') setState('off');
    }
    function sample() {
      if (!zoneOn || !video || !can || video.readyState < 2) return;
      const g = can.getContext('2d', { willReadFrequently: true });
      try { g.drawImage(video, 0, 0, W, H); } catch (e) { return; }
      const x0 = Math.floor(ZONE.x * W), y0 = Math.floor(ZONE.y * H), zw = Math.floor(ZONE.w * W), zh = Math.floor(ZONE.h * H);
      const d = g.getImageData(x0, y0, zw, zh).data;
      const lum = new Uint8Array(zw * zh);
      for (let i = 0, j = 0; i < d.length; i += 4, j++) lum[j] = (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10;
      if (prev && prev.length === lum.length) {
        let changed = 0; for (let k = 0; k < lum.length; k++) if (Math.abs(lum[k] - prev[k]) > 22) changed++;
        const frac = changed / lum.length;
        level = level * 0.6 + frac * 0.4;
        const now = Date.now();
        if (level > 0.05) { activeHits++; quietSince = 0; } else { activeHits = 0; if (!quietSince) quietSince = now; }
        if (zoneState === 'quiet' && activeHits >= 2) { zoneState = 'active'; fire('onZone', 'active', level); }
        else if (zoneState === 'active' && quietSince && now - quietSince > 1500) { zoneState = 'quiet'; fire('onZone', 'quiet', level); }
        fire('onLevel', level);
      }
      prev = lum;
    }
    function setZone(on) { zoneOn = !!on; prev = null; if (!on && zoneState !== 'quiet') { zoneState = 'quiet'; fire('onZone', 'quiet', 0); } }

    return {
      start, stop, attach, setZone, ZONE,
      get state() { return state; }, get zone() { return zoneState; }, get zoneOn() { return zoneOn; }, get supported() { return supported; }, get stream() { return stream; },
    };
  }
  (root.MUSAIF = root.MUSAIF || {}).camera = { createCamera };
})(typeof window !== 'undefined' ? window : globalThis);
