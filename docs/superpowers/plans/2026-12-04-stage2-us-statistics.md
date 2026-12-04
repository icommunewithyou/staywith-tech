# Stage 2 U.S. Statistics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** U.S. Stage 2 score adjustments come only from published statistics, the result screen names them with their sources, and `data_completeness` reflects what was actually entered.

**Architecture:** Figures live in `tools/us/us-calib.js` with source, year and `checked`, and are generated into `api/us/calib-data.js` as `meta.stage2`. `api/engine.js` `stage2()` gets a U.S. branch that reads `meta.stage2`; the Korean branch keeps today's lines untouched. The site form, trace labels and copy follow the new U.S. field names.

**Tech Stack:** Plain JavaScript (engine is ES5 style), Node built-in test runner (`node --test tools/us`), no new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-04-stage2-us-statistics-design.md`

## Global Constraints

- Korean (KR) scores must not change by a single point. Check: `cp "$TEMP/stage_us10/api/engine.js" api/engine-old-tmp.js && node "$TEMP/cmp_kr.js" "D:/Claude/staywith_tech"; rm api/engine-old-tmp.js`.
- Every figure is read on the publisher's own page or PDF and stored with `checked: 'page'` (or `'api'`). The one allowed `checked: 'assumption'` is the credit share `s = 0.25`. A figure that cannot be confirmed is left out: its table is omitted from `meta.stage2`, its step never fires, its form field is removed, and the user is told.
- PDFs may be read with the fetch tool (temporary copy in the session folder only; user permitted this on 2026-12-04). Nothing is saved into the project. Do not read `.env`.
- Missing or malformed `meta.stage2` (or any table in it) means no step, never a crash.
- Formula for every step: `capped(pts(1 − s + s × rr))`, rounded with `r1`.
- Engine version `2.13.0`; cache-busting `?v=` in `site/index.html` moves from `20261129t` to `20261204a`.
- Rebuild the bundle after engine changes: `OBFUSCATOR_DIR="D:/Claude/RORLabs_ai/배포/tools/node_modules" node tools/build-core.js`.
- No commits, pushes or deployment unless the user asks. No `console.log` in shipped code. Korean UI strings stay as they are.

## Review Focus

1. A returning user with old saved values (`jobType`, `chronic`, `healthIns: true`, `carIns: true`, `steps`, …) presses "Use the numbers saved on this device": U.S. score must ignore all of them, without error.
2. Blank versus "No": a blank auto-insurance or unemployment-insurance field gives no step; "No" gives the penalty.
3. Someone who does not drive or does not work must not be penalised by `usCarIns`, `usPriorCrash`, `usUI`, `usTenure`, `usWorkClass`.
4. Out-of-range input (credit 0 or 9999, accidents 50 or −1, tenure 80, coverage code that does not fit the person's age): clamped or no step, never `NaN` in the result.
5. `meta.stage2` partly missing (one table dropped because its figure could not be confirmed): the other steps still work and the form does not show the dropped field.

Each has a test in Task 2 (1–4) or Tasks 2 and 3 (5).

---

### Task 1: Statistics into the calibration data

**Files:**
- Modify: `tools/us/us-calib.js` (new `STAGE2` constant next to the person tables; new `stage2Tables(S)`; `meta.stage2` added where `meta.person` is assembled, near line 292; sources added to the sources list near line 257)
- Modify: `tools/us/us-calib.test.js`
- Regenerate: `api/us/calib-data.js` with `node "$TEMP/regen_calib.js" "D:/Claude/staywith_tech"`

**Interfaces:**
- Produces `meta.stage2` (each key optional; every `rr` is group value ÷ overall average):

```js
{
  chronic:    { year, bands: [[18, 64, rr01, rr2], [65, 200, rr01, rr2]] },      // AHRQ MEPS Statistical Brief 498
  coverage:   { year, under65: { private, public, none }, over65: { medicare, medicarePrivate, medicarePublic } },  // Brief 495
  workClass:  { year, rr: { private, government, self } },                       // BLS CPS annual averages, class of worker
  ui:         { year, recipiency, replacement, covered },                        // U.S. DOL: recipients ÷ unemployed, wage replacement, covered share of employment
  priorCrash: { year, rr: [r0, r1, r2, r3plus] },                                // California DMV RSS-03-204, re-based to all drivers
  carIns:     { year, insurerShare, insuredRate },                               // NHTSA DOT HS 813 403 Table 15-5; IRC uninsured motorists
  tenure:     { year, bands: [[fromYears, toYears, rr], ...] },                  // Farber (NBER), Displaced Workers Survey
  credit:     { year, s: 0.25, bands: [[300, 619, rr], [620, 719, rr], [720, 850, rr]] },  // Fed FEDS Note, Jan 2024
  sources:    { chronic: '…', coverage: '…', … }                                 // short publisher + title, shown on the site
}
```

- [ ] **Step 1: Read the eight sources.** For each, open the publisher page or PDF and note the exact figures, table number, year, and the population shares needed for the overall average (chronic and coverage: shares by group within each age band; priorCrash: share of drivers in each prior-crash group; tenure: overall three-year job-loss rate). Prefer a newer year when the publisher shows one (MEPS-HC tool for 498/495; BLS annual average instead of one month; DOL UI data for recipiency and replacement). Tenure: use intermediate bands only if printed as numbers; otherwise two bands (under 1 year, 20+ years). Record anything unconfirmed and drop that key.
- [ ] **Step 2: Write failing tests** in `tools/us/us-calib.test.js`:
  - `stage2 tables: each ratio is the group value over the share-weighted average` — feed `stage2Tables` a small made-up input and assert the ratios (e.g. chronic values 600 and 1300 with shares 0.7 and 0.3 give `rr01 = 600/810`, `rr2 = 1300/810`).
  - `stage2 tables: a table with a missing or non-positive figure is left out, the others stay` — drop `priorCrash` shares, assert `out.priorCrash === undefined` and `out.chronic` present.
  - `stage2 tables: every figure used carries a source and a checked level` — every entry of the real `STAGE2` has `source`, `year`, and `checked` in `['page','api','assumption']`, and only `credit.share` is `'assumption'`.
- [ ] **Step 3: Run** `node --test tools/us` — the three new tests fail.
- [ ] **Step 4: Implement** `STAGE2` (raw figures with `source`, `year`, `checked`) and `stage2Tables(S) -> object` (pure; returns only complete tables; ratios rounded to 4 decimals), and add `stage2: stage2Tables(STAGE2)` to `meta`.
- [ ] **Step 5: Regenerate** `api/us/calib-data.js`; run `node --test tools/us` — all pass (100 existing + new).

### Task 2: Engine — U.S. Stage 2 steps

**Files:**
- Modify: `api/engine.js` (`REL` line 213; `bandOf` lines 214–223; new functions after `usSelfHealthEffect`; `stage2` lines 493–528; `serverPayload` line 539; `VERSION`)
- Create: `tools/us/engine-us-stage2.test.js`

**Interfaces:**
- Consumes: `USC.meta.stage2` from Task 1.
- U.S. Stage 2 input fields (blank = not given): `credit`, `annualIncome`, `workClass` (0 private, 1 government, 2 self-employed, 3 not working), `tenure` (years), `deposits`, `invest`, `derivCoin`, `chronic2` (0 none or one, 1 two or more), `coverage` (0 private, 1 public only, 2 none, 3 Medicare only, 4 Medicare + private, 5 Medicare + other public), `carCover` (0 yes, 1 no, 2 does not drive), `accidents`, `uiCovered` (0 no, 1 yes). Exported as `US_S2_FIELDS` (12 names) for the site and tests.
- Produces trace steps in `trace2` with `f` and `x`:
  - `usChronic` M1 `{ c, rr, s: 1, year, replaced }` — band by `s1.age`; replaces the stage-1 self-rated-health step exactly as `chronic` does today (`v − healthM1`).
  - `usCoverage` M1 `{ kind, rr, s: 1, year }` — codes 0–1 only when age < 65, 3–5 only when age ≥ 65, 2 at any age only if the table has `none` for that band; otherwise no step.
  - `usWorkClass` M4 `{ wc, rr, s, year }` — `s = USP.jobs.s`; skipped when stage-1 `occ` is 8 (self) or 9 (public), or `workClass` is 3.
  - `usUI` M4 `{ covered, rr, s, year }` — yes: `(1 − replacement × recipiency / covered) / (1 − replacement × recipiency)`; no: `1 / (1 − replacement × recipiency)`; `s = USP.jobs.s`.
  - `usTenure` M4 `{ years, rr, s, year, approx: true }` — band containing the years; no band, no step.
  - `usPriorCrash` M3 `{ n, rr, s: 1, year }` — `n` clamped to 0–3; fires at 0 too.
  - `usCarIns` M3 `{ insured, rr, s: 1, year, approx: true }` — yes: `(1 − insurerShare / insuredRate) / (1 − insurerShare)`; no: `1 / (1 − insurerShare)`.
  - `usCredit` M4 `{ score, rr, s: 0.25, year, approx: true, assumed: true }` — score clamped to 300–850.
- Work steps (`usWorkClass`, `usTenure`, `usUI`) are skipped when `workClass === 3`, or when `workClass` is blank and stage-1 `occ` is 11, 12, 13 or 14. Driving steps (`usPriorCrash`, `usCarIns`) are skipped when `carCover === 2`.
- U.S. branch ignores: `jobType`, `chronic`, `healthIns`, `carIns`, `employmentInsured`, `monthlyRepay`, `loanBalance`, `visits`, `pensionMonthly`, `drivingScore`, `steps`, `screenHours`, `propertyOwned`. `assets2`/`invest2` and `annualIncome` behave as today.
- `REL` additions: `usChronic`, `usCoverage`, `usWorkClass`, `usUI`, `usPriorCrash`: `.35`; `usCarIns`, `usTenure`, `usCredit`: `.45`. `bandOf` uses `REL[f]` for stage-2 steps that have one (others keep the flat 0.2), and when `usChronic` fired it leaves out the variance of the stage-1 `usSelfHealth`/`health` step it replaced.
- Result gains `r.filled` and `r.fields` (both countries). U.S.: `fields = 12`, `filled` = number of `US_S2_FIELDS` given. KR: the 20 current fields (`credit, annualIncome, jobType, tenure, deposits, invest, derivCoin, loanBalance, monthlyRepay, visits, chronic, healthIns, carIns, pensionMonthly, employmentInsured, drivingScore, accidents, steps, screenHours, propertyOwned`); booleans count only when true.
- `serverPayload`: stage 1 → `0.45`; stage 2 → `0.45 + 0.40 × filled / fields`, rounded to 2 decimals; if either number is missing, `0.45`.

- [ ] **Step 1: Write failing tests** in `tools/us/engine-us-stage2.test.js` (load the engine the way `engine-us.test.js` does; expected points computed in the test from `meta.stage2` with the formula above):
  - `each U.S. step gives the points of its ratio` — one case per step, asserting `trace2[mod]` holds the step with `v` equal to `r1(capped(pts(1 − s + s × rr)))`.
  - `chronic conditions replace the self-rated health step` — M1 change equals step value minus stage-1 `healthM1`.
  - `fields the U.S. score no longer uses change nothing` — result with `{ steps: 12000, screenHours: 9, visits: 20, monthlyRepay: 3000, loanBalance: 900000, pensionMonthly: 500, drivingScore: 20, propertyOwned: true, jobType: 4, chronic: 2, healthIns: true, carIns: true, employmentInsured: true }` equals the result with `{}` (idx and every module).
  - `blank gives no step, "No" gives the penalty` — `carCover` and `uiCovered` absent versus `1` / `0`.
  - `people who do not drive or work get no driving or work steps` — `carCover: 2` with `accidents: 3`; `workClass: 3` with `tenure: 0, uiCovered: 0`; blank `workClass` with stage-1 `occ` 11–14.
  - `class of worker is skipped when stage 1 already says self-employed or public` — `occ` 8 and 9.
  - `coverage that does not fit the age gives no step` — age 40 with code 3; age 70 with code 0.
  - `out-of-range input is clamped or ignored, never NaN` — credit 0 and 9999, accidents 50 and −1, tenure 80, `coverage: 99`, strings; assert every `r.m` value and `r.idx` is finite.
  - `a missing table switches off only its own step` — delete `meta.stage2.priorCrash` (and separately the whole `meta.stage2`) on a copy, assert no throw and other steps present.
  - `the range uses each step's own uncertainty and drops the replaced health step` — `idxHi − idxLo` with `usChronic` differs from the flat-0.2 calculation in the expected direction; assert against a hand computation for one case.
  - `data completeness follows what was entered` — stage 1: 0.45; U.S. stage 2 with 0, 6, 12 fields: 0.45, 0.65, 0.85; a KR stage 2 with 5 of 20: 0.55.
