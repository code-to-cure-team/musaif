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

    /* ---------------- speech-to-text adapters ---------------- */
    function sttAvailable() { return !!SR; }
    function startWebSpeech() {
      sttFatal = false;
      rec = new SR();
      rec.continuous = true; rec.interimResults = true; rec.maxAlternatives = 1; rec.lang = lang;
      rec.onstart = () => setStt('listening');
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
        if (e.error === 'no-speech' || e.error === 'aborted') return;
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { wantListen = false; setStt('denied', 'Speech recognition permission was denied.'); return; }
        const msg = { network: 'Speech service unreachable (network). Use typed entry or the simulation.', 'audio-capture': 'The speech engine could not access the microphone.', 'language-not-supported': 'This recognition language is not supported by the browser.' }[e.error];
        if (e.error === 'network' && wantListen && retries < MAX_RETRY) {
          // the browser's speech service dropped: retry a few times with a growing pause, and say so on screen
          retries++; sttFatal = true; setStt('reconnecting', 'Speech service connection lost. Retrying (' + retries + '/' + MAX_RETRY + ')…');
          setTimeout(() => { if (!wantListen) return; sttFatal = false; try { rec.start(); } catch (x) { /* will report */ } }, 1500 * retries);
          return;
        }
        if (msg) sttFatal = true;   // do not retry in a loop; the level meter keeps working
        setStt('error', msg || ('Speech recognition error: ' + e.error));
      };
      rec.onend = () => {
        if (wantListen && stt !== 'denied' && !sttFatal) { try { rec.start(); return; } catch (e) { /* fall through */ } }
        if (stt !== 'error' && stt !== 'denied' && stt !== 'reconnecting') setStt('off');
      };
      try { rec.start(); sttEngine = 'speech-webspeech'; } catch (e) { setStt('error', e.message); }
    }

    async function startListening(l) {
      if (l) lang = l;
      wantListen = true;
      const ok = await openAudio();               // permission + live level meter
      if (!ok) { wantListen = false; return false; }
      if (SR) startWebSpeech();
      else { setStt('unavailable', 'No speech-to-text engine in this browser.'); }
      return true;
    }
    function stopListening() {
      wantListen = false;
      if (rec) { try { rec.stop(); } catch (e) { /* ignore */ } rec = null; }
      fire('onPartial', '');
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
    function setLang(l) { lang = l; if (rec) { try { rec.lang = l; rec.stop(); } catch (e) { /* restarts in onend */ } } }

    return {
      startListening, stopListening, test, setLang,
      get capture() { return capture; }, get stt() { return stt; }, get listening() { return wantListen; },
      get sttSupported() { return sttAvailable(); }, get captureSupported() { return captureSupported; },
      get engine() { return sttEngine || (SR ? 'speech-webspeech' : null); },
    };
  }
  (root.MUSAIF = root.MUSAIF || {}).mic = { createMic, webSpeechAvailable: !!SR };
})(typeof window !== 'undefined' ? window : globalThis);
