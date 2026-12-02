import type { Metadata } from 'next';
import { Suspense } from 'react';
import { KZ_NAV } from '@/components/kleza/nav';
import { authReadiness } from '@/lib/env';
import { LoginForm } from './LoginForm';
import './login.css';

export const metadata: Metadata = { title: 'Sign in' };

/**
 * Rendered per request, never prerendered.
 *
 * This page reads `DASHBOARD_USERNAME`, `DASHBOARD_PASSWORD` and `AUTH_SECRET`
 * through `authReadiness()`. As a static route those were evaluated during
 * `next build` — when a deploy has no environment variables yet — and the
 * resulting "sign-in is not configured" notice was frozen into
 * `login.html` and then served from the Next cache. Setting the variables on
 * the server afterwards could never clear it, because nothing re-rendered.
 *
 * Any page whose output depends on runtime environment must opt out of static
 * generation, however cheap the page looks.
 */
export const dynamic = 'force-dynamic';

/**
 * The sign-in page, in the Kleza Reports look: Kleza's logo and navy beside
 * the form, and the sidebar's screens (from nav.ts, so the list never drifts
 * from the app) as what the login opens.
 */
export default function LoginPage() {
  const readiness = authReadiness();

  return (
    <main className="kl">
      <section className="kl-side" aria-label="About Kleza Reports">
        {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file */}
        <img className="kl-side-logo" src="/brand/kleza-logo-white.png" alt="Kleza" width={177} height={40} />

        <div className="kl-hero">
          <p className="kl-eyebrow">Kleza Reports</p>
          <p className="kl-headline">Every client’s marketing results, month by month.</p>
          <p className="kl-lead">
            SEO, Google Ads, social media and AI search for each client, from their connected
            accounts, and sent to them as a Kleza report.
          </p>

          <div className="kl-groups">
            {KZ_NAV.map((group) => (
              <div key={group.label}>
                <p className="kl-group-label">{group.label}</p>
                <ul className="kl-chips">
                  {group.items.map((item) => (
                    <li key={item.href}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {item.paths.map((d) => (
                          <path key={d} d={d} />
                        ))}
                      </svg>
                      {item.label}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <p className="kl-foot">Kleza Solutions · kleza.io</p>
      </section>

      <section className="kl-main">
        <div className="kl-panel">
          {/* The brand panel is hidden on small screens; the logo comes here instead. */}
          {/* eslint-disable-next-line @next/next/no-img-element -- a static brand file */}
          <img className="kl-mobile-logo" src="/brand/kleza-logo.png" alt="Kleza" width={160} height={36} />

          <div className="kl-card">
            <h1 className="kl-title">Sign in</h1>
            <p className="kl-sub">One login covers every client on the roster.</p>

            <Suspense fallback={null}>
              {/* Never prefilled. A prefilled username is half a credential. */}
              <LoginForm defaultUsername="" />
            </Suspense>

            {!readiness.ready && readiness.isProduction && (
              <p className="kl-alert" role="alert">
                <b>Sign-in is not configured.</b> This deployment needs {readiness.missing.join('; ')}.
                Set that in the server environment, then rebuild and restart. No one can sign in
                until then.
              </p>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}
