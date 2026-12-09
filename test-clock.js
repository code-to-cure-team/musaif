/* Clock tests: LIVE is real time and locked; SIMULATION is accelerated only when explicitly chosen. */
(function (root, factory) {
  const api = factory(typeof require === 'function' ? require('../src/events/clock.js') : root.MUSAIF.clock);
  (root.MUSAIF = root.MUSAIF || {}).testClock = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (C) {
  'use strict';
  function run() {
    const out = [];
    const check = (name, fn) => { try { fn(); out.push({ name, ok: true }); } catch (e) { out.push({ name, ok: false, err: e.message }); } };
    const fake = () => { let r = 0, w = 1700000000000; return { realNow: () => r, wallNow: () => w + r, adv: (ms) => { r += ms; } }; };

    check('LIVE mode advances exactly with real time', () => {
      const f = fake(); const c = C.createClock({ mode: 'live', realNow: f.realNow, wallNow: f.wallNow });
      const a = c.now(); f.adv(60000); if (c.now() - a !== 60000) throw new Error('drift ' + (c.now() - a));
    });
    check('LIVE mode ignores a requested speed at creation', () => {
      const c = C.createClock({ mode: 'live', speed: 10 }); if (c.speed !== 1) throw new Error('speed ' + c.speed);
    });
    check('LIVE mode refuses setSpeed()', () => {
      const c = C.createClock({ mode: 'live' }); let threw = false; try { c.setSpeed(10); } catch (e) { threw = true; }
      if (!threw) throw new Error('setSpeed accepted in LIVE');
    });
    check('SIMULATION x10: 6 real seconds = 60 clock seconds', () => {
      const f = fake(); const c = C.createClock({ mode: 'simulation', realNow: f.realNow, wallNow: f.wallNow }); c.setSpeed(10);
      const a = c.now(); f.adv(6000); if (c.now() - a !== 60000) throw new Error('got ' + (c.now() - a));
    });
    check('Switching SIMULATION -> LIVE snaps back to real wall time at x1', () => {
      const f = fake(); const c = C.createClock({ mode: 'simulation', realNow: f.realNow, wallNow: f.wallNow }); c.setSpeed(30); f.adv(10000);
      c.setMode('live'); if (c.speed !== 1) throw new Error('speed'); if (c.now() !== f.wallNow()) throw new Error('not snapped');
    });
    check('Display time zone is explicit (Asia/Riyadh, UTC+03:00)', () => {
      const s = C.fullStamp(Date.UTC(2026, 11, 5, 18, 0, 0)); if (!/21:00:00 AST \(UTC\+03:00\)/.test(s)) throw new Error(s);
    });
    return out;
  }
  return { run };
});
