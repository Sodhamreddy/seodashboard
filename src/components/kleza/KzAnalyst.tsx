'use client';

/**
 * The AI analyst: chat state, voice in and read-aloud out, over answers built
 * from the client's real figures (lib/kleza/analyst.ts).
 *
 * The behaviour is the canvas's chat logic, ported from its class to a hook:
 * suggested questions, typed questions routed to an answer by phrase, the mic
 * (Web Speech recognition) and read-aloud (speech synthesis). `useAnalyst`
 * returns the same bindings the drawer markup (KzChat) reads, so the Analyst
 * screen can use it with its own full-page layout.
 */
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import type { Answer, AnalystPack } from '@/lib/kleza/analyst';
import { KzChat } from './KzChat';

/** Opens the drawer from anywhere on the page ("Ask AI about this"). */
export const ASK_EVENT = 'kz:ask';
export function askAnalyst(key?: string) {
  window.dispatchEvent(new CustomEvent(ASK_EVENT, { detail: key }));
}

type Msg =
  | { role: 'greet' }
  | { role: 'user'; text: string }
  | { role: 'ai'; key: string }
  | { role: 'none'; text?: string };

/* eslint-disable @typescript-eslint/no-explicit-any */
type Recognition = any;

export function useAnalyst(pack: AnalystPack | null, tab: string, loading = false) {
  const [msgs, setMsgs] = useState<Msg[]>([{ role: 'greet' }]);
  const [draft, setDraft] = useState('');
  const [open, setOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [speak, setSpeak] = useState(false);
  const [voiceErr, setVoiceErr] = useState('');
  const [saved, setSaved] = useState(0);
  const recRef = useRef<Recognition | null>(null);
  const packRef = useRef(pack);
  packRef.current = pack;
  const speakRef = useRef(speak);
  speakRef.current = speak;

  // A different client or month is a different conversation.
  useEffect(() => {
    setMsgs([{ role: 'greet' }]);
  }, [pack?.client, pack?.month]);

  const say = useCallback((answer: Answer) => {
    try {
      if (!window.speechSynthesis) {
        setVoiceErr('Spoken answers are not supported in this browser.');
        return;
      }
      window.speechSynthesis.cancel();
      const text = [answer.summary, ...answer.recs.slice(0, 3)].join('. ');
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'en-US';
      utterance.rate = 1.02;
      utterance.onend = () => setSpeaking(false);
      setSpeaking(true);
      window.speechSynthesis.speak(utterance);
    } catch {
      setVoiceErr('Could not play the spoken answer.');
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* nothing to stop */
    }
    setSpeaking(false);
  }, []);

  const ask = useCallback(
    (key: string, text?: string) => {
      const answer = packRef.current?.answers[key];
      if (!answer) return;
      setMsgs((current) => [
        ...current,
        { role: 'user', text: text || answer.q },
        answer.none ? { role: 'none', text: answer.summary } : { role: 'ai', key },
      ]);
      setDraft('');
      setOpen(true);
      setVoiceErr('');
      if (speakRef.current && !answer.none) say(answer);
    },
    [say],
  );

  const send = useCallback(
    (textArg?: string) => {
      const text = String(textArg ?? draft).trim();
      if (!text) return;
      const lower = ` ${text.toLowerCase()} `;
      const hit = packRef.current?.routes.find(([, words]) => words.some((word) => lower.includes(word)));
      if (hit) ask(hit[0], text);
      else {
        setMsgs((current) => [...current, { role: 'user', text }, { role: 'none' }]);
        setDraft('');
      }
    },
    [ask, draft],
  );

  const voice = useCallback(() => {
    if (listening && recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        /* already stopped */
      }
      return;
    }
    const w = window as any;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      setOpen(true);
      setVoiceErr('Voice input needs Chrome, Edge or Safari with microphone access. Type your question instead.');
      return;
    }
    try {
      const rec = new SR();
      recRef.current = rec;
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = false;
      let finalText = '';
      rec.onresult = (event: any) => {
        let text = '';
        for (let i = 0; i < event.results.length; i++) {
          text += event.results[i][0].transcript;
          if (event.results[i].isFinal) finalText = text;
        }
        setDraft(text);
      };
      rec.onerror = (event: any) => {
        setListening(false);
        setVoiceErr(
          event.error === 'not-allowed' || event.error === 'service-not-allowed'
            ? 'Microphone access is blocked. Allow the microphone for this site, or type your question.'
            : event.error === 'no-speech'
              ? 'I didn’t hear anything. Tap the mic and try again.'
              : `Voice input stopped (${event.error}).`,
        );
      };
      rec.onend = () => {
        setListening(false);
        if (finalText) send(finalText);
      };
      setListening(true);
      setOpen(true);
      setVoiceErr('');
      setDraft('');
      rec.start();
    } catch {
      setListening(false);
      setVoiceErr('Voice input could not start in this browser.');
    }
  }, [listening, send]);

  useEffect(
    () => () => {
      try {
        recRef.current?.abort();
        window.speechSynthesis?.cancel();
      } catch {
        /* unmounting */
      }
    },
    [],
  );

  const answers = pack?.answers ?? {};
  const cMsgs = msgs.map((msg) => {
    if (msg.role === 'greet') return { isGreet: true };
    if (msg.role === 'user') return { isUser: true, text: msg.text };
    if (msg.role === 'none') return { isNone: true, text: msg.text };
    const a = answers[msg.key];
    if (!a) return { isNone: true };
    return {
      isAi: true,
      ...a,
      hasRows: a.rows.length > 0,
      hasWins: a.wins.length > 0,
      hasConcerns: a.concerns.length > 0,
      hasRecs: a.recs.length > 0,
      hasBars: a.bars.length > 0,
      hasInsights: !!a.insights,
      wins: a.wins.map((t) => ({ t })),
      concerns: a.concerns.map((t) => ({ t })),
      recs: a.recs.map((t) => ({ t })),
      speak: () => say(a),
      save: () => setSaved((n) => n + 1),
    };
  });

  return {
    cOpen: open,
    cClosed: !open,
    cMsgs: cMsgs.slice().reverse(),
    cDraft: draft,
    cListening: listening,
    cIdle: !listening,
    cSpeaking: speaking,
    cLoading: loading,
    cMicCls: listening ? 'mic on' : 'mic',
    cMicLabel: listening ? 'Stop listening' : 'Ask by voice',
    cSpeakCls: speak ? 'switch on' : 'switch',
    cSpeakT: speak ? 'Read aloud: on' : 'Read aloud: off',
    cErr: voiceErr,
    cHasErr: !!voiceErr,
    cSaved: saved,
    cTab: tab,
    cClient: pack?.client ?? 'this client',
    cMonth: pack?.month ?? 'this month’s',
    cCurShort: pack?.curShort ?? 'Now',
    cPrevShort: pack?.prevShort ?? 'Before',
    cSugg: (pack?.order ?? []).slice(0, 4).map((key) => ({ q: answers[key]?.q, go: () => ask(key) })),
    allSugg: (pack?.order ?? []).map((key) => ({ key, q: answers[key]?.q, go: () => ask(key) })),
    cToggle: () => setOpen((value) => !value),
    cOpenNow: () => setOpen(true),
    cOnDraft: (event: ChangeEvent<HTMLInputElement>) => setDraft(event.target.value),
    cOnKey: (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === 'Enter') send();
    },
    cSend: () => send(),
    cMic: voice,
    cSpeakToggle: () => {
      if (speak) stopSpeaking();
      setSpeak(!speak);
    },
    cStop: stopSpeaking,
    ask,
  };
}