- [ ] **Step 2: Run** `node --test tools/us` — new tests fail.
- [ ] **Step 3: Implement** in `api/engine.js`: `usStage2()` accessor (like `usPerson`), one small effect function per step, the U.S. branch in `stage2` (`if (KR) { …existing lines unchanged… } else { … }`), `REL`/`bandOf` change, `filled`/`fields`, `serverPayload`, export `US_S2_FIELDS`, `VERSION = '2.13.0'`. Update the header comment of `stage2` to describe both input sets.
- [ ] **Step 4: Run** `node --test tools/us` — all pass.
- [ ] **Step 5: Run the Korean identity check** (Global Constraints) — no differences in stage 1 or stage 2 scores.

### Task 3: Site — form, sources, result explanation, copy

**Files:**
- Modify: `site/assets/ror-onboard.js` (EN strings lines 130–147; `s2has` 581; `renderConnect` 582–596; `renderForm` 597–614; `renderRes2` 624–642)
- Modify: `site/assets/ror-risk.js` (EN trace labels near lines 132–139; source naming for trace steps)
- Modify: `site/index.html` (method paragraph about hand-set values; `?v=` → `20261204a`)
- Rebuild: `site/assets/ror-core.js`

**Interfaces:**
- Consumes: `E.US_S2_FIELDS`, trace step shapes from Task 2, `meta.stage2.sources` and which tables exist.

