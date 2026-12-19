'use client';
/*
  Meeting recorder for AI Minutes of Meeting.

  The audio is NOT kept. A fresh recording is started every 30 seconds; each piece is written to
  this browser's storage (IndexedDB), sent for transcription, and deleted from the phone as soon
  as its text is saved. Only the text is stored on the server.

  If the tab closes, the phone loses internet or the app crashes, pieces not yet transcribed stay
  on the phone and are sent the next time the page is open and online.

  A second, silent "clock" recorder emits an event every 30 seconds; those events keep firing
  while Chrome is minimised (normal timers are slowed down in background tabs). Its sound is thrown
  away.
*/

const DB = 'ah-mom';
const STORE = 'q';
export const SEG_SEC = 30; // one transcription piece
const PIECE_MS = SEG_SEC * 1000;

// ---------- tiny IndexedDB queue ----------
let dbp = null;
function db() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'key' });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode);
    const st = t.objectStore(STORE);
    let out;
    Promise.resolve(fn(st)).then((v) => (out = v));
    t.oncomplete = () => res(out);
    t.onerror = () => rej(t.error);
  });
}
const qPut = (item) => tx('readwrite', (st) => st.put(item));
const qDel = (key) => tx('readwrite', (st) => st.delete(key));
const qAll = () =>
  tx('readonly', (st) => new Promise((res) => {
    const r = st.getAll();
    r.onsuccess = () => res(r.result || []);
  }));

// ---------- uploader ----------
const listeners = new Set();
let pending = {}; // meeting -> count waiting
let lastError = '';
let uploading = false;
let retryTimer = null;
const prevText = {}; // meeting -> last transcript words (helps the next minute)

function emit() {
  listeners.forEach((f) => f());
}
export function subscribe(f) {
  listeners.add(f);
  return () => listeners.delete(f);
}
export function queueInfo(meeting) {
  return { pending: meeting ? pending[meeting] || 0 : Object.values(pending).reduce((a, b) => a + b, 0), lastText: meeting ? prevText[meeting] || '' : '', error: lastError, online: typeof navigator === 'undefined' ? true : navigator.onLine };
}

async function recount() {
  const all = await qAll().catch(() => []);
  const p = {};
  all.forEach((x) => {
    if (x.kind !== 's') return;
    p[x.meeting] = (p[x.meeting] || 0) + 1;
  });
  pending = p;
  emit();
  return all;
}

async function send(item) {
  const fd = new FormData();
  fd.append('meeting', item.meeting);
  fd.append('idx', String(item.idx));
  fd.append('file', item.blob, `seg-${item.idx}.webm`);
  const url = '/api/mom/transcribe';
  if (item.context) fd.append('context', item.context);
  if (prevText[item.meeting]) fd.append('prev', prevText[item.meeting]);
  let r;
  try {
    r = await fetch(url, { method: 'POST', body: fd });
  } catch {
    throw new Error('Cannot reach the server right now — the minutes wait on this phone and upload by themselves');
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(d.error || `Upload failed (${r.status})`);
    e.fatal = r.status === 400 && /meeting id|Bad audio|Bad segment/.test(d.error || '');
    throw e;
  }
  if (d.text) prevText[item.meeting] = d.text.slice(-300);
}

export async function kick() {
  if (uploading || typeof window === 'undefined') return;
  uploading = true;
  clearTimeout(retryTimer);
  try {
    let items = await recount();
    // old builds also queued raw audio pieces ('a'); those are no longer uploaded
    for (const x of items.filter((i) => i.kind !== 's')) await qDel(x.key);
    items = items.filter((i) => i.kind === 's').sort((a, b) => (a.meeting === b.meeting ? a.idx - b.idx : a.at - b.at));
    for (const item of items) {
      try {
        await send(item);
        await qDel(item.key);
        lastError = '';
      } catch (e) {
        if (e.fatal) {
          await qDel(item.key);
          continue;
        }
        lastError = navigator.onLine ? e.message : 'No internet — saved on this device, will upload automatically';
        break;
      }
      pending[item.meeting] = Math.max(0, (pending[item.meeting] || 1) - 1);
      emit();
    }
    items = await recount();
    if (items.length) retryTimer = setTimeout(kick, lastError ? 15000 : 4000);
  } finally {
    uploading = false;
    emit();
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => kick());
}

// Wait until everything of one meeting is uploaded (or give up after maxMs)
export async function flush(meeting, maxMs = 120000) {
  const t0 = Date.now();
  for (;;) {
    await kick();
    const left = (await qAll().catch(() => [])).filter((x) => x.meeting === meeting && x.kind === 's').length;
    if (!left) return true;
    if (Date.now() - t0 > maxMs || (lastError && !navigator.onLine)) return false;
    await new Promise((r) => setTimeout(r, 2500));
  }
}

