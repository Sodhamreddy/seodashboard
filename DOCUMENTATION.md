# Kleza Reports: how to use it

From adding a client to emailing their monthly report, in the order you do it.

- [1. Sign in](#1-sign-in)
- [2. Connect Google once](#2-connect-google-once)
- [3. Add a client](#3-add-a-client)
- [4. Set up each client](#4-set-up-each-client)
- [5. Import the monthly workbook, or enter figures](#5-import-the-monthly-workbook-or-enter-figures)
- [6. The screens](#6-the-screens)
- [7. Send the report](#7-send-the-report)
- [8. Server setup (for the developer)](#8-server-setup-for-the-developer)
- [9. Troubleshooting](#9-troubleshooting)

---

## 1. Sign in

One login covers every client. Sign-in details are set on the server; if
Settings shows a red notice about the default username and password, ask your
developer to set private ones before sharing the link.

---

## 2. Connect Google once

**Settings → Google account → Connect Google account.** One sign-in covers
Search Console, Google Analytics and Google Ads for every client. Use a Google
account that can see all the clients' properties and Ads accounts.

The card lists what the connection allows. If Google Analytics shows
"Reconnect and allow Google Analytics", press **Reconnect** and tick the
Analytics permission on Google's screen.

---

## 3. Add a client

**Settings → Client setup → Add client**, or **All Clients → Add client**.
A client is a name and a website. The website must match the property in Search
Console: `example.com`, without `https://` or a trailing slash.

To switch between clients, use the client menu in the header of any client
screen.

---

## 4. Set up each client

**Settings → Client setup**, then pick the client. Each client reads only its
own accounts: a blank field shows **Not connected**, never another client's
figures.

| Field | Where to find it | Feeds |
|---|---|---|
| **Google Analytics property** | Picked from the properties the connected Google account can see, closest match first | Google Analytics, Overview |
| **Google Ads account ID** | The 10-digit number at the top of Google Ads | Google Ads, Overview |
| **Facebook Page** | The Page link or its ID; the linked Instagram account is found from it | Social Media |
| **Business Profile listings** | Tick the client's listings from those the connected Google account manages (once Google approves access). Until then, type each listing's Business Profile ID (Business Profile settings → Advanced settings, not the store code), separated by commas | Google Business Profile, Overview, Review Replies |
| **Monthly report email: To, CC** | Who receives the PDF; separate several with a comma | Reports & History |
| **Greeting name** | The email opens "Hi *name*,"; blank opens "Hello," | Reports & History |
| **Tracked keywords** | One per line as `Location \| Keyword`; the location is optional. A CSV of `location,keyword` rows adds to the list | Rank Checks, Local Rankings |

Search Console needs no field: it is found from the website. The **Website**
line under the client's name says whether the connected Google account has it.

Press **Save changes**. Unsaved clients show an orange dot in the client list.

---

## 5. Import the monthly workbook, or enter figures

Pick the client at the top of **Data Import**. It has three tabs.

**Workbook → Upload workbook.** The monthly Excel report fills the figures no
API provides: Business Profile calls and visits (until Google's own are
connected), Yelp Ads, social media summaries, city keyword scans and AI SERP. The page shows how each sheet and
column was read and lists anything that looks wrong (for example, two months
with identical figures). Screens mark workbook figures as imported.

Live data comes first. Where a live source has a month (Google Analytics,
Google Ads, Meta, and Business Profile once Google approves access), the
screens, report and email use it, and a workbook or entered figures for that
month are set aside. Workbook and entered figures fill only what no live source
covers: Yelp Ads, other social platforms, city scans, AI SERP, and Business
Profile until it is connected.

**Yelp Ads** and **Business Profile.** Yelp has no API the dashboard can use,
and Google's Business Profile figures need Google's approval first, so their
monthly figures can also be typed in here, without a workbook.

- **Yelp Ads:** one row per month: impressions, clicks, avg. CPC, spend,
  leads, calls and avg. call length (`1:47`). **Add month** adds a row.
- **Business Profile:** pick the month, then enter phone calls and website
  visits for each location. A new month starts with last month's locations,
  so only the numbers need typing.
- **Import CSV or Excel** reads a file with the same columns (**Download CSV**
  gives one to fill in). The figures are shown for checking first; nothing is
  saved until **Save**. Rows that could not be read are listed with the reason.
- Only complete months can be entered. A month still running would read as
  a fall.

For each month, whichever was saved last wins: a hand entry or a workbook
upload. The **Source** column shows which one is on screen. **Remove** deletes
a hand entry; if a workbook has that month, its figures show again. Screens
say where each month's figures came from, and the report lists them as
"Entered by hand".

---

## 6. The screens

Pick the client and the period in the header. **Period** is a month, compared
with any earlier month (the month before by default), or a range of whole
months: **Last 3 / 6 / 12 months**, **Year to date**, or a **Custom range**
(From and To, up to 12 months). A range is compared with the range of the same
length just before it. The choice is in the page address,
so a shared link, the PDF and a generated report show the same period.

- Google Analytics, Google Ads and Search Console are read over the whole
  range, so a visitor is counted once.
- Workbook, entered and Business Profile figures are added up month by month:
  counts are added, rates such as CTR and bounce rate are worked out again,
  and follower counts are the last month's. A range is only reported when every
  month in it has figures; otherwise the screen names the months that are
  missing.
- The first load of a long range can take up to a minute while Google Analytics
  answers; it is quick after that.

| Screen | What it shows | Comes from |
|---|---|---|
| Overview | Headline figures, trend, the month in brief, an executive summary | Every connected source |
| Google Business Profile | Calls, website visits, direction requests and profile views by location | Workbook or entered figures; Business Profile API once Google approves access |
| Google Analytics | Users, sessions, channels, landing pages | GA4 |
| Google Ads | Spend, clicks, conversions, campaigns | Google Ads |
| Yelp Ads | Leads, calls, clicks, impressions, spend, call length | Workbook or entered figures |
| Social Media | Facebook and Instagram reach, engagements, followers, top posts | Meta, or the workbook |
| Local Rankings | Google positions by keyword and city | SERP Agent runs, else Search Console |
| AI Visibility, AI SERP | Whether AI answers cite the client for its keywords and buyer questions | Gemini checks |
| AI Marketing Analyst | Ask about a client and month in plain words | All of the above |
| All Clients | Every client side by side for the month | All of the above |

Positions from the SERP Agent compare runs, and Search Console compares its
last 28 days with the 28 before, so neither follows the reporting month. The
screens say so where it matters.

**Tools the screens link to:** Rank Checks (check tracked keywords on Google
now), AI Checks (run the Gemini checks and write buyer questions) and Review
Replies (Business Profile reviews, once Google approves access).

---

## 7. Send the report

**Reports & History**, or **Generate report** in any client header.

The report is laid out like the monthly workbook: an A4 landscape PDF with one
plain table per source, each showing the report month and the two months
before it side by side, newest first, with green/red against the month before.
The sections, in order: Google Business Profile (calls, visits, directions and
profile views by listing), Google Analytics (channels), Google Ads (every
campaign, month by month), Yelp Ads, Social media (by platform) and City
rankings. There are no charts or summaries; one line under the header names
where the figures came from. A range report sets the range beside the range
before it.

1. Pick the client, month and sections. Sections without data start switched
   off; included anyway, they print a short "not connected" note.
2. **Download PDF**, or **Email the PDF**. Recipients and greeting come from
   Settings and can be changed for this email only.
3. Tick **Send later** to schedule it. A scheduled email can be cancelled from
   the same card until it goes.

Every report is kept in **Report history** and reopens with its saved client,
months and sections. Emails arrive from "Kleza".

---

## 8. Server setup (for the developer)

Every server setting is listed, with comments, in [.env.example](.env.example).
**Settings → Set up on the server** shows which services are ready.

**Google Ads** needs a developer token from the Kleza manager (MCC) account
(Tools & Settings → Setup → API Center). It starts with Test access, which only
reads test accounts; apply for Basic access for live clients. Set the manager
account ID as `GOOGLE_ADS_LOGIN_CUSTOMER_ID` when client accounts sit under it.

**Google Business Profile** (calls, website visits, direction requests, profile
views, and review replies) is approved by Google for the app's project
(Assured), and the Google sign-in asks for it. A Google account connected before
that needs **Reconnect** in Settings once, allowing Business Profile. Then tick
each client's listings in Settings → Client setup.

- Google's figures cover the last 13 complete months, add up all of a client's
  listings, and are read at most every 30 minutes.
- Google's figures come first: a month Google has replaces what was saved on
  Data Import for it; saved figures fill only the months Google does not have.
- If any of a client's listings cannot be read, that client shows the reason
  instead of a smaller total.

**Facebook and Instagram** need a Meta token with `pages_show_list`,
`pages_read_engagement`, `read_insights`, `instagram_basic` and
`instagram_manage_insights`.

**Google sign-in redirect.** If connecting Google fails, Settings shows the
exact redirect address; it must be listed under the OAuth client in Google
Cloud → Credentials, character for character.

---

## 9. Troubleshooting

**A screen says Not connected for one client but works for another.**
That client's account is missing in Settings → Client setup. Add it and save;
the screens use it from the next load.

**Google Analytics says the property measures another website.**
The saved property belongs to a different site. Pick the right one in Settings.

**Local Rankings shows Search Console averages, not cities.**
The SERP Agent has not reported for this client. Add tracked keywords in
Settings and run them from Rank Checks.

**AI Visibility says the latest check is outdated.**
Run it again from AI Checks before sending the report.

**Yelp or Business Profile shows "No figures" for a month.**
Open the screen's **Enter figures** button. It opens Data Import at that client
and month. For Business Profile, the screen's data notes also say why Google's
own figures are missing (waiting for approval, no listings ticked in Settings,
or a listing the connected account does not manage).

**An email did not arrive.**
Check the recipients in Settings, and that Settings → Set up on the server
shows Report email as Ready.