- [ ] **Step 1: English form groups** (`T.s2Groups`, EN only), using the Task 2 field names:
  - Credit: `credit` "Credit score (300–850)".
  - Income & work: `annualIncome`; `workClass` "Type of employer" [Private company, Government, Self-employed, Not working]; `tenure` "Years at current job".
  - Banking & investments: `deposits`, `invest`, `derivCoin`.
  - Health: `chronic2` "Chronic conditions" [None or one, Two or more]; `coverage` "Health coverage" — under 65: [Private insurance, Medicaid or other public only, None]; 65 and over: [Medicare only, Medicare + private, Medicare + Medicaid or other public] (values are the Task 2 codes, chosen by `state.s1.age`).
  - Driving: `carCover` "Auto insurance" [Yes, No, I don’t drive]; `accidents` "Crashes in the past 3 years".
  - Unemployment insurance: `uiCovered` "Covered by unemployment insurance" [No, Yes].
  A field whose table is absent from `meta.stage2` is not shown. Remove the `healthIns`/`carIns` boolean coercion at line 612 for English; select values are stored as numbers, blank stays absent.
- [ ] **Step 2: Sources list** (`T.s2Sources`, EN): credit, income & work, banking, health coverage, driving. Each row gets a "Where to find it" link, `target="_blank" rel="noopener noreferrer"`, opened once in the browser to confirm it resolves before shipping: annualcreditreport.com (report; note that scores are shown in bank and card apps), IRS online account, HealthCare.gov and Medicare.gov, usa.gov motor-vehicle services. `s2has` keys follow the new groups.
- [ ] **Step 3: Result list** in `renderRes2`: heading "What changed your number", one row per `trace2` step: area name, signed points, the `ror-risk.js` label, and "Source: <meta.stage2.sources[key]>, <year>"; rows with `approx` add "approximate"; `usCredit` adds "weight set by us". Entered fields that produced no step get one line: "Not working: no work adjustments", "I don’t drive: no driving adjustments". Build rows with `textContent` (no user text through `innerHTML`).
- [ ] **Step 4: Trace labels** in `ror-risk.js` (EN) for the eight new `f` names, e.g. `usChronic` "Chronic conditions · two or more", `usCoverage` "Health coverage · Medicare only", `usWorkClass` "Employer · government", `usUI` "Unemployment insurance · not covered", `usPriorCrash` "2 crashes in the last 3 years", `usCarIns` "Auto insurance · none", `usTenure` "6 years at current job", `usCredit` "Credit score 720".
- [ ] **Step 5: Copy.** `s2Lead` and any English line saying Stage 2 "narrows the range" or is "more precise": say instead that the person's own records replace our estimates. Method paragraph in `site/index.html`: Stage 2 adjustments come from published statistics; the weight of the credit-score step is set by us; three steps are approximations. Bump `?v=`.
- [ ] **Step 6: Rebuild** `ror-core.js`; run `node --test tools/us` — all pass.

### Task 4: Verify

- [ ] **Step 1:** `node --test tools/us` passes; Korean identity check clean.
- [ ] **Step 2: Preview** (`staywith-preview`, port 8791): finish Stage 1 (ZIP 98101, age 40), open Stage 2, enter all twelve fields, compute. Check: result list shows eight rows with sources; a second run with "I don’t drive" and "Not working" shows the two explanation lines and no work or driving rows; a browser profile seeded with old saved values computes without error; no console errors; mobile width (375) has no overflow.
- [ ] **Step 3: Code review** with a fresh reviewer over the whole diff (engine, calib, site), including a security pass on the new links and DOM writes. Fix CRITICAL and HIGH.
- [ ] **Step 4:** Report to the user what was built, which figures were confirmed, which (if any) were dropped; ask before deploying, committing or pushing. After deployment the Google Doc manual and `kvm4_config/README.md` need the Stage 2 section updated.
