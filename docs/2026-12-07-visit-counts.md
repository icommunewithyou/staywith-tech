# Visit counts with nobody in them (2026-12-07)

The first step from the 100k-monthly-users research (rorlabs repo, `docs/2026-12-07-월10만-활성이용자-조사.md`). Until now there was no way to know monthly or daily visitors, or how many newcomers come back.

## How it counts

- The browser (`site/assets/ror-visits.js`) keeps two dates in localStorage: the last day it was counted and the month it first came.
- The first time the site is opened each day it sends `POST /api/visits` with `{day, month, fresh, since, app}`. Later opens that day send nothing. The dates are remembered only once the server has the visit.
- A browser that sends Global Privacy Control or Do Not Track: see the next section (counted as a visit only).
- The server (`api/visits.js`) adds each visit to day and month totals and keeps nothing that says who: no ID, cookie, address or device detail.
  - The address is held in memory for a day only, so that one address cannot fill the totals (500 a day). At most 100,000 addresses are tracked a day; when full, addresses not yet seen that day are not counted, so a flood of new addresses cannot lift the cap.
  - Totals are saved in `DATA_DIR/visits.json`. Day totals are kept 400 days; month totals are kept.
- Days are in New York time. `VISITS_TZ` changes that.

## Visits, visit days and do-not-track (added the same day, 20261207d)

Asked for: count the days and the number of visits, and count browsers with GPC or DNT on by their visit attempt.

- Every page opening sends `{visit: true, ...}`; the server adds one to the day's and month's `visits`. More than 3,000 a day from one address are not counted.
- The first opening each day also sends `day: true` and `nth`, which day of the month this is for that browser (1–31). The browser now keeps `n` (days it came this month) next to `last` and `since`. The server adds to the month's `visitDays` and `nth[n]` (people who reached their n-th day).
- So each month shows days per visitor (`visitDays ÷ active`), visits per visitor (`visits ÷ active`), and how many came on 1, 2–3, 4–7, 8–14 and 15+ days (`nth[a] − nth[b+1]`).
- Do-not-track: if the browser has `navigator.globalPrivacyControl` or `doNotTrack` on, or the request carries `Sec-GPC: 1` or `DNT: 1`, nothing is stored in the browser and only `{visit: true, optout: true}` is sent. The server adds it to `optout` (do-not-track visits) only, never to visitors or `visits`: with nothing to tell one person from another, it cannot be a person.
- A page from before still sends `{day: true, ...}` without `visit`; that is still accepted.
- Totals saved before (the first day) are carried over when read: a day's `visits` = its visitors, a month's `visitDays` = the sum of its days' visitors, `nth = {1: active}`.
- Privacy policy: the "Visit counts" row in section 3, section 8 and the note at the top.
- The operator page script (`assets/visits-admin.js`) is now one file for both sites; its words follow the page's `lang`.
- Version `20261207c` → `20261207d`, cache `staywith-v33` → `staywith-v34`.
- Tests: `tools/us/visits.test.js` (21) and `visits-routes.test.js` (2, including the GPC and DNT headers). All 714 pass.

## Where to see it

Open `/visits-admin.html` and enter the operator key. It shows:

- visitors this month, visits, days and visits per visitor, the average day, do-not-track visits, and visitors last month
- DAU/MAU
- the share of last month's newcomers who came back
- a table by month, a table of how many days people came in a month, and the last 30 days (with visits and do-not-track visits)

The API behind it is `GET /api/visits/admin`, which also needs the operator key.

## Limits

These are estimates. A cleared browser, a private window, or another device or browser counts as another person.

Coming back is measured by calendar month (newcomers of a month seen again the next month), because visits are never linked to a person.

## Files

- New: `api/visits.js`, `site/assets/ror-visits.js`, `site/visits-admin.html`, `site/assets/visits-admin.js`
- `api/server.js`: two routes, saved on stop
- `site/index.html`: one script line
- `site/privacy.html`: a "Visit counts" row in section 3, the two stored dates in section 8, and a note at the top
- Tests: `tools/us/visits.test.js` (15) and `visits-routes.test.js` (2). All 708 tests pass.

## Review

A code review found nothing serious. Three things were fixed: the address list is never emptied early, months after the first start their daily average on the 1st, and browsers that send GPC or DNT are skipped (on both sites now). Left as is: the server takes the first `X-Forwarded-For` entry as the visitor's address, as every route does. If the proxy in front (Caddy) does not overwrite that header, a faked address gets around the cap. Worth checking in the server setup.

## Deployed (2026-12-07, 20261207c)

Uploaded to KVM4 together with a restart of the API container. Details, backup and rollback are in `kvm4_config/README.md` (2026-12-07, 세 번째). On the live site the counter sends its visit (200), the operator route refuses without a key, and the saved file holds totals only.
