/*
 * Musa’if / events/clock.js
 * Session clock with two explicit modes:
 *   LIVE        – real wall-clock time, speed is locked to x1 and cannot be changed.
 *   SIMULATION  – clearly labelled accelerated time for rehearsals and scripted demos.
 * All timestamps are epoch milliseconds. Display uses an explicit IANA time zone.
 */
(function (root, factory) {
  const api = factory();
  (root.MUSAIF = root.MUSAIF || {}).clock = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TZ = 'Asia/Riyadh';
  const TZ_LABEL = 'AST (UTC+03:00)';
  const SIM_SPEEDS = [1, 5, 10, 30];

  /**
   * createClock({ mode, speed, realNow, wallNow })
   *  realNow: monotonic ms source (performance.now) – injectable for tests
   *  wallNow: epoch ms source (Date.now) – injectable for tests
   */
  function createClock(opts) {
    opts = opts || {};
    const realNow = opts.realNow || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
    const wallNow = opts.wallNow || (() => Date.now());
    let mode = opts.mode === 'simulation' ? 'simulation' : 'live';
    let speed = mode === 'simulation' ? (SIM_SPEEDS.includes(opts.speed) ? opts.speed : 1) : 1;
    // anchor: the clock reads anchorWall + (realNow() - anchorReal) * speed
    let anchorWall = wallNow();
    let anchorReal = realNow();
    let paused = false, pausedAt = null;

    function now() {
      if (paused) return pausedAt;
      return Math.round(anchorWall + (realNow() - anchorReal) * speed);
    }
    function reanchor() { anchorWall = now(); anchorReal = realNow(); }

    function setMode(m) {
      const next = m === 'simulation' ? 'simulation' : 'live';
      if (next === mode) return;
      mode = next;
      speed = 1;
      // returning to LIVE snaps back to the real wall clock
      anchorWall = mode === 'live' ? wallNow() : now();
      anchorReal = realNow();
    }
    function setSpeed(s) {
      if (mode !== 'simulation') throw new Error('Speed can only be changed in SIMULATION mode. LIVE mode always runs in real time.');
      if (!SIM_SPEEDS.includes(s)) throw new Error('Unsupported simulation speed: ' + s);
      reanchor(); speed = s;
    }
    function pause() { if (!paused) { pausedAt = now(); paused = true; } }
    function resume() { if (paused) { anchorWall = pausedAt; anchorReal = realNow(); paused = false; } }

    return {
      now, setMode, setSpeed, pause, resume,
      get mode() { return mode; },
      get speed() { return speed; },
      get paused() { return paused; },
      get isLive() { return mode === 'live'; },
    };
  }

  const pad = (n) => String(n).padStart(2, '0');
  /** Elapsed seconds -> "mm:ss" (or "h:mm:ss"). */
  function mmss(sec) {
    sec = Math.max(0, Math.round(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return h ? h + ':' + pad(m) + ':' + pad(s) : pad(m) + ':' + pad(s);
  }
  /** Epoch ms -> "HH:MM:SS" in the fixed display time zone. */
  function clockTime(ms) {
    try {
      return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(ms));
    } catch (e) { return new Date(ms).toISOString().slice(11, 19) + 'Z'; }
  }
  /** Epoch ms -> "2026-12-05 21:32:10 AST (UTC+03:00)". */
  function fullStamp(ms) {
    try {
      const d = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
      return d + ' ' + clockTime(ms) + ' ' + TZ_LABEL;
    } catch (e) { return new Date(ms).toISOString(); }
  }

  return { createClock, mmss, clockTime, fullStamp, TZ, TZ_LABEL, SIM_SPEEDS };
});
