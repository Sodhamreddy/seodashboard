/*
 * The AI analyst drawer, as drawn on the Claude Design canvas. Its markup is
 * the canvas's; its state and answers come from useAnalyst (KzAnalyst.tsx),
 * which hands everything through V, and the answers are built from the
 * client's real figures (lib/kleza/analyst.ts).
 */
import { Fragment } from 'react';
import { KzBarChart, KzLineChart } from './KzCharts';

/**
 * The floating "Ask AI" button and its drawer.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
export function KzChat({ V }: { V: any }) {
  return (
    <>
    {V.cClosed ? (
      <>
        <button className="fab admin-only" onClick={V.cToggle} aria-label="Open the AI analyst">
          <span className="fab-ic">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <rect x="9" y="3" width="6" height="11" rx="3" />
              <path d="M5 11a7 7 0 0014 0M12 18v3" />
            </svg>
          </span>
          Ask AI · voice or chat
        </button>
      </>
    ) : null}
    {V.cOpen ? (
      <>
        <section aria-label="AI marketing analyst" style={{ position: "fixed", right: "20px", bottom: "20px", zIndex: "30", width: "min(430px, calc(100vw - 24px))", height: "min(680px, calc(100vh - 40px))", background: "#fff", border: "1px solid #E2E8F0", borderRadius: "18px", boxShadow: "0 24px 60px rgba(15,23,42,.25)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {" "}
          <div style={{ display: "flex", alignItems: "center", gap: "10px", padding: "14px 16px", borderBottom: "1px solid #E2E8F0", background: "#0F172A", color: "#fff" }}>
            <span className="fab-ic" style={{ width: "34px", height: "34px" }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5 11a7 7 0 0014 0M12 18v3" />
              </svg>
            </span>
            <div style={{ flex: "1", minWidth: "0" }}>
              <div style={{ fontWeight: "700", fontSize: "15px", fontFamily: "Mulish,sans-serif" }}>AI Marketing Analyst</div>
              <div style={{ fontSize: "12px", color: "#CBD5E1" }}>{`${V.cClient} · `}{V.cTab}</div>
            </div>
            {" "}
            <button className={V.cSpeakCls} style={{ minHeight: "34px", fontSize: "12px" }} onClick={V.cSpeakToggle}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14" />
              </svg>
              {V.cSpeakT}
            </button>
            {" "}
            <button onClick={V.cToggle} aria-label="Close the AI analyst" style={{ width: "36px", height: "36px", borderRadius: "8px", border: "none", background: "rgba(255,255,255,.12)", color: "#fff", cursor: "pointer", fontSize: "18px" }}>×</button>
          </div>
          {" "}
          <div style={{ flex: "1", overflow: "auto", padding: "14px", display: "flex", flexDirection: "column-reverse", gap: "12px", background: "#FBFCFE" }}>
            <KzMessages V={V} />
          </div>
          {" "}
          <div style={{ padding: "12px 14px", borderTop: "1px solid #E2E8F0", display: "flex", flexDirection: "column", gap: "10px" }}>
            {V.cSugg?.length ? (
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap" }}>
                {V.cSugg.map((s: any, i0: number) => (
                  <Fragment key={i0}>
                    <button className="btn sm" style={{ fontWeight: "500", fontSize: "12.5px", height: "auto", minHeight: "32px", padding: "5px 10px", whiteSpace: "normal", textAlign: "left" }} onClick={s?.go}>{s?.q}</button>
                  </Fragment>
                ))}
              </div>
            ) : null}
            {V.cListening ? (
              <>
                <div style={{ display: "flex", gap: "10px", alignItems: "center", fontSize: "13px", fontWeight: "600", color: "#B91C1C" }}>
                  <span className="wave" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  Listening… speak your question
                </div>
              </>
            ) : null}
            {" "}
            {V.cHasErr ? (
              <>
                <div style={{ fontSize: "12.5px", color: "#92400E", background: "#FFFBEB", border: "1px solid #FCD34D", borderRadius: "8px", padding: "8px 10px" }}>{V.cErr}</div>
              </>
            ) : null}
            {" "}
            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
              <button className={V.cMicCls} onClick={V.cMic} aria-label={V.cMicLabel} title={V.cMicLabel}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0014 0M12 18v3" />
                </svg>
              </button>
              {" "}
              <input type="text" aria-label="Ask a question" value={V.cDraft ?? ''} onChange={V.cOnDraft} onKeyDown={V.cOnKey} placeholder="Ask or tap the mic…" style={{ flex: "1", minWidth: "0", minHeight: "44px" }} />
              {" "}
              <button className="btn primary" style={{ minHeight: "44px" }} onClick={V.cSend}>Ask</button>
            </div>
          </div>
          {" "}
        </section>
      </>
    ) : null}
    </>
  );
}

/**
 * The conversation: greeting, questions and answers (summary, comparison
 * table, bars, wins, concerns, insights, recommendations, Listen / Save).
 * Shared by the drawer and the full-page AI Marketing Analyst.
 */
