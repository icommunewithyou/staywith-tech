# Sources for the check items in `site/assets/ror-actions.js`

Each page was opened on 2026-12-06. An item is in the site only if its page loaded, is the organisation's own page, and says what the item says. The quote is the sentence the item rests on.

| id | area | wording on the site | page | result | quote |
|---|---|---|---|---|---|
| prevCare | M1 Health | Use the preventive care your plan covers at no cost | https://www.healthcare.gov/coverage/preventive-care-benefits/ | kept | "Most health plans must cover a set of preventive services" |
| fallCheck | M2 Accidents | Clear things you could trip over at home | https://www.cdc.gov/falls/prevention/index.html | kept | "Get rid of things you could trip over." |
| emergFund | M4 Money | Start an emergency fund | https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/ | kept | "Setting up a dedicated savings or emergency fund is one essential way" |
| creditReport | M4 Money | Check your free credit reports | https://consumer.ftc.gov/articles/free-credit-reports | kept | "Checking your credit report regularly can help protect your credit history from errors" |
| smokeAlarm | M5 Home | Test your smoke alarms every month | https://www.usfa.fema.gov/prevention/home-fires/prepare-for-fire/smoke-alarms/ | kept | "Test smoke alarms every month and replace 9-volt smoke alarm batteries" |
| mfa | M6 Crime | Turn on multifactor sign-in for your accounts | https://www.cisa.gov/secure-our-world/turn-mfa | kept (the page carries an "Archived Content" banner) | "Turn on multifactor authentication to protect online accounts." |
| kit | M7 Disaster | Build an emergency supply kit | https://www.ready.gov/kit | kept | "A basic emergency supply kit could include the following recommended items:" |
| lifeline988 | M8 Mind | Save 988, the Suicide & Crisis Lifeline | https://988lifeline.org/ | kept | "Call, text, or chat with a 988 Lifeline counselor for help" |
| legalAid | M9 Legal | Know where to find free or low-cost legal aid | https://www.usa.gov/legal-aid | kept | "may help you find a free or low-cost attorney" |
| seatBelt | M3 Driving | (Buckle up on every trip) | nhtsa.gov seat belts page | dropped: the page answered 403 to the fetch, so it could not be read | none |
| specRisk | M4 Money | (Understand the risk before trading options) | investor.gov options page | dropped: 403, could not be read | none |
| cryptoRisk | M4 Money | (Understand the risk of crypto assets) | investor.gov crypto assets page | dropped: 403, could not be read | none |

Dropped items can be added once a person opens the page in a browser and confirms the sentence.

## Repeatable actions (weekly goal)

Each page was opened on 2026-12-08. An item is in the site only if its page loaded, is the organisation's own page, and says to do the thing (or to do it regularly). The quote is the sentence the item rests on.

| id | area | wording on the site | page | result | quote |
|---|---|---|---|---|---|
| r-smoke-test | M5 Home | Press the test button on every smoke alarm | https://www.usfa.fema.gov/prevention/home-fires/prepare-for-fire/smoke-alarms/ | kept (no archived banner; page last reviewed Oct. 13, 2026) | "Test smoke alarms every month and replace 9-volt smoke alarm batteries at least once every year." |
| r-escape-drill | M5 Home | Walk your household through your home fire escape plan | https://www.ready.gov/home-fires | kept | "Practice your home fire escape plan twice each year." |
| r-move150 | M1 Health | Get moving: aim for 30 minutes of activity on most days this week | https://www.cdc.gov/physical-activity-basics/guidelines/adults.html | kept | "Adults need at least 150 minutes of moderate-intensity physical activity a week, such as 30 minutes a day, 5 days a week." |
| r-sleep-hours | M1 Health | Go to bed and get up at the same time every day this week | https://www.cdc.gov/sleep/about/index.html | kept | "Going to bed and getting up at the same time every day." |
| r-balance | M2 Accidents | Do some leg-strengthening and balance exercises | https://www.cdc.gov/falls/prevention/index.html | kept | "Do exercises that make your legs stronger and improve your balance." |
| r-phone-down | M3 Driving | Drive this week without using your phone | https://www.cdc.gov/distracted-driving/about/index.html | kept | "Distracted driving is preventable. Do not multi-task while driving." |
| r-savings-check | M4 Money | Check your savings balance | https://www.consumerfinance.gov/an-essential-guide-to-building-an-emergency-fund/ | kept | "Find a way to regularly check your savings." |
| r-install-updates | M6 Crime | Install any pending updates on your phone and computer | https://www.cisa.gov/secure-our-world/update-software | kept (the page carries an "Archived Content" banner) | "When notified about software updates, especially critical updates, we should be sure to install them as soon as possible." |
| r-unique-password | M6 Crime | Give one more account its own strong password | https://www.cisa.gov/secure-our-world/use-strong-passwords | kept (the page carries an "Archived Content" banner) | "Use a different strong password for each account." |
| r-kit-expired | M7 Disaster | Replace expired items in your emergency kit | https://www.ready.gov/kit | kept | "Replace expired items as needed." |
| r-practice-plan | M7 Disaster | Practice your emergency plan with your household | https://www.ready.gov/plan | kept | "Practice your plan with your household." |
| r-talk-it-out | M8 Mind | Talk with someone you trust about how you are feeling | https://www.cdc.gov/mental-health/living-with/index.html | kept | "Talk with people you trust about your concerns and how you are feeling." |
| r-save-papers | M9 Legal | Save a copy of one important document in a safe place | https://www.ready.gov/financial-preparedness | kept | "Store important documents either in a safety deposit box, an external drive or on the cloud" |

Dropped or reworded:

- Buckle up on every trip (CDC seat belts page): the only line is the slogan "Buckle Up - Every Seat, Every Trip.", not advice, so dropped. The NHTSA tires page answered 403.
- Subscribe to recall emails (CPSC): "Never miss a recall - subscribe for recall emails." is a promotional line, dropped.
- Check your voter registration (usa.gov, vote.gov): usa.gov has no such sentence and vote.gov answered 403, dropped.
- Review your card statement (FTC, CFPB): the pages tried answered 404 or did not say it, dropped.
- Practice fire escape plan: reworded from "twice each year" to a walk-through with the household; the quote is kept as is.
- Save a copy of a document: the page speaks of "critical documents" for disaster recovery; filed under M9 as the closest area.
