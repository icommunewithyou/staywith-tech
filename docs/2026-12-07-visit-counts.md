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

## Visitor groups (added the same day, 20261207e)

Asked for: count visitors by region, score band, each of the 9 risk types and age, separately but combinable; ages and scores as exact values and ranges (e.g. 24–32); periods by year, month and any chosen months.

- **Two sources**: (1) visitors in a month or chosen period, (2) every saved score. (2) only groups the existing `scores.json` on request.
- **What a visitor's browser sends** (`site/assets/ror-visits.js`): only a browser whose index is kept on the server (`state.synced`, which on this site needs the consent box), once a month: `{group: {country, region, age, idx, mi}}`, without the token. Browsers that send GPC or DNT never send it, and the server refuses it when the request carries `Sec-GPC`/`DNT`. The browser writes the month (`gm`) **before** sending, so a group is never counted twice (one cut off mid-way is lost for that month). It tries 3 seconds after the page loads and again when the page is left.
- **What the server keeps** (`api/visit-groups.js`): country, region (kept only when it is one of the engine's 17 Korean province names; anything else or none is `?`, so nobody can fill the region list with names of their own), age in years and its 10-year band, the score (index rounded) and its band (six steps), the biggest risk type, and each type's band. The area index values are dropped. A type's band is its index ÷ its weight (this site: the country's weights), split at the same edges as the total (50, 75, 100, 150, 300). Only the **number of people in each combination** is added per month (`months[m].groups`), up to 200,000 combinations a month (beyond that counted in `groupsOver`).
- **Asking** (`GET /api/visits/admin/groups`, operator key): `source=visitors|scores`; period `month=YYYY-MM`, `year=YYYY` or `from=YYYY-MM&to=YYYY-MM`; values `c r a g t M1…M9`; ranges `ageFrom ageTo scoreFrom scoreTo` (one end alone asks for that number). Answer: how many match, the spread on every dimension, and the lowest, middle and highest age and score.
- **Periods**: visitors over several months are the months added together; someone who came in two months counts twice (the page says so). Saved scores are picked by the month they were last saved.
- **Limits**: saved scores hold only the age band, so they cannot be picked by age (the server answers 400; the page hides those boxes). U.S. answers have no region, so they show as Unknown. People who already keep an index are counted from their first visit after this goes live.
- **Privacy policy**: a "Visitor groups" row in section 3; operator statistics in the "Inferences" row; section 8 storage; the note at the top. Age in years is new (the index record holds the age band only), so it is named.
- Version `20261207d` → `20261207e`, cache `staywith-v34` → `staywith-v35`.
- **Fixed after review**: (1) regions were any letters; now only the known provinces are kept. (2) When the visit's answer came back after the 3-second group ping, saving it wiped the "said this month" mark, so the group could be sent twice; the mark is now kept (`keepSaid`). The band comes from the unrounded index and the score is rounded, so 49.6 is score 50 in band "safe+" (the same band the visitor saw).
- **Left to do**: the server takes the first `X-Forwarded-For` value as the address, so if the proxy only appends to it, the per-address limit (500 a day) can be dodged (older code). Group counts are kept for every month and never pruned (about 14 MB for a month at the 200,000 cap); with heavy traffic they should move to their own file or old months should be compacted.
- Tests: `tools/us/visit-groups.test.js` (12) and `visits-routes.test.js` (3).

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

## States, counties and 시·군·구 (added the same day, 20261207f)

The operator asked for "state and county" and then "시·군·구 in Korea too".

- **New value `d`** (district). On this site: the county's FIPS code (`36047` = Kings, NY), found from the ZIP code on the device; the ZIP code never leaves the browser. The region is the state's two letters. (rorlabs.ai keeps a Korean district as `"서울특별시 중구"`, since several 시·도 have a 중구.)
- **Only known values are kept**: states and counties from `api/us/counties.json` (56 states and territories, 3,232 counties), and a county only when it lies in the state sent. Anything else is `?`. The server passes `places: { US: usPlaces(US_COUNTIES) }`.
- **Older counts**: keys only grow at the end (`KEY_FIELDS`), so a key from before counties reads as county `?`.
- **Asking**: `d=36047`; the answer's `labels.d` gives the name and its state (`{name, r}`). The operator page lists only the chosen state's counties, lets go of the county when the state changes, and shows the 50 commonest counties.
- **Limits**: saved scores hold no state or county (they show as `?`). The score record's group label was left alone so that group comparisons (50 people or more) are not split by state.
- **Privacy**: county, exact age and score together can leave a cell of one person in a small county. Only the operator sees it, and nothing says who. The "Visitor groups" row, the ZIP code paragraph (where the county goes) and the note at the top were updated.
- Version `20261207e` → `20261207f`, cache `staywith-v35` → `staywith-v36`.
- Tests: `tools/us/visit-groups.test.js` (15), `visits-routes.test.js` checks a New York county end to end.

