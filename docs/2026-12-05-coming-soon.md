# Pre-grant review: buttons, everyday English, "Coming soon" (2026-12-05)

Status: deployed 2026-12-05, version `20261205e`, cache `staywith-v16`. Committed and merged into main.

## Buttons

Every select control on the first page was clicked, on desktop and at phone width (375 px):
the 8 questions (age and sex, ZIP code and area type, work, household, income range, health, own or rent, the last-question consent box),
the feed's All / Tips / Talk tabs and state and area filters (on the live site), the "Pass it on" dropdowns, Places & alerts, and the sample post buttons.
All of them responded. On phones, the bottom section bar never covers a dialog button.

What did nothing when clicked was sample content that looks clickable: the Group trends and Mind cards and the phone mockups.
Those are now marked "Coming soon" (below), and the mockup tabs and rows no longer show a pointer.

## Coming soon

New tag style `.tag.soon` (dashed outline) in `ror-site.css`. Marked:

- Weekly recap (the stories): the tile is tagged and says it is an example; the stories window is titled "Example week", and its driving and Mind numbers now match the tiles ($43 a year, index 7.5).
- Group trends: was tagged as live; now "coming soon" and the numbers are called samples.
- Mind & relationships week-by-week tracking.
- The 12-month trend line on the "Expected loss this year" tile (it stays a sample after the visitor's own result).
- The mobile app section ("Mobile app · coming soon", "The screens below are a preview").
- "Read" articles in the feed. The sample article's upvote, Save and Share buttons are disabled, so nothing is saved for an article that does not exist.
- "Being added for the U.S." is now "Coming soon for the U.S."
- Footer: items marked "Coming soon" are still in development.

## Copy

`index.html` and the English strings in `ror-onboard.js` were reworded into plainer American English without changing what they promise.
Phrases pinned by `wording.test.js` were kept ("only if you agree", "under their ID", "never posted for you", the footer sentence about the feed).
"age band, kind of work" is now "age range, type of work" on the page, in the data receipt and in the index explanations (`ror-risk.js`). `privacy.html` still says "10-year age band, job group" (legal text, left as is).
The page no longer says the index is calculated "in the app" or that rules apply "in the app": it says "in your browser" and "on this site". The privacy columns are "What we tell you" and "What we won't claim".

Fixed: the income ranges listed "$10,000+" and "$15,000+" (overlapping). The first is now "$10,000–$15,000"; the stored value (12000) is unchanged.

Not reworded: `privacy.html`, `terms.html`, `health-data.html` (legal text, reviewed on 2026-12-05) and the other scripts.

## Tests

`tools/us/coming-soon.test.js` (7 tests: the marks, built features left unmarked, income ranges contiguous, the sample article's buttons disabled, no "in the app" claims); `feed-page.test.js` now expects cache `staywith-v16`. Whole suite: 412 pass.

A separate code review found no critical or high issues; its medium and low findings were fixed (app claims, heading wording, app-section grid, disabled article buttons, story numbers, wording, contrast of the trend note).

## To deploy

Upload `site/index.html`, `site/sw.js`, `site/assets/ror-site.css`, `site/assets/ror-onboard.js`, `site/assets/ror-risk.js`, and the pages whose stylesheet version changed
(`business.html`, `ideas-admin.html`, `biz-admin.html`, `feed-admin.html`). No API file changed.

## Deployed (2026-12-05)

- Server KVM4 (2.25.243.236), folder `/root/ror_sites/site_en/`. Each of the 9 server files was identical to the committed copy before the upload, so the upload changed only this work.
- Backup on the server: `/root/backup/staywith-before-comingsoon-20261205-222023.tgz`.
- 9 files written in place (permissions kept), hashes equal. No API file changed, so the API was not restarted.
- Checked at staywith.tech: version `20261205e`, the six "Coming soon" tags, the sample article's buttons disabled, "Example week" story title, the first question's answer buttons and Next, no console errors.
- To undo: `cd /root/ror_sites/site_en && tar xzf /root/backup/staywith-before-comingsoon-20261205-222023.tgz`.
