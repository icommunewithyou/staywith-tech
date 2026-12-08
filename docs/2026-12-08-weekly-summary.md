# Weekly summary: the last 7 days in six cards (2026-12-08)

Ported from rorlabs.ai (commits `7e5444d..39c6db7`, `docs/2026-12-08-이번-주-요약.md` there). The code is copied and changed for this site; nothing is loaded from rorlabs.ai. The crash hotspot points are this site's own (`site/assets/hotspot-points.js`, built by `tools/us/build-fars-hotspots.js`).

## What

The "Weekly summary" tile on the home page (and the hero story cards) opens up to six cards about the last 7 days, in this order; a card with nothing to say is left out:

1. Index: how the index moved since the most recent day kept 7 to 60 days earlier, the area that moved most, and why ("You changed your answers" when the answers changed, else "The calculation was updated" when the engine version changed).
2. Risky places: crash hotspots this device passed ("Near a crash hotspot 3 times this week"), up to three places, each with how many times it was passed and its crash line. Off until the visitor turns the log on; until then an offer card with "Turn on" and "No thanks".
3. Local alerts: the air-quality alerts this site sent this device.
4. Family: the family alerts this site sent this device.
5. My to-do: items added and done this week.
6. One thing to try: the first public-agency check (`RORActions.CHECKS`) for the visitor's top areas that is not on the list yet, with "Add".

A visitor with no score sees six example cards, each marked "Example", without buttons; the first says "This is an example. Answer the questions to make it yours." The last card offers "Get it every Monday" when alerts are on and the Monday push is off.

## Rules

- Index history (`ror-hist`): one entry per device date `{d, v, m, st, ver, fp}`, last value of the day wins, older than 400 days dropped. `fp` is a hash of the answers with keys sorted. A stage-2 result made from entries the visitor chose not to keep ("Save on this device" unticked, `state.s2Temp`) is not written: the stage-1 result is, and the hash leaves those entries out.
- Visit log (`ror-visits`): `{id, n, at}`, a hotspot counted at most once an hour, older than 90 days dropped. A position counts when it is within the hotspot's own radius (150 m for FARS hotspots, 100 m for the city ones) and the reported accuracy is 100 m or better. Recorded only while the switch is on, the page is visible and the vault (if any) is open. Locking stops the watch; unlocking starts it again.
- Both lists live in the sealed store (`site/assets/ror-sealed.js`): plain without a vault, AES-GCM under the vault key with one. Loads, writes and reseals run one after another (`update(name, fn)` for read-modify-write). They are never in the backup file, the vault blob, the locked copy, the pairing payload, the push subscription or a family route. "Delete everything" and adopting a backup from another vault wipe them.
- The hotspot file is loaded only when needed (switch on, or the summary opened with the switch on), never in the page's script list. No points file → no switch and no offer card (`POINTS_URL`).
- Place line: name · times passed · crashes by kind (spec §4.2 "이름 · 횟수 · 사고 n건"): `fatal` "US-19 & Sea Ranch Dr · 2 times · 3 fatal crashes 2020–2024", `ksi` "… · 1 time · 4 serious or fatal crashes 2023–2025", `inj` "… · 1 time · 24 injury crashes 2023–2025". Singular for 1 ("1 time", "1 fatal crash"). Without the points file the line is "name · 2 times".
- Switch copy (places panel, and the offer card): "Your location is handled only on this device; only the hotspot name and time are kept here. Recorded only while the app is open." with a "Data sources" link to `privacy.html#data-sources`.
- A push tap opens `/#week`: the summary opens, a locked vault is asked to unlock first, and the automatic sign-up prompt is skipped on that load.

## Server