## Follow-ups done (the same day)

- **Per-address limits (`X-Forwarded-For`)**: checked on the servers. Each site has one proxy in front of the API (rorlabs.ai: Traefik 3.7, staywith.tech: Caddy 2.11), and neither trusts an `X-Forwarded-For` sent by the visitor: each writes the address it saw (no trusted proxies are set). So the limits could not be dodged as set up. To stay safe if a proxy ever appends instead, the **last** value (the proxy's) is now taken, not the first (`api/client-address.js`, used for every per-address limit).
- **Group counts in files of their own**: a month's group counts are now kept in `visit-groups/YYYY-MM.json`, not in `visits.json`. A busy month rewrites only its own file; past months are read only when the operator asks.
  - Groups found inside `visits.json` (the earlier layout) are moved out when the server starts: the month's file is written and checked first, then they are taken out of the totals, so nothing counts twice.
  - Rolling back: the older code cannot read the month files, so group answers look empty (the totals stay). Back up `data_en/visit-groups/` with `visits.json`.
- No page changed, so the version stays. Files to upload: `api/server.js`, `api/visits.js` and the new `api/client-address.js`.
- Tests: `tools/us/visit-groups.test.js` (17), `client-address.test.js` (3).

## Small cells and the band edge (the same day, 20261207i)

The operator decided: hide small cells as "under 5", leave saved scores as they are, and band by the rounded score.

- **Small cells** (`visit-groups.js` `hideSmall`, done on the server so the numbers never reach the page):
  - In the county spread, a cell of 1 to 4 people is sent as `null` and shown as "under 5".
  - When a county is picked, every cell of 1 to 4 is "under 5". If the answer itself is under 5, the count is too (`small: true`), and the lowest, middle and highest age and score are not sent (they would be someone's own).
  - States, the whole, and the unknown county keep exact numbers. The stored files keep exact counts; only what is shown is hidden.
- **Band edge**: the score band is now read from the rounded score. Index 49.6 is score 50, in the band from 50, so a score range and its band always pick the same people. In a rare edge case this can be one band off from what the visitor saw. Area bands are unchanged. Counts already made this month keep the earlier band.
- **Saved scores**: left as they are, as decided.
- Version `20261207h` → `20261207i`, cache `staywith-v38` → `staywith-v39`. Files to upload: `api/visit-groups.js`, `api/visits.js`, `assets/visits-admin.js` and the version-bumped pages.
- Tests: `tools/us/visit-groups.test.js` (19); `visits-routes.test.js` checks one person in a county shows as under 5.

## Hiding beside small cells (the same day, 20261207j)

Hiding 1 to 4 alone could be undone by subtraction on the same screen: if Kings County was the only hidden county in NY, the NY count less the other counties gave it; inside a picked county, if one age band was hidden, the county's count less the other bands gave it.

- **Hidden beside** (`visit-groups.js` `hideBeside`, on the server): in every table whose cells add up to a count the page shows, the smallest other cells are hidden too, until the hidden ones are at least two, add up to at least 5, and add up to more than one each (two hidden cells adding up to 2 would be one person each).
  - Which tables: when a county is picked, every spread (they add up to its count). Otherwise the counties of each state on their own (they add up to that state's count), and when a state is picked its unknown county is one of them.
  - States, ages, scores and types outside a picked county are not hidden, as before.
- **One word for every hidden cell**: a cell hidden beside a small one may hold 5 or more, so "under 5" would be wrong for it. Showing two words would also undo the hiding (with "under 5" and "5 or more" beside a total of 6, both are known). Every hidden cell now shows "hidden", and the note under the tables says why. A picked county with under 5 people still says "Under 5 people match".
- **Not covered**: comparing several questions (for example ages 0–44 and 0–45 in one county, each 5 or more) can still tell one person's age. This is the operator's own page behind the key, so it is left as it is.
- Version `20261207i` → `20261207j`, cache `staywith-v39` → `staywith-v40`. Files to upload: `api/visit-groups.js`, `assets/visits-admin.js` and the version-bumped pages.
- Tests: `tools/us/visit-groups.test.js` (20).

## Privacy policy: the province in a score's group label (the same day)

The browser builds a kept score's group label as country, age band, `region: s1.sido || s1.regionName || ''` and job group. An answer with a Korean address therefore keeps its province (시·도) with the index record, and the saved-score group counts can be split by it. U.S. answers send no region there. The privacy policy said only "country, 10-year age band, and job group".

- `site/privacy.html`: the "Characteristics in broad bands" row and the group counts in the "Inferences" row now name the province for a Korean address, and the effective-date note says it was always kept and written into the policy on December 7, 2026.
- Nothing else changed. Pages are fetched from the network first by the service worker, so no version bump. File to upload: `site_en/privacy.html`.
- Test: `tools/us/visits.test.js` checks both rows.
