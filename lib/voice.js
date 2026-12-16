'use client';
// Browser voice engine.
//  - Listening: records the microphone, detects when the person stops talking,
//    then sends the audio to /api/stt (ElevenLabs Scribe, automatic language detection).
//  - Speaking: /api/tts (ElevenLabs, only the voice ID saved in Settings).

export const LANGS = {
  en: { label: 'English' },
  hi: { label: 'हिंदी' },
  gu: { label: 'ગુજરાતી' },
};

let audioCtx = null;
let outAnalyser = null;
let currentAudio = null;
let currentResolve = null;

let micStream = null;
let micAnalyser = null;
let micData = null;
let listening = false;

export function unlockAudio() {
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      outAnalyser = audioCtx.createAnalyser();
      outAnalyser.fftSize = 256;
      outAnalyser.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch {}
}

// Mic level clock that keeps running when the tab is hidden or minimised.
// Browsers slow down setInterval in background tabs to once a second, which would make the
// agent miss the end of a sentence. An AudioWorklet runs on the audio thread and is not slowed.
const WORKLET_SRC = `class AhLevel extends AudioWorkletProcessor{constructor(){super();this.s=0;this.n=0}process(inputs){const ch=inputs[0]&&inputs[0][0];if(ch){for(let i=0;i<ch.length;i++)this.s+=ch[i]*ch[i];this.n+=ch.length}if(this.n>=1920){this.port.postMessage(Math.sqrt(this.s/this.n));this.s=0;this.n=0}return true}}registerProcessor('ah-level',AhLevel);`;
let workletOn = false;
let workletLevel = 0;
const tickers = new Set();

async function startWorklet(src) {
  try {
    if (!audioCtx?.audioWorklet || typeof AudioWorkletNode === 'undefined') return;
    const url = URL.createObjectURL(new Blob([WORKLET_SRC], { type: 'application/javascript' }));
    await audioCtx.audioWorklet.addModule(url);
    const node = new AudioWorkletNode(audioCtx, 'ah-level');
    const mute = audioCtx.createGain();
    mute.gain.value = 0;
    src.connect(node);
    node.connect(mute);
    mute.connect(audioCtx.destination);
    node.port.onmessage = (e) => {
      workletLevel = e.data;
      tickers.forEach((f) => f());
    };
    workletOn = true;
  } catch {
    workletOn = false;
  }
}

function micLevel() {
  if (workletOn) return workletLevel;
  if (!micAnalyser) return 0;
  micAnalyser.getFloatTimeDomainData(micData);
  let s = 0;
  for (let i = 0; i < micData.length; i++) s += micData[i] * micData[i];
  return Math.sqrt(s / micData.length);
}

// Level 0..1 for the animated orb (agent voice while speaking, mic while listening)
export function getLevel() {
  if (currentAudio && outAnalyser) {
    const arr = new Uint8Array(outAnalyser.frequencyBinCount);
    outAnalyser.getByteFrequencyData(arr);
    let sum = 0;
    for (let i = 0; i < arr.length; i++) sum += arr[i];
    return Math.min(1, (sum / arr.length / 255) * 2.2);
  }
  if (listening) return Math.min(1, micLevel() * 6);
  return 0;
}

export function stopSpeaking() {
  if (currentAudio) {
    try {
      currentAudio.pause();
    } catch {}
    currentAudio = null;
  }
  if (currentResolve) {
    const r = currentResolve;
    currentResolve = null;
    r();
  }
}

function playBlob(blob) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(blob);
    const a = new Audio(url);
    currentAudio = a;
    currentResolve = resolve;
    try {
      unlockAudio();
      audioCtx.createMediaElementSource(a).connect(outAnalyser);
    } catch {}
    const done = () => {
      URL.revokeObjectURL(url);
      if (currentAudio === a) currentAudio = null;
      if (currentResolve === resolve) currentResolve = null;
      resolve();
    };
    a.onended = done;
    a.onerror = done;
    a.play().catch(done);
  });
}

// Stream an audio URL: playback starts as soon as the first bytes arrive
function playUrl(url) {
  return new Promise((resolve, reject) => {
    const a = new Audio();
    a.preload = 'auto';
    currentAudio = a;
    currentResolve = resolve;
    try {
      unlockAudio();
      audioCtx.createMediaElementSource(a).connect(outAnalyser);
    } catch {}
    let started = false;
    const done = () => {
      if (currentAudio === a) currentAudio = null;
      if (currentResolve === resolve) currentResolve = null;
      resolve();
    };
    a.onplaying = () => (started = true);
    a.onended = done;
    a.onerror = () => {
      if (currentAudio === a) currentAudio = null;
      if (currentResolve === resolve) currentResolve = null;
      if (started) return resolve();
      reject(new Error('stream-failed'));
    };
    a.src = url;
    a.play().catch(() => {});
  });
}

