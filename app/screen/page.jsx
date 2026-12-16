'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Shell, { apiFetch, useHub } from '@/components/Shell';
import Orb, { STATUS_TEXT } from '@/components/Orb';
import { useVoiceLoop } from '@/components/useVoiceLoop';
import { Conversation, Composer, fullDate, LangChip } from '@/components/ui';
import { unlockAudio } from '@/lib/voice';
import { grabFrame, screenShareSupported, shareKind, startScreenShare } from '@/lib/screen';

const LOOK_TEXT = {
  en: 'Look at my screen now. What do you see, and is anything wrong?',
  hi: 'अभी मेरी स्क्रीन देखो। क्या दिख रहा है, और कुछ गलत है क्या?',
  gu: 'હમણાં મારી સ્ક્રીન જુઓ. શું દેખાય છે, અને કંઈ ખોટું છે?',
};

const DOT = { idle: '#94a3b8', listening: '#22c55e', hearing: '#16a34a', thinking: '#f59e0b', speaking: '#6366f1', paused: '#ef4444' };

function FloatPanel({ v, sharing, lastReply, onLook, onTalk, onStop, onShare }) {
  const st = v.active || v.status === 'thinking' || v.status === 'speaking' ? v.status : v.status === 'paused' ? 'paused' : 'idle';
  return (
    <div className="sh-float">
      <div className="sh-float-top">
        <span className="sh-dot" style={{ background: DOT[st] || DOT.idle }} />
        <b>{STATUS_TEXT[st]?.[v.lang] || 'Ready'}</b>
        <span className={`sh-pill ${sharing ? 'on' : ''}`}>{sharing ? '● Screen shared' : 'Screen not shared'}</span>
      </div>
      <div className="sh-float-text">{v.interim && v.interim.length > 3 ? v.interim : lastReply || 'Talk to me about the problem on your screen.'}</div>
      <div className="sh-float-btns">
        {!sharing && <button className="btn btn-primary" onClick={onShare}>🖥 Share</button>}
        {v.status === 'speaking' ? (
          <button className="btn btn-soft" onClick={v.interrupt}>✋ Stop talking</button>
        ) : v.active ? (
          <button className="btn btn-soft" onClick={onStop}>⏸ Pause</button>
        ) : (
          <button className="btn btn-primary" onClick={onTalk}>🎙 Talk</button>
        )}
        <button className="btn btn-soft" onClick={onLook} disabled={!sharing || v.status === 'thinking'}>👁 Look</button>
      </div>
    </div>
  );
}

