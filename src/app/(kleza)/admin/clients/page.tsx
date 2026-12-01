import type { Metadata } from 'next';
import Link from 'next/link';
import { KzBadge, KzCard, KzChange, KzNotConnected } from '@/components/kleza/KzBlocks';
import { KzBarChart, KzHBars } from '@/components/kleza/KzCharts';
import { KzScreen } from '@/components/kleza/KzScreen';
import { loadClients } from '@/lib/clients';
import { fmt, fmtPrev, isLive, type Metric } from '@/lib/kleza/metrics';
import { periodQuery, resolvePeriod } from '@/lib/kleza/period';
import { latestByDomain, listReports, reportUrl } from '@/lib/kleza/reports';
import { ClientsHeader } from './ClientsHeader';
import { ClientsTable } from './ClientsTable';
import { agencyTotal, loadClientRow, type AgencyTotal, type ClientRow, type Connection } from './load';

export const metadata: Metadata = { title: 'Admin · All clients' };
export const dynamic = 'force-dynamic';

type Search = { month?: string | string[]; compare?: string | string[] };

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const monthLabel = (key: string) =>
  new Date(`${key}-01T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });

/* ── Blocks ──────────────────────────────────────────────────────────── */

/** An agency total in the design's KPI card; "—" when no client has the source. */
function TotalCard({ total, compareShort }: { total: AgencyTotal; compareShort: string }) {
  if (total.status !== 'live' || total.value == null) {
    return (
      <div className="k" title={total.note}>
        <div className="k-l">{total.label}</div>
        <div className="k-v">
          <span className="k-n" style={{ color: '#94A3B8' }}>
            —
          </span>
          <span className="pill gray">Not connected</span>
        </div>
        <div className="k-f">
          <span>No client reports {total.source}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="k">
      <div className="k-l" title={`Sum of live ${total.source} figures`}>
        {total.label}
      </div>
      <div className="k-v">
        <span className="k-n">{fmt(total)}</span>
        <KzBadge metric={total} />
      </div>
      <div className="k-f">
        <span>
          {compareShort}: {fmtPrev(total)}
        </span>
        <span>
          {total.count} of {total.of} clients
        </span>
      </div>
    </div>
  );
}

function CountCard({ label, value, foot }: { label: string; value: string; foot: string }) {
  return (
    <div className="k">
      <div className="k-l">{label}</div>
      <div className="k-v">
        <span className="k-n">{value}</span>
      </div>
      <div className="k-f">
        <span>{foot}</span>
      </div>
    </div>
  );
}

/** Which clients a chart leaves out because the source is not connected. */
function LeftOut({ rows, pick }: { rows: ClientRow[]; pick: (row: ClientRow) => boolean }) {
  const out = rows.filter((row) => !pick(row)).map((row) => row.name);
  if (!out.length) return null;
  return (
    <p className="foot-note" style={{ margin: '10px 0 0' }}>
      <span className="pill gray">Not connected</span> {out.join(', ')}
    </p>
  );
}

const CONNECTION_PILL: Record<Connection['state'], string> = { live: 'pill green', partial: 'pill amber', off: 'pill gray' };

function ConnectionCell({ connection }: { connection: Connection }) {
  return (
    <td title={connection.detail}>
      <span className={CONNECTION_PILL[connection.state]}>{connection.label}</span>
      <div className="muted" style={{ fontSize: 12, marginTop: 4, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {connection.detail}
      </div>
    </td>
  );
}

/* ── Page ────────────────────────────────────────────────────────────── */

export default async function AllClientsPage({ searchParams }: { searchParams?: Search }) {
  const period = resolvePeriod(searchParams);
  const { month, compare } = period;
  const query = periodQuery(period);
  const [clients, history] = await Promise.all([loadClients(), listReports()]);
  const latest = latestByDomain(history);
  const rows = await Promise.all(clients.map((client) => loadClientRow(client, period, latest[client.domain] ?? null)));

  const header = <ClientsHeader month={month} compare={compare} options={period.options} clientCount={clients.length} />;

  if (!rows.length) {
    return (
      <>
        {header}
        <KzNotConnected title="No clients yet" action={{ href: '/admin/import', label: 'Import Excel' }}>
          Add a client with its name and website (Add client, above), then connect its GA4 property and Google Ads account in
          Settings.
        </KzNotConnected>
      </>
    );
  }

  const total = {
    users: agencyTotal(rows, (r) => r.users, 'users', 'Website users', 'GA4', 'int'),
    sessions: agencyTotal(rows, (r) => r.sessions, 'sessions', 'Sessions', 'GA4', 'int'),
    organic: agencyTotal(rows, (r) => r.organic, 'organic', 'Organic sessions', 'GA4', 'int'),
    clicks: agencyTotal(rows, (r) => r.clicks, 'clicks', 'Google Ads clicks', 'Google Ads', 'int'),
    spend: agencyTotal(rows, (r) => r.spend, 'spend', 'Google Ads spend', 'Google Ads', 'money2', 'none'),
    conversions: agencyTotal(rows, (r) => r.conversions, 'conversions', 'Ads conversions', 'Google Ads', 'dec'),
  };
  const liveClients = rows.filter((row) => row.status !== 'No data').length;
  const needsReview = rows.filter((row) => row.status === 'Needs review').length;
  const aiRows = rows.filter((row) => row.ai.status === 'live');
  const aiCited = aiRows.reduce((sum, row) => sum + row.ai.cited, 0);
  const aiChecked = aiRows.reduce((sum, row) => sum + row.ai.checked, 0);
  const reportsThisMonth = history.filter((entry) => entry.month === month.key).length;

  /* ── Clients ─────────────────────────────────────────────────────── */
  const clientsPanel = (
    <>
      <div className="kstrip">
        <CountCard label="Clients with live data" value={`${liveClients} of ${rows.length}`} foot={`${needsReview} need review`} />
        <TotalCard total={total.users} compareShort={compare.short} />
        <TotalCard total={total.clicks} compareShort={compare.short} />
        <TotalCard total={total.spend} compareShort={compare.short} />
        <CountCard
          label="AI answers citing clients"
          value={aiRows.length ? `${aiCited} of ${aiChecked}` : '—'}
          foot={aiRows.length ? `${aiRows.length} of ${rows.length} clients checked` : 'No AI checks have run'}
        />
        <CountCard label={`Reports for ${month.short}`} value={String(reportsThisMonth)} foot={`${history.length} saved in total`} />
      </div>
      <ClientsTable rows={rows} query={query} monthLabel={month.label} />
    </>
  );

  /* ── Agency metrics ──────────────────────────────────────────────── */
  const withUsers = rows.filter((row) => isLive(row.users));
  const withClicks = rows.filter((row) => isLive(row.clicks));
  const withSpend = rows.filter((row) => isLive(row.spend));
  const withPosition = rows.filter((row) => isLive(row.position));
  const prevOf = (metric: Metric) => metric.prev;

  const agencyPanel = (
    <>
      <div className="kstrip">
        {[total.users, total.sessions, total.organic, total.clicks, total.spend, total.conversions].map((t) => (
          <TotalCard key={t.key} total={t} compareShort={compare.short} />
        ))}
      </div>
      <div className="grid g2">
        <KzCard title="Website users by client" sub={`GA4 · ${compare.label} and ${month.label}`}>
          {withUsers.length ? (
            <KzBarChart
              label="Website users by client"
              categories={withUsers.map((row) => row.name)}
              series={[
                { name: compare.label, values: withUsers.map((row) => prevOf(row.users)) },
                { name: month.label, values: withUsers.map((row) => row.users.value) },
              ]}
            />
          ) : (
            <p className="foot-note">No client has live GA4 figures for {month.label}.</p>
          )}
          <LeftOut rows={rows} pick={(row) => isLive(row.users)} />
        </KzCard>

        <KzCard title="Google Ads clicks by client" sub={`Google Ads · ${compare.label} and ${month.label}`}>
          {withClicks.length ? (
            <KzBarChart
              label="Google Ads clicks by client"
              categories={withClicks.map((row) => row.name)}
              series={[
                { name: compare.label, values: withClicks.map((row) => prevOf(row.clicks)) },
                { name: month.label, values: withClicks.map((row) => row.clicks.value) },
              ]}
            />
          ) : (
            <p className="foot-note">No client has a live Google Ads account for {month.label}.</p>
          )}
          <LeftOut rows={rows} pick={(row) => isLive(row.clicks)} />
        </KzCard>

        <KzCard title="Google Ads spend by client" sub={month.label}>
          {withSpend.length ? (
            <KzHBars
              rows={withSpend.map((row) => ({ label: row.name, value: row.spend.value ?? 0, display: fmt(row.spend) }))}
            />
          ) : (
            <p className="foot-note">No client has a live Google Ads account for {month.label}.</p>
          )}
          <LeftOut rows={rows} pick={(row) => isLive(row.spend)} />
        </KzCard>

        <KzCard title="AI visibility by client" sub="Latest Gemini check per client · answers citing the site">
          {aiRows.length ? (
            <KzHBars
              rows={aiRows.map((row) => ({ label: row.name, value: row.ai.cited, display: `${row.ai.cited} of ${row.ai.checked}` }))}
              color="#6D28D9"
            />
          ) : (
            <p className="foot-note">No AI visibility check has run for any client yet.</p>
          )}
          <LeftOut rows={rows} pick={(row) => row.ai.status === 'live'} />
        </KzCard>
      </div>

      <KzCard title="Average Google position by client" sub="Lower is better · compares each client’s latest check with the one before, not months">
        {withPosition.length ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Source</th>
                  <th className="num">Latest</th>
                  <th className="num">Before</th>
                  <th className="num">Change</th>
                </tr>
              </thead>
              <tbody>
                {withPosition
                  .slice()
                  .sort((a, b) => (a.position.value ?? 0) - (b.position.value ?? 0))
                  .map((row) => (
                    <tr key={row.id}>
                      <td>
                        <b>{row.name}</b>
                      </td>
                      <td>
                        <span className="src">{row.position.source}</span>
                      </td>
                      <td className="num">
                        <b>{fmt(row.position)}</b>
                      </td>
                      <td className="num">{fmtPrev(row.position)}</td>
                      <td className="num">
                        <KzChange metric={row.position} />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="foot-note">No client has rankings from the SERP Agent or Search Console yet.</p>
        )}
        <LeftOut rows={rows} pick={(row) => isLive(row.position)} />
      </KzCard>
    </>
  );

  /* ── Operations ──────────────────────────────────────────────────── */
  const gaps = rows.filter((row) => Object.values(row.connections).some((c) => c.state !== 'live')).length;
  const recent = history.slice(0, 8);
  const nameOf = Object.fromEntries(clients.map((client) => [client.domain, client.name]));

  const operationsPanel = (
    <>
      <KzCard
        title="Data connections"
        sub={`${gaps} of ${rows.length} clients have a source to set up · hover a cell for the reason`}
        right={
          <Link className="btn sm primary" href="/settings">
            Fix in Settings
          </Link>
        }
      >
        <div className="tbl-wrap">
          <table className="tbl" style={{ minWidth: 1040 }}>
            <thead>
              <tr>
                <th>Client</th>
                <th>GA4</th>
                <th>Google Ads</th>
                <th>Rankings source</th>
                <th>AI checks</th>
                <th>Business Profile</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <b>{row.name}</b>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {row.domain}
                    </div>
                  </td>
                  <ConnectionCell connection={row.connections.ga4} />
                  <ConnectionCell connection={row.connections.ads} />
                  <ConnectionCell connection={row.connections.rankings} />
                  <ConnectionCell connection={row.connections.ai} />
                  <ConnectionCell connection={row.connections.gbp} />
                  <td>
                    {Object.values(row.connections).some((c) => c.state !== 'live') ? (
                      <Link href="/settings">Fix gaps</Link>
                    ) : (
                      <span className="pill green">All set</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="foot-note" style={{ margin: '10px 0 0' }}>
          <span className="pill green">green</span> reporting · <span className="pill amber">amber</span> account id saved but no
          figures came back · <span className="pill gray">gray</span> not set up. GA4 and Google Ads ids are set per client under
          Settings → Client integrations; rankings come from the SERP Agent or Search Console; AI checks run from AI Visibility.
        </p>
      </KzCard>

      <KzCard
        title="Recently generated reports"
        sub={history.length ? `${history.length} saved in total` : 'None yet'}
        right={
          <Link className="btn sm" href={`/workspace/reports?${query}`}>
            Reports &amp; History
          </Link>
        }
      >
        {recent.length ? (
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Period</th>
                  <th>Generated</th>
                  <th>Open</th>
                </tr>
              </thead>
              <tbody>
                {recent.map((entry) => (
                  <tr key={entry.id}>
                    <td>
                      <b>{nameOf[entry.domain] ?? entry.clientName}</b>
                    </td>
                    <td>
                      {monthLabel(entry.month)} vs {monthLabel(entry.compare)}
                    </td>
                    <td>{shortDate(entry.createdAt)}</td>
                    <td>
                      <a href={reportUrl(entry)} target="_blank" rel="noopener">
                        Open
                      </a>
                      {' · '}
                      <a href={reportUrl(entry, true)} target="_blank" rel="noopener">
                        PDF
                      </a>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="foot-note">No report has been generated yet. Generate one from Reports &amp; History.</p>
        )}
      </KzCard>
    </>
  );

  const notes = [
    ...rows.filter((row) => row.error).map((row) => ({ source: row.name, text: row.error ?? '' })),
    {
      source: 'Totals',
      text: 'Agency totals add up live figures only: a client without the source is left out, never counted as zero. A change badge appears only when every counted client also has a figure for the comparison month.',
    },
    {
      source: 'Status',
      text: 'Needs review: website users or Google Ads clicks fell more than 10%, or average position worsened more than 10%. No data: no connected source returned figures.',
    },
    {
      source: 'Rankings and AI',
      text: 'Average position compares each client’s latest SERP run (or Search Console period) with the one before; AI visibility is each client’s latest Gemini check. Neither is by calendar month.',
    },
  ];

  return (
    <>
      {header}
      <KzScreen
        title="All clients"
        subtitle={`${month.label} vs ${compare.label} · totals include live data only`}
        notes={notes}
        views={['Clients', 'Agency metrics', 'Operations']}
        panels={[clientsPanel, agencyPanel, operationsPanel]}
      />
    </>
  );
}
