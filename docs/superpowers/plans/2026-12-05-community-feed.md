# Community Feed Implementation Plan

**Goal:** Signed-up users post short "tip" or "talk" texts under their account ID, tagged with a region and a risk area, with replies, a "helpful" mark, reports and operator moderation, on staywith.tech and rorlabs.ai.

**Architecture:** One new server module `api/feed.js` (same file in both repos, region list injected) stores posts in `feed.json` and enforces every rule. `api/server.js` adds thin routes that authenticate with the existing `senderOf(b)` pattern. One new client script `site/assets/ror-feed.js` (same file in both repos, ko/en word tables) renders the `#feed` section with `textContent` only. A new `site/feed-admin.html` is the operator page.

**Tech stack:** Node (no dependencies), `node:test`, plain browser JS in the existing compact style.

**Spec:** `docs/superpowers/specs/2026-12-05-community-feed-design.md` (Korean; approved by the owner on 2026-12-05, "open posting right away").

## Global constraints

- Repos: U.S. `D:\Claude\staywith_tech` (tests `node --test tools/us`), Korean `D:\Claude\RORLabs_ai\배포` (tests `node --test tools/test` and `node tools/check-site.js`). Git needs `-c safe.directory=<repo>`.
- Do NOT commit, push, or touch any server. Do not read or print `.env` or key files.
- TDD: write the failing test, run it, see it fail, then implement. Run the repo's whole suite before reporting. Report any failure you did not cause by name.
- User-written text reaches the DOM through `textContent` only, in the feed and in the admin page. No `innerHTML` with user data.
- Follow the existing style of the file you touch (compact, long lines in `site/assets`, readable in `api/`). No `console.log`. No emoji in scripts. Korean page text: no em/en dashes.
- Limits (named constants): post 10–500 chars, reply 1–300, 50 replies per post, 5,000 posts (oldest evicted, hidden ones count), per account per day 10 posts / 30 replies / 20 reports, first 24 h of an account 3 posts / 10 replies, per IP per day 20 posts, 3 reports hide, reports from accounts younger than 24 h are stored but not counted, sign-ups 5 per IP per day.
- Daily account limits are computed from stored timestamps, not memory counters.
- Dates leave the server as `YYYY-MM-DD` (UTC); never a time.
- Never expose `who`, `reports`, `helpful` keys, or IPs in any public response.

## Review focus

1. A post or reply containing markup or control characters must be refused (`UNSAFE`) and, if it ever got stored, must still render as text.
2. Two accounts whose IDs differ only in case are one account; "mine" on the client compares normalised names.
3. Deleting an account while its posts have replies by others removes those posts with their replies and removes the account's replies, helpful marks and reports elsewhere.
4. A post hidden by reports must vanish from every public listing, including as a parent of replies, and must not come back after a restart.
5. Pagination while posts are added, removed or re-ranked must not loop forever or throw; an unknown cursor returns the first page.

---

### Task 1: `api/feed.js` (U.S. repo)

**Files:** create `api/feed.js`, `tools/us/feed.test.js`; modify `api/suggest.js` (export `hasContact` and `clean` if not exported).

**Interfaces — produces:**

```js
const feed = require('./feed.js').init(dir, { now, regions, hasContact, clean });
// regions: string[] of allowed region codes; now: () => ms
feed.post({ key, name, kind, area, region, text, ip, fresh, agree })
  // -> { ok:true, post } | { error: 'consent'|'blocked'|'kind'|'area'|'region'|'short'|'long'|'contact'|'unsafe'|'rate' }
feed.reply({ key, name, postId, text, ip, fresh, agree })
  // -> { ok:true, reply } | { error: 'consent'|'blocked'|'none'|'short'|'long'|'contact'|'unsafe'|'rate'|'full' }
feed.helpful({ key, postId })          // toggles -> { ok:true, on, count } | { error:'none'|'own' }
feed.report({ key, postId, replyId, fresh }) // -> { ok:true, hidden:boolean } | { error:'none'|'own'|'rate' }; repeat by same key is ok and counts once
feed.remove({ key, postId, replyId })  // author only -> { ok:true } | { error:'none'|'forbidden' }
feed.list({ region, area, kind, sort, after }) // -> { items: post[], next: string|null }, 20 per page
feed.admin()                           // -> { hidden: [...], recent: [...], blocked: [{key,name}] } with report counts and `key` per item
feed.decide({ action, postId, replyId, key }) // 'remove' | 'restore' | 'block' | 'unblock' | 'purge' -> { ok:true } | { error }
feed.forget(key)                       // account deleted: its posts (with all their replies), its replies, helpful marks, reports, consent
feed.flush(); feed.stats()             // { posts, hidden, blocked }
```

