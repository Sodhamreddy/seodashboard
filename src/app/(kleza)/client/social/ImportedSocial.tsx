/**
 * Social Media · All platforms: the monthly workbook's SM Insights tab, laid
 * out as the workbook does — for each platform its followers, every post with
 * category, reach or impressions, reactions, engagements and engagement rate
 * and a TOTAL row, the month against the month before with the change, and
 * the boosted posts — under the across-platform charts.
 * Server component.
 */
import Link from 'next/link';
import { KzCard, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart, KzHBars } from '@/components/kleza/KzCharts';
import { KzChipCard } from '@/components/kleza/KzScreen';
import { importGap, platformBefore, platformOf, provenance } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import type { Period } from '@/lib/kleza/period';
import { workbookSheets } from '@/lib/kleza/sheets';
import { PlatformBlock } from './PlatformBlock';

const n = (value: number | null | undefined) => (value == null ? '—' : Math.round(value).toLocaleString('en-US'));

export function ImportedSocial({ view, period, domain }: { view: ImportedView; period: Period; domain: string }) {
  const { month, compare } = period;
  const cur = view.social[month.key];
  if (!cur?.platforms.length) {
    return (
      <KzNotConnected title={`No social workbook figures for ${month.label}`} action={{ href: `/admin/import?client=${encodeURIComponent(domain)}`, label: 'Open Data Import' }}>
        {importGap('social', view.social, month)}
      </KzNotConnected>
    );
  }
  // The comparison month as this month's blocks record it (their summary boxes).
  const before = (platform: string) => platformBefore(view, platform, month, compare);
  const sheets = workbookSheets(view, period);
  const platforms = sheets.map((s) => s.platform);
  const withEng = platforms.filter((p) => platformOf(cur, p)?.engagements != null);

  const categories = new Map<string, { eng: number; posts: number }>();
  for (const p of cur.platforms) {
    for (const post of p.posts) {
      const key = post.category || 'Uncategorised';
      const entry = categories.get(key) ?? { eng: 0, posts: 0 };
      entry.eng += post.engagements ?? 0;
      entry.posts += 1;
      categories.set(key, entry);
    }
  }
  const topCategories = [...categories.entries()].sort((a, b) => b[1].eng - a[1].eng).slice(0, 8);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="grid g2">
        <KzChipCard
          title="Platforms"
          sub={`${month.label} against ${compare.label}`}
          chips={['Engagements', 'Reach / impressions', 'Engagement rate']}
          panels={[
            <KzBarChart
              key="e"
              label="Engagements by platform"
              categories={withEng}
              series={[
                { name: compare.label, values: withEng.map((p) => before(p)?.engagements ?? null) },
                { name: month.label, values: withEng.map((p) => platformOf(cur, p)?.engagements ?? null) },
              ]}
            />,
            <KzBarChart
              key="r"
              label="Reach and impressions by platform"
              categories={platforms}
              series={[
                { name: compare.label, values: platforms.map((p) => before(p)?.reach ?? null) },
                { name: month.label, values: platforms.map((p) => platformOf(cur, p)?.reach ?? null) },
              ]}
            />,
            <KzBarChart
              key="er"
              label="Engagement rate by platform"
              categories={withEng}
              format={(v) => `${v.toFixed(1)}%`}
              series={[
                { name: compare.label, values: withEng.map((p) => before(p)?.rate ?? null) },
                { name: month.label, values: withEng.map((p) => platformOf(cur, p)?.rate ?? null) },
              ]}
            />,
          ]}
        />
        <KzCard title="What worked: post categories" sub={`${month.label} · engagements across platforms, top ${topCategories.length}`}>
          <KzHBars rows={topCategories.map(([label, v]) => ({ label, value: v.eng, display: `${n(v.eng)} · ${v.posts} post${v.posts === 1 ? '' : 's'}` }))} />
        </KzCard>
      </div>

      {sheets.map((sheet) => (
        <PlatformBlock key={sheet.platform} sheet={sheet} month={month} prev={compare} />
      ))}

      <p className="foot-note admin-only" style={{ margin: 0 }}>
        From {provenance(view.from.social?.[month.key])} · <Link href={`/admin/import?client=${encodeURIComponent(domain)}`}>Data Import</Link>
      </p>
    </div>
  );
}
