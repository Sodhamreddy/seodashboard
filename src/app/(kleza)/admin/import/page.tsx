import type { Metadata } from 'next';
import Link from 'next/link';
import { KzCard, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzWorkspaceBar } from '@/components/kleza/KzClientBar';
import { loadClientContext } from '@/lib/kleza/data';
import { listImports, loadFigureMonths } from '@/lib/kleza/imports';
import { lastFullMonth, resolvePeriod } from '@/lib/kleza/period';
import { SECTION_LABEL, type SectionKey, type SheetMapping } from '@/lib/kleza/workbook';
import { GbpFigures, YelpFigures } from './FigureEditors';
import { ImportUploader, RemoveImport } from './ImportControls';
import { ImportScreen } from './ImportScreen';
import { IMPORT_VIEWS } from './views';

export const metadata: Metadata = { title: 'Data Import · Kleza Reports' };
export const dynamic = 'force-dynamic';

const SCREEN: Record<SectionKey, string> = {
  gbp: '/client/business-profile',
  analytics: '/client/analytics',
  ads: '/client/google-ads',
  yelp: '/client/yelp',
  social: '/client/social',
  serp: '/client/local-rankings',
  aiVisibility: '/client/ai-visibility',
  // AI SERP no longer has a screen of its own; its answers sit beside AI Visibility.
  aiSerp: '/client/ai-visibility',
};

const STATUS: Record<SheetMapping['status'], { label: string; tone: string }> = {
  mapped: { label: 'Mapped', tone: 'green' },
  stale: { label: 'Stale · excluded from report', tone: 'amber' },
  'not-importable': { label: 'Not importable', tone: 'gray' },
  unrecognised: { label: 'Not recognised', tone: 'red' },
  empty: { label: 'Empty', tone: 'gray' },
};

const SEVERITY: Record<string, string> = { high: 'red', medium: 'amber', low: 'gray' };

const when = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/**
 * Data import & quality, in three views:
 * - Workbook: upload a client's monthly Excel workbook, see how each tab maps
 *   to a dashboard screen, the columns read from it, and what the checks
 *   found.
 * - Yelp Ads and Business Profile: the figures of the two sources no API
 *   feeds, typed in or imported from a CSV or Excel table.
 * Imported and entered months fill the screens that have no live connection
 * (Business Profile, Yelp, X and LinkedIn, the city rankings) and the
 * client's report. `?view=yelp|gbp&month=2026-10` opens a figure editor at a
 * month, as the screens' "Enter figures" links do.
 */
