/**
 * AI SERP · Imported answers: the monthly workbook's AI SERP tab — buyer
 * questions per city, and where the client appeared in ChatGPT, Perplexity
 * and Gemini answers on the check date ("NA" = not listed). Dated data older
 * than six months is flagged and left out of the report. Server component.
 */
import Link from 'next/link';
import { KzCard, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzHBars } from '@/components/kleza/KzCharts';
import { provenance } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import type { Period } from '@/lib/kleza/period';
import { aiSerpStale, type AiSerpRowImport } from '@/lib/kleza/workbook';

const day = (iso: string | null) =>
  iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : 'an unknown date';
const PLATFORMS: { key: keyof Pick<AiSerpRowImport, 'chatgpt' | 'perplexity' | 'gemini'>; label: string; color: string }[] = [
  { key: 'chatgpt', label: 'ChatGPT', color: '#0F766E' },
  { key: 'perplexity', label: 'Perplexity', color: '#2563EB' },
  { key: 'gemini', label: 'Gemini', color: '#6D28D9' },
];

export function ImportedAiSerp({ view, period, domain }: { view: ImportedView; period: Period; domain: string }) {
  const ai = view.aiSerp;
  const importHref = `/admin/import?client=${encodeURIComponent(domain)}`;
  if (!ai?.rows.length) {
    return (
      <KzNotConnected title="No AI SERP answers imported" action={{ href: importHref, label: 'Open Data Import' }}>
        Import the monthly workbook with its AI SERP tab to see where the client appears in ChatGPT, Perplexity and Gemini answers.
      </KzNotConnected>
    );
  }
  const stale = aiSerpStale(ai, period.month.key);
  const total = ai.rows.length;
  const listed = PLATFORMS.map((p) => ({ ...p, count: ai.rows.filter((r) => r[p.key] != null).length }));
  const top3 = PLATFORMS.map((p) => ({ ...p, count: ai.rows.filter((r) => r[p.key] != null && r[p.key]! <= 3).length }));
  const cities = [...new Set(ai.rows.map((r) => r.location))];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {stale && (
        <p className="dq" style={{ margin: 0 }}>
          <span className="pill amber" style={{ marginRight: 8 }}>
            Dated {day(ai.date)}
          </span>
          These answers were checked on {day(ai.date)}, more than six months before {period.month.label}. They are shown for reference
          and left out of the client report. Run a current check from AI Overview, or import a newer AI SERP tab.
        </p>
      )}
      <div className="grid g2">
        <KzCard title="Listed in the answer" sub={`Of ${total} buyer questions across ${cities.length} locations · ${day(ai.date)}`}>
          <KzHBars max={total} rows={listed.map((p) => ({ label: p.label, value: p.count, display: `${p.count} / ${total}` }))} />
        </KzCard>
        <KzCard title="In the first three" sub="Questions where the client was named 1st–3rd">
          <KzHBars max={total} color="#0F766E" rows={top3.map((p) => ({ label: p.label, value: p.count, display: `${p.count} / ${total}` }))} />
        </KzCard>
      </div>
      <KzCard title="Questions" sub={`Position of the client in each assistant’s answer · “—” = not listed · checked ${day(ai.date)}`}>
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Location</th>
                <th>Question</th>
                {PLATFORMS.map((p) => (
                  <th key={p.key} className="num">
                    {p.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ai.rows.map((r, i) => (
                <tr key={`${r.location}-${i}`}>
                  <td style={{ whiteSpace: 'nowrap' }}>{r.location}</td>
                  <td>{r.question}</td>
                  {PLATFORMS.map((p) => (
                    <td key={p.key} className="num">
                      {r[p.key] == null ? <span className="muted">—</span> : <b>{r[p.key]}</b>}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </KzCard>
      <p className="foot-note" style={{ margin: 0 }}>
        From {provenance(view.from.aiSerp?.[''])} · <Link href={importHref}>Data Import</Link>
      </p>
    </div>
  );
}
