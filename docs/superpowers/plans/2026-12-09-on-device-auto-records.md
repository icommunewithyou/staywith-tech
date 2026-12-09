# On-device auto records Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Records reach Stage 2 with less work: a linked folder is checked on unlock, Android can share files/text into the installed site, and the weekly summary says which confirmed values are old.

**Architecture:** One new file `site/assets/ror-auto.js` holds the pure logic (exported for node tests) and the page glue. `ror-files.js` exposes two small functions; `ror-onboard.js` gets two one-line hooks; `ror-week.js` gets one card kind; `sw.js` and `manifest.json` get the share target. Nothing new is stored and nothing is sent.

**Tech Stack:** Vanilla JS, `node --test tools/us`, service worker, Web Share Target, File System Access API.

**Spec:** `docs/superpowers/specs/2026-12-09-on-device-auto-records-design.md`

## Global Constraints

- staywith.tech only. English strings in the site's existing plain voice. No Korean strings added to U.S.-only code paths beyond what a `KO?…:…` pattern in the same file already requires.
- Shared files, shared text and folder files never reach the network. No value is used in the index without the existing confirm screen.
- No new `localStorage` key. No new server route.
- Do not remove or reword anything a test pins: `if(window.RORKeep)window.RORKeep.opened();`, `if(window.RORKeep)window.RORKeep.changed();`, the wipe-list tail in `ror-onboard.js`, the existing privacy sentence ("Records you hand over as a file…"), `files:ls('ror-files')||null`, the `s2Files` label text.
- Do not run `tools/build-legal.js`. Edit `tools/legal/privacy.html` and `site/privacy.html` by hand, same sentence in both.
- Keep each file's own line endings. No `innerHTML` with anything that came from a file, a share or storage.
- Do not bump `?v=` / the cache name in these tasks; that is done once at deploy time from whatever the values are then.
- Other sessions edit this repo: stage only the files each task names, by explicit path. `tools/us/hero-motion.test.js` and `tools/us/hotspot-points.test.js` have someone else's uncommitted edits; do not touch or stage them.
- Commit messages: conventional format, no attribution lines. Do not push or deploy.

## Review Focus

- A share arrives while the vault is locked (always): the content must survive the unlock and then be offered once, and be gone if the visitor leaves.
- A folder whose permission is `prompt` (new browser session): no scan, no prompt, no toast.
- `vaultWrite` runs on every save: the folder check and the shared-content pickup must each run once per visit.
- A record with `at` 0, in the future, or missing: never reported as stale.
- A share with more than 5 files or an oversized file: the extra/oversized ones are dropped, the rest still arrive, and the visitor is told.

---

### Task 1: Pure logic

**Files:**
- Create: `site/assets/ror-auto.js`
- Test: `tools/us/auto.test.js`

**Interfaces:**
- Produces (on `module.exports` and `window.RORAuto`):
  - `STALE_DAYS = {credit:90, deposits:90, invest:90, derivCoin:90, annualIncome:365, coverage:365, carCover:365, accidents:365, chronic2:365}`
  - `MAX_SHARED = 5`, `MAX_STALE = 3`
  - `fileKey(name:string, size:number): string` → `name+'|'+size`
  - `shouldAnnounce(prevKeys:string[], newKeys:string[]): boolean` → true when `newKeys` is non-empty and has a key not in `prevKeys`
  - `lastConfirmed(records:Array<{at:number, values:object}>): {[field]:number}` → newest `at` per field in `STALE_DAYS`, ignoring records whose `at` is not a finite number > 0
  - `staleItems(last:object, now:number): Array<{field:string, days:number}>` → fields whose age in whole days is **greater than** their limit, `at <= now`, oldest first, at most `MAX_STALE`
  - `pickShared(files:Array<{name:string,size:number}>, limitFor:(ext:string)=>number): {keep:Array, dropped:number}` → first `MAX_SHARED` files whose size is within `limitFor(ext)`; `dropped` counts the rest

- [ ] **Step 1: Write the failing tests** in `tools/us/auto.test.js` (node:test, AAA). Cases: `fileKey('a.pdf',10)==='a.pdf|10'`; `shouldAnnounce([],[])===false`; `shouldAnnounce(['a|1'],['a|1'])===false`; `shouldAnnounce(['a|1'],['a|1','b|2'])===true`; `lastConfirmed` takes the newest of two records for `credit`, ignores `at:0`, ignores a field not in `STALE_DAYS` (e.g. `tenure`), does not mutate its input; `staleItems`: exactly 90 days old credit → not stale, 91 → `{field:'credit',days:91}`; income 200 days → not stale; future `at` → not stale; five stale fields → three, oldest first; `pickShared` with 7 small files → 5 kept, 2 dropped; one file over its limit → dropped, others kept; the file has no `document` access at require time.
- [ ] **Step 2: Run** `node --test tools/us/auto.test.js` — Expected: FAIL, cannot find module `ror-auto.js`.
- [ ] **Step 3: Implement** the functions above in `site/assets/ror-auto.js` using the UMD shape `ror-week.js` uses (`module.exports` under node, `root.RORAuto` in the page). Page glue comes in later tasks; under node the file must stop before touching `document`.
- [ ] **Step 4: Run** `node --test tools/us/auto.test.js` — Expected: PASS.
- [ ] **Step 5: Commit** `site/assets/ror-auto.js tools/us/auto.test.js` — `feat: pure logic for folder check, stale records and shared files`.

