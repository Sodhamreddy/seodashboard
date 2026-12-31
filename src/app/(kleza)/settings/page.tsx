import type { Metadata } from 'next';
import { cookies, headers } from 'next/headers';
import { KzCard } from '@/components/kleza/KzBlocks';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/auth';
import { loadClients } from '@/lib/clients';
import { getActiveDomain } from '@/lib/domain';
import { authCredentials, googleAdsConfig } from '@/lib/env';
import { serperConfigured } from '@/lib/free-serp';
import { claudeReady } from '@/lib/kleza/agent';
import { smtpSettings } from '@/lib/kleza/mailer';
import { engineConfigured } from '@/lib/providers/aiVisibility';
import { getConnection, googleRedirectUri, hasAnalyticsScope, hasBusinessScope } from '@/lib/providers/googleAuth';
import { checkMetaToken, metaToken } from '@/lib/providers/meta';
import { savedKeyInfo } from '@/lib/service-keys';
import { ClientSetup } from './ClientSetup';
import { MetaToken } from './MetaToken';
import { SerperKey } from './SerperKey';

export const metadata: Metadata = { title: 'Settings · Kleza Reports' };
export const dynamic = 'force-dynamic';

type Search = { google?: string; client?: string };

/** What the Google sign-in came back with (`?google=`), in plain words. */
const GOOGLE_RESULT: Record<string, { tone: 'good' | 'warn' | 'bad'; text: string }> = {
  connected: { tone: 'good', text: 'Google account connected.' },
  disconnected: { tone: 'warn', text: 'Google account disconnected. Search Console, Google Analytics and Google Ads stop updating until it is connected again.' },
  denied: { tone: 'warn', text: 'The Google consent screen was declined, so nothing was connected.' },
  bad_state: { tone: 'bad', text: 'The sign-in could not be verified. Start it again from this page.' },
  no_refresh_token: {
    tone: 'bad',
    text: 'Google did not grant lasting access. Remove Kleza Reports at myaccount.google.com/permissions, then connect again.',
  },
  exchange_failed: { tone: 'bad', text: 'Google refused the sign-in. The address below must be listed as an authorised redirect URI for this app in Google Cloud.' },
  missing_client: { tone: 'bad', text: 'Google sign-in is not set up on the server yet.' },
  error: { tone: 'bad', text: 'Google returned an error. Try again.' },
};

function Check({ on }: { on: boolean }) {
  return on ? (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#15803D" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
      <path d="M6 12h12" />
    </svg>
  );
}

