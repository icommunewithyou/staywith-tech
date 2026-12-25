# A weaker dollar and higher loan rates in the Money area (engine 3.5.0)

Follows the rorlabs.ai change of 2026-12-25 (weaker won, higher loan rates). Same method, U.S. figures only.

## What is added
X = what this person pays more over the next 12 months, in dollars, added to M4 the way investments are:
- **prices**: yearly spending × 0.0234%. Spending = income × the share a household of that relative income spends.
- **loan interest**: variable-rate debt × 0.25%. The debt is the Stage 2 answer (`floatLoan`), or else income × the usual
  share for the age group and for owning or renting.

Both rates come from history: for every month since 2000, how much more the next 12 months cost on average than if nothing
had moved. A year in which it got cheaper counts as 0. The rate is the mean over all start months. The highest one is shown
on the screen as the worst year and is not in the index.

## Where the figures come from (`tools/us/us-macro.js`, saved in `tools/us/macro/macro.json`)
| figure | source |
|---|---|
| dollar index, monthly since 2000 | Federal Reserve Board H.10, broad index (TWEXBMTH for years starting before 2006, TWEXBGSMTH from there) |
| price effect: a 10% weaker dollar adds 0.16% within 3 months, 0.30% by month 12 | Boston Fed 2015 (1.6% pass-through); Fed Board staff model in a 2015 speech by Vice Chairman Fischer, prices without food and energy |
| loan rate, monthly since 2000 | Federal Reserve Board H.15, bank prime loan rate |
| spending ÷ income by quintile | BLS Consumer Expenditure Surveys, without insurance and pension payments |
| variable-rate debt ÷ income: 6.6% on average, by age, owners × 1.085, renters × 0.576 | Survey of Consumer Finances 2025, our own count from the public data (`tools/us/scf-debt.js`) |

## Choices that are ours
- Variable-rate debt = card balances carried over, home equity lines and other lines of credit, and first mortgages on the
  home whose rate can change by the end of the year after the survey. Second mortgages and loans on other property are left
  out: the survey does not say when their rates change.
- All of that debt is taken to follow the prime rate one for one. Many adjustable mortgages have yearly caps and follow
  other rates, so this is a little high for them.
- Spending is never counted above income. The lowest income group spends about twice its income, out of savings, loans and help.
- Each 12-month window is read in one of the two dollar series alone.
- The age and home shares are multiplied, though older people own more often. The effect on the index is small.
- The relative error of the step is 35%.
- Not counted: jobs, home prices, savings interest.

## Limits
- The price studies are from 2015. No separate figure for a sudden fall of the dollar was found, so none is used
  (the Korean site has one).

## What stays on the device
`floatLoan` never leaves it, nor does anything worked out from it (`withoutOwnAnswers` in `api/engine.js`), as with the tax
answers. It does not count towards how complete Stage 2 is. A saved model from before this change has no `meta.macro`: no
step, no table, no question.

## Fixed along the way
Linked balances take the first savings and investments out of the Money score. They took them out of the rounded score, cut
off at 0 points, so a very large investment left too much or too little behind. Now they come out of the score as it was
before rounding and the limit (`cut4`).

## Updating
`node tools/us/us-macro.js --fetch` reads the monthly series and the spending survey again. Add the folder with the two
survey files when a new Survey of Consumer Finances is out (every three years). Then `--write`, and make the rank table and
the home page sample again (`tools/scale/population.js --json`, `tools/us/home-sample.test.js`).
