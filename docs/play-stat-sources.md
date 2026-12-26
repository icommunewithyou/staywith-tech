# Gut Check: where the statistics come from

Gut Check (`site/play.html`) asks two kinds of question: a hidden percent to guess, and which of two is bigger.
Every figure is a published U.S. statistic, and the game names its source and year with the answer.

| File in `tools/us/play/` | What it holds | Read from |
|---|---|---|
| `brfss-2025.json` | Shares of adults by state, with 95% intervals | CDC, Behavioral Risk Factor Surveillance System 2025, `data.cdc.gov` dataset `dttw-5yxu` |
| `nhis-2025.json` | National shares of adults, by sex and age | CDC/NCHS, National Health Interview Survey 2025, `data.cdc.gov` dataset `25m4-6qqq` |
| `acs-2024.json` | Housing, commuting, income and people, by state | U.S. Census Bureau, American Community Survey 2024 1-year, read through the Census Reporter API (Census's own API needs a key) |
| `topics.json` | The subjects: which row or columns above each is made from, and its wording | written by hand |
| `shares.json` | Single national shares (Federal Reserve, FDIC, BLS, Pew, NHTSA, CDC) | each entry has its `url` and `where` on the page |
| `counts.json` | Yearly counts (CDC, NHTSA, CPSC, USFA, FBI, FTC, CFPB, courts, NOAA) | each entry has its `url` and `where` on the page |
| `order-lock.json` | A digest of the order of this year and the next | written by the build |

`node tools/us/fetch-play.js` reads the first three again. `node tools/us/build-play.js` writes `site/assets/play-data.js`.

## Rules

- **What is asked.** Only shares from 5% to 95%. The answer is rounded to a whole percent; the published value is shown with it.
- **Two states.** Asked only when they are further apart than twice the widest 95% margin of error in that subject, and at least 3 points.
  So their intervals cannot overlap. A subject with fewer than 60 such pairs is not used as a pick.
- **Census shares** are worked out from counts. Their margin follows the Census Bureau's formula for a derived proportion, turned from 90% into 95%.
- **Two counts.** One must be 1.2 to 30 times the other, and neither may be part of the other or largely the same cases (`within`).
- **Years differ.** Each count is the newest full year its source had on December 26, 2026 (2024 to 2026), and the answer shows the year.
- **50 states and D.C.** No territories. California, Mississippi and Nevada are missing from the 2025 BRFSS file, so its questions leave them out.
- **Left out on purpose:** race and ethnicity, citizenship, suicide, homicide, sexual violence and HIV. This is a game.
- **Left out for doubt:** divorces (five states do not report), dog attacks on mail carriers (the page could not be read again), mobile banking (newest figure is from 2023).

## Checked

On December 26, 2026 every figure in `shares.json` and `counts.json` was looked up again at its source. Figures from
tables whose columns came out jumbled as text (FBI IC3, CPSC, Weather Service) were read from the page itself.
Census shares were compared with the
Bureau's own release for 2024: 59.7% of owned homes with a mortgage (here 40.3% without), and state poverty from 7.2% to 18.7%.

## Changing the bank

The order of a year depends on the whole bank, so any change moves the days of a pinned year and the build stops.
Add new figures for a year that has not started, or accept that numbers may repeat and run `build-play.js --repin`.