// ---------- recorder ----------
function pickMime() {
  const opts = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  return opts.find((m) => window.MediaRecorder?.isTypeSupported?.(m)) || '';
}

export function recordingSupported() {
  return typeof window !== 'undefined' && !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder && window.indexedDB);
}

let active = null; // the one running recording

export function current() {
  return active;
}

export async function startRecording({ meeting, record = null, context = '', onTick }) {
  if (active) throw new Error('A meeting is already being recorded');
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
  } catch {
    throw new Error('Microphone permission denied — tap the 🔒 icon in the address bar and allow the microphone');
  }
  const mime = pickMime();
  const opts = { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 };
  const clockOpts = { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 6000 };
  const st = {
    meeting,
    record,
    context,
    stream,
    state: 'recording',
    sIdx: 0,
    pieces: 0,
    activeMs: 0,
    since: Date.now(),
    level: 0,
    cont: null,
    seg: null,
    segChunks: [],
    wake: null,
  };

  const enqueue = (kind, idx, blob) =>
    qPut({ key: `${meeting}|${kind}|${idx}`, meeting, kind, idx, blob, context, at: Date.now() })
      .then(() => kick())
      .catch(() => {});

  const startSeg = () => {
    const chunks = [];
    const r = new MediaRecorder(stream, opts);
    const idx = st.sIdx++;
    r.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
    r.onstop = () => {
      const blob = new Blob(chunks, { type: r.mimeType || 'audio/webm' });
      if (blob.size > 0) enqueue('s', idx, blob);
    };
    r.start();
    return r;
  };

  // silent clock: its 30-second events drive the segments (its sound is discarded)
  st.cont = new MediaRecorder(stream, clockOpts);
  st.cont.ondataavailable = () => {
    st.pieces++;
    if (st.state === 'recording') {
      // next piece: start the new segment first, then close the old one (no gap)
      const old = st.seg;
      st.seg = startSeg();
      try {
        old?.stop();
      } catch {}
    }
    onTick?.(st);
  };
  st.cont.start(PIECE_MS);
  st.seg = startSeg();

  // live mic level for the waveform
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    const an = ac.createAnalyser();
    an.fftSize = 512;
    ac.createMediaStreamSource(stream).connect(an);
    const data = new Uint8Array(an.fftSize);
    st.levelFn = () => {
      an.getByteTimeDomainData(data);
      let s = 0;
      for (let i = 0; i < data.length; i++) s += ((data[i] - 128) / 128) ** 2;
      return Math.min(1, Math.sqrt(s / data.length) * 5);
    };
    st.ac = ac;
  } catch {}

  const wake = async () => {
    try {
      if (document.visibilityState === 'visible' && navigator.wakeLock && st.state !== 'stopped') st.wake = await navigator.wakeLock.request('screen');
    } catch {}
  };
  wake();
  st.onVis = () => wake();
  document.addEventListener('visibilitychange', st.onVis);
  st.onLeave = (e) => {
    e.preventDefault();
    e.returnValue = '';
  };
  window.addEventListener('beforeunload', st.onLeave);

  active = st;
  emit();
  return st;
}

export function elapsedMs(st = active) {
  if (!st) return 0;
  return st.activeMs + (st.state === 'recording' ? Date.now() - st.since : 0);
}

export function pauseRecording() {
  const st = active;
  if (!st || st.state !== 'recording') return;
  st.activeMs += Date.now() - st.since;
  st.state = 'paused';
  try {
    st.cont.pause();
    st.seg.pause();
  } catch {}
  emit();
}

export function resumeRecording() {
  const st = active;
  if (!st || st.state !== 'paused') return;
  st.since = Date.now();
  st.state = 'recording';
  try {
    st.cont.resume();
    st.seg.resume();
  } catch {}
  emit();
}

// Stops and returns { meeting, durationMs, pieces }. Uploads continue in the background.
export async function stopRecording() {
  const st = active;
  if (!st) return null;
  const durationMs = elapsedMs(st);
  st.state = 'stopped';
  const done = (r) =>
    new Promise((res) => {
      if (!r || r.state === 'inactive') return res();
      const prev = r.onstop;
      r.onstop = (e) => {
        try {
          prev?.(e);
        } catch {}
        setTimeout(res, 50);
      };
      try {
        r.stop();
      } catch {
        res();
      }
    });
  await Promise.all([done(st.cont), done(st.seg)]);
  st.stream.getTracks().forEach((t) => t.stop());
  try {
    st.ac?.close();
    st.wake?.release();
  } catch {}
  document.removeEventListener('visibilitychange', st.onVis);
  window.removeEventListener('beforeunload', st.onLeave);
  active = null;
  emit();
  kick();
  return { meeting: st.meeting, record: st.record, durationMs, pieces: st.sIdx };
}

// ---------- downloads ----------
export function saveBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 1500);
}
