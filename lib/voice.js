'use client';
// Browser-side voice engine: speech-to-text (free, built into Chrome/Edge)
// and text-to-speech (ElevenLabs / OpenAI via /api/tts, browser voice fallback).

export const LANGS = {
  en: { code: 'en-IN', label: 'English', short: 'EN' },
  hi: { code: 'hi-IN', label: 'हिंदी', short: 'HI' },
  gu: { code: 'gu-IN', label: 'ગુજરાતી', short: 'GU' },
};

let audioCtx = null;
let analyser = null;
let currentAudio = null;
let currentResolve = null;
let speakingSynth = false;
let fakeLevel = 0;

export function unlockAudio() {
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      analyser.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch {}
}

export function getLevel() {
  if (speakingSynth) {
    fakeLevel = 0.25 + Math.abs(Math.sin(Date.now() / 120)) * 0.35 * Math.random();
    return fakeLevel;
  }
  if (!analyser || !currentAudio) return 0;
  const arr = new Uint8Array(analyser.frequencyBinCount);
  analyser.getByteFrequencyData(arr);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  return Math.min(1, (sum / arr.length / 255) * 2.2);
}

export function stopSpeaking() {
  if (currentAudio) {
    try {
      currentAudio.pause();
    } catch {}
    currentAudio = null;
  }
  if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel();
  speakingSynth = false;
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
      const src = audioCtx.createMediaElementSource(a);
      src.connect(analyser);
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

function pickVoice(code) {
  const voices = window.speechSynthesis?.getVoices?.() || [];
  const base = code.split('-')[0];
  return (
    voices.find((v) => v.lang === code && /google|natural|online/i.test(v.name)) ||
    voices.find((v) => v.lang === code) ||
    voices.find((v) => v.lang?.startsWith(base)) ||
    null
  );
}

function browserSpeak(text, lang) {
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    if (!synth) return resolve();
    const code = LANGS[lang]?.code || 'en-IN';
    const chunks = text.match(/[^.!?।]+[.!?।]*/g) || [text];
    let i = 0;
    speakingSynth = true;
    currentResolve = resolve;
    const next = () => {
      if (!speakingSynth) return;
      if (i >= chunks.length) {
        speakingSynth = false;
        currentResolve = null;
        return resolve();
      }
      const u = new SpeechSynthesisUtterance(chunks[i++].trim());
      u.lang = code;
      const v = pickVoice(code);
      if (v) u.voice = v;
      u.rate = 1;
      u.pitch = 1.05;
      u.onend = next;
      u.onerror = next;
      synth.speak(u);
    };
    next();
  });
}

export let lastTtsEngine = '';

export async function speak(text, lang = 'en', opts = {}) {
  stopSpeaking();
  const clean = String(text || '').replace(/[*#_`>]/g, '').trim();
  if (!clean) return;
  try {
    const r = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: clean, lang, voice: opts.voice }),
    });
    if (r.status === 200) {
      lastTtsEngine = r.headers.get('x-tts') || 'cloud';
      const blob = await r.blob();
      if (blob.size > 200) return playBlob(blob);
    }
  } catch {}
  lastTtsEngine = 'browser';
  return browserSpeak(clean, lang);
}

export function speechSupported() {
  return typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

// Listen once. Resolves with the final text after the speaker goes silent.
export function listen(lang = 'en', { onInterim, silenceMs = 1600, maxMs = 90000, noSpeechMs = 9000 } = {}) {
  const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  let rec = null;
  let finished = false;
  let resolveFn;
  let rejectFn;
  const promise = new Promise((res, rej) => {
    resolveFn = res;
    rejectFn = rej;
  });
  if (!SR) {
    rejectFn(new Error('Voice input needs Google Chrome or Microsoft Edge'));
    return { promise, stop() {}, abort() {} };
  }
  let finalText = '';
  let interimText = '';
  let silenceTimer = null;
  let started = Date.now();
  const finish = (txt) => {
    if (finished) return;
    finished = true;
    clearTimeout(silenceTimer);
    clearTimeout(maxTimer);
    clearTimeout(noSpeechTimer);
    try {
      rec.stop();
    } catch {}
    resolveFn(txt.trim());
  };
  const maxTimer = setTimeout(() => finish(finalText + ' ' + interimText), maxMs);
  const noSpeechTimer = setTimeout(() => {
    if (!finalText && !interimText) finish('');
  }, noSpeechMs);

  rec = new SR();
  rec.lang = LANGS[lang]?.code || 'en-IN';
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += ' ' + r[0].transcript;
      else interim += r[0].transcript;
    }
    interimText = interim;
    onInterim?.((finalText + ' ' + interim).trim());
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(() => finish(finalText + ' ' + interimText), silenceMs);
  };
  rec.onerror = (e) => {
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      finished = true;
      clearTimeout(maxTimer);
      clearTimeout(noSpeechTimer);
      rejectFn(new Error('Microphone permission denied — allow the mic in the browser address bar'));
    } else if (e.error === 'no-speech' || e.error === 'aborted') {
      // handled in onend
    }
  };
  rec.onend = () => {
    if (finished) return;
    // Chrome sometimes stops early; restart if we still have time and nothing heard
    if (!finalText && !interimText && Date.now() - started < noSpeechMs) {
      try {
        rec.start();
        return;
      } catch {}
    }
    finish(finalText + ' ' + interimText);
  };
  try {
    rec.start();
  } catch (e) {
    rejectFn(e);
  }
  return {
    promise,
    stop: () => finish(finalText + ' ' + interimText),
    abort: () => {
      if (finished) return;
      finished = true;
      clearTimeout(silenceTimer);
      clearTimeout(maxTimer);
      clearTimeout(noSpeechTimer);
      try {
        rec.abort();
      } catch {}
      resolveFn('');
    },
  };
}