export default async function SettingsPage({ searchParams }: { searchParams?: Search }) {
  const token = metaToken();
  const [session, clients, google, metaLive] = await Promise.all([
    verifySessionToken(cookies().get(SESSION_COOKIE)?.value),
    loadClients(),
    getConnection(),
    // Whether the Facebook token in use still works, asked as Settings opens.
    token ? checkMetaToken(token) : Promise.resolve(null),
  ]);
  const credentials = authCredentials();
  const result = searchParams?.google ? GOOGLE_RESULT[searchParams.google] : undefined;
  const selected = searchParams?.client ?? getActiveDomain();

  // Shown only when Google refused the sign-in: it is the one value that has to match Google Cloud exactly.
  let redirectUri = '';
  if (searchParams?.google === 'exchange_failed') {
    const h = headers();
    redirectUri = googleRedirectUri(new Request(`http://${h.get('host') || 'localhost'}/settings`, { headers: h }));
  }

  const analytics = google.connected && hasAnalyticsScope(google.scopes);
  const business = google.connected && hasBusinessScope(google.scopes);
  const permissions = [
    { label: 'Search Console', on: google.connected, note: google.connected ? 'Rankings and searches' : 'Not connected' },
    { label: 'Google Analytics', on: analytics, note: !google.connected ? 'Not connected' : analytics ? 'Website traffic' : 'Reconnect and allow Google Analytics' },
    { label: 'Google Ads', on: google.connected, note: google.connected ? 'Campaign figures' : 'Not connected' },
    {
      label: 'Business Profile',
      on: business,
      note: business ? 'Calls, visits and review replies' : google.connected ? 'Reconnect and allow Business Profile' : 'Not connected',
    },
  ];

  const serperSaved = savedKeyInfo('serper');
  const ads = googleAdsConfig();
  const services = [
    { label: 'Google sign-in', ready: google.configurable, note: 'Connecting the Google account above' },
    {
      label: 'Google Ads access',
      ready: (process.env.ADS_PROVIDER ?? '').toLowerCase() === 'google' && !!ads.developerToken && !!ads.clientId && !!ads.clientSecret,
      note: 'Campaign figures on Google Ads and Overview',
    },
    { label: 'Facebook & Instagram', ready: !!metaLive?.ok, note: 'Social Media (token below)' },
    { label: 'Google rank checks', ready: serperConfigured(), note: 'Rank Checks and Local Rankings' },
    { label: 'SERP Agent connection', ready: !!process.env.AUTOMATION_INGEST_TOKEN?.trim(), note: 'City rankings posted by the SERP Agent' },
    { label: 'AI checks (Gemini)', ready: engineConfigured('gemini'), note: 'AI Checks and AI Visibility' },
    { label: 'AI analyst', ready: claudeReady() || engineConfigured('gemini'), note: 'Ask AI chat' },
    { label: 'Report email', ready: smtpSettings().ready, note: 'Emailing reports from Reports & History' },
  ];

  return (
    <>
      <header className="bar">
        <div className="client">
          <div className="c-logo" style={{ background: '#fff', border: '1px solid #E2E8F0' }} aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file */}
            <img src="/brand/kleza-mark.png" alt="" width={34} height={18} />
          </div>
          <div>
            <div className="c-row">
              <h1>Settings</h1>
              <span className="pill violet">Admin</span>
            </div>
            <div className="c-meta">
              <span>
                {clients.length} {clients.length === 1 ? 'client' : 'clients'}
              </span>
              <span className="dot" />
              <span>{google.connected ? `Google: ${google.email || 'connected'}` : 'Google account not connected'}</span>
              {session?.u && (
                <>
                  <span className="dot" />
                  <span>Signed in as {session.u}</span>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      {credentials.isDefault && (
        <div className="set-notice bad" role="alert">
          <b>Sign-in still uses the default username and password.</b> Anyone who can open this address can sign in. Ask your developer to set
          a private sign-in on the server before sharing the link.
        </div>
      )}
      {result && (
        <div className={`set-notice ${result.tone}`} role="status">
          <span>
            {result.text}
            {redirectUri && (
              <>
                {' '}
                <code>{redirectUri}</code>
              </>
            )}
          </span>
        </div>
      )}

      <ClientSetup clients={clients} selected={selected} />

      <div className="grid g2">
        <KzCard
          title="Google account"
          sub="One sign-in covers every client’s Search Console, Google Analytics and Google Ads."
          right={google.connected ? <span className="pill green">Connected</span> : <span className="pill gray">Not connected</span>}
        >
          {google.connected && (
            <p style={{ margin: '0 0 10px', fontSize: 14 }}>
              <b>{google.email || 'Google account'}</b>
              {google.connectedAt && (
                <span className="muted">
                  {' '}
                  · since {new Date(google.connectedAt).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                </span>
              )}
            </p>
          )}
          <ul className="set-list">
            {permissions.map((p) => (
              <li key={p.label}>
                <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Check on={p.on} />
                  {p.label}
                </span>
                <span className="muted" style={{ fontSize: 12.5, textAlign: 'right' }}>
                  {p.note}
                </span>
              </li>
            ))}
          </ul>
          {google.configurable ? (
            <div className="actions" style={{ marginTop: 14 }}>
              {google.connected ? (
                <>
                  <a className={analytics ? 'btn sm' : 'btn sm primary'} href="/api/auth/google/start">
                    {analytics ? 'Reconnect' : 'Reconnect to add Google Analytics'}
                  </a>
                  <form action="/api/auth/google/disconnect" method="post">
                    <button className="btn sm" type="submit">
                      Disconnect
                    </button>
                  </form>
                </>
              ) : (
                <a className="btn sm primary" href="/api/auth/google/start">
                  Connect Google account
                </a>
              )}
            </div>
          ) : (
            <p className="foot-note" style={{ margin: '12px 0 0' }}>
              Google sign-in is not set up on the server yet.
            </p>
          )}
        </KzCard>

        <KzCard title="Set up on the server" sub="Shared by every client. Ask your developer to turn on anything marked Not set up.">
          <ul className="set-list">
            {services.map((s) => (
              <li key={s.label}>
                <span>
                  {s.label}
                  <small>{s.note}</small>
                </span>
                {s.ready ? <span className="pill green">Ready</span> : <span className="pill gray">Not set up</span>}
              </li>
            ))}
          </ul>
        </KzCard>
      </div>

      <KzCard
        title="Facebook access token"
        sub="Social Media, the Overview social charts and the report read Facebook and Instagram with this token, for every client."
      >
        <MetaToken saved={savedKeyInfo('meta')} fromEnv={!!process.env.META_ACCESS_TOKEN?.trim()} live={metaLive} />
      </KzCard>

      <KzCard title="Serper API key" sub="Google rank checks on Local Rankings and Rank Checks search Google through Serper.">
        <SerperKey saved={serperSaved} fromEnv={!!process.env.SERPER_API_KEY?.trim()} />
      </KzCard>
    </>
  );
}