### Task 2: Folder check on unlock

**Files:**
- Modify: `site/assets/ror-files.js` (the `window.RORFiles={…}` object near line 552; `folderInit`/`folderScan` near 154–165)
- Modify: `site/assets/ror-onboard.js` (line 220 `vaultWrite`, line 223 `vaultOpen`, line 637 the `fv` button)
- Modify: `site/assets/ror-auto.js` (page glue)
- Modify: `site/index.html` (`data-load`: add `|/assets/ror-auto.js?v=<the value the neighbours use>` right after `ror-files.js`)
- Test: `tools/us/auto-page.test.js`

**Interfaces:**
- Consumes: Task 1 `fileKey`, `shouldAnnounce`.
- Produces:
  - `RORFiles.scanNew(): Promise<File[]>` → `folderInit()` then `folderScan()`; resolves `[]` when no folder, permission not `granted`, or no key. Never calls `requestPermission`.
  - `RORFiles.newCount(): number` → length of the last `scanNew()` result (0 before any).
  - `RORAuto.unlocked(): void` → runs its work once per page visit however often it is called; safe to call when `RORFiles` is missing.

- [ ] **Step 1: Write the failing tests** in `tools/us/auto-page.test.js` (regex over source, as the other `*-page.test.js` files do): `ror-onboard.js` still contains both pinned `RORKeep` strings and now also `if(window.RORAuto)window.RORAuto.unlocked();` in `vaultOpen` and in `vaultWrite`; `RORFiles` exposes `scanNew` and `newCount`; `scanNew`'s body contains `folderInit()` and no `requestPermission`; `ror-auto.js` guards `unlocked` with a once-flag; the announce path calls `RORFiles.importFiles(` with `{fromFolder:true}` only inside a click handler; `index.html` `data-load` has `ror-auto.js` after `ror-files.js`; the `fv` button text is built from `T.s2Files` plus the count (no change to the `s2Files` string itself).
- [ ] **Step 2: Run** `node --test tools/us/auto-page.test.js` — Expected: FAIL on the first assertion about `RORAuto.unlocked`.
- [ ] **Step 3: Implement.** `scanNew`/`newCount` in `ror-files.js`. Hooks in `ror-onboard.js` placed immediately after the two pinned `RORKeep` calls. In `ror-auto.js`: `unlocked()` → once → `RORFiles.scanNew()` → if `shouldAnnounce(seen, keys)` show one toast-like bar with the text `"{n} new file(s) in your records folder"` and a `Review` button (built with `I.el`/`textContent`, removed after 12 s or on click; click → `RORFiles.importFiles(files,{fromFolder:true})`). The `fv` button shows `T.s2Files+' ('+n+')'` when `RORFiles.newCount()>0`.
- [ ] **Step 4: Run** `node --test tools/us` — Expected: all pass except any failure already present before this task (record the before/after counts).
- [ ] **Step 5: Commit** the five files — `feat: check the linked records folder when the vault opens`.

### Task 3: Stale-record card in the weekly summary

**Files:**
- Modify: `site/assets/ror-week.js` (`MAX_CARDS` line 7, `WORDS`, `buildCards` 226–238, page `cards()` ~292, `decorate()` ~323)
- Modify: `tools/us/week-page.test.js:125` (`full.length` 6 → 7 only if that fixture now yields 7; otherwise leave)
- Test: `tools/us/week.test.js` (add cases), `tools/us/auto-page.test.js` (add cases)

**Interfaces:**
- Consumes: Task 1 `lastConfirmed`, `staleItems`; `RORFiles.manifest()` (array or null), `RORFiles.guide()`.
- Produces: `buildCards(o)` accepts `o.fresh: Array<{field,days}>` and appends, after the goal card, `{k:<"My records">, t:<title>, d:<body>, fresh:true}` when `o.fresh` is non-empty; nothing when empty or absent. `MAX_CARDS = 7`.

- [ ] **Step 1: Write the failing tests.** In `week.test.js`: `buildCards` with `fresh:[{field:'credit',days:120}]` ends with a card whose `fresh===true` and whose text contains "credit score" and "4 months"; with `fresh:[]` no such card; with all six existing kinds present plus `fresh` → 7 cards; example mode (`hasScore:false`) unchanged. In `auto-page.test.js`: page `cards()` passes `fresh:` built from `RORAuto.staleItems(RORAuto.lastConfirmed(RORFiles.manifest()||[]),Date.now())`; `decorate` has a `c.fresh` branch whose button calls `win.RORFiles.guide()`.
- [ ] **Step 2: Run** `node --test tools/us/week.test.js tools/us/auto-page.test.js` — Expected: FAIL (no fresh card).
- [ ] **Step 3: Implement.** Wording (English): kind label `My records`; title `Some of your records are getting old`; body one line per item, `Your {name} was confirmed {n} months ago` (use `{n} days ago` under 60 days); names: credit score, bank balance, investments, crypto & derivatives, yearly income, health coverage, car insurance, accident history, chronic conditions. Button `Where to get a new copy`. Add the matching `ko` strings in `WORDS.ko` because `buildCards` is shared by both word sets.
- [ ] **Step 4: Run** `node --test tools/us` — Expected: PASS (same pre-existing failures as before, if any).
- [ ] **Step 5: Commit** — `feat: weekly summary says which confirmed records are old`.

