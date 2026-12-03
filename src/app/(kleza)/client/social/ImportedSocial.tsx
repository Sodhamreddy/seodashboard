/**
 * Social Media · All platforms: the monthly workbook's SM Insights tab, laid
 * out as the workbook does — for each platform its followers, every post with
 * category, reach or impressions, reactions, engagements and engagement rate
 * and a TOTAL row, the month against the month before with the change, and
 * the boosted posts — with the across-platform KPIs and charts on top.
 * Server component.
 */
import Link from 'next/link';
import { KzBoostTable, KzPlatformPosts, KzPlatformSummary, followerLine } from '@/components/kleza/KzSheets';
import { KzCard, KzKpiStrip, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart, KzHBars } from '@/components/kleza/KzCharts';
import { KzChipCard } from '@/components/kleza/KzScreen';
import { importGap, importedMetric, platformOf, provenance } from '@/lib/kleza/imported-metrics';
import type { ImportedView } from '@/lib/kleza/imports';
import type { Period } from '@/lib/kleza/period';
import { workbookSheets } from '@/lib/kleza/sheets';
import type { SocialMonthImport } from '@/lib/kleza/workbook';

const n = (value: number | null | undefined) => (value == null ? '—' : Math.round(value).toLocaleString('en-US'));
const sum = (values: (number | null)[]) => (values.some((v) => v != null) ? values.reduce<number>((s, v) => s + (v ?? 0), 0) : null);

export function socialImportKpis(view: ImportedView, period: Period) {
  const m = (key: string, label: string, pick: (r: SocialMonthImport) => number | null) =>
    importedMetric(key, label, 'Social (workbook)', view.social, pick, period);
  return [
    m('allEng', 'Engagements · all platforms', (r) => sum(r.platforms.map((p) => p.engagements))),
    m('allReach', 'Reach + impressions', (r) => sum(r.platforms.map((p) => p.reach))),
    m('allFollowers', 'Followers · all platforms', (r) => sum(r.platforms.map((p) => p.followers))),
    m('allPosts', 'Posts published', (r) => r.platforms.reduce((s, p) => s + p.posts.length, 0)),
    m('boosted', 'Boosted posts', (r) => r.boosted.length),
  ];
}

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
  const prev = view.social[compare.key];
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
      <KzKpiStrip metrics={socialImportKpis(view, period)} compareShort={compare.short} />

      <div className="grid g2">
        <KzChipCard
          title="Platforms"
          sub={`${compare.label} against ${month.label}`}
          chips={['Engagements', 'Reach / impressions', 'Engagement rate']}
          panels={[
            <KzBarChart
              key="e"
              label="Engagements by platform"
              categories={withEng}
              series={[
                { name: compare.label, values: withEng.map((p) => platformOf(prev, p)?.engagements ?? null) },
                { name: month.label, values: withEng.map((p) => platformOf(cur, p)?.engagements ?? null) },
              ]}
            />,
            <KzBarChart
              key="r"
              label="Reach and impressions by platform"
              categories={platforms}
              series={[
                { name: compare.label, values: platforms.map((p) => platformOf(prev, p)?.reach ?? null) },
                { name: month.label, values: platforms.map((p) => platformOf(cur, p)?.reach ?? null) },
              ]}
            />,
            <KzBarChart
              key="er"
              label="Engagement rate by platform"
              categories={withEng}
              format={(v) => `${v.toFixed(1)}%`}
              series={[
                { name: compare.label, values: withEng.map((p) => platformOf(prev, p)?.rate ?? null) },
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
        <KzCard key={sheet.platform} title={sheet.platform} sub={followerLine(sheet, compare)}>
          <div className="sh-platform">
            <KzPlatformPosts sheet={sheet} />
            <div className="sh-stack">
              <KzPlatformSummary sheet={sheet} month={month} prev={compare} />
              <KzBoostTable sheet={sheet} month={month} />
              {sheet.fbAds?.amount != null && (
                <div className="tbl-wrap">
                  <table className="tbl" style={{ minWidth: 0 }}>
                    <thead>
                      <tr>
                        <th colSpan={2} className="sh-month sh-left">
                          FB Ads · {month.label}
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Amount ({sheet.fbAds.currency || 'INR'})</td>
                        <td className="num">{sheet.fbAds.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}</td>
                      </tr>
                      <tr>
                        <td>Likes</td>
                        <td className="num">{n(sheet.fbAds.likes)}</td>
                      </tr>
                      <tr>
                        <td>Cost per like ({sheet.fbAds.currency || 'INR'})</td>
                        <td className="num">{sheet.fbAds.costPerLike == null ? '—' : sheet.fbAds.costPerLike.toFixed(2)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </KzCard>
      ))}

      <p className="foot-note" style={{ margin: 0 }}>
        From {provenance(view.from.social?.[month.key])} · <Link href={`/admin/import?client=${encodeURIComponent(domain)}`}>Data Import</Link>
      </p>
    </div>
  );
}