- `api/week.js` (as rorlabs.ai): per push subscription id, the alerts sent in the last 14 days (at most 40) `{at, k, a, fam, t}` (`t` is the title as sent; a family title holds the member’s name) and `sentWk`, the ISO week the Monday push last went. Dropped on unsubscribe and when the subscription is gone (`prune` before every weekly run). Started in `VISITS_TZ` (default `America/New_York`) with `{engine: E.VERSION}` and `firstHour: 11`; an engine version change is remembered with its time (`changedAt`). A model data refresh is not a calculation change and does not push anyone.
- `POST /api/push/week {endpoint}` → `{items}`: the last 7 days for that subscription. 400 for a missing, empty or longer-than-1024 endpoint.
- Recorded on each alert actually sent (a failed, duplicate, capped or dry-run one is not):
  - `api/us-alerts.js` (air-quality alerts, own and family share `deliverWith`): `{k: event, a: 'County, ST' (the state alone when the county name is unknown), fam, t: the title as sent}`.
  - `api/wrn.js` (Korean 기상특보, as rorlabs.ai): `{k: warning name, a: district or family member, fam, t}`. Wired here, but idle in practice: this page registers only U.S. places (see `2026-12-08-family.md`).
- Weekly push (`server.js weeklyPush`, every 10 minutes, first a minute after start): on Monday and Tuesday (Tuesday covers a Monday outage), from 11:00 to 21:00 New York time (11:00 ET is 08:00 Pacific, so the West Coast does not get it before 08:00), once per ISO week per subscription with the `week` topic, only if last ISO week (Mon–Sun, New York) had a sent alert for it or the engine version changed last week. Title "Last week", body joins "2 alerts near you", "1 family alert", "The calculation was updated" with " · ", URL `/#week`, tag and topic `week`, TTL 6 h. `markSent` after a send succeeded (a timeout counts, the push service may have accepted it), saved at once, so a restart on Monday does not send twice. One run at a time (`week.run`), at most 3 tries per subscription per ISO week (`tries`), and one subscription failing does not stop the rest.
- `api/push.js`: the `week` topic, off unless asked for.

## Off by default

The Monday push (`week` topic, "Weekly summary (Monday morning)" in the places panel) and the hotspot log are both off until the visitor turns them on.

## Files