- `key` is the account link key (`account.keyFor`), `name` the plaintext ID, `fresh` true when the account is younger than 24 h, `agree` true records consent time for `key` before the other checks; without stored consent the result is `consent`.
- Public `post`: `{ id, kind, area, region, name, day, text, helpful, replies: [{ id, name, day, text }] }`. Hidden replies are left out. `area` is `M1`–`M9` or `''`; required for `tip`.
- `kind`: `tip` | `talk`. `list` filters are optional; unknown values are ignored (treated as "all"). `sort`: `new` (default) or `helpful` (helpful count desc, then newest).
- Cursor: `next` is an opaque string built from the last item's sort position (`helpful`,`t`,`id`); `after` returns items strictly after that position in the current order. Malformed or unknown cursor: first page.
- `restore` clears `hidden` and `reports` and sets `cleared`, after which reports no longer auto-hide that item. `block` stops `post`/`reply` for the key (`blocked`); `purge` removes every post and reply of the key and blocks it.
- `report.hidden` is true only on the call that hides the item (used by the route to alert the operator).
- Storage: `feed.json` through `store.js` (pick `jsonStore` or `mapStore`, whichever fits `{ posts, blocked, agreed }`), same bad-file handling as the other stores.
- IDs: 12 hex chars from `crypto.randomBytes`.

**Steps:** write `tools/us/feed.test.js` first, with an injected clock and temp dir as `tools/us/suggest.test.js` does, covering: valid tip and talk; each error; consent required then remembered; contact and markup refused; account and IP daily limits and their reset next day; fresh-account limits; reply cap 50; helpful toggle, own post refused, count public only; three counted reports hide, fresh reports do not count, same key twice counts once, `cleared` item does not hide again; hidden post absent from `list`; author-only remove, post removal takes replies; filters and both sorts; pagination across 45 posts without duplicates or gaps, unknown cursor; eviction at the cap (inject a small cap through `opts.maxPosts`); `forget`; `block`/`purge`; survives reload from disk; public objects carry none of `who`, `reports`, `key`. Run → fail. Implement. Run whole suite → pass.

### Task 2: routes and sign-up hardening (U.S. repo)

**Files:** modify `api/server.js`, `api/account.js`; create `tools/us/feed-routes.test.js`; adjust `tools/us/account*.test.js` only where the new sign-up limit breaks them (use distinct `X-Forwarded-For` values).

**Consumes:** Task 1 interface; `senderOf(b)`, `MODEL.allowed(req)`, `operator(req,res,ip)`/`isAdmin`, `json()`, `saveAll`, `mail.js`.

**Produces (HTTP, JSON):**

| Route | Body / query | Notes |
|---|---|---|
| `GET /api/feed` | `region, area, kind, sort, after` | public; `{ items, next }` |
| `POST /api/feed` | `{ account:{id,token}, kind, area, region, text, agree }` | 403 `{error:'account'}` without a valid account |
| `POST /api/feed/reply` | `{ account, postId, text, agree }` | |
| `POST /api/feed/helpful` | `{ account, postId }` | |
| `POST /api/feed/report` | `{ account, postId, replyId }` | |
| `POST /api/feed/delete` | `{ account, postId, replyId }` | |
| `GET /api/feed/admin` | header `X-Admin-Key` | adds nothing secret beyond names and report counts |
| `POST /api/feed/decide` | `{ action, postId, replyId, key }` + `X-Admin-Key` | |

- Every POST: `MODEL.allowed(req)` first (403 `origin`), then account. Error → 400 with `{error}` except `rate`/`full` → 429, `account`/`consent`/`blocked`/`forbidden`/`own` → 403, `none` → 404.
- `name` passed to feed is the ID exactly as registered (from the account record, not from the request body).
- `account.js`: add `since(key)` → registration time in ms or 0 when unknown (unknown counts as old). Record the time at registration if no field already holds it. Add reserved names: registration refuses (`{error:'reserved'}`) an ID whose normalised form is one of `admin, administrator, staff, moderator, operator, support, official, 운영자, 관리자, 운영진` or contains `rorlabs`, `ror_labs`, `운영자` or `관리자`.
- Sign-ups: at most 5 successful new registrations per IP per day (429 `{error:'rate'}`), counted in `server.js`.
- `/api/account/delete` also calls `feed.forget(key)` next to `suggest.forget(key)`.
- When `feed.report` returns `hidden:true` and `process.env.OPERATOR_EMAIL` is set and mail is configured, send one plain notice (no post text, no ID) at most once an hour; failures are swallowed with the existing logging style, never surfaced to the reporter.
- `feed` store added to `saveAll`. Regions for the U.S.: the 50 state codes plus `DC`, as a constant in `api/us/` or `server.js`.