/**
 * The floating analyst on every client screen. Pass `pack` when the page has
 * already computed the client's figures; otherwise it loads them from
 * /api/kleza/analyst the first time it opens.
 */
export function KzAnalystDrawer({
  tab,
  pack: given,
  query,
}: {
  tab: string;
  pack?: AnalystPack | null;
  /** `month=…&compare=…[&client=…]`, for the lazy load. */
  query: string;
}) {
  const [loaded, setLoaded] = useState<AnalystPack | null>(null);
  const [loading, setLoading] = useState(false);
  const pack = given ?? loaded;
  const V = useAnalyst(pack, tab, loading);
  const pendingKey = useRef<string | null>(null);

  // New client or month: drop what was loaded for the old one.
  useEffect(() => setLoaded(null), [query]);

  useEffect(() => {
    if (!V.cOpen || pack || loading) return;
    setLoading(true);
    fetch(`/api/kleza/analyst?${query}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data: AnalystPack | null) => setLoaded(data))
      .catch(() => setLoaded(null))
      .finally(() => setLoading(false));
  }, [V.cOpen, pack, loading, query]);

  // Answer a question asked before the figures had loaded.
  useEffect(() => {
    if (pack && pendingKey.current) {
      V.ask(pendingKey.current);
      pendingKey.current = null;
    }
  }, [pack, V]);

  useEffect(() => {
    const onAsk = (event: Event) => {
      const key = (event as CustomEvent<string | undefined>).detail;
      V.cOpenNow();
      if (!key) return;
      if (pack) V.ask(key);
      else pendingKey.current = key;
    };
    window.addEventListener(ASK_EVENT, onAsk);
    return () => window.removeEventListener(ASK_EVENT, onAsk);
  }, [V, pack]);

  return <KzChat V={V} />;
}
