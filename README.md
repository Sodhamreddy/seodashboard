# Kleza Reports

Kleza's client reporting dashboard: one login, every client, month by month.
It shows each client's Google Analytics, Google Ads, Search Console rankings,
Business Profile, Yelp, social media and AI-search visibility, and sends
Kleza-branded PDF reports by email.

Live at https://seodashboard.kleza.io (branch `version-3`).

```bash
npm install
cp .env.example .env.local     # optional for a first run
npm run dev                    # http://localhost:3001
```

In development the default sign-in is `admin` / `seo-dashboard`. In production
`DASHBOARD_USERNAME`, `DASHBOARD_PASSWORD` and `AUTH_SECRET` are required and
sign-in refuses everyone until they are set.

For how the dashboard is used day to day (clients, Settings, reports), see
[DOCUMENTATION.md](DOCUMENTATION.md).

---

## The one rule: real data only

Every figure comes from a connected source or from the client's imported
monthly workbook, and says which. A source that is not connected shows
**Not connected** with the reason, phrased as the fix. Nothing generates
sample or placeholder figures, and nothing borrows another client's account:
each client reads only the accounts saved for it in Settings.

---

## Screens

| Route | Screen |
|---|---|
| `/client/overview` | Overview: KPIs, trend, the month in brief, executive summary |
| `/client/business-profile` | Google Business Profile calls and visits (workbook or entered figures, else Google's own once access is approved) |
| `/client/analytics` | Google Analytics (GA4) |
| `/client/google-ads` | Google Ads |
| `/client/yelp` | Yelp Ads (workbook or entered figures) |
| `/client/social` | Social Media (Meta Graph API, or workbook import) |
| `/client/local-rankings` | Local Rankings (SERP Agent runs, else Search Console) |
| `/client/ai-visibility`, `/client/ai-serp` | AI Visibility and AI SERP (Gemini checks) |
| `/workspace/analyst` | AI Marketing Analyst (chat) |
| `/workspace/reports` | Reports & History: build, download, email and schedule reports |
| `/admin/clients`, `/admin/import` | All Clients; Data Import (monthly Excel workbook; Yelp and Business Profile figures by hand or CSV) |
| `/settings` | Per-client setup, the Google account, server status |
| `/serp`, `/ai-overview`, `/gmb-reviews` | Rank Checks, AI Checks, Review Replies (the tools the screens link to) |
| `/client-report` | The printable report the PDF is made from |

The client screens and Settings use the Kleza shell (`src/app/(kleza)`, styled
by `src/components/kleza/kleza.css`). The three tool pages use the older shell
in `src/app/(dash)` with Tailwind. Both are set in Plus Jakarta Sans.

---

## Code layout

```
src/
  middleware.ts            Login gate; only sign-in and the SERP Agent ingest route are open
  instrumentation.ts       Starts the clock that sends scheduled report emails
  app/
    (kleza)/               Client screens, workspace, admin, settings
    (dash)/                Rank Checks, AI Checks, Review Replies
    client-report/         Printable report (A4 landscape, workbook layout), rendered to PDF by puppeteer-core
    api/                   auth · clients · domain · integrations · serp · ai-* · gmb · kleza/*
  components/kleza/        Shell, KPI cards, charts, sheets, analyst drawer
  lib/
    kleza/                 Screen data, metrics, periods, workbook import, reports, mailer, PDF
    providers/             GA4, Google Ads, Search Console, Business Profile, Meta, SERP, AI checks
    clients.ts             The client roster and each client's account IDs
    store.ts               JSON file store under .data/
```

---

## Server settings

Everything the server reads is listed, with comments, in
[.env.example](.env.example). **Settings → Set up on the server** shows which
services are ready without showing any values.

## SERP Agent ingest

The SERP Agent runs elsewhere and posts each run, one call per client, to the
only route outside the login gate. It answers 503 until
`AUTOMATION_INGEST_TOKEN` is set on the server.

```bash
curl -X POST https://seodashboard.kleza.io/api/serp/runs \
  -H "authorization: Bearer $AUTOMATION_INGEST_TOKEN" \
  -H 'content-type: application/json' \
  -d '{
    "domain": "example.com",
    "engine": "google",
    "device": "desktop",
    "location": "Detroit, MI",
    "results": [
      { "keyword": "24 hour home care", "position": 4, "url": "https://example.com/care" },
      { "keyword": "senior care near me", "position": null }
    ]
  }'
```

`position: null` means the agent searched and the site was not in the results;
it is recorded, not skipped. `previousPosition` is optional and, when sent,
wins over the stored comparison. `domain` must match a client exactly.

## Stored data

Everything the app saves is JSON under `.data/` (git-ignored): the client
roster, the Google connection, SERP runs, AI checks, imported workbooks,
Yelp and Business Profile figures entered by hand (`.data/figures/`), report
history and schedules, and a response cache. Back it up before
replacing the directory. Moving to a database means reimplementing
`readJson` / `writeJson` in `src/lib/store.ts`.

## Deploying

Every push to `version-3` deploys through
[.github/workflows/deploy.yml](.github/workflows/deploy.yml): the runner calls
`deploy/deploy-ssh.sh` on the server, which builds the commit in a staging copy
while the live site keeps serving, swaps it in, checks `/login` answers, and
restores the previous build if it does not. `.env.local` on the server is never
touched by a deploy.

`next dev` and `next build` write to separate folders (`.next` and
`.next-prod`), so a production build never breaks a running dev server.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server on port 3001 |
| `npm run build` | Production build into `.next-prod` |
| `npm start` | Serve the production build |
| `npm run typecheck` | `tsc --noEmit` |
