# Hazard spots implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A public page where signed-up people post dangerous places (photos, point, kind, words), others agree or mark them fixed, and anyone reads county counts, a ranking and a CSV.

**Architecture:** One server module (`api/hazards.js`) owns spots, photos on disk and every rule; `api/server.js` only routes. One page script (`site/assets/ror-hazards.js`) drives `site/hazards.html`; one operator script drives `site/hazards-admin.html`. No inline scripts (the content policy hashes them), no new library.

**Tech stack:** Node http server, JSON file store (`api/store.js`), vanilla JS, node:test.

**Spec:** `docs/superpowers/specs/2026-12-15-hazard-spots-design.md`

## Global constraints

- Tests first, `node --test tools/us` stays green. No `console.log` in page code.
- Kinds: `road sidewalk crossing lighting building water fire other`. Text 10–300. Photos 1–10 per spot, JPEG only, ≤ 600 KB each.
- Per account per day: spot 5 (fresh 2), photo 50 (fresh 20), agree 100 (fresh 20), fixed 20, flag 20. Per address per day: 10 spots.
- Fixed at 3 marks. A county is ranked from 3 spots. Page size 20. Cap 20,000 spots (fixed oldest go first, then open oldest).
- Flags never hide. Flag count never leaves except to the operator. No key ever leaves except to the operator.
- Days shown in UTC. lat/lon rounded to 5 decimals, inside the U.S. boxes.
- Every `?v=` in `site/` stays one value; the new pages use the current one.

## Rulings made while planning

- Ruling: a photo goes up as base64 inside JSON, one per request (limit 900 KB of body), not as a raw body — the server's one body reader and the account check then work unchanged — costs 33% more bytes on the wire.
- Ruling: photo files are named by a random 16-hex id, not `<spot id>-<n>` — they are uploaded before the spot exists.
- Ruling: the operator alert is an e-mail (what `feedAlert` is), not a push — the spec said "push" by mistake.

## Review focus

- A body that says it is a JPEG but is not (PNG, HTML, script) must never be stored or served.
- A photo id in a new spot that belongs to another account, is already used, or does not exist.
- Hidden data: a JPEG with EXIF/GPS segments must come back without them.
- CSV cells that start with `= + - @`, or contain quotes, commas, newlines.
- A deleted account: spots, photos on disk, agrees, fixed marks, flags all gone.

---

### Task 1: `api/hazards.js` — photos

**Files:** create `api/hazards.js`, `tools/us/hazards.test.js`.

**Produces:** `init(dataDir, opts) → H`; `opts = { now, counties: {fips:[name,state]}, clean, hasContact, maxSpots }`.
`H.addPhoto({key,name,fresh,agree}, base64) → {ok, photo} | {error: 'account'|'consent'|'blocked'|'image'|'large'|'rate'}`;
`H.photoFile(name) → absolute path | null` (name must match `^[0-9a-f]{16}\.jpg$` and exist);
`H.sweep()` removes pending photos older than 1 hour. Exports `isJpeg(buf)`, `stripJpeg(buf)`.

- [ ] Tests: JPEG accepted and written; PNG/HTML refused `image`; > 600 KB refused `large`; EXIF (APP1) and COM segments gone after `stripJpeg`, image data bytes unchanged; pending photo older than an hour is deleted by `sweep`; no consent → `consent`; allowance.
- [ ] Implement; run.

### Task 2: `api/hazards.js` — spots

**Produces:** `H.post({key,name,fresh,ip,agree,kind,text,lat,lon,county,photos:[id]}) → {ok, spot}`; errors `kind short long unsafe contact place county photos rate`;
`H.agree(m)`, `H.fixed(m)` → `{ok,on,count}` (`own` for agreeing with one's own); `H.flag(m) → {ok, first}`; `H.remove(m)`;
`H.list({state,county,kind,open,sort,after}) → {items,next}`; `H.rank({state}) → {posted:[...], open:[...]}` rows `{county,name,state,spots,open,fixed}`;
`H.county(fips) → {county,name,state,spots,open,fixed,kinds:{}} | null`; `H.csv(fips) → string | null`;
`H.admin()`, `H.decide({action:'remove'|'keep'|'block'|'unblock', id, key})`, `H.forget(key)`, `H.stats()`, `H.flush`.
Public spot shape: `{id,kind,text,lat,lon,county,countyName,state,name,day,agree,fixed:boolean,photos:[name.jpg]}`.

- [ ] Tests for each rule in the spec §6 and the review focus; run red, implement, run green.

### Task 3: routes in `api/server.js`

**Files:** modify `api/server.js`; create `tools/us/hazards-routes.test.js` (source pins, as `feed-routes.test.js` does).

Routes: `GET /api/hazards`, `/api/hazards/rank`, `/api/hazards/county/<fips>`, `/api/hazards/county/<fips>.csv`, `/api/hazards/photo/<name>`;
`POST /api/hazards/photo` (body limit 900 KB), `/api/hazards`, `/api/hazards/agree`, `/fixed`, `/flag`, `/delete`; operator `GET /api/hazards/admin`, `POST /api/hazards/decide`.
Photo answer: `Content-Type: image/jpeg`, `X-Content-Type-Options: nosniff`, `Cache-Control: public, max-age=86400`, `Content-Security-Policy: default-src 'none'`.
Account deletion calls `hazards.forget`; `saveAll` flushes hazards; an hourly `sweep`; first flag → operator e-mail, one an hour.

### Task 4: the page

**Files:** create `site/hazards.html`, `site/assets/ror-hazards.js`, `tools/us/hazards-page.test.js`; modify `site/index.html` (one link), `site/sw.js` if it lists pages.

`RORHazards` pure part (tested): `csvName`, `mapLink(lat,lon)`, `query(filters)`, `errText(code,lang)`, `shrinkSize(w,h,max) → [w,h]`, `usZip(nominatimResult)`.
Page part: list with filters, ranking, county view with CSV link, posting form (911 line, public warning, photos shrunk on a canvas to 1600 px JPEG 0.8, "Use where I am" / typed address with "Is this the place?"), agree / fixed / flag / delete buttons, sign-up link when there is no account.

### Task 5: operator page

**Files:** create `site/hazards-admin.html`, `site/assets/hazards-admin.js`. Flagged first, photos shown, Remove / Keep / Block.

### Task 6: notices and checks

**Files:** `site/privacy.html`, `site/terms.html` (new dated paragraphs, written by hand; `tools/build-legal.js` is not run), `tools/csp.js` check, full suite, preview check with a local API.
