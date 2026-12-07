# Visit counts with nobody in them (2026-12-07)

The first step from the 100k-monthly-users research (rorlabs repo, `docs/2026-12-07-월10만-활성이용자-조사.md`). Until now there was no way to know monthly or daily visitors, or how many newcomers come back.

## How it counts

- The browser (`site/assets/ror-visits.js`) keeps two dates in localStorage: the last day it was counted and the month it first came.
- The first time the site is opened each day it sends `POST /api/visits` with `{day, month, fresh, since, app}`. Later opens that day send nothing. The dates are remembered only once the server has the visit.
- A browser that sends Global Privacy Control or Do Not Track is not counted at all, as the privacy policy says.
- The server (`api/visits.js`) adds each visit to day and month totals and keeps nothing that says who: no ID, cookie, address or device detail.
  - The address is held in memory for a day only, so that one address cannot fill the totals (500 a day). At most 100,000 addresses are tracked a day; when full, addresses not yet seen that day are not counted, so a flood of new addresses cannot lift the cap.
  - Totals are saved in `DATA_DIR/visits.json`. Day totals are kept 400 days; month totals are kept.
- Days are in New York time. `VISITS_TZ` changes that.

## Where to see it

Open `/visits-admin.html` and enter the operator key. It shows:

- visitors this month, the average day, and visitors last month
- DAU/MAU
- the share of last month's newcomers who came back
- a table by month and a table of the last 30 days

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