function ScreenHelper() {
  const { toast } = useHub();
  const [stream, setStream] = useState(null);
  const [kind, setKind] = useState('');
  const [shot, setShot] = useState(null);
  const [shotAt, setShotAt] = useState(0);
  const [pip, setPip] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [open, setOpen] = useState(null);
  const streamRef = useRef(null);
  const videoRef = useRef(null);
  const sharing = !!stream;

  const loadSessions = useCallback(() => apiFetch('/api/records?kind=screen_session').then((d) => setSessions(d.items.slice(0, 12))).catch(() => {}), []);
  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream || null;
  }, [stream]);

  const handler = useCallback(async (text, msgs, lang) => {
    let image = null;
    if (streamRef.current) {
      image = await grabFrame(streamRef.current, videoRef.current).catch(() => null);
      if (image) {
        setShot(image);
        setShotAt(Date.now());
      }
    }
    return apiFetch('/api/screen/turn', { body: { messages: msgs, lang, image, sharing: !!streamRef.current } });
  }, []);

  const v = useVoiceLoop({ handler, silenceMs: 800, noSpeechMs: 20000, onError: (m) => toast(m, 'error') });
  const lastReply = [...v.messages].reverse().find((m) => m.role === 'assistant')?.content || '';

  const stopShare = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setStream(null);
  }, []);

  const share = async () => {
    unlockAudio();
    try {
      const s = await startScreenShare();
      streamRef.current = s;
      setStream(s);
      setKind(shareKind(s));
      s.getVideoTracks()[0].addEventListener('ended', () => {
        streamRef.current = null;
        setStream(null);
        toast('Screen sharing stopped', 'info');
      });
      if (shareKind(s) !== 'Entire screen') toast('Tip: choose "Entire screen" so I can follow you into other apps and tabs', 'info');
      if (!v.active && v.status !== 'thinking' && v.status !== 'speaking') v.start({ agentFirst: true });
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  const talk = () => (v.status === 'paused' || v.messages.length ? v.resume() : v.start({ agentFirst: true }));
  const look = () => v.sendText(LOOK_TEXT[v.lang] || LOOK_TEXT.en);

  const saveSession = useCallback(async () => {
    const msgs = v.messages.filter((m) => m.content);
    if (!msgs.some((m) => m.role === 'user')) return;
    const first = msgs.find((m) => m.role === 'user')?.content || 'Screen help';
    await apiFetch('/api/records', { body: { kind: 'screen_session', data: { title: first.slice(0, 80), messages: msgs.map(({ role, content }) => ({ role, content })) } } }).catch(() => {});
    loadSessions();
  }, [v.messages, loadSessions]);

  const endSession = async () => {
    v.stop();
    await saveSession();
    v.reset();
    setShot(null);
    stopShare();
    pip?.close();
  };

  const openFloat = async () => {
    if (!window.documentPictureInPicture) return toast('Floating window needs Google Chrome or Microsoft Edge (version 116 or newer)', 'error');
    try {
      const w = await window.documentPictureInPicture.requestWindow({ width: 380, height: 330 });
      document.querySelectorAll('link[rel="stylesheet"], style').forEach((n) => w.document.head.appendChild(n.cloneNode(true)));
      w.document.body.className = 'sh-float-body';
      w.document.title = 'AI Screen Helper';
      w.addEventListener('pagehide', () => setPip(null));
      setPip(w);
    } catch (e) {
      toast('Could not open the floating window: ' + e.message, 'error');
    }
  };

  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    },
    []
  );

  const orbStatus = v.active || v.status === 'thinking' || v.status === 'speaking' ? v.status : v.status === 'paused' ? 'paused' : 'idle';

  return (
    <div className="sh-grid">
      {/* LEFT: shared screen */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
        <div className="card sh-screen-card">
          <div className="card-title">
            <h2>🖥 Your Screen</h2>
            {sharing ? (
              <div className="row">
                <span className="chip chip-ok" style={{ fontSize: '1rem' }}>● Sharing · {kind}</span>
                <button className="btn btn-ghost btn-sm" onClick={share}>🔄 Change</button>
                <button className="btn btn-ghost btn-sm" onClick={stopShare}>⏹ Stop sharing</button>
              </div>
            ) : (
              <span className="chip">Not shared</span>
            )}
          </div>
          {sharing ? (
            <video ref={videoRef} className="sh-video" autoPlay muted playsInline />
          ) : (
            <div className="sh-empty">
              <div style={{ fontSize: '4.5rem' }}>🖥️</div>
              <h2 style={{ margin: '6px 0' }}>Share your screen with AI</h2>
              <p>Pick <b>“Entire screen”</b> in the browser popup. Then go to any app, tab or window — the AI sees what you see and talks you through the problem.</p>
              <button className="btn btn-primary btn-lg" onClick={share} disabled={!screenShareSupported()}>🖥 Share my screen</button>
              {!screenShareSupported() && <p className="hint">Screen sharing needs Chrome or Edge on a laptop/desktop.</p>}
            </div>
          )}
        </div>

        <div className="sh-steps">
          <div><b>1</b> Share screen → choose “Entire screen”</div>
          <div><b>2</b> Press 🪟 Floating helper so it stays on top</div>
          <div><b>3</b> Go to the problem and just speak — in English, हिंदी or ગુજરાતી</div>
        </div>

        {sessions.length > 0 && (
          <div className="card">
            <div className="card-title"><h3>🗂 Past help sessions</h3><span className="chip">{sessions.length}</span></div>
            {sessions.map((s) => (
              <div key={s.id} className="history-item" onClick={() => setOpen(open === s.id ? null : s.id)}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <b>{s.data.title}</b>
                  <div className="hint">{fullDate(s.created_at)} · {s.data.messages?.length || 0} messages</div>
                  {open === s.id && <Conversation messages={s.data.messages || []} agentName="Screen Helper" youName="You" style={{ marginTop: 12, maxHeight: 360 }} />}
                </div>
                <button className="btn btn-ghost btn-sm" onClick={async (e) => { e.stopPropagation(); await apiFetch(`/api/records?id=${s.id}`, { method: 'DELETE' }); loadSessions(); }}>🗑</button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* RIGHT: talking agent */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="card sh-agent">
          <LangChip lang={v.lang} />
          <Orb status={orbStatus} size={200} onClick={v.status === 'speaking' ? v.interrupt : undefined} />
          <div className="sh-status">{v.interim && v.interim.length > 3 ? `“${v.interim}”` : STATUS_TEXT[orbStatus]?.[v.lang]}</div>
          <div className="sh-btns">
            {v.active || v.status === 'thinking' || v.status === 'speaking' ? (
              <button className="btn btn-soft btn-lg" onClick={v.stop}>⏸ Pause</button>
            ) : (
              <button className="btn btn-primary btn-lg" onClick={talk}>🎙 {v.messages.length ? 'Continue talking' : 'Start talking'}</button>
            )}
            <button className="btn btn-soft btn-lg" onClick={look} disabled={!sharing || v.status === 'thinking'}>👁 Look now</button>
            <button className="btn btn-soft btn-lg" onClick={pip ? () => pip.close() : openFloat}>🪟 {pip ? 'Close floating' : 'Floating helper'}</button>
            {v.messages.length > 0 && <button className="btn btn-ghost btn-lg" onClick={endSession}>✔ End & save</button>}
          </div>
        </div>

        <div className="card">
          <div className="card-title"><h3>💬 Conversation</h3>{v.active && <span className="chip chip-bad" style={{ animation: 'pulse 1.4s infinite' }}>● LIVE</span>}</div>
          {v.messages.length === 0 && !v.interim ? (
            <div className="empty">Share your screen and say what is wrong, e.g. “Gmail is not sending my mail” or “Excel formula shows an error”.</div>
          ) : (
            <Conversation messages={v.messages} interim={v.interim} agentName="Screen Helper (AI)" youName="You" style={{ maxHeight: 420 }} />
          )}
          <Composer onSend={v.sendText} disabled={v.status === 'thinking'} placeholder="Or type your question…" />
        </div>

        {shot && (
          <div className="card">
            <div className="card-title"><h3>📸 What the AI last saw</h3><span className="hint">{new Date(shotAt).toLocaleTimeString()}</span></div>
            <img src={shot} alt="Last screenshot sent to AI" className="sh-shot" />
          </div>
        )}
      </div>

      {pip &&
        createPortal(
          <FloatPanel v={v} sharing={sharing} lastReply={lastReply} onLook={look} onTalk={talk} onStop={v.stop} onShare={share} />,
          pip.document.body
        )}
    </div>
  );
}

export default function Page() {
  return (
    <Shell title="AI Screen Helper" icon="🖥️" color="screen" showLang={false}>
      <ScreenHelper />
    </Shell>
  );
}