- New: `api/week.js`, `site/assets/ror-sealed.js` (as rorlabs.ai), `site/assets/ror-week.js` (English, U.S. crash lines and examples).
- `api/server.js`, `api/push.js`, `api/us-alerts.js`, `api/wrn.js`: as above.
- `site/assets/ror-onboard.js`: the sealed store, `record()` from both result screens and after unlock, `openStories(start, cards, opts)`, the tile and hero stories open the summary, `#week` skips the sign-up prompt, lock/unlock stop and start the watch, "Delete everything" clears `ror-visits-on` and `ror-visits-offer-closed`.
- `site/assets/ror-places.js`: Monday checkbox, the hotspot switch, `RORPlaces.setTopic` (refused while locked).
- `site/assets/ror-actions.js`: exports `addItem` and `CHECKS`. `site/assets/ror-account.js`: the sign-up rollback after "ID taken" reseals the lists.
- `site/index.html`: `ror-sealed.js` before `ror-onboard.js`, `ror-week.js` after `ror-actions.js`; the story tile is live and describes the example summary.
- `site/privacy.html`: the December 8, 2026 note, the on-device history and hotspot log in section 2, the "Data sources" note (FARS and the four city datasets, with the City of Chicago's required sentence), and a "Sent-alert record" row in section 3.

## Version

`20261208b` → `20261208c` for every `?v=` in `site/`, cache `staywith-v42` → `staywith-v43`.

## Tests

`tools/us/week.test.js` (New York time, with the November and March clock changes), `week-routes.test.js`, `sealed.test.js`, `week-page.test.js` (from rorlabs.ai, with this site's copy, points and pages), record tests in `us-alerts.test.js` and `wrn-family.test.js`; version pins in `feed-page.test.js` and `link-page.test.js`, the story tile in `coming-soon.test.js`, the wipe list in `keep-page.test.js`. `node --test tools/us/`: 942 pass.

## Deploy record (2026-12-08, 20261208c)

- KVM4 (2.25.243.236), `/root/ror_sites/`. Before the upload the 18 server files equalled commit 33848f0 (the previous deploy). `api/model.js` was not uploaded.
- Backup: `/root/backup/staywith-pre-20261208c-20261208-015417.tgz` (600, the 18 changed files and `data_en/*.json`).
- Uploaded from commit 7494678 (`git archive`, LF, mode 644): `api/push.js`, `api/server.js`, `api/us-alerts.js`, `api/week.js` (new), `api/wrn.js`, `site_en/assets/` `hotspot-points.js`, `ror-sealed.js`, `ror-week.js` (new) and `ror-account.js`, `ror-actions.js`, `ror-onboard.js`, `ror-places.js`, pages `biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`. `docker restart ror_api_en`; all 22 server hashes equal the commit.
- Checked on staywith.tech: `/api/health` 200, empty `POST /api/push/week` 400 (route exists), `hotspot-points.js?v=20261208c` 200, cache `staywith-v43`, privacy has the Chicago sentence and the sent-alert title row. After clearing the service worker and caches, `RORWeek` and `RORSealed` load and `#week` opens the summary on an open page. The only console error is that 400. `data_en/week.json` is created on the first record.
- Undo: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261208c-20261208-015417.tgz --exclude='data_en/*' && rm api/week.js site_en/assets/ror-week.js site_en/assets/ror-sealed.js site_en/assets/hotspot-points.js && docker restart ror_api_en`.

## Added cities (2026-12-08)
Washington DC, Denver and Seattle were added to the crash hotspots (`?v=20261208d`, cache `staywith-v44`). All three are ArcGIS REST layers (`tools/us/fetch-city-crashes.js` now has an ArcGIS path next to the Socrata one), kind `ksi` (serious or fatal, 2023-01-01 to 2025-12-31), 100 m, 3 crashes or more. Points built: Washington, DC 72 (1,040 crashes), Denver, CO 83 (1,214 rows, 1,176 with coordinates), Seattle, WA 49 (773 rows, 767 with coordinates). The file now has 4,671 points (FARS 2,453, Chicago 456, San Francisco 49, Austin 84, New York 1,425).
- Washington DC: Open Data DC, District Department of Transportation crash data, CC0 1.0. Attribution requested: "Data retrieved from Open Data DC catalog (https://opendata.dc.gov)".
- Denver: City and County of Denver open data, "Traffic Accidents" (provided as is, no warranty).
- Seattle: Seattle Department of Transportation, City of Seattle open data (no use restrictions, provided without warranty).
- A city whose request fails (including an `{error}` body with HTTP 200) is left out with a warning, as before.

## Deploy record (2026-12-08, 20261208d) — Washington DC, Denver, Seattle

- KVM4 (2.25.243.236), `/root/ror_sites/site_en/`. Before the upload the 12 server files equalled commit 7494678 (the previous deploy).
- Backup: `/root/backup/staywith-pre-20261208d-20261208-021115.tgz` (600).
- Uploaded from commit 86931da (`git archive`, LF, mode 644): `assets/hotspot-points.js`, `assets/ror-week.js`, pages `biz-admin`, `business`, `feed-admin`, `health-data`, `ideas-admin`, `index`, `privacy`, `terms`, `visits-admin`, `sw.js`. No API file changed, so the API was not restarted. All 12 server hashes equal the commit.
- Checked on staywith.tech after clearing the service worker and caches: version `20261208d`, cache `staywith-v44`, 4,671 points (Washington, DC 72, Denver 83, Seattle 49 'ksi' points), the privacy page names the three sources with the Open Data DC credit, the Chicago sentence is unchanged, `#week` opens the summary, no console errors, `/api/health` 200.
- Undo: `cd /root/ror_sites && tar xzf /root/backup/staywith-pre-20261208d-20261208-021115.tgz`.