export default async function ImportPage({
  searchParams,
}: {
  searchParams?: {
    month?: string | string[];
    compare?: string | string[];
    client?: string | string[];
    id?: string | string[];
    view?: string | string[];
  };
}) {
  const period = resolvePeriod(searchParams);
  const asked = one(searchParams?.client);
  const ctx = await loadClientContext(asked && /^[a-z0-9.-]+$/i.test(asked) ? asked : undefined);
  const [imports, yelpMonths, gbpMonths] = await Promise.all([
    listImports(ctx.domain),
    loadFigureMonths(ctx.domain, 'yelp'),
    loadFigureMonths(ctx.domain, 'gbp'),
  ]);
  const latest = lastFullMonth();
  const askedMonth = one(searchParams?.month);
  const focus = askedMonth && /^20\d\d-(0[1-9]|1[0-2])$/.test(askedMonth) && askedMonth <= latest ? askedMonth : undefined;
  const view = Math.max(0, IMPORT_VIEWS.findIndex((v) => v.param && v.param === one(searchParams?.view)));
  const askedId = one(searchParams?.id);
  const shown = imports.find((entry) => entry.id === askedId) ?? imports[0] ?? null;
  const latestMonth = shown?.months[shown.months.length - 1];
  const open = (section: SectionKey) =>
    `/api/domain?domain=${encodeURIComponent(ctx.domain)}&next=${encodeURIComponent(
      `${SCREEN[section]}${latestMonth ? `?month=${latestMonth}` : ''}`,
    )}`;

  const history = imports.length ? (
    <KzCard title="Imports" sub={`${ctx.name} · newest first · each upload is kept as its own version`}>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>File</th>
              <th>Uploaded</th>
              <th>Periods</th>
              <th>Status</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {imports.map((entry, i) => (
              <tr key={entry.id}>
                <td>
                  <Link href={`/admin/import?client=${encodeURIComponent(ctx.domain)}&id=${entry.id}`}>
                    <b>{entry.file}</b>
                  </Link>
                  {entry.id === shown?.id && <span className="pill blue" style={{ marginLeft: 8 }}>Shown below</span>}
                  {i === 0 && <span className="pill green" style={{ marginLeft: 6 }}>Latest</span>}
                </td>
                <td>
                  {when(entry.uploadedAt)} · {entry.uploadedBy}
                </td>
                <td>{entry.sheets.find((s) => s.section === 'social')?.periods ?? entry.months.join(', ')}</td>
                <td>
                  {entry.warnings.length ? (
                    <span className="pill amber">Imported with {entry.warnings.length} warnings</span>
                  ) : (
                    <span className="pill green">Imported</span>
                  )}
                </td>
                <td style={{ textAlign: 'right' }}>
                  <RemoveImport domain={ctx.domain} id={entry.id} file={entry.file} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </KzCard>
  ) : (
    <KzNotConnected title={`No workbook imported for ${ctx.name} yet`}>
      Upload the monthly Excel report above. Business Profile, Yelp Ads, X and LinkedIn, and the city keyword rankings then
      appear on {ctx.name}’s screens and in its report, month by month. Yelp Ads and Business Profile figures can also be
      entered by hand in their own tabs.
    </KzNotConnected>
  );

  const mapping = shown && (
    <KzCard
      title="Sheet mapping"
      sub={`${shown.file} · ${shown.sheets.filter((s) => s.status === 'mapped' || s.status === 'stale').length} of ${shown.sheets.length} tabs mapped${
        shown.sheets.some((s) => s.hidden) ? `, including ${shown.sheets.filter((s) => s.hidden).length} hidden tabs` : ''
      }`}
    >
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>Sheet</th>
              <th>Dashboard section</th>
              <th>Periods detected</th>
              <th>Records</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.sheets.map((sheet) => (
              <tr key={sheet.sheet}>
                <td>
                  <b>{sheet.sheet}</b>
                  {sheet.hidden && <span className="muted"> (hidden)</span>}
                </td>
                <td>{sheet.section ? <a href={open(sheet.section)}>{SECTION_LABEL[sheet.section]}</a> : <span className="muted">—</span>}</td>
                <td>{sheet.periods}</td>
                <td>{sheet.records || <span className="muted">—</span>}</td>
                <td>
                  <span className={`pill ${STATUS[sheet.status].tone}`}>
                    {STATUS[sheet.status].label}
                    {sheet.status === 'mapped' && sheet.warnings > 0 ? ` · ${sheet.warnings} warning${sheet.warnings === 1 ? '' : 's'}` : ''}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </KzCard>
  );

  const columns = shown && (
    <KzCard title="Column mapping" sub="Columns are matched by their header text, so a moved or added column still reads. Unknown columns are left as they are.">
      <div className="imp-cols">
        {shown.sheets
          .filter((sheet) => sheet.columns.length)
          .map((sheet, i) => (
            <details key={sheet.sheet} open={i === 0}>
              <summary>
                <b>{sheet.sheet}</b> <span className="muted">→ {sheet.section ? SECTION_LABEL[sheet.section] : '—'}</span>
              </summary>
              <div className="tbl-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Excel column</th>
                      <th>Maps to field</th>
                      <th>Transform</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.columns.map((col) => (
                      <tr key={col.excel}>
                        <td>{col.excel}</td>
                        <td>
                          <code>{col.field}</code>
                        </td>
                        <td className="muted">{col.transform}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
      </div>
    </KzCard>
  );

  const checks = shown && (
    <KzCard
      title="Validation results"
      sub={`${shown.warnings.length} issue${shown.warnings.length === 1 ? '' : 's'} · client screens and reports show the corrected or hidden values. Clients never see these warnings.`}
    >
      {shown.warnings.length ? (
        <div className="tbl-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>Severity</th>
                <th>Sheet</th>
                <th>Issue</th>
                <th>Resolution</th>
              </tr>
            </thead>
            <tbody>
              {shown.warnings.map((w, i) => (
                <tr key={`${w.sheet}-${i}`}>
                  <td>
                    <span className={`pill ${SEVERITY[w.severity]}`}>{w.severity.charAt(0).toUpperCase() + w.severity.slice(1)}</span>
                  </td>
                  <td style={{ whiteSpace: 'nowrap' }}>{w.sheet}</td>
                  <td>{w.issue}</td>
                  <td className="muted">{w.resolution}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="foot-note" style={{ margin: 0 }}>
          No issues found.
        </p>
      )}
    </KzCard>
  );

  return (
    <>
      <KzWorkspaceBar
        month={period.month}
        clientCount={ctx.clients.length}
        actions={
          <Link className="btn" href="/admin/clients">
            All Clients
          </Link>
        }
      />
      <ImportScreen
        clients={ctx.clients.map((c) => ({ name: c.name, domain: c.domain }))}
        domain={ctx.domain}
        initialView={view}
        notes={
          shown
            ? [{ source: 'Data import', text: `Last import for ${ctx.name}: ${shown.file}, ${when(shown.uploadedAt)} by ${shown.uploadedBy}.` }]
            : []
        }
        panels={[
          <div key="import" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <ImportUploader domain={ctx.domain} clientName={ctx.name} />
            {history}
            {mapping}
            {checks}
            {columns}
          </div>,
          <YelpFigures key={`yelp-${ctx.domain}`} domain={ctx.domain} clientName={ctx.name} latest={latest} months={yelpMonths} focus={view === 1 ? focus : undefined} />,
          <GbpFigures key={`gbp-${ctx.domain}`} domain={ctx.domain} clientName={ctx.name} latest={latest} months={gbpMonths} focus={view === 2 ? focus : undefined} />,
        ]}
      />
    </>
  );
}