export function KzMessages({ V }: { V: any }) {
  return (
    <>
    {(V.cMsgs || []).map((m: any, i0: number) => (
      <Fragment key={i0}>
        {" "}
        {m?.isGreet ? (
          <>
            <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "14px", padding: "12px 14px", fontSize: "14px", lineHeight: "1.55" }}>
              {"Hi! I’m your AI marketing analyst for "}
              <b>{V.cClient}</b>
              {". Ask about "}
              <b>{V.cTab}</b>
              {` or anything in the ${V.cMonth} report. Tap the mic to speak, or type below.`}
              {V.cLoading ? <span style={{ display: 'block', marginTop: 6, color: '#64748B' }}>Loading this client’s figures…</span> : null}
            </div>
          </>
        ) : null}
        {" "}
        {m?.isUser ? (
          <>
            <div style={{ alignSelf: "flex-end", maxWidth: "85%", background: "#1D4ED8", color: "#fff", borderRadius: "14px 14px 4px 14px", padding: "10px 14px", fontSize: "14px" }}>{m?.text}</div>
          </>
        ) : null}
        {" "}
        {m?.isNone ? (
          <>
            <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: "14px", padding: "12px 14px", fontSize: "14px", lineHeight: "1.55" }}>
              {m?.text || `I answer from ${V.cClient}’s connected data only, and that question is not one I can answer from it yet. Try a suggested question, or ask about traffic, Google Ads, rankings or AI visibility.`}
            </div>
          </>
        ) : null}
        {" "}
        {m?.isThinking ? (
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', background: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: 14, padding: '12px 14px', fontSize: 14, color: '#334155' }}>
            <span className="kz-spin" aria-hidden="true" />
            {m?.text}
          </div>
        ) : null}
        {m?.isAi ? (
          <>
            <div style={{ background: "#fff", border: "1px solid #C7D7FE", borderRadius: "14px 14px 14px 4px", padding: "14px 16px", display: "flex", flexDirection: "column", gap: "9px", minWidth: "0" }}>
              {" "}
              <div className="ai-h">Summary</div>
              <div style={{ fontSize: "14px", lineHeight: "1.6" }}>{m?.summary}</div>
              {m?.chart ? (
                <div style={{ marginTop: 4 }}>
                  <div className="ai-h">{m.chart.title}</div>
                  {m.chart.type === 'bar' ? (
                    <KzBarChart label={m.chart.title} categories={m.chart.labels} series={m.chart.series} />
                  ) : (
                    <KzLineChart label={m.chart.title} labels={m.chart.labels} series={m.chart.series} />
                  )}
                </div>
              ) : null}
              {m?.table ? (
                <div className="tbl-wrap">
                  <table className="tbl" style={{ minWidth: 0, fontSize: 13 }}>
                    <thead>
                      <tr>
                        {m.table.columns.map((c: string, ci: number) => (
                          <th key={ci} className={ci > 0 ? 'num' : undefined}>{c}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {m.table.rows.map((r: string[], ri: number) => (
                        <tr key={ri}>
                          {r.map((cell: string, ci: number) => (
                            <td key={ci} className={ci > 0 ? 'num' : undefined}>{ci === 0 ? cell : <b>{cell}</b>}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {m?.bullets?.length ? (
                <>
                  <div className="ai-h">Insights</div>
                  <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, lineHeight: 1.6 }}>
                    {m.bullets.map((b: string, bi: number) => (
                      <li key={bi}>{b}</li>
                    ))}
                  </ul>
                </>
              ) : null}
              {" "}
              {m?.hasRows ? (
                <>
                  <div className="ai-h">Performance comparison</div>
                  <div className="tbl-wrap">
                    <table className="tbl" style={{ minWidth: "0", fontSize: "13px" }}>
                      <thead>
                        <tr>
                          <th>Metric</th>
                          <th className="num">{V.cCurShort}</th>
                          <th className="num">{V.cPrevShort}</th>
                          <th className="num">Change</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(m?.rows || []).map((r: any, i1: number) => (
                          <Fragment key={i1}>
                            <tr>
                              <td>{r?.m}</td>
                              <td className="num">
                                <b>{r?.c}</b>
                              </td>
                              <td className="num">{r?.p}</td>
                              <td className="num">
                                <span className={r?.cls}>{r?.t}</span>
                              </td>
                            </tr>
                          </Fragment>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : null}
              {" "}
              {m?.hasBars ? (
                <>
                  <div className="ai-h">{m?.barsTitle}</div>
                  <div className="hbars">
                    {(m?.bars || []).map((b: any, i1: number) => (
                      <Fragment key={i1}>
                        <div className="hb" style={{ gridTemplateColumns: "minmax(80px,140px) 1fr auto" }}>
                          <div className="hb-l">{b?.l}</div>
                          <div className="hb-t">
                            <div className="hb-f" style={{ width: b?.w, background: '#2563EB' }} />
                          </div>
                          <div className="hb-v">{b?.v}</div>
                        </div>
                      </Fragment>
                    ))}
                  </div>
                </>
              ) : null}
              {" "}
              {m?.hasWins ? (
                <>
                  <div className="ai-h" style={{ color: "#15803D" }}>Wins</div>
                  <ul style={{ margin: "0", paddingLeft: "18px", fontSize: "14px", lineHeight: "1.6" }}>
                    {(m?.wins || []).map((w: any, i1: number) => (
                      <Fragment key={i1}>
                        <li>{w?.t}</li>
                      </Fragment>
                    ))}
                  </ul>
                </>
              ) : null}
              {" "}
              {m?.hasConcerns ? (
                <>
                  <div className="ai-h" style={{ color: "#B91C1C" }}>Areas of concern</div>
                  <ul style={{ margin: "0", paddingLeft: "18px", fontSize: "14px", lineHeight: "1.6" }}>
                    {(m?.concerns || []).map((w: any, i1: number) => (
                      <Fragment key={i1}>
                        <li>{w?.t}</li>
                      </Fragment>
                    ))}
                  </ul>
                </>
              ) : null}
              {" "}
              {m?.hasInsights ? (
                <>
                  <div className="ai-h">Insights</div>
                  <div style={{ fontSize: "14px", lineHeight: "1.6" }}>{m?.insights}</div>
                </>
              ) : null}
              {" "}
              {m?.hasRecs ? (
                <>
                  <div className="ai-h">Recommendations</div>
                  <ul style={{ margin: "0", paddingLeft: "18px", fontSize: "14px", lineHeight: "1.6" }}>
                    {(m?.recs || []).map((w: any, i1: number) => (
                      <Fragment key={i1}>
                        <li>{w?.t}</li>
                      </Fragment>
                    ))}
                  </ul>
                </>
              ) : null}
              {" "}
              {m?.followups?.length ? (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                  {m.followups.map((f: { q: string; go: () => void }, fi: number) => (
                    <button key={fi} type="button" className="chip-b" onClick={f.go}>
                      {f.q}
                    </button>
                  ))}
                </div>
              ) : null}
              <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", borderTop: "1px dashed #CBD5E1", paddingTop: "9px" }}>
                <button className="btn sm" onClick={m?.speak}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14" />
                  </svg>
                  Listen
                </button>
                <button className="btn sm" onClick={m?.save}>Save insight</button>
                <span className="foot-note" style={{ alignSelf: "center" }}>{`Source: ${m?.source || 'connected data'}`}</span>
              </div>
              {" "}
            </div>
          </>
        ) : null}
        {" "}
      </Fragment>
    ))}
    </>
  );
}
