# Kleza Reports: how to use it

From adding a client to emailing their monthly report, in the order you do it.

- [1. Sign in](#1-sign-in)
- [2. Connect Google once](#2-connect-google-once)
- [3. Add a client](#3-add-a-client)
- [4. Set up each client](#4-set-up-each-client)
- [5. Import the monthly workbook](#5-import-the-monthly-workbook)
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
| **Business Profile location ID** | Only when the Google account manages several locations | Review Replies |
| **Monthly report email: To, CC** | Who receives the PDF; separate several with a comma | Reports & History |
| **Greeting name** | The email opens "Hi *name*,"; blank opens "Hello," | Reports & History |
| **Tracked keywords** | One per line as `Location \| Keyword`; the location is optional. A CSV of `location,keyword` rows adds to the list | Rank Checks, Local Rankings |

Search Console needs no field: it is found from the website. The **Website**
line under the client's name says whether the connected Google account has it.

Press **Save changes**. Unsaved clients show an orange dot in the client list.

---

## 5. Import the monthly workbook

**Data Import → Upload workbook.** The monthly Excel report fills the figures
no API provides: Business Profile calls and visits, Yelp Ads, social media
summaries, city keyword scans and AI SERP. The page shows how each sheet and
column was read and lists anything that looks wrong (for example, two months
with identical figures). Screens mark workbook figures as imported.

---

## 6. The screens

Pick the client and month in the header; the comparison month defaults to the
month before.

| Screen | What it shows | Comes from |
|---|---|---|
| Overview | Headline figures, trend, the month in brief, an executive summary | Every connected source |
| Google Business Profile | Calls and website visits by location; reviews once Google approves access | Workbook; Business Profile API |
| Google Analytics | Users, sessions, channels, landing pages | GA4 |
| Google Ads | Spend, clicks, conversions, campaigns | Google Ads |
| Yelp Ads | The Yelp Ads figures from the workbook | Workbook |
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

**Business Profile reviews** need Google to approve the app for the Business
Profile API first (a request form; days to weeks). Only after approval, set
`ENABLE_GMB_SCOPE=true` and reconnect Google in Settings. Turning it on earlier
can break the Google sign-in for everything else.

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

**An email did not arrive.**
Check the recipients in Settings, and that Settings → Set up on the server
shows Report email as Ready.