**Steps:** `tools/us/feed-routes.test.js` first (same child-process pattern as `suggest-routes.test.js`): public GET empty; POST without account 403; wrong token 403; no Origin 403; register → post with `agree` → appears in GET with the registered name and no `who`; reply; helpful twice toggles; report by three old accounts hides (tests may need a way to make accounts "old": allow `FEED_FRESH_MS` env override read once at start, default 24 h); delete own; admin needs key; decide restore/remove/block; account delete removes posts; reserved ID refused; sixth sign-up from one IP 429. Run → fail. Implement. Whole suite → pass.

### Task 3: client, page and operator page (U.S. repo)

**Files:** create `site/assets/ror-feed.js`, `site/feed-admin.html`, `tools/us/feed-page.test.js`; modify `site/index.html` (`#feed` section, script list, inline poll/vote script), `site/assets/ror-site.css` (only what the live feed needs), `site/sw.js` and every `?v=` (new version `20261205b`, cache `staywith-v15`).

**Consumes:** Task 2 routes; `window.RORLabs._` (`state, el, open, close, toast, ls, api, T`), `window.RORAccount`, localStorage `ror-account` `{id, token}`.

**Decisions:**
- `#feed` keeps one `<h2>`. Left column: filter bar (region select: "All regions" default, then the list; area select "All areas" + 9; kind tabs All/Tips/Talk), composer, list container `#feedList`, "Show more" button. Right column keeps the reading card (E, still marked sample) and the data receipt card (R). Sample posts G, Me, P (poll) and V (vote) and their inline script are removed.
- Composer: kind toggle (Tip default), area select (required for Tip; "General" allowed for Talk), region select preset from `state.s1.us.st` (U.S.) or `state.s1.sido` (Korea) when available, textarea with counter, Post button. Not signed up: one button "Sign up to post" that opens the existing sign-up. Under the composer when area is M1 or M8: the health notice line.
- First post/reply: server answers `consent` → open a dialog with the consent text (ID, region and text are public; health-area posts may say something about your health; age line: 18+ on an English page, 14세 이상 on a Korean page) → on accept resend with `agree:true` and remember in `ls('ror-feed-ok')`.
- Each post: name · region · area · kind · day, text, buttons Helpful (count), Reply (count, toggles the reply list and a one-line reply box), Report (confirm first), Delete (only when `name` equals my ID case-insensitively). Own posts: Helpful and Report disabled. Pressed helpful / reported state remembered on the device per post id.
- Filters remembered in `ls('ror-feed-view')`. Selecting Tips uses `sort=helpful`, otherwise `new`.
- Errors shown as toasts with a sentence per error code; `blocked` → "You can't post right now."; `contact` → the same wording idea as Pass it on.
- Word tables: `WORDS = { en: {...}, ko: {...} }` chosen by `document.documentElement.lang`, with `wordsFor(lang)` exported for tests (pattern of the Korean repo's `ror-suggest.js`). Both tables must have the same keys. Region display: U.S. codes shown as codes; Korean names as they are.
- Region list: U.S. constant of 51 codes in the script; Korea from `window.RORLabs.engine`/`E.regionList` when present. Decide by page: if the engine offers Korean regions and the page is Korean (or the app's English page of the Korean site, detected by `window.ROR_REGION==='KR'` set in that page), use them.
- `feed-admin.html`: same look and key handling as `ideas-admin.html`, ko/en switch like `biz-admin.html`; sections Hidden, Recent, Blocked; actions Remove, Restore, Block, Unblock, Remove all by this account (confirm).
- Section copy: heading and lead say what it is now (people post under their ID; you choose what to post; answers are never posted for you). Remove "This feed is a sample for now" and "never who moved it". The phone mock-up stays but its "50+ people" tag and any line that is now false are reworded.

**Steps:** `tools/us/feed-page.test.js` first: script has no `innerHTML|insertAdjacentHTML|document.write`; en and ko tables have identical key sets and no Korean in en; page has `#feedList`, loads `ror-feed.js` with the page version, has no `id="poll"`/`voteBtn`, one `<h2>` in `#feed`; with a stand-in DOM (as `ask-page.test.js` does) a post whose text is `<img onerror=…>` is rendered as one text node; Delete appears only on my own post; a `consent` answer opens the dialog and the resend carries `agree:true`; admin page uses `textContent` only. Update `tools/us/wording.test.js` where it asserts the old sample-feed wording. Run → fail. Implement. Whole suite → pass.

### Task 4: wording and policies (U.S. repo)

**Files:** `site/assets/ror-account.js` (English and Korean leads: the ID is the name other people see in the feed), `site/index.html` ("We say" list), `site/privacy.html`, `site/terms.html`, `site/health-data.html`, `tools/us/wording.test.js`.

- `privacy.html`: effective date stays December 5, 2026. Add a "Feed posts" row (what: your account ID, the state, risk area and kind you choose, the text; consent time; who you reported and what you marked helpful — when: only if you post, reply, report or mark; why; how long: until you delete the post or your account, backups about 8 weeks). Fix "Your ID and the messages are never shown to other visitors" so it is scoped to Pass it on. IP row covers posts, replies, reports and sign-ups. Say that choosing a region filter sends that region name, not tied to your account. Section 9: deleting the account deletes feed posts and replies. Identifiers row: the ID is shown publicly on what you post.
- `terms.html`: new section "What you post in the feed": who may post (18+), what is not allowed (same list as Pass it on plus harassment, medical/financial/legal advice presented as professional, impersonation), posts are other users' views and not advice, reports and automatic hiding, removal and blocking at our discretion, licence to display, you can delete yours, we do not pre-screen. Fix the content-licence sentence "without your name" so it is scoped to Pass it on.
- `health-data.html`: one paragraph: a post you publish in the Health or Mind area is public by your own choice; we store it as a post, not as health data collected about you; delete it any time.
- A comment line at the top of the terms/privacy source is not added; instead `docs` (Task 7) records that the legal text was not reviewed by a lawyer.

**Steps:** extend `tools/us/wording.test.js` first with assertions for each point above (ID described as public feed name; privacy has the feed row and no unscoped "never shown to other visitors"; terms has the feed section with report/removal; health page mentions posts). Run → fail. Edit. Whole suite → pass.

### Task 5: Korean repo

**Files (in `D:\Claude\RORLabs_ai\배포`):** copy `api/feed.js`, `site/assets/ror-feed.js`, `site/feed-admin.html` unchanged where possible; modify `api/server.js`, `api/account.js`, `api/suggest.js` export, `site/ko/index.html`, `site/index.html` (English app page: set `window.ROR_REGION='KR'`), `site/assets/ror-account.js`, `site/assets/ror-site.css`, `site/sw.js`, `site/privacy.html`, `site/terms.html`, `tools/check-site.js`; create `tools/test/feed.test.js`, `feed-routes.test.js`, `feed-page.test.js`.

- Regions: the 17 시·도 names from `api/engine.js` `KR_REGIONS`.
- Version `20261205a`, cache `rorlabs-ko-v16`; update both in `tools/check-site.js`, and its `#feed` id checks for the new structure.
- Korean copy in 해요체, plain words, no dashes. Consent age line: 만 14세 이상.
- `terms.html`: 게시물 section equivalent to Task 4 plus a paragraph on reporting a post that infringes rights and temporary hiding of it on request; `privacy.html`: equivalents of Task 4.
- Keep the Korean `account.js` extras (14+, two-year consent) intact; add only `since`, reserved names.
- `feed.js` and `ror-feed.js` must stay byte-identical between repos apart from line endings; a test in each repo's `feed-page.test.js` is not required to compare across repos, but report the `sha256` of both copies.

**Steps:** tests first (ported), fail, implement, `node --test tools/test` and `node tools/check-site.js` pass.

### Task 6: whole-change review and preview

Fresh reviewers (code and security) on both working trees with the Review focus list; fix Critical/Important test-first. Preview with a local API (`rorlabs-full` style) to post, reply, mark, report and delete with test accounts on localhost only.

### Task 7: docs

`docs/2026-12-05-feed.md` in each repo (what, files, limits, what was and was not checked, legal text not lawyer-reviewed, `OPERATOR_EMAIL` setting, deploy needs an API restart), site manual sections 3, 7, 8, 10.
