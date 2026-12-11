'use client';

/**
 * The full-page analyst: the canvas's two-column layout (conversation, then
 * suggested questions) over the same chat engine and answers as the drawer.
 */
import { useAnalyst } from '@/components/kleza/KzAnalyst';
import { KzMessages } from '@/components/kleza/KzChat';
import type { AnalystPack } from '@/lib/kleza/analyst';

export function AnalystChat({ pack, context }: { pack: AnalystPack; context: string }) {
  const V = useAnalyst(pack, 'this workspace');

  /** The conversation as plain text, for pasting into an email or a doc. */
  function exportAnalysis() {
    const lines: string[] = [`AI Marketing Analyst — ${pack.client} — ${pack.month}`, ''];
    for (const m of [...V.cMsgs].reverse() as Record<string, unknown>[]) {
      if (m.isUser) lines.push(`Q: ${m.text}`);
      if (m.isNone) lines.push(`A: ${m.text || 'No answer from the connected data.'}`, '');
      if (m.isAi) {
        lines.push(`A: ${m.summary}`);
        for (const r of (m.rows as { m: string; c: string; p: string; t: string }[]) ?? [])
          lines.push(`   ${r.m}: ${r.c} (was ${r.p}, ${r.t})`);
        for (const [title, list] of [
          ['Wins', m.wins],
          ['Concerns', m.concerns],
          ['Recommendations', m.recs],
        ] as const) {
          const items = (list as { t: string }[]) ?? [];
          if (items.length) lines.push(`   ${title}:`, ...items.map((w) => `    - ${w.t}`));
        }
        lines.push('');
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analysis-${pack.client.replace(/\W+/g, '-').toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' }}>
      <section
        className="card"
        style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14, padding: 0, overflow: 'hidden' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', padding: '16px 20px', background: '#0F172A', color: '#fff' }}>
          <span className="fab-ic">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0014 0M12 18v3" />
            </svg>
          </span>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontWeight: 700, fontSize: 16, fontFamily: 'Mulish,sans-serif' }}>AI Marketing Analyst · voice &amp; chat</div>
            <div style={{ fontSize: 12.5, color: '#CBD5E1' }}>{context}</div>
          </div>
          <button type="button" className={V.cSpeakCls} onClick={V.cSpeakToggle}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14" />
            </svg>
            {V.cSpeakT}
          </button>
          <span className="pill gray">{V.cSaved} insights saved</span>
          <button type="button" className="btn sm" onClick={exportAnalysis}>
            Export analysis
          </button>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column-reverse', gap: 14, padding: '0 20px', maxHeight: 900, minHeight: 420, overflow: 'auto' }}>
          <KzMessages V={V} />
        </div>

        <div style={{ padding: '0 20px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {V.cListening && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 13, fontWeight: 600, color: '#B91C1C' }}>
              <span className="wave" aria-hidden="true">
                <i />
                <i />
                <i />
                <i />
              </span>
              Listening… speak your question
            </div>
          )}
          {V.cHasErr && (
            <div style={{ fontSize: 12.5, color: '#92400E', background: '#FFFBEB', border: '1px solid #FCD34D', borderRadius: 8, padding: '8px 10px' }}>
              {V.cErr}
            </div>
          )}
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <button type="button" className={V.cMicCls} onClick={V.cMic} aria-label={V.cMicLabel} title={V.cMicLabel}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0014 0M12 18v3" />
              </svg>
            </button>
            <input
              type="text"
              aria-label="Ask a question"
              value={V.cDraft}
              onChange={V.cOnDraft}
              onKeyDown={V.cOnKey}
              placeholder="Ask or tap the mic…"
              style={{ flex: 1, minWidth: 0, minHeight: 44 }}
            />
            <button type="button" className="btn primary" style={{ minHeight: 44 }} onClick={V.cSend}>
              Ask
            </button>
          </div>
        </div>
      </section>

      <section className="card" style={{ flex: '1 1 280px' }}>
        <div className="card-h">
          <h3>Suggested questions</h3>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {V.allSugg.map((s) => (
            <button
              key={s.key}
              type="button"
              className="btn"
              style={{ justifyContent: 'flex-start', textAlign: 'left', height: 'auto', padding: '10px 12px', fontWeight: 500, whiteSpace: 'normal' }}
              onClick={s.go}
            >
              {s.q}
            </button>
          ))}
        </div>
        <div className="ai-foot">
          Voice: tap the mic and speak; the question is sent when you stop talking. Turn on “Read aloud” to hear answers.
          Answers use only this client’s connected data; a source that is not connected is said so, never estimated.
        </div>
      </section>
    </div>
  );
}
