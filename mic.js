/*
 * Musa’if / inputs/mic.js
 * Real microphone input. Two separate layers, each with its own visible state:
 *   1. Audio capture  – getUserMedia + Web Audio analyser. Drives a REAL input-level meter.
 *      States: off | requesting | live | denied | error | unavailable
 *   2. Speech-to-text – adapters, chosen in this order:
 *        a) Web Speech API (SpeechRecognition / webkitSpeechRecognition), e.g. Chrome, Edge.
 *           Note: in Chrome the audio is processed by Google's speech service (network).
 *        b) none – state 'unavailable'; typed entry and simulation stay available.
 *      States: off | listening | transcribing | error | denied | unavailable
 * Nothing here is faked: if a layer is missing, it says so.
 */
(function (root) {
  'use strict';
  const SR = root.SpeechRecognition || root.webkitSpeechRecognition || null;

  function createMic(cb) {
    cb = cb || {};
    const fire = (k, ...a) => { try { cb[k] && cb[k](...a); } catch (e) { /* ui errors never break capture */ } };
    let stream = null, ctx = null, analyser = null, raf = 0, buf = null;
    let capture = 'off', stt = 'off', rec = null, wantListen = false, sttFatal = false, lang = 'en-US', sttEngine = null, retries = 0;
    const MAX_RETRY = 4;

    const setCapture = (s, detail) => { capture = s; fire('onCapture', s, detail); };
    const setStt = (s, detail) => { stt = s; fire('onStt', s, detail); };

    const captureSupported = !!(root.navigator && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    if (!captureSupported) capture = 'unavailable';

    /* ---------------- audio capture + level meter ---------------- */
    async function openAudio() {
      if (!captureSupported) { setCapture('unavailable', 'This browser does not expose navigator.mediaDevices.getUserMedia (an https or localhost page is required).'); return false; }
      if (stream) return true;
      setCapture('requesting');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        const denied = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError');
        setCapture(denied ? 'denied' : 'error', (e && (e.name + ': ' + e.message)) || 'Microphone could not be opened');
        return false;
      }
      try {
        ctx = new (root.AudioContext || root.webkitAudioContext)();
        const src = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser(); analyser.fftSize = 512; src.connect(analyser);
        buf = new Uint8Array(analyser.fftSize);
      } catch (e) { /* level meter unavailable, capture still live */ }
      stream.getAudioTracks().forEach((tr) => tr.addEventListener('ended', () => { closeAudio(); setCapture('error', 'Microphone disconnected'); }));
      setCapture('live', stream.getAudioTracks()[0] ? stream.getAudioTracks()[0].label : '');
      const loop = () => {
        if (!analyser) return;
        analyser.getByteTimeDomainData(buf);
        let sum = 0; for (let i = 0; i < buf.length; i++) { const v = (buf[i] - 128) / 128; sum += v * v; }
        fire('onLevel', Math.min(1, Math.sqrt(sum / buf.length) * 4));
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
      return true;
    }
    function closeAudio() {
      cancelAnimationFrame(raf); raf = 0;
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
      stream = null; analyser = null;
      if (ctx) { try { ctx.close(); } catch (e) { /* ignore */ } ctx = null; }
      fire('onLevel', 0);
      if (capture !== 'unavailable') setCapture('off');
    }

    /* ---------------- speech-to-text (Web Speech API) ----------------
     * The recogniser opens the microphone itself. We deliberately do NOT hold a second getUserMedia stream while it
     * runs: on some systems two capture sessions make the recogniser fail with 'audio-capture'. The level meter is
     * replaced by the recogniser's own sound/speech events while listening.
     * States: off | requesting | listening | transcribing | reconnecting | denied | nodevice | service | error | unavailable */
    function sttAvailable() { return !!SR; }
    const GUIDE = {
      denied: 'Microphone permission is blocked for this page. In Chrome: click the icon left of the address bar → Site settings → Microphone → Allow, then press Listen again.',
      service: 'This browser does not allow its speech service here (for example Brave, a managed/kiosk profile, or a page opened as a local file). Use Chrome or Edge on the https site.',
      nodevice: 'No working microphone was found, or another app is using it. Check the input device in system settings, close other apps using the mic, then press Listen again.',
      network: 'The browser’s speech service cannot be reached (it needs internet). Typed entry still works.',
    };
    function fail(state, why) { wantListen = false; sttFatal = true; if (rec) { try { rec.abort(); } catch (e) { /* ignore */ } } rec = null; setStt(state, why); }
    function startWebSpeech() {
      sttFatal = false;
      rec = new SR();
      rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1; rec.lang = lang;
      setStt('requesting', 'Waiting for the browser to open the microphone…');
      rec.onaudiostart = () => setStt('listening');        // only now is audio really flowing
      rec.onstart = () => { if (stt === 'requesting') setStt('requesting', 'Recogniser started, waiting for audio…'); };
      rec.onsoundstart = () => fire('onLevel', 0.6);
      rec.onsoundend = () => fire('onLevel', 0);
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i], alt = r[0];
          retries = 0;
          if (r.isFinal) { setStt('listening'); fire('onPartial', ''); fire('onFinal', alt.transcript, typeof alt.confidence === 'number' && alt.confidence > 0 ? alt.confidence : null, 'speech-webspeech'); }
          else interim += alt.transcript;
        }
        if (interim) { setStt('transcribing'); fire('onPartial', interim); }
      };
      rec.onerror = (e) => {
        lastError = e.error;
        if (e.error === 'no-speech' || e.error === 'aborted') return;            // normal: onend restarts
        if (e.error === 'not-allowed') return fail('denied', GUIDE.denied);
        if (e.error === 'service-not-allowed') return fail('service', GUIDE.service);
        if (e.error === 'audio-capture') return fail('nodevice', GUIDE.nodevice);
        if (e.error === 'network' && wantListen && retries < MAX_RETRY) {
          retries++; sttFatal = true; setStt('reconnecting', 'Speech service connection lost. Retrying (' + retries + '/' + MAX_RETRY + ')…');
          setTimeout(() => { if (!wantListen || !rec) return; sttFatal = false; try { rec.start(); } catch (x) { /* reported by onerror */ } }, 1500 * retries);
          return;
        }
        if (e.error === 'network') return fail('error', GUIDE.network);
        if (e.error === 'language-not-supported') return fail('error', 'The speech service does not support ' + lang + ' in this browser.');
        fail('error', 'Speech recognition error: ' + e.error);
      };
      rec.onend = () => {
        if (wantListen && !sttFatal && rec) { try { rec.start(); return; } catch (e) { /* fall through */ } }
        if (['denied', 'nodevice', 'service', 'error', 'reconnecting', 'unavailable'].indexOf(stt) < 0) setStt('off');
      };
      try { rec.start(); sttEngine = 'speech-webspeech'; } catch (e) { fail('error', 'Could not start speech recognition: ' + e.message); }
    }
    let lastError = null;
    async function permissionState() {
      try { if (navigator.permissions && navigator.permissions.query) return (await navigator.permissions.query({ name: 'microphone' })).state; } catch (e) { /* not supported (Safari/Firefox) */ }
      return 'unknown';
    }
    async function startListening(l) {
      if (l) lang = l;
      if (!SR) { setStt('unavailable', 'This browser has no speech recognition (Web Speech API). Use Chrome or Edge, or typed entry.'); return false; }
      if (wantListen && rec) return true;
      closeAudio();                                   // never compete with the recogniser for the microphone
      const perm = await permissionState();
      if (perm === 'denied') { setStt('denied', GUIDE.denied); return false; }
      wantListen = true; retries = 0;
      startWebSpeech();
      return true;
    }
    function stopListening() {
      wantListen = false;
      if (rec) { try { rec.stop(); } catch (e) { /* ignore */ } rec = null; }
      fire('onPartial', ''); fire('onLevel', 0);
      if (stt !== 'unavailable') setStt('off');
      closeAudio();
    }
    async function test(ms) {
      const ok = await openAudio(); if (!ok) return null;
      let peak = 0; const prev = cb.onLevel;
      cb.onLevel = (v) => { peak = Math.max(peak, v); prev && prev(v); };
      await new Promise((r) => setTimeout(r, ms || 3000));
      cb.onLevel = prev; closeAudio();
      return peak;
    }
    /* Diagnostic (only on an explicit click): context, API support, permission, devices, a 2-second level check.
       Stops listening first and stops every diagnostic track at the end. */
    async function diagnose() {
      const r = { secure: !!root.isSecureContext, protocol: root.location ? root.location.protocol : '', speechApi: !!SR,
        getUserMedia: captureSupported, permissionBefore: await permissionState(), devices: null, granted: false, error: null, peak: null, deviceLabel: null, lastSpeechError: lastError };
      const was = wantListen; if (was) stopListening();
      if (captureSupported) {
        let st = null;
        try {
          st = await navigator.mediaDevices.getUserMedia({ audio: true });
          r.granted = true; const tr = st.getAudioTracks()[0]; r.deviceLabel = tr ? tr.label : null;
          try {
            const c = new (root.AudioContext || root.webkitAudioContext)(), an = c.createAnalyser(); c.createMediaStreamSource(st).connect(an);
            const b = new Uint8Array(an.fftSize); let pk = 0; const t0 = Date.now();
            while (Date.now() - t0 < 2000) { an.getByteTimeDomainData(b); let sm = 0; for (let i = 0; i < b.length; i++) { const v = (b[i] - 128) / 128; sm += v * v; } pk = Math.max(pk, Math.sqrt(sm / b.length) * 4); await new Promise((q) => setTimeout(q, 100)); }
            r.peak = Math.min(1, pk); c.close();
          } catch (e) { /* level optional */ }
        } catch (e) { r.error = e.name + (e.message ? ': ' + e.message : ''); }
        finally { if (st) st.getTracks().forEach((t) => t.stop()); }
        try { r.devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput').length; } catch (e) { /* ignore */ }
      }
      r.permissionAfter = await permissionState();
      return r;
    }
    function setLang(l) { lang = l; if (rec) { try { rec.lang = l; rec.stop(); } catch (e) { /* restarts in onend */ } } }
    const ACTIVE = ['requesting', 'listening', 'transcribing', 'reconnecting'];

    return {
      startListening, stopListening, test, diagnose, setLang, GUIDE,
      get capture() { return capture; }, get stt() { return stt; }, get listening() { return wantListen && ACTIVE.indexOf(stt) >= 0; }, get lastError() { return lastError; },
      get sttSupported() { return sttAvailable(); }, get captureSupported() { return captureSupported; },
      get engine() { return sttEngine || (SR ? 'speech-webspeech' : null); },
    };
  }
  (root.MUSAIF = root.MUSAIF || {}).mic = { createMic, webSpeechAvailable: !!SR };
})(typeof window !== 'undefined' ? window : globalThis);
