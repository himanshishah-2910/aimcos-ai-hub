'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { listen, speak, stopSpeaking, unlockAudio } from '@/lib/voice';

/*
  Hands-free voice conversation loop.
  handler(userText | null, history) -> Promise<{ reply, end?, ...extra }>
  status: idle | listening | thinking | speaking | paused
*/
export function useVoiceLoop({ handler, lang, voice, silenceMs = 1600, onError, onReply }) {
  const [status, setStatus] = useState('idle');
  const [messages, setMessages] = useState([]);
  const [interim, setInterim] = useState('');
  const [active, setActive] = useState(false);
  const activeRef = useRef(false);
  const msgsRef = useRef([]);
  const ctrlRef = useRef(null);
  const typedRef = useRef(false);
  const busyRef = useRef(false);
  const emptyRef = useRef(0);
  const langRef = useRef(lang);
  const handlerRef = useRef(handler);
  langRef.current = lang;
  handlerRef.current = handler;

  const push = (m) => {
    msgsRef.current = [...msgsRef.current, { ...m, at: Date.now() }];
    setMessages(msgsRef.current);
  };

  const finish = useCallback(() => {
    activeRef.current = false;
    setActive(false);
    ctrlRef.current?.abort();
    ctrlRef.current = null;
    setInterim('');
    setStatus('idle');
  }, []);

  const listenNext = useCallback(async () => {
    if (!activeRef.current || busyRef.current) return;
    setStatus('listening');
    setInterim('');
    const ctrl = listen(langRef.current, { onInterim: setInterim, silenceMs });
    ctrlRef.current = ctrl;
    let text = '';
    try {
      text = await ctrl.promise;
    } catch (e) {
      onError?.(e.message);
      finish();
      return;
    }
    if (ctrlRef.current === ctrl) ctrlRef.current = null;
    setInterim('');
    if (!activeRef.current || typedRef.current) return;
    if (!text) {
      emptyRef.current += 1;
      if (emptyRef.current >= 3) {
        activeRef.current = false;
        setActive(false);
        setStatus('paused');
        return;
      }
      return listenNext();
    }
    emptyRef.current = 0;
    await processUser(text); // eslint-disable-line no-use-before-define
  }, [silenceMs]); // eslint-disable-line react-hooks/exhaustive-deps

  const processUser = useCallback(
    async (text) => {
      busyRef.current = true;
      if (text !== null) push({ role: 'user', content: text });
      setStatus('thinking');
      let res;
      try {
        res = await handlerRef.current(text, msgsRef.current);
      } catch (e) {
        busyRef.current = false;
        onError?.(e.message);
        setStatus(activeRef.current ? 'listening' : 'idle');
        if (activeRef.current) listenNext();
        return;
      }
      const reply = res?.reply || '';
      if (reply) push({ role: 'assistant', content: reply });
      onReply?.(res);
      if (reply) {
        setStatus('speaking');
        await speak(reply, langRef.current, { voice });
      }
      busyRef.current = false;
      if (res?.end) {
        finish();
        onReply?.({ ...res, ended: true });
        return;
      }
      if (activeRef.current) listenNext();
      else setStatus('idle');
    },
    [voice, listenNext, finish] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const start = useCallback(
    async ({ agentFirst = false } = {}) => {
      unlockAudio();
      emptyRef.current = 0;
      activeRef.current = true;
      setActive(true);
      if (agentFirst) await processUser(null);
      else listenNext();
    },
    [processUser, listenNext]
  );

  const stop = useCallback(() => {
    stopSpeaking();
    finish();
  }, [finish]);

  const resume = useCallback(() => {
    unlockAudio();
    emptyRef.current = 0;
    activeRef.current = true;
    setActive(true);
    listenNext();
  }, [listenNext]);

  const sendText = useCallback(
    async (text) => {
      if (!text?.trim()) return;
      unlockAudio();
      stopSpeaking();
      if (ctrlRef.current) {
        typedRef.current = true;
        ctrlRef.current.abort();
        ctrlRef.current = null;
      }
      busyRef.current = false;
      await processUser(text.trim());
      typedRef.current = false;
    },
    [processUser]
  );

  const reset = useCallback(() => {
    stop();
    msgsRef.current = [];
    setMessages([]);
  }, [stop]);

  const interrupt = useCallback(() => stopSpeaking(), []);

  useEffect(() => () => stop(), [stop]);

  return { status, messages, interim, active, start, stop, resume, sendText, reset, interrupt, setMessages };
}