async function voiceError(clean) {
  // Ask again with POST only to read the error message
  try {
    const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clean.slice(0, 20) }) });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      return d.error || 'Voice could not be played';
    }
  } catch {}
  return 'Voice could not be played — check your internet connection';
}

// Speak with the ElevenLabs voice (streamed). Throws an Error with a clear message if it fails.
export async function speak(text) {
  stopSpeaking();
  const clean = String(text || '').replace(/[*#_`>]/g, '').trim();
  if (!clean) return;
  const url = '/api/tts?t=' + encodeURIComponent(clean) + '&r=' + Date.now();
  if (url.length < 7000) {
    try {
      return await playUrl(url);
    } catch {
      throw new Error(await voiceError(clean));
    }
  }
  // very long text: POST and play when downloaded
  const r = await fetch('/api/tts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: clean }) });
  if (r.status === 204) return;
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    throw new Error(d.error || 'Voice could not be played');
  }
  return playBlob(await r.blob());
}

export function speechSupported() {
  return typeof window !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
}

async function getMic() {
  if (micStream && micStream.active) return micStream;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch {
    throw new Error('Microphone permission denied — click the 🔒 icon in the address bar and allow the microphone');
  }
  unlockAudio();
  const src = audioCtx.createMediaStreamSource(micStream);
  micAnalyser = audioCtx.createAnalyser();
  micAnalyser.fftSize = 1024;
  micData = new Float32Array(micAnalyser.fftSize);
  src.connect(micAnalyser);
  await startWorklet(src);
  return micStream;
}

function pickMime() {
  const opts = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return opts.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
}

/*
  Listen once. Resolves { text, lang } after the speaker goes quiet.
  lang is detected automatically: 'en' | 'hi' | 'gu'.
*/
export function listen({ silenceMs = 750, noSpeechMs = 10000, maxMs = 90000, onState } = {}) {
  let resolveFn;
  let rejectFn;
  const promise = new Promise((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  let rec = null;
  let timer = null;
  let aborted = false;
  let done = false;
  const chunks = [];
  let hadSpeech = false;

  let tick = null;
  const cleanup = () => {
    clearInterval(timer);
    if (tick) tickers.delete(tick);
    listening = false;
  };

  const finish = (withSpeech) => {
    if (done) return;
    done = true;
    hadSpeech = withSpeech;
    cleanup();
    try {
      if (rec && rec.state !== 'inactive') rec.stop();
      else onStop();
    } catch {
      onStop();
    }
  };

  const onStop = async () => {
    if (aborted) return;
    const blob = new Blob(chunks, { type: rec?.mimeType || 'audio/webm' });
    if (!hadSpeech || blob.size < 2500) return resolveFn({ text: '', lang: null });
    onState?.('transcribing');
    try {
      const fd = new FormData();
      fd.append('audio', blob, 'speech.webm');
      const r = await fetch('/api/stt', { method: 'POST', body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Could not understand the audio');
      resolveFn({ text: d.text || '', lang: d.lang || 'en' });
    } catch (e) {
      rejectFn(e);
    }
  };

  (async () => {
    let stream;
    try {
      stream = await getMic();
    } catch (e) {
      return rejectFn(e);
    }
    if (aborted) return;
    const mime = pickMime();
    rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    rec.ondataavailable = (e) => e.data && e.data.size && chunks.push(e.data);
    rec.onstop = onStop;
    rec.start(100);
    listening = true;
    onState?.('listening');

    const started = Date.now();
    let floor = 0;
    let samples = 0;
    let speechMs = 0;
    let lastVoice = 0;
    let speaking = false;
    let last = Date.now();
    tick = () => {
      if (done) return;
      const now = Date.now();
      const dt = Math.min(200, now - last);
      last = now;
      const lvl = micLevel();
      if (now - started < 250) {
        floor = (floor * samples + lvl) / (samples + 1);
        samples++;
        return;
      }
      const threshold = Math.max(0.018, floor * 2.8);
      if (lvl > threshold) {
        if (!speaking) onState?.('speech');
        speaking = true;
        lastVoice = now;
        speechMs += dt;
      } else if (!speaking) {
        floor = floor * 0.98 + lvl * 0.02; // slowly track room noise
      }
      if (speaking && now - lastVoice > silenceMs) {
        if (speechMs >= 300) return finish(true);
        speaking = false; // a short noise (cough, click) — keep listening
        speechMs = 0;
        onState?.('listening');
      }
      if (!speaking && speechMs === 0 && now - started > noSpeechMs) return finish(false);
      if (now - started > maxMs) return finish(speechMs >= 350);
    };
    if (workletOn) tickers.add(tick);
    else timer = setInterval(tick, 40);
  })();

  return {
    promise,
    stop: () => finish(true),
    abort: () => {
      if (done) return;
      aborted = true;
      done = true;
      cleanup();
      try {
        rec?.stop();
      } catch {}
      resolveFn({ text: '', lang: null });
    },
  };
}
