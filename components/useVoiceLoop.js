'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { isSpeaking, listen, speak, stopSpeaking, unlockAudio } from '@/lib/voice';
import { detectLangFromText } from '@/lib/lang';

/*
  Hands-free voice conversation with automatic language detection.
  handler(userText | null, history, lang) -> Promise<{ reply, end? }>
  status: idle | listening | hearing | thinking | speaking | paused
  lang: language the person last spoke ('en' | 'hi' | 'gu')
  bargeIn: the microphone stays open while the agent talks; when the person starts speaking
  the agent stops at once and listens (true by default).
*/
export function useVoiceLoop({ handler, silenceMs = 550, noSpeechMs = 10000, onError, onReply, bargeIn = true }) {
  const [status, setStatus] = useState('idle');
  const [messages, setMessages] = useState([]);
  const [interim, setInterim] = useState('');
  const [active, setActive] = useState(false);
  const [lang, setLang] = useState('en');
  const activeRef = useRef(false);
  const msgsRef = useRef([]);
  const ctrlRef = useRef(null);
  const typedRef = useRef(false);
  const busyRef = useRef(false);
  const emptyRef = useRef(0);
  const langRef = useRef('en');
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  const errRef = useRef(onError);
  errRef.current = onError;
  const replyRef = useRef(onReply);
  replyRef.current = onReply;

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

  const processRef = useRef(null);

  const listenNext = useCallback(async () => {
    if (!activeRef.current || busyRef.current) return;
    if (ctrlRef.current) return; // already listening (e.g. started while the agent was talking)
    if (!isSpeaking()) setStatus('listening');
    setInterim('');
    const ctrl = listen({
      silenceMs,
      noSpeechMs,
      bargeIn,
      onBarge: () => {
        stopSpeaking();
        // mark the agent's last message as cut off
        const m = msgsRef.current;
        const i = m.length - 1;
        if (i >= 0 && m[i].role === 'assistant') {
          msgsRef.current = [...m.slice(0, i), { ...m[i], interrupted: true }];
          setMessages(msgsRef.current);
        }
      },
      onState: (st) => {
        if (st === 'speech') {
          setStatus('hearing');
          setInterim('🎙 …');
        } else if (st === 'transcribing') {
          setStatus('thinking');
          setInterim('…');
        } else if (st === 'listening' && !isSpeaking()) setStatus('listening');
      },
    });
    ctrlRef.current = ctrl;
    let res;
    try {
      res = await ctrl.promise;
    } catch (e) {
      if (ctrlRef.current === ctrl) ctrlRef.current = null;
      errRef.current?.(e.message);
      if (/permission/i.test(e.message)) return finish();
      setInterim('');
      if (activeRef.current && !typedRef.current) return listenNext();
      return;
    }
    if (ctrlRef.current === ctrl) ctrlRef.current = null;
    setInterim('');
    if (!activeRef.current || typedRef.current) return;
    if (!res.text) {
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
    langRef.current = res.lang || 'en';
    setLang(langRef.current);
    await processRef.current(res.text, langRef.current);
  }, [silenceMs, noSpeechMs, bargeIn, finish]);

  const processUser = useCallback(
    async (text, l) => {
      busyRef.current = true;
      if (text !== null) push({ role: 'user', content: text, lang: l });
      setStatus('thinking');
      let res;
      try {
        res = await handlerRef.current(text, msgsRef.current, l || langRef.current);
      } catch (e) {
        busyRef.current = false;
        errRef.current?.(e.message);
        if (activeRef.current) listenNext();
        else setStatus('idle');
        return;
      }
      const reply = res?.reply || '';
      if (reply) push({ role: 'assistant', content: reply, meta: res?.meta });
      replyRef.current?.(res);
      const toSay = res?.speak ?? reply;
      busyRef.current = false;
      if (toSay && !res?.silent) {
        setStatus('speaking');
        const sp = speak(toSay).catch((e) => errRef.current?.(e.message));
        if (res?.end || !bargeIn || !activeRef.current) {
          await sp;
        } else {
          // listen while talking so the person can interrupt
          listenNext();
          sp.then(() => {
            if (ctrlRef.current && activeRef.current) setStatus((st) => (st === 'speaking' ? 'listening' : st));
          });
          return;
        }
      }
      if (res?.end) {
        finish();
        replyRef.current?.({ ...res, ended: true });
        return;
      }
      if (activeRef.current) listenNext();
      else setStatus('idle');
    },
    [listenNext, finish, bargeIn]
  );
  processRef.current = processUser;

  const start = useCallback(
    async ({ agentFirst = false } = {}) => {
      unlockAudio();
      emptyRef.current = 0;
      activeRef.current = true;
      setActive(true);
      if (agentFirst) await processUser(null, langRef.current);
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
      const l = detectLangFromText(text);
      langRef.current = l;
      setLang(l);
      await processUser(text.trim(), l);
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

  return { status, messages, interim, active, lang, start, stop, resume, sendText, reset, interrupt, setMessages };
}
