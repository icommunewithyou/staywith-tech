# U.S. rule changes in the Legal area (engine 3.4.0)

Follows the rorlabs.ai design of 2026-12-23. Same idea, U.S. rules.

## What M9 is now
M9 = what is always there (money judgments + fines and forfeits) + X.
X = what this person pays more over the next 12 months because rules changed: for each month, the cost under that month's
rules less the cost under the rules of the same month a year earlier. Pay, prices and use stay as answered.
- X below 0 counts as 0 in the index. The real amounts stay in `r.law.items`.
- Only enacted or officially published figures count. The rest is listed under "coming" and is not in the index.
- The other eight areas keep their loss per adult; only M9, F and the weights are worked out again.

## Items
| id | what | needs |
|---|---|---|
| fedtax | federal income tax on pay: brackets, standard deduction, 65+ and senior deductions | pay, kind of work; filing (optional) |
| ssbase | Social Security tax on pay up to the wage base | pay, kind of work |
| partb | Medicare Part B premium, with the income-related part | 65 or over |
| statepay | employee-paid state programs: disability, family leave, long-term care, unemployment | ZIP (state), pay, kind of work |
| statetax | state income tax on pay, where a law changed the rate or the deduction | ZIP (state), pay, kind of work |
| gas | state gasoline tax | ZIP (state), gallons a month |
| aca | share of income paid for a benchmark Marketplace plan | Marketplace plan with a tax credit, people on the tax return |

## Choices that are ours
- One person's share. Without a filing answer the person's own pay is taxed on the single schedule. That is what each of two
  equal earners pays on a joint return. With "married filing jointly" the joint tax is split by income.
- Federal indexing counts, since it lowers the tax on the same pay. State brackets that only follow inflation are not counted.
- A state figure that could not be confirmed is listed in `gaps` and named on the screen; it is never estimated.
- Michigan's 2025 gas tax includes the sales tax on fuel that the 2026 rate replaced (about 16 cents). Short tax holidays are not counted.
- Tax on pay only: students, homemakers, job hunters and retired people have no fedtax, ssbase, statepay or statetax item.
- Government workers have no statepay item: many have a plan of their own.
- Self-employed and freelance people pay both halves of Social Security, and a state program only where the law says so.

## What stays on the device
`filing`, `spouseIncome`, `market`, `taxSize`, `gasMonth` never leave it, nor does anything worked out from them: `r.shared` is the result
without them (and without SNS), `r.shared.out` its overall index with SNS as before.
