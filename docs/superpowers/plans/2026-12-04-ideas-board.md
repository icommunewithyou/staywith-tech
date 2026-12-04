# Ideas Board ("Pass it on") Implementation Plan

**Goal:** Visitors leave one risk-reducing tip; only operator-approved tips are shown.

**Architecture:** New module `api/suggest.js` (storage, validation, limits) wired into `api/server.js` with four routes. New browser script `site/assets/ror-suggest.js` renders a static `#ideas` section in `site/index.html`. A standalone `site/ideas-admin.html` calls the admin routes with a key typed by the operator.

**Tech Stack:** Node 20 (no dependencies), `node --test`, plain browser JS.

**Spec:** `docs/superpowers/specs/2026-12-04-ideas-board-design.md`

## Global Constraints
- No author identity, IP or contact data written to disk.
- Pending items never appear in `GET /api/suggest`.
- All visitor text is inserted with `textContent`.
- No names, votes, counts, ranks, or the words "reward"/"points" in the UI.
- `api/server.js` gains only the require/init line and the route block.

## Review Focus
- A tip containing a link, e-mail or phone number written with spaces or unusual characters.
- A flood of submissions from many addresses (pending cap).
- Admin routes without a key, with a wrong key, and when no key is configured.
- A corrupt or missing `suggest.json` at start.
- Text with HTML or control characters reaching the page.

### Task 1: `api/suggest.js`
**Test:** `tools/us/suggest.test.js`
**Produces:** `init(dataDir, opts?) → { submit(body, ip), list(), admin(), decide(body), keyFail(ip), keyBlocked(ip), flush() }`; `opts.now()` for tests. `submit` returns `{ok:true}` or `{error, code}`.
Steps: write tests (validation, contact rejection, rate 3/day, pending cap 200, list shows approved only without id/day, decide approve/reject/remove/unknown id, key-failure limit 10/hour, corrupt file start, nothing but id/area/text/day/status on disk) → watch fail → implement → pass.

### Task 2: routes in `api/server.js`
Add init line and four routes per the spec. Test with a started server in `tools/us/suggest-routes.test.js` (child process, temp `DATA_DIR`, `PUSH_ADMIN_KEY=test`): post → not public → admin sees it → approve → public; wrong key 403; no origin 403.

### Task 3: page and admin screen
`site/assets/ror-suggest.js`, `#ideas` section and nav link in `site/index.html`, `site/ideas-admin.html`, cache tag bump. Verify in the preview: submit, empty state, approve in admin, appears on page, 375 px width, no console errors.

### Task 4: legal text, full suite, review
Add the sentences to `tools/legal/*.html` and `site/privacy.html`, `site/terms.html`. Run `node --test tools/us`. One fresh review. Report; ask before deploying.