### Task 4: Share into the site (Android, installed)

**Files:**
- Modify: `site/manifest.json`, `site/sw.js`, `site/assets/ror-auto.js`, `site/assets/ror-onboard.js` (wipe-all `done` function near line 888: also `caches.delete('ror-share')`, placed before the pinned list, not inside it)
- Modify: `tools/legal/privacy.html`, `site/privacy.html` (add one sentence right after the existing "Records you hand over…" item)
- Modify: `kvm4_config/Caddyfile` (staywith.tech block: `/share-in` answers `303 /` without proxying; the CSP header stays the block's first line)
- Test: `tools/us/share.test.js`

**Interfaces:**
- Consumes: Task 1 `pickShared`; Task 2 `RORAuto.unlocked()` once-guard; `RORFiles.importFiles(files)`, `RORFiles.addText(text)`.
- Produces:
  - `manifest.json` `share_target`: `{action:"/share-in", method:"POST", enctype:"multipart/form-data", params:{title:"title", text:"text", url:"url", files:[{name:"files", accept:["application/pdf","image/png","image/jpeg","text/csv","text/plain","application/json","text/xml",".pdf",".png",".jpg",".jpeg",".csv",".txt",".json",".xml"]}]}}`
  - `sw.js`: a `fetch` branch placed **before** the `method !== 'GET'` return, for `POST` + pathname `/share-in`: `e.respondWith(...)` that reads `request.formData()`, deletes cache `ror-share`, stores each file as `Response(file,{headers:{'x-name':encodeURIComponent(name)}})` under `/__share/f{i}` and the joined text under `/__share/text`, then returns `Response.redirect('/?shared=1',303)`. It never calls `fetch` for this request. On any error it still redirects to `/?shared=1`.
  - `sw.js` GET branch: never answer `/__share/` from the network (return a 404 Response for those paths).
  - `RORAuto.takeShared(): Promise<{files:File[], text:string}>` → reads `ror-share`, deletes the cache **before resolving**, strips `shared` from the URL with `history.replaceState`.
  - Page flow: on load, if `location.search` has `shared=1` → `takeShared()` → hold result in a module variable → if `state.key` exists hand over now, else call `RORLabs.openUnlock` (or `openSetup` when no vault) and hand over inside `unlocked()`. Hand-over: files → `pickShared` → `importFiles(keep)`; text (when no files) → `addText(text)`; `dropped>0` → toast `"{n} file(s) were too large or too many and were skipped"`.

- [ ] **Step 1: Write the failing tests** in `tools/us/share.test.js`: `manifest.json` parses and its `share_target` deep-equals the object above; run `sw.js` in a `vm` context with stub `self`, `caches`, `Response`, `URL`, capture the `fetch` listener, dispatch a fake POST `/share-in` event with a `formData()` of two files and text → `respondWith` was called, the result is a 303 to `/?shared=1`, the stub `fetch` was **never** called, cache `ror-share` holds two files and the text; a second share replaces the first; a GET for `/__share/f0` is not sent to the network; `takeShared` source deletes the cache before it resolves and calls `replaceState`; the hand-over is reachable from `unlocked()`; both privacy files contain the old sentence and the new one; `ror-onboard.js` wipe-all contains `caches.delete('ror-share')` and the pinned tail is intact; `Caddyfile` has the `/share-in` redirect and its CSP line is still first in the block.
- [ ] **Step 2: Run** `node --test tools/us/share.test.js` — Expected: FAIL (`share_target` undefined).
- [ ] **Step 3: Implement.** New privacy sentence: `Files and text you share into the site from another app are handled the same way: they are read on your device, are not sent to our server, and the temporary copy is removed as soon as it has been read.`
- [ ] **Step 4: Run** `node --test tools/us` — Expected: PASS (same pre-existing failures as before, if any). Also run `node tools/us/check-keys.js` if the suite expects it.
- [ ] **Step 5: Commit** — `feat: share files and text into the site on Android`.

### Task 5: Whole-suite check and browser check

- [ ] **Step 1:** `node --test tools/us` — record totals; every failure listed by name, with whether it was already failing before Task 1 (run the suite once before starting Task 1 and keep that list).
- [ ] **Step 2:** Start the `staywith-keep` preview, open the site, unlock a test vault with a linked folder containing one new text file: the bar appears once, `Review` opens the confirm screen, nothing appears in the network log for the file. Open the weekly summary with a record dated 120 days ago (set through the confirm flow and an adjusted clock, or note as not verified).
- [ ] **Step 3:** Report plainly what could not be verified: sharing needs a real Android device with the site installed.
