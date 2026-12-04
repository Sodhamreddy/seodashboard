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
import type { AgentResult } from '@/lib/kleza/agent';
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
  | { role: 'none'; text?: string }
  | { role: 'thinking'; text: string }
  | { role: 'llm'; result: AgentResult };

/** "GA4 + Google Ads, Jan 2025 – Nov 2026 · campaigns Nov 2026" */
function describeQueries(queries: AgentResult['queries']) {
  const parts = queries.map((q) => {
    const input = q.input as Record<string, string>;
    switch (q.tool) {
      case 'get_monthly_metrics':
        return `GA4 + Google Ads ${input.from_month} – ${input.to_month}`;
      case 'get_month_detail':
        return `${String(input.detail).replace('_', ' ')} ${input.month}`;
      case 'get_rankings':
        return 'rankings';
      case 'get_ai_visibility':
        return 'AI checks';
      case 'get_social_metrics':
        return `Facebook + Instagram ${input.from_month} – ${input.to_month}`;
      default:
        return q.tool;
    }
  });
  return [...new Set(parts)].join(' · ');
}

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

  const say = useCallback((answer: Pick<Answer, 'summary' | 'recs'>) => {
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

  const msgsRef = useRef(msgs);
  msgsRef.current = msgs;

  /** A free question, answered by Claude querying the client's data. */
  const askLlm = useCallback(
    async (text: string) => {
      const pack = packRef.current;
      // The conversation so far, as plain text, for follow-up questions.
      const history = msgsRef.current.flatMap((msg): { role: 'user' | 'assistant'; content: string }[] => {
        if (msg.role === 'user') return [{ role: 'user' as const, content: msg.text }];
        if (msg.role === 'llm') return [{ role: 'assistant' as const, content: msg.result.answer.summary }];
        if (msg.role === 'ai') {
          const a = pack?.answers[msg.key];
          return a ? [{ role: 'assistant' as const, content: a.summary }] : [];
        }
        return [];
      });
      // The API wants turns to start with the user and alternate.
      while (history.length && history[0].role !== 'user') history.shift();
      setMsgs((current) => [...current, { role: 'user', text }, { role: 'thinking', text: `Querying ${pack?.client ?? 'the client'}’s data…` }]);
      setDraft('');
      setOpen(true);
      setVoiceErr('');
      try {
        const response = await fetch('/api/kleza/ask', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ question: text, history, client: pack?.domain }),
        });
        const body = (await response.json().catch(() => null)) as (AgentResult & { error?: string }) | null;
        if (!response.ok || !body?.answer) throw new Error(body?.error ?? 'The analyst could not answer.');
        setMsgs((current) => [...current.filter((m) => m.role !== 'thinking'), { role: 'llm', result: body }]);
        if (speakRef.current) say({ summary: body.answer.summary, recs: body.answer.insights });
      } catch (cause) {
        setMsgs((current) => [
          ...current.filter((m) => m.role !== 'thinking'),
          { role: 'none', text: cause instanceof Error ? cause.message : 'The analyst could not answer.' },
        ]);
      }
    },
    [say],
  );

  const send = useCallback(
    (textArg?: string) => {
      const text = String(textArg ?? draft).trim();
      if (!text) return;
      if (packRef.current?.llm) {
        void askLlm(text);
        return;
      }
      const lower = ` ${text.toLowerCase()} `;
      const hit = packRef.current?.routes.find(([, words]) => words.some((word) => lower.includes(word)));
      if (hit) ask(hit[0], text);
      else {
        setMsgs((current) => [...current, { role: 'user', text }, { role: 'none' }]);
        setDraft('');
      }
    },
    [ask, askLlm, draft],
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
    if (msg.role === 'thinking') return { isThinking: true, text: msg.text };
    if (msg.role === 'llm') {
      const a = msg.result.answer;
      return {
        isAi: true,
        summary: a.summary,
        bullets: a.insights,
        table: a.table && a.table.columns.length ? a.table : null,
        chart: a.chart && a.chart.labels.length && a.chart.series.length ? a.chart : null,
        followups: a.followups.map((q) => ({ q, go: () => send(q) })),
        source: `${msg.result.engine ?? 'AI'} · ${describeQueries(msg.result.queries) || 'no data queried'}`,
        speak: () => say({ summary: a.summary, recs: a.insights }),
        save: () => setSaved((n) => n + 1),
      };
    }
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
    // Starter questions until the first question is asked; after that each answer brings its own follow-ups.
    cSugg: msgs.some((msg) => msg.role === 'user') ? [] : (pack?.order ?? []).slice(0, 4).map((key) => ({ q: answers[key]?.q, go: () => ask(key) })),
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
