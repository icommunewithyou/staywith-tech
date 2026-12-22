/* ROR Labs — U.S. national calibration: yearly loss per adult for each of the nine areas, built the same way as the Korean
   calibration (api/calib-data.js) so the two baselines mean the same thing. Every figure below was checked on 2026-11-28;
   `checked` says how: 'page' = read on the publisher's own web page that day, 'search' = taken from a search summary only
   (re-check against the original before relying on it), 'assumption' = our own assumption, not a statistic.
   Only losses people bear count (re-checked 2026-12-20): damage to businesses and public property is left out, and so are
   costs nobody personally loses (emergency services, insurance administration, legal costs, congestion). U.S. figures only.
   Pure data and arithmetic: no network, no files. Used by build-us-calib.js, covered by us-calib.test.js. */
'use strict';

const BN = 1e9;

/* people and income the losses are scaled by */
const BASIS = {
  adults: { value: 267181678, year: 2024, source: 'U.S. Census Bureau, American Community Survey 2024 1-year estimates, table DP05 · total population 18 years and over (DP05_0021E), read from the Census data API', checked: 'api' },
  avgCreditScore: { value: 715, year: 2025, source: 'FICO, press release “Average U.S. FICO Score Drops to 715” (April 2025) · national average FICO Score', checked: 'page' },
  meanWage: { value: 67920, year: 2024, source: 'U.S. Bureau of Labor Statistics, Occupational Employment and Wage Statistics · annual mean wage, all occupations, May 2024', checked: 'page' },
  /* FEMA's expected building loss counts every building; homes' part of the value of all structures, private and public:
     (34,376,581 + 598,458) ÷ (34,376,581 + 21,194,240 + 17,617,732 + 598,458) million dollars, current-cost net stock 2024 */
  residentialShare: { value: (34376581 + 598458) / (34376581 + 21194240 + 17617732 + 598458), unit: 'share', year: 2024, source: 'U.S. Bureau of Economic Analysis, Fixed Assets Table 1.1 (read on FRED) · residential share of the net stock of structures', checked: 'page' },
};

/* raw national figures, in dollars a year unless noted */
const FIGURES = {
  healthOutOfPocket: { value: 556.6 * BN, year: 2024, source: 'Centers for Medicare & Medicaid Services, National Health Expenditure Accounts · out-of-pocket spending', checked: 'page' },
  workersCompBenefits: { value: 64.1 * BN, year: 2023, source: 'National Academy of Social Insurance, Workers’ Compensation: Benefits, Costs, and Coverage · medical and cash benefits paid', checked: 'page' },
  injuryCostWork: { value: 181.4 * BN, year: 2023, source: 'National Safety Council, Injury Facts · societal cost of work injuries', checked: 'page' },
  injuryCostHome: { value: 440.3 * BN, year: 2023, source: 'National Safety Council, Injury Facts · societal cost of home injuries', checked: 'page' },
  injuryCostPublic: { value: 193.7 * BN, year: 2023, source: 'National Safety Council, Injury Facts · societal cost of public injuries', checked: 'page' },
  /* NHTSA DOT HS 813 403, Table 1-1 (millions of 2019 dollars). People's own losses: medical, lost market and household
     work, damaged vehicles and property. Left out: EMS 1,348 · insurance administration 29,540 · workplace 3,795 · legal
     16,698 · congestion 35,954 (total 339,809). No U.S. figure for cars lost to floods was found, so none is added. */
  crashMedical: { value: 30900e6, year: 2019, source: 'National Highway Traffic Safety Administration, The Economic and Societal Impact of Motor Vehicle Crashes, 2019 (Revised), Table 1-1 · medical costs', checked: 'page' },
  crashProductivity: { value: (75459 + 30816) * 1e6, year: 2019, source: 'National Highway Traffic Safety Administration, The Economic and Societal Impact of Motor Vehicle Crashes, 2019 (Revised), Table 1-1 · market and household productivity', checked: 'page' },
  crashProperty: { value: 115297e6, year: 2019, source: 'National Highway Traffic Safety Administration, The Economic and Societal Impact of Motor Vehicle Crashes, 2019 (Revised), Table 1-1 · property damage', checked: 'page' },
  unemployed: { value: 6761000, year: 2024, unit: 'people', source: 'U.S. Bureau of Labor Statistics, Current Population Survey · unemployed, annual average', checked: 'page' },
  fireHome: { value: 11386e6, year: 2024, source: 'National Fire Protection Association, Fire Loss in the United States During 2024, Table 1 · home structure fires, property loss', checked: 'page' },
  /* highway vehicles; the report does not split private from commercial vehicles. Non-residential buildings ($3.6B) are left out */
  fireVehicle: { value: 2164e6, year: 2024, source: 'National Fire Protection Association, Fire Loss in the United States During 2024, Table 1 · highway vehicle fires, property loss', checked: 'page' },
  /* FBI 2019 national losses (burglary $3.0B, larceny-theft $5.9B, motor vehicle theft $6.4B) × the household part of each,
     from Table 23's offense counts × average value: burglary of residences (sum of the night/day/unknown rows: the printed
     subtotal averages do not match them) 1,497.5 of 2,441.3 million; larceny other than shoplifting, theft from buildings and
     from coin-operated machines 3,813.6 of 4,802.0 million; all motor vehicle theft */
  propertyCrime: { value: 3.0 * BN * (1497.5 / 2441.3) + 5.9 * BN * (3813.6 / 4802.0) + 6.4 * BN, year: 2019, source: 'Federal Bureau of Investigation, Crime in the United States 2019 · burglary, larceny-theft and motor vehicle theft losses (topic pages), household part from Table 23 (Offense Analysis)', checked: 'page' },
  fraudReported: { value: 12.5 * BN, year: 2024, source: 'Federal Trade Commission, Consumer Sentinel Network · reported fraud losses (“more than $12.5 billion”)', checked: 'page' },
  mentalTreatment: { value: 106.5 * BN, year: 2019, source: 'Agency for Healthcare Research and Quality, Medical Expenditure Panel Survey · spending on treatment of mental disorders, adults (Statistical Brief 539)', checked: 'page' },
  civilCases: { value: 13e6, year: 2022, unit: 'cases', source: 'The Pew Charitable Trusts, State Courts Play a Key Role in American Life (national estimate from National Center for State Courts data) · civil cases about money or property, “roughly 13 million” a year', checked: 'page' },
  /* what one case costs the losing side: 227,812 money judgments in 925,344 closed cases, mean judgment $9,267 (Table 6).
     The study does not tell individuals from businesses, so every case is counted */
  judgmentShare: { value: 227812 / 925344, unit: 'share', year: 2013, source: 'National Center for State Courts, The Landscape of Civil Litigation in State Courts (2015), Table 6 · cases ending in a money judgment', checked: 'page' },
  meanJudgment: { value: 9267, year: 2013, source: 'National Center for State Courts, The Landscape of Civil Litigation in State Courts (2015), Table 6 · mean judgment amount', checked: 'page' },
};

/* Age: how fraud losses and road injuries differ over adult life. The publishers print their own age bands (the FTC by decade,
   NHTSA mostly by decade from 15); ageTables() regroups them into the life stages below so that both steps speak of the same
   stages. Read on 2026-11-29. */
const AGE = {
  /* our own grouping of adult life, not a statistic: young adult · early career · midlife · pre-retirement · early retirement · later life */
  stages: [{ from: 18, to: 24 }, { from: 25, to: 34 }, { from: 35, to: 54 }, { from: 55, to: 64 }, { from: 65, to: 74 }, { from: 75, to: null }],
  population: { year: 2024, checked: 'api', source: 'U.S. Census Bureau, American Community Survey 2024 1-year estimates, table S0101 · total population by five-year age group (S0101_C01_002E to _019E), read from the Census data API',
    bands: [[0, 18365047], [5, 19806742], [10, 21346363], [15, 22449564], [20, 22232555], [25, 22323951], [30, 23874454], [35, 23255856], [40, 22701029], [45, 20348201], [50, 20474684],
      [55, 19958796], [60, 21728465], [65, 19356883], [70, 16228208], [75, 11962541], [80, 7354498], [85, 6343153]].map(([from, n]) => ({ from, to: from === 85 ? null : from + 4, n })) },
  /* only 45% of the 2,600,678 fraud reports of 2024 gave a usable age: the age pattern is taken from those */
  fraud: { year: 2024, checked: 'page', source: 'Federal Trade Commission, Consumer Sentinel Network Data Book 2024, page 13 · Reported Frauds and Losses by Age, total dollars lost',
    bands: [[0, 19, 55], [20, 29, 430], [30, 39, 810], [40, 49, 971], [50, 59, 1006], [60, 69, 1180], [70, 79, 887], [80, null, 319]].map(([from, to, millions]) => ({ from, to, usd: millions * 1e6 })) },
  road: { year: 2023, checked: 'page', source: 'National Highway Traffic Safety Administration, Traffic Safety Facts 2023 (DOT HS 813 738), Tables 55 and 57 · people killed and injured by age group and injury severity, and population',
    /* k killed · a incapacitating · b non-incapacitating · c other injury · pop residents */
    bands: [[0, 4, 311, 1381, 11628, 25334, 18511160], [5, 9, 262, 2500, 16729, 34843, 20152757], [10, 14, 446, 5944, 25420, 37699, 20834564], [15, 20, 3632, 19855, 107643, 161578, 26419372],
      [21, 24, 3311, 17213, 87371, 129933, 17467280], [25, 34, 7583, 39942, 179847, 282223, 45542516], [35, 44, 6416, 30397, 135160, 234100, 44390693], [45, 54, 5247, 24656, 101060, 177828, 40493781],
      [55, 64, 5641, 21169, 94478, 157166, 41854411], [65, 74, 4268, 13784, 59896, 98774, 34685284], [75, null, 3623, 8152, 42630, 55989, 24563077]].map(([from, to, k, a, b, c, pop]) => ({ from, to, k, a, b, c, pop })),
    all: { k: 40901, a: 185067, b: 861937, c: 1395577, pop: 334914895 },   /* the Total rows, which include people of unknown age */
    /* cost of one person killed or injured, without congestion and property damage (2019 dollars; only the proportions matter here) */
    unit: { k: 1584326, a: 130320, b: 27053, c: 14714 },
    unitSource: 'National Highway Traffic Safety Administration, The Economic and Societal Impact of Motor Vehicle Crashes, 2019 (Revised) (DOT HS 813 403), Appendix Table D-1 · unit costs by police-reported severity, subtotal before congestion and property damage',
    /* Table 1-1 of the same report, millions: the injury costs people bear (medical, market and household productivity)
       and everything people bear (those + property damage). Property damage does not follow the victim's age */
    injuryCost: 30900 + 75459 + 30816, totalCost: 30900 + 75459 + 30816 + 115297 },
};

const inStage = (stage, age) => age >= stage.from && (stage.to == null || age <= stage.to);

/**
 * Relative risk by life stage: fraud loss per person and road-casualty cost per person, each ÷ its national figure.
 * Fraud: a five-year population group counts in the stage it lies wholly inside, at the per-person loss of the FTC decade it
 * belongs to (assumed even within a decade); the reference is everyone aged 20 and over. Road: an NHTSA band counts in the
 * stage that holds its last year of age (so 15–20 goes to young adults); the reference is all ages.
 * @param {typeof AGE} [input]  overrides, for tests
 * @returns {{stages: Array<[number, number|null]>, fraud: {rr: number[]}, road: {s: number, rr: number[]}}}
 */
function ageTables(input) {
  const A = input || AGE, sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
  const groups = A.population.bands, decades = A.fraud.bands.filter((d) => d.from >= 20);
  const decadeOf = (g) => decades.find((d) => inStage(d, g.from));
  const perPerson = (d) => d.usd / sum(groups.filter((g) => decadeOf(g) === d), (g) => g.n);
  const adults = groups.filter(decadeOf), fraudAll = sum(decades, (d) => d.usd) / sum(adults, (g) => g.n);
  const cost = (x) => x.k * A.road.unit.k + x.a * A.road.unit.a + x.b * A.road.unit.b + x.c * A.road.unit.c;
  const roadAll = cost(A.road.all) / A.road.all.pop;
  const fraud = [], road = [];
  for (const stage of A.stages) {
    const mine = adults.filter((g) => g.from >= stage.from && (stage.to == null || (g.to != null && g.to <= stage.to)));
    const bands = A.road.bands.filter((b) => inStage(stage, b.to == null ? b.from : b.to));
    if (!mine.length || !bands.length) throw new Error('ageTables: no figures for the stage from age ' + stage.from);
    fraud.push(round(sum(mine, (g) => g.n * perPerson(decadeOf(g))) / sum(mine, (g) => g.n) / fraudAll, 3));
    road.push(round(sum(bands, cost) / sum(bands, (b) => b.pop) / roadAll, 3));
  }
  return { stages: A.stages.map((s) => [s.from, s.to]),
    fraud: { rr: fraud, year: A.fraud.year, sources: [A.fraud.source, A.population.source].filter(Boolean) },
    road: { s: round(A.road.injuryCost / A.road.totalCost, 3), rr: road, year: A.road.year, sources: [A.road.source, A.road.unitSource].filter(Boolean) } };
}

const round = (n, digits) => { const p = Math.pow(10, digits); return Math.round(n * p) / p; };

/* ---- investments: what a dollar in each asset class has lost in an average year. The method is the Korean table's: add up
   the declines of the years that ended lower, divide by all the years in the span. Stocks and crypto come from U.S. market
   figures; futures and options have no U.S. statistic here, so they keep the Korean table's stated assumption (a 10% margin,
   so 10 times the stock index's yearly decline, at most the whole stake). Stock returns include dividends, which the Korean
   index figures do not. */
const INVEST = {
  leverage: 10, derivChecked: 'assumption',
  depNote: 'bank deposits are counted as losing nothing (FDIC deposit insurance covers up to $250,000 per depositor, per bank)', depChecked: 'assumption',
  stock: { checked: 'page', source: 'NYU Stern School of Business, Aswath Damodaran, Historical Returns on Stocks, Bonds and Bills (data of January 2026) · S&P 500 annual return including dividends',
    returns: [[2005, 0.0483], [2006, 0.1561], [2007, 0.0548], [2008, -0.3655], [2009, 0.2594], [2010, 0.1482], [2011, 0.0210], [2012, 0.1589], [2013, 0.3215], [2014, 0.1352], [2015, 0.0138],
      [2016, 0.1177], [2017, 0.2161], [2018, -0.0423], [2019, 0.3121], [2020, 0.1802], [2021, 0.2847], [2022, -0.1804], [2023, 0.2606], [2024, 0.2488], [2025, 0.1778]] },
  coin: { checked: 'api', source: 'Coinbase, Coinbase Bitcoin (series CBBTCUSD), retrieved from FRED, Federal Reserve Bank of St. Louis · U.S. dollars per bitcoin, last value of each year',
    yearEnd: [[2017, 13863.13], [2018, 3691.86], [2019, 7158.01], [2020, 29026.97], [2021, 46244.63], [2022, 16531.00], [2023, 42300.78], [2024, 94383.59], [2025, 87696.00]] },
};

/**
 * Expected yearly loss rate by asset class (see INVEST).
 * @param {typeof INVEST} [input]  overrides, for tests
 * @returns {{dep: {rate: number}, stock: object, deriv: {rate: number, leverage: number}, coin: object, sources: string[]}}
 */
function investTable(input) {
  const I = input || INVEST;
  const fromPrices = (list) => list.slice(1).map((p, i) => [p[0], p[1] / list[i][1] - 1]);
  const summary = (returns) => {
    if (!returns.length || returns.some((r) => !Number.isFinite(r[1]))) throw new Error('investTable: yearly returns are missing');
    const down = returns.filter((r) => r[1] < 0);
    return { rate: round(down.reduce((s, r) => s - r[1], 0) / returns.length, 3), years: returns[0][0] + '–' + returns[returns.length - 1][0],
      downYears: down.length, n: returns.length, worst: round(Math.min(0, ...returns.map((r) => r[1])), 3) };
  };
  const stockReturns = I.stock.returns, leveraged = stockReturns.reduce((s, r) => s + (r[1] < 0 ? Math.min(1, -r[1] * I.leverage) : 0), 0);
  return { dep: { rate: 0 }, stock: summary(stockReturns), deriv: { rate: round(leveraged / stockReturns.length, 3), leverage: I.leverage },
    coin: summary(fromPrices(I.coin.yearEnd)), sources: [I.stock.source, I.coin.source].filter(Boolean) };
}

/* ---- the person: how the kind of work, age and living alone change four of the areas. Read on 2026-11-29.
   Work groups are the Standard Occupational Classification major groups (two-digit codes); which groups stand for which
   answer of the site's work question is our own matching, not a statistic. */
const PERSON = {
  employed: { value: 161346000, year: 2024, checked: 'page', source: 'U.S. Bureau of Labor Statistics, Current Population Survey, 2024 annual averages, Table 1 · employed, 16 years and over' },
  jobs: { year: 2024, checked: 'page', all: 4.0,
    source: 'U.S. Bureau of Labor Statistics, Current Population Survey, 2024 annual averages, Table 25 · unemployed persons (thousands) and unemployment rate by occupation',
    /* group: [unemployed, thousands · unemployment rate, %] */
    groups: { 13: [281, 2.7], 15: [187, 2.8], 17: [63, 1.8], 19: [41, 2.1], 23: [27, 1.4], 25: [270, 2.7], 27: [167, 4.6], 29: [142, 1.3], 31: [215, 3.8], 41: [635, 4.3], 43: [576, 3.5], 47: [502, 5.6], 49: [140, 2.8], 51: [378, 4.5], 53: [730, 5.8] },
    classSource: 'U.S. Bureau of Labor Statistics, Current Population Survey, 2024 annual averages, Table 26 · unemployment rate by class of worker',
    classes: { government: 2.1, selfEmployed: 3.2 } },   /* selfEmployed: unincorporated self-employed and unpaid family workers */
  /* cases with days away from work, restricted activity or job transfer (DART) per 10,000 full-time workers. The survey covers
     private-industry employees only, so the self-employed and government workers are counted at the all-occupations rate. */
  injury: { year: '2023–2024', checked: 'page', all: 140.8,
    source: 'U.S. Bureau of Labor Statistics, Survey of Occupational Injuries and Illnesses, Table R100 (2023–2024) · DART cases per 10,000 full-time workers by occupation, private industry',
    groups: { 13: 11.4, 15: 6.2, 17: 24.7, 19: 54.6, 23: 4.9, 25: 73, 27: 113.1, 29: 150.6, 31: 206.2, 41: 95.4, 43: 40.4, 47: 191.7, 49: 251.5, 51: 241.7, 53: 382.1 } },
  /* the same table's column for roadway incidents involving motorized land vehicles (DART per 10,000 full-time workers). Legal
     occupations (23) are not published (too few cases) and are left out of the answer they belong to. */
  road: { year: '2023–2024', checked: 'page', all: 3.6,
    source: 'U.S. Bureau of Labor Statistics, Survey of Occupational Injuries and Illnesses, Table R100 (2023–2024) · roadway incidents involving motorized land vehicles, DART cases per 10,000 full-time workers by occupation, private industry',
    groups: { 13: 0.5, 15: 0.5, 17: 1.6, 19: 7.6, 25: 0.6, 27: 0.6, 29: 2.6, 31: 4.3, 41: 2.1, 43: 1.1, 47: 5.3, 49: 8.3, 51: 0.6, 53: 16 },
    /* the share of road deaths that happen at work: all work transportation deaths (which include some off the road, so the
       share is a little high) ÷ all road deaths (AGE.road.all.k, NHTSA) */
    workDeaths: 1942, workDeathsYear: 2023, workDeathsChecked: 'page', workDeathsSource: 'U.S. Bureau of Labor Statistics, Census of Fatal Occupational Injuries 2023, news release of December 19, 2024 · fatal work injuries from transportation incidents' },
  /* workers who were ever told they have depression, and workers with 14 or more mentally unhealthy days in the past 30
     (frequent mental distress), %, unadjusted; currently employed adults in 37 states, 2015–2019 */
  /* Mental health by employment status, for the answers the workers' table above has no figure for (self-employed, student,
     homemaker, looking for work, retired): [ever told they had a depressive disorder %, frequent poor mental health (14+ days
     of the past 30) %, weighted share of adults %]. Compared with employed-for-wages and self-employed people together. */
  mindStatus: { year: 2024, checked: 'page',
    source: 'Centers for Disease Control and Prevention, Behavioral Risk Factor Surveillance System 2024, Web Enabled Analysis Tool · cross tabulations of employment status (EMPLOY1) by depressive disorder (ADDEPEV3) and by frequent poor mental health (MENTHLTH, 14+ days), all locations, weighted row percentages (read on 2026-11-29)',
    rows: { wages: [19.9, 14.6, 47.2], self: [14.9, 12.3, 9.7], out1: [32.8, 29.3, 2.6], out0: [29.3, 26.5, 3.3], homemaker: [22.3, 14.2, 5.1], student: [25.0, 20.0, 4.9], retired: [15.8, 8.7, 1] },
    workers: ['wages', 'self'], occupations: { 8: ['self'], 11: ['student'], 12: ['homemaker'], 13: ['out1', 'out0'], 14: ['retired'] } },   /* retired stands alone, so its share is not used */
  /* Fraud by sex: people aged 18 and over who experienced personal financial fraud in 2017 (the report rounds to 0.1 million),
     over the adults of each sex that year. Prevalence, not dollars: an assumption that losses follow it. */
  fraudSex: { year: 2017, checked: 'page', victims: { m: 1.4e6, f: 1.7e6 },
    source: 'Bureau of Justice Statistics, Financial Fraud in the United States, 2017 (NCJ 255817), highlights · about 1.7 million females experienced financial fraud, compared to 1.4 million males',
    adults: { m: 122729360, f: 129341135 }, adultsChecked: 'api',
    adultsSource: 'U.S. Census Bureau, American Community Survey 2017 1-year estimates, table B05003 · males and females 18 years and over (B05003_008E, B05003_019E), read from the Census data API' },
  mind: { year: '2015–2019', checked: 'page', all: [14.2, 9.6],
    source: 'National Institute for Occupational Safety and Health (CDC), Sussell and others, US Workers’ Self-Reported Mental Health Outcomes by Industry and Occupation, JAMA Network Open 2025, Table 4 · Behavioral Risk Factor Surveillance System 2015–2019, lifetime diagnosed depression and frequent mental distress by occupation group',
    groups: { 13: [14.6, 7.4], 15: [12.0, 7.1], 17: [9.0, 6.0], 19: [15.1, 5.5], 23: [16.1, 9.0], 25: [16.1, 7.9], 27: [18.6, 11.4], 29: [17.8, 8.2], 31: [20.9, 14.8], 41: [15.8, 11.7], 43: [18.5, 11.1], 47: [8.7, 8.7], 49: [10.3, 10.2], 51: [12.9, 9.4], 53: [11.5, 9.4] } },
  /* the site's work answers, in order. groups: SOC major groups · cls: a class of worker · null: not working (no figure) */
  occupations: [{ groups: [43] }, { groups: [29, 23, 13] }, { groups: [15, 17] }, { groups: [41] }, { groups: [25, 19] }, { groups: [29, 31] }, { groups: [47, 49, 51] }, { groups: [53] },
    { cls: 'selfEmployed' }, { cls: 'government' }, { groups: [27] }, null, null, null, null],
  /* out-of-pocket and all personal health care spending (millions) and all spending per person, by age group: people = all ÷ per person */
  medical: { year: 2020, checked: 'page', source: 'Centers for Medicare & Medicaid Services, National Health Expenditure Accounts, Health Expenditures by Age and Sex (2020) · personal health care, out-of-pocket and total spending and spending per person by age group',
    bands: [[19, 44, 77986, 759960, 6669], [45, 64, 119272, 1039838, 12577], [65, 84, 123608, 1003533, 20503], [85, null, 40969, 239402, 35995]].map(([from, to, oop, all, perPerson]) => ({ from, to, oop, all, perPerson })),
    /* the same three figures for males and for females, same age groups */
    m: [[30406, 298258, 5174], [53863, 516471, 12794], [54097, 476379, 21284], [13400, 83889, 34780]],
    f: [[47580, 461702, 8200], [65409, 523367, 12370], [69511, 527153, 19844], [27569, 155513, 36686]] },
  /* mean out-of-pocket spending per person, dollars, by how people rate their own health: excellent · very good · good · fair · poor.
     The site's health question uses the same five answers. */
  health: { year: 2022, checked: 'page', all: 921, levels: [600, 914, 1067, 1304, 1979],
    source: 'Agency for Healthcare Research and Quality, Medical Expenditure Panel Survey, Household Component summary tables 2022 (data file DY2022.csv, AHRQ GitHub repository) · mean expenditure per person, out of pocket, by perceived health status' },
  /* unemployed (thousands) and unemployment rate (%) of men and of women: married with spouse present, and everyone else
     (widowed, divorced or separated; never married) */
  /* Accidents by age and sex. Economic cost (medical care and lost work; the value put on a lost life or on lost quality of life
     is left out, as it is in the area's national loss) of unintentional injuries other than transportation, in millions of
     dollars, by five-year age group from 0–4 to 85+: nonfatal hospitalizations + emergency-department visits (medical and
     work-loss costs) + deaths (medical costs), each read for all causes and for transportation and subtracted. */
  accidents: { year: 2024, checked: 'page',
    source: 'Centers for Disease Control and Prevention, WISQARS Cost of Injury, 2024 · unintentional injuries, all causes less transportation, by age group and sex: medical and work-loss costs of nonfatal hospitalizations and emergency-department visits, medical costs of deaths (six queries read in the tool on 2026-11-29; its data use agreement was accepted by the site owner)',
    m: [10639.7, 6898.7, 7319.4, 9047.9, 8902.3, 10071, 12374.9, 13124.3, 12811, 11092.6, 11984.8, 13748.2, 16650.9, 15321.5, 13905.6, 14232.4, 12845.7, 17047.5],
    f: [8105.2, 5065.8, 4874.7, 5784.8, 6343.2, 6145.7, 7473.6, 7356.4, 7448.4, 6929.4, 8070.4, 9503.2, 12775.1, 14716.9, 16768.3, 18708.5, 18515.3, 31431.1],
    popSource: 'U.S. Census Bureau, American Community Survey 2024 1-year estimates, table S0101 · male and female population by five-year age group (S0101_C03_002E to _019E, S0101_C05_002E to _019E), read from the Census data API', popChecked: 'api',
    popM: [9370856, 10123467, 10976815, 11503628, 11386304, 11310221, 12049960, 11736345, 11427109, 10142209, 10186138, 9826949, 10571031, 9189235, 7555183, 5403472, 3166864, 2368557],
    popF: [8994191, 9683275, 10369548, 10945936, 10846251, 11013730, 11824494, 11519511, 11273920, 10205992, 10288546, 10131847, 11157434, 10167648, 8673025, 6559069, 4187634, 3974596] },
  spouse: { year: 2024, checked: 'page', all: 4.0, married: [[969, 2.1], [887, 2.3]], others: [[420, 4.0], [2272, 7.2], [546, 3.9], [1666, 6.1]],
    /* the site's household answers that include a spouse or partner (an unmarried partner is counted as a spouse here) */
    withSpouse: [false, true, true, true, false, true, true, true],
    source: 'U.S. Bureau of Labor Statistics, Current Population Survey, 2024 annual averages, Table 24 · unemployed persons and unemployment rate by marital status and sex' },
  /* share of adults who reported feelings of depression, %, and the share of adults living alone, % */
  alone: { year: 2021, checked: 'page', alone: 6.4, others: 4.1, share: 16.0,
    source: 'National Center for Health Statistics, National Health Statistics Reports No. 199 (2024), Living Alone and Feelings of Depression Among Adults Age 18 and Older · 2021 National Health Interview Survey (figures read in the report’s abstract)' },
};

/**
 * Relative risk by answer (see PERSON). Unemployment: the rate of the answer's occupation groups, weighted by their labor
 * force (unemployed ÷ rate), ÷ the national rate. Injury: the DART rate, weighted the same way, ÷ the all-occupations rate
 * ÷ the share of adults who work, so that it compares a worker with the average adult; people not working have no work
 * injuries (0). Medical: out-of-pocket spending per person in the age group ÷ that of everyone aged 19 and over. Alone:
 * feelings of depression among adults living alone, and with others, ÷ all adults.
 * @param {number} adults  people aged 18 and over (BASIS.adults)
 * @param {typeof PERSON} [input]  overrides, for tests
 */
function personTables(adults, input, roadDeaths) {
  const P = input || PERSON, e = P.employed.value / adults;
  if (!(e > 0 && e < 1)) throw new Error('personTables: the employed share of adults must be between 0 and 1');
  const force = (g) => { const j = P.jobs.groups[g]; if (!j || !(j[0] > 0) || !(j[1] > 0) || !(P.injury.groups[g] >= 0)) throw new Error('personTables: no figures for occupation group ' + g); return j[0] / j[1]; };
  const weighted = (groups, rateOf) => groups.reduce((s, g) => s + force(g) * rateOf(g), 0) / groups.reduce((s, g) => s + force(g), 0);
  const jobs = P.occupations.map((o) => {
    if (!o) return null;
    const rate = o.cls ? P.jobs.classes[o.cls] : weighted(o.groups, (g) => P.jobs.groups[g][1]);
    if (!(rate > 0)) throw new Error('personTables: no unemployment rate for ' + JSON.stringify(o));
    return round(rate / P.jobs.all, 3);
  });
  const injury = P.occupations.map((o) => (!o ? 0 : round((o.cls ? P.injury.all : weighted(o.groups, (g) => P.injury.groups[g])) / P.injury.all / e, 3)));
  /* a group without a published figure for the measure is left out of its answer; an answer with none has no figure (null) */
  const partial = (o, table, valueOf) => { if (!o || !o.groups) return null; const g = o.groups.filter((x) => table[x] != null); return g.length ? weighted(g, (x) => valueOf(table[x])) : null; };
  const road = P.occupations.map((o) => { if (!o) return 0; const r = o.cls ? P.road.all : partial(o, P.road.groups, (v) => v); return r == null ? null : round(r / P.road.all / e, 3); });
  const deaths = roadDeaths == null ? AGE.road.all.k : roadDeaths, roadShare = P.road.workDeaths / deaths;
  if (!(roadShare > 0 && roadShare < 1)) throw new Error('personTables: the work share of road deaths must be between 0 and 1');
  const mindWorkers = P.occupations.map((o) => { const d = partial(o, P.mind.groups, (v) => v[0]), f = partial(o, P.mind.groups, (v) => v[1]); return d == null || f == null ? null : round((d / P.mind.all[0] + f / P.mind.all[1]) / 2, 3); });
  /* the answers without a workers' figure: the employment-status survey, each measure ÷ the same measure among all workers */
  const MS = P.mindStatus, pooled = (keys, i) => { const rows = keys.map((k) => { const r = MS.rows[k]; if (!r || !(r[0] > 0) || !(r[1] > 0) || !(r[2] > 0)) throw new Error('personTables: no mental-health figures for ' + k); return r; }); return rows.reduce((s, r) => s + r[i] * r[2], 0) / rows.reduce((s, r) => s + r[2], 0); };
  const mind = mindWorkers.map((v, i) => { if (v != null || !MS || !MS.occupations || !MS.occupations[i]) return v; const keys = MS.occupations[i]; return round((pooled(keys, 0) / pooled(MS.workers, 0) + pooled(keys, 1) / pooled(MS.workers, 1)) / 2, 3); });
  const FS = P.fraudSex;
  if (!(FS && FS.victims && FS.adults && FS.victims.m > 0 && FS.victims.f > 0 && FS.adults.m > 0 && FS.adults.f > 0)) throw new Error('personTables: fraud by sex needs victims and adults of each sex');
  const fraudAll = (FS.victims.m + FS.victims.f) / (FS.adults.m + FS.adults.f);
  const rateOf = (list) => list.reduce((s, x) => s + x[0], 0) / list.reduce((s, x) => s + x[0] / x[1], 0);
  const M = P.medical.bands, people = (b) => b.all / b.perPerson, allOop = M.reduce((s, b) => s + b.oop, 0) / M.reduce((s, b) => s + people(b), 0);
  const bySex = (rows) => { if (rows.length !== M.length) throw new Error('personTables: medical figures by sex must cover the same age groups'); return rows.map(([oop, all, perPerson]) => round(oop / (all / perPerson) / allOop, 3)); };
  /* accidents: cost per person of each life stage (the five-year groups lying wholly inside it, as for fraud) ÷ everyone aged 20 and over */
  const C = P.accidents, GROUPS = 18;
  if (!C || [C.m, C.f, C.popM, C.popF].some((a) => !Array.isArray(a) || a.length !== GROUPS || a.some((v) => !(v > 0)))) throw new Error('personTables: accident costs and population need ' + GROUPS + ' five-year groups for each sex');
  const inside = (st) => Array.from({ length: GROUPS }, (_, i) => i).filter((i) => i * 5 >= st.from && (st.to == null || i * 5 + 4 <= st.to));
  const perHead = (idx, sexes) => sexes.reduce((s, x) => s + idx.reduce((t, i) => t + C[x][i], 0), 0) / sexes.reduce((s, x) => s + idx.reduce((t, i) => t + C[x === 'm' ? 'popM' : 'popF'][i], 0), 0);
  const grown = Array.from({ length: GROUPS }, (_, i) => i).filter((i) => i * 5 >= 20), accAll = perHead(grown, ['m', 'f']);
  const accOf = (sexes) => AGE.stages.map((st) => { const idx = inside(st); if (!idx.length) throw new Error('personTables: no accident figures for the stage from age ' + st.from); return round(perHead(idx, sexes) / accAll, 3); });
  const accBoth = accOf(['m', 'f']);
  const A = P.alone, everyone = (A.share * A.alone + (100 - A.share) * A.others) / 100;
  return { occ: { jobs: { rr: jobs, year: P.jobs.year }, injury: { rr: injury, e: round(e, 3), year: P.injury.year }, road: { rr: road, s: round(roadShare, 3), year: P.road.year }, mind: { rr: mind, year: P.mind.year } },
    medAge: { bands: M.map((b) => [b.from, b.to, round(b.oop / people(b) / allOop, 3)]), m: bySex(P.medical.m), f: bySex(P.medical.f), year: P.medical.year },
    health: { rr: P.health.levels.map((v) => round(v / P.health.all, 3)), year: P.health.year },
    spouse: { rr: [round(rateOf(P.spouse.married) / P.spouse.all, 3), round(rateOf(P.spouse.others) / P.spouse.all, 3)], withSpouse: P.spouse.withSpouse, year: P.spouse.year },
    accAge: { bands: AGE.stages.map((st, i) => [st.from, st.to, accBoth[i]]), m: accOf(['m']), f: accOf(['f']), year: C.year },
    fraudSex: { m: round(FS.victims.m / FS.adults.m / fraudAll, 3), f: round(FS.victims.f / FS.adults.f / fraudAll, 3), year: FS.year },
    alone: { rr: [round(A.alone / everyone, 3), round(A.others / everyone, 3)], year: A.year },
    sources: [P.jobs.source, P.jobs.classSource, P.injury.source, P.employed.source, P.medical.source, P.alone.source, P.road.source, P.road.workDeathsSource, P.mind.source, P.health.source, P.spouse.source, C.source, C.popSource, MS && MS.source, FS.source, FS.adultsSource].filter(Boolean) };
}

/* ---- Stage 2: what a person's own records change. Each figure was read in the publisher's own document.
   The engine turns each into "the group's value ÷ everyone's" (api/engine.js, U.S. branch of stage2). */
const STAGE2 = {
  /* mean yearly out-of-pocket spending of adults with health care expenses, by treated chronic conditions (0–1 · 2 or more);
     everyone of the age group with expenses (all) is from Statistical Brief 495, Figure 1, the same survey and year */
  chronic: { year: 2014, checked: 'page', source: 'Agency for Healthcare Research and Quality, Medical Expenditure Panel Survey, Statistical Brief 498 (2017), Figure 1 · mean out-of-pocket spending of adults with health care expenses by number of treated chronic conditions and age, 2014; Statistical Brief 495, Figure 1 · all people with expenses by age',
    bands: [{ from: 18, to: 64, all: 685, few: { mean: 568 }, many: { mean: 1152 } }, { from: 65, to: 200, all: 1253, few: { mean: 839 }, many: { mean: 1437 } }] },
  /* mean yearly out-of-pocket spending of people with health care expenses, by insurance coverage */
  coverage: { year: 2014, checked: 'page', source: 'Agency for Healthcare Research and Quality, Medical Expenditure Panel Survey, Statistical Brief 495 (2016), Figures 1 and 5 · average out-of-pocket payments of people with health care expenses by age and insurance coverage, 2014',
    /* under 65 (children included): share = people of the coverage group (millions, 2014 file) × the part of them with any expense */
    under65: { private: { mean: 656, share: 182.183883 * 0.877 }, public: { mean: 236, share: 57.232656 * 0.856 }, none: { mean: 752, share: 31.062732 * 0.518 } },
    under65Source: 'Agency for Healthcare Research and Quality, MEPS HC-171 (2014 Full Year Consolidated File) codebook, variable INSURC14 · weighted persons by full-year coverage; Statistical Brief 495, footnote 4 · percent with any expense',
    over65: { all: 1253, medicare: { mean: 1231 }, medicarePrivate: { mean: 1438 }, medicarePublic: { mean: 427 } } },
  /* unemployment rate, %, by class of worker */
  workClass: { year: 2024, checked: 'page', all: 4.0, private: 3.9, government: 2.1, self: 3.2,
    source: 'U.S. Bureau of Labor Statistics, Current Population Survey, 2024 annual averages, Table 26 · unemployment rate by class of worker (private wage and salary, government, self-employed)' },
  /* unemployment insurance: people drawing regular benefits ÷ all unemployed; the average weekly benefit ÷ the average weekly
     wage of covered jobs (496.22 ÷ 1,514.00); jobs covered (thousands) and people employed (thousands, 2024) */
  ui: { year: 2026, checked: 'page', recipiency: 0.25, replacement: 496.22 / 1514, coveredJobs: 153870, employed: 161346,
    source: 'U.S. Department of Labor, State Unemployment Insurance Data Summary, 3rd quarter 2026, United States, past 12 months · recipiency rate of regular programs, average weekly benefit amount, average weekly wage, covered employment; U.S. Bureau of Labor Statistics, Current Population Survey, 2024 annual averages · employed' },
  /* workers who lost a job in three years, %: those with more than ten years at the job, and everyone (2007–09). The other
     lengths of service are printed only as a chart, so they have no figure. */
  tenure: { year: '2007–2009', checked: 'page', all: 16.0, bands: [[10, 99, 6.3]],
    source: 'Henry S. Farber, Job Loss in the Great Recession and Its Aftermath: U.S. Evidence from the Displaced Workers Survey (NBER Working Paper 21216, 2015) · three-year rate of job loss, all workers and workers with more than 10 years of tenure' },
  /* credit-card balances 30 or more days past due, %, by credit score (Equifax Risk Score): under 620, 620–719, 720 and over.
     How much of the money area this stands for is not a statistic: share is our assumption. */
  credit: { year: 2023, checked: 'page', all: 3.5, bands: [[300, 619, 15.4], [620, 719, 5.3], [720, 850, 1]],
    share: { value: 0.25, checked: 'assumption', source: 'Our assumption: late payments are a different loss from the unemployment loss the money area is built on' },
    source: 'Board of Governors of the Federal Reserve System, FEDS Notes, The Effects of Credit Score Migration on Subprime Auto Loan and Credit Card Delinquencies (January 12, 2024), Table 2 · credit card delinquency rates by credit score, 2023:Q3' },
  /* drivers and mean crashes per driver in the following three years (1996–98), by crashes in the three years before (1993–95): 0, 1, 2, 3 or more */
  priorCrash: { year: '1993–1998', checked: 'page', source: 'California Department of Motor Vehicles, An Inventory of California Driver Accident Risk Factors (RSS-03-204, 2003), Table 14 · crashes in 1996–98 by crashes in 1993–95, a 1% sample of California drivers',
    groups: [{ drivers: 159937, rate: 0.140 }, { drivers: 21990, rate: 0.211 }, { drivers: 2576, rate: 0.296 }, { drivers: 333, rate: 0.456 }] },
  /* insurers' share of the economic cost of crashes, and the share of drivers without insurance */
  carIns: { year: 2019, checked: 'page', insurerShare: 0.537, uninsured: 0.154, uninsuredYear: 2023,
    source: 'National Highway Traffic Safety Administration, The Economic and Societal Impact of Motor Vehicle Crashes, 2019 (Revised) (DOT HS 813 403), Table 15-5 · share of economic costs paid by insurers; Insurance Research Council, news release of February 17, 2025 · uninsured drivers, 2023' },
  /* SNS (spec §6): the one table here that is no published figure. Only limits are shipped; it has no source, so none is
     shown. Item points = clamp(−c × bad-direction change, itemMin, itemMax), all items together totalMin…totalMax (an area
     starts at 500). The absolute level of daily use rests on papers and a press survey together (operator decision
     2026-12-22, the same reference as rorlabs.ai), so snsTable refuses it without both; the night share stays null. */
  sns: { checked: 'assumption',
    note: 'not a public statistic but the change in the person’s own record (operator decision 2026-12-21): more use, night use, harsh words and burden signals, or less care and width, move the mind and relationships area a little',
    c: 10, itemMin: -12, itemMax: 5, totalMin: -40, totalMax: 15,
    level: { useMin: 180, nightShare: null, year: 2025,
      org: 'Papers (JAMA Psychiatry 2019, JMIR 2025) for the 3-hour line, checked against S&P Global Market Intelligence Kagan, September 2025',
      note: 'Only the part of daily use above 3 hours (180 minutes) counts. 3 hours is where the lowest band with a link to mental health problems after adjustment starts (Riehm 2019, U.S. 12–15-year-olds); in a study that read weekly screen-time screenshots (Zou 2025) up to 24 hours a week was the reference group and 36+ hours a week stood out. The item floor of −12 points is reached at 396 minutes a day, near Zou’s top band (over 48 hours a week, odds ratio 1.77). U.S. internet adults report about 2.4 hours (144 minutes) a day on social media (S&P Global Kagan, September 2025), so an average day costs nothing. Limits: both studies are of teenagers or students and show a link, not a cause; Riehm is self-reported time. No reliable source gives the share of use between 11 pm and 5 am, so nightShare stays null (that term is off). Numbers are never invented.',
      average: { minDay: 144, from: 'S&P Global Market Intelligence Kagan, 3Q 2025 US Consumer Insights survey (September 2025, 2,500 internet adults): 2.4 hours a day on social media' },
      sources: [
        { kind: 'paper', org: 'Riehm et al., JAMA Psychiatry', year: 2019, url: 'https://doi.org/10.1001/jamapsychiatry.2019.2325',
          what: '6,595 U.S. 12–15-year-olds followed up. After adjustment, more than 3 up to 6 hours a day: 1.60 times the odds of internalizing problems of non-users (95% CI 1.11–2.31); more than 6 hours: 1.78. Up to 3 hours: no clear link after adjustment' },
        { kind: 'paper', org: 'Zou et al., Journal of Medical Internet Research', year: 2025, url: 'https://doi.org/10.2196/75337',
          what: '7,401 college students, weekly phone screen-time screenshots (messaging and video apps included). Against 24 hours a week or less: 24–36 hours 1.07 (0.77–1.49), 36–48 hours 1.38 (1.02–1.88), over 48 hours 1.77 (1.30–2.40)' },
        { kind: 'paper', org: 'Liu et al., International Journal of Environmental Research and Public Health', year: 2022, url: 'https://doi.org/10.3390/ijerph19095164',
          what: 'Meta-analysis of 26 studies of young people (5 with dose-response): each extra hour a day, odds ratio for depression 1.13 (1.09–1.17)' },
        { kind: 'press', org: 'S&P Global Market Intelligence (Kagan)', year: 2025, url: 'https://www.spglobal.com/market-intelligence/en/news-insights/research/2025/12/social-media-in-the-us-is-still-driven-by-a-generational-divide',
          what: 'Third-quarter 2025 US Consumer Insights survey, September 2025, 2,500 internet adults: American adults spend 2.4 hours a day on social media (2.7 in 2023)' },
      ] } },
};

const pos = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0;
/* everyone's average: the printed one when there is one, otherwise the group means weighted by the group shares */
function overall(groups, printed) {
  if (pos(printed)) return printed;
  if (!groups.length || groups.some((g) => !g || !pos(g.mean) || !pos(g.share))) return null;
  return groups.reduce((t, g) => t + g.mean * g.share, 0) / groups.reduce((t, g) => t + g.share, 0);
}
/* the SNS limits as the engine reads them (api/engine.js snsSteps): c positive, both pairs of limits hold 0, a national
   level null or positive. Anything else leaves the table out, so no SNS step fires. */
/* a level needs a paper and a press figure, each with org, year, an https link and what it says */
function levelSourced(L) {
  const list = Array.isArray(L.sources) ? L.sources : [];
  if (list.some((s) => !s || !/^https:\/\//.test(s.url || '') || !s.org || !s.year || !s.what)) return false;
  return ['paper', 'press'].every((kind) => list.some((s) => s.kind === kind));
}
function snsTable(T) {
  const num = (v) => typeof v === 'number' && Number.isFinite(v), L = T.level;
  if (!pos(T.c) || ![T.itemMin, T.itemMax, T.totalMin, T.totalMax].every(num)) return null;
  if (T.itemMin > 0 || T.itemMax < 0 || T.totalMin > 0 || T.totalMax < 0) return null;
  if (!L || typeof L !== 'object' || ![L.useMin, L.nightShare].every((v) => v === null || pos(v))) return null;
  if (L.nightShare !== null) return null;                     /* no source gives the share of use between 11 pm and 5 am yet */
  if (L.useMin !== null && !levelSourced(L)) return null;
  return { c: T.c, itemMin: T.itemMin, itemMax: T.itemMax, totalMin: T.totalMin, totalMax: T.totalMax, level: { useMin: L.useMin, nightShare: L.nightShare } };
}
/**
 * Ratios for the Stage 2 steps. A table with a figure missing is left out, so its step never fires; the others stay.
 * @param {typeof STAGE2} [input]  overrides, for tests
 * @returns {object} the complete tables, and sources by table name
 */
function stage2Tables(input) {
  const S = input || STAGE2, out = {}, r4 = (v) => round(v, 4);
  const ratios = (keys, G, printed) => { if (!G) return null; const gs = keys.map((k) => G[k]); if (gs.some((g) => !g || !pos(g.mean))) return null;
    const all = overall(gs, printed); return all ? Object.fromEntries(keys.map((k) => [k, r4(G[k].mean / all)])) : null; };
  const make = {
    chronic: (T) => { const bands = (T.bands || []).map((b) => { const r = ratios(['few', 'many'], b, b.all); return r && [b.from, b.to, r.few, r.many]; }).filter(Boolean); return bands.length ? { bands } : null; },
    coverage: (T) => { const u = ratios(['private', 'public', 'none'], T.under65, T.under65 && T.under65.all), o = ratios(['medicare', 'medicarePrivate', 'medicarePublic'], T.over65, T.over65 && T.over65.all);
      return u || o ? { ...(u ? { under65: u } : {}), ...(o ? { over65: o } : {}) } : null; },
    workClass: (T) => ([T.all, T.private, T.government, T.self].every(pos) ? { rr: { private: r4(T.private / T.all), government: r4(T.government / T.all), self: r4(T.self / T.all) } } : null),
    ui: (T) => ([T.recipiency, T.replacement, T.coveredJobs, T.employed].every(pos) && T.recipiency < 1 && T.replacement < 1 && T.coveredJobs <= T.employed && T.recipiency <= T.coveredJobs / T.employed
      ? { recipiency: T.recipiency, replacement: r4(T.replacement), covered: r4(T.coveredJobs / T.employed) } : null),
    priorCrash: (T) => { const g = T.groups; if (!Array.isArray(g) || g.length !== 4 || g.some((x) => !x || !pos(x.drivers) || !pos(x.rate))) return null;
      const all = g.reduce((t, x) => t + x.drivers * x.rate, 0) / g.reduce((t, x) => t + x.drivers, 0); return { rr: g.map((x) => r4(x.rate / all)) }; },
    carIns: (T) => (pos(T.insurerShare) && pos(T.uninsured) && T.uninsured < 1 && T.insurerShare < 1 - T.uninsured ? { insurerShare: T.insurerShare, insuredRate: r4(1 - T.uninsured) } : null),
    tenure: (T) => (pos(T.all) && Array.isArray(T.bands) && T.bands.length && T.bands.every((b) => Array.isArray(b) && b[0] >= 0 && b[1] > b[0] && pos(b[2])) ? { bands: T.bands.map((b) => [b[0], b[1], r4(b[2] / T.all)]) } : null),
    credit: (T) => (pos(T.all) && T.share && pos(T.share.value) && T.share.value <= 1 && Array.isArray(T.bands) && T.bands.length && T.bands.every((b) => Array.isArray(b) && pos(b[2]))
      ? { s: T.share.value, bands: T.bands.map((b) => [b[0], b[1], r4(b[2] / T.all)]) } : null),
    sns: snsTable,
  };
  const sources = {};
  for (const k of Object.keys(make)) {
    const T = S[k]; if (!T || typeof T !== 'object') continue; const t = make[k](T); if (!t) continue;
    if (k === 'sns') { out[k] = t; continue; }   /* no year and no source: it is not a statistic */
    out[k] = { year: T.year, ...t }; sources[k] = T.source;
  }
  return { ...out, sources };
}

/**
 * @param {number} hazardLoss  FEMA expected annual building loss for the nation, dollars (from api/us/disaster-data.js)
 * @param {{BASIS?: object, FIGURES?: object}} [input]  overrides, for tests
 * @param {number} [airPaf]  share of health spending owed to fine particles (api/us/pm-data.js meta.paf, us-pm.js): that much
 *                           of M1 moves to M7. 0 or missing: no move, the 20261220 baseline.
 */
function calibration(hazardLoss, input, airPaf) {
  const B = (input && input.BASIS) || BASIS, F = (input && input.FIGURES) || FIGURES, v = (k) => F[k].value;
  if (!(hazardLoss > 0)) throw new Error('calibration: hazardLoss must be a positive dollar amount');
  const adults = B.adults.value, Yref = B.meanWage.value;
  const workShare = v('injuryCostWork') / (v('injuryCostWork') + v('injuryCostHome') + v('injuryCostPublic'));
  const homeHazard = hazardLoss * B.residentialShare.value;
  const pafA = airPaf > 0 && airPaf < 0.5 ? airPaf : 0, air = v('healthOutOfPocket') * pafA;
  /* quality and rel (relative error of the national figure) follow the Korean table's scale */
  const areas = {
    M1: { usd: v('healthOutOfPocket') - air, quality: 'official', rel: 0.2, uses: ['healthOutOfPocket'], ...(air ? { note: 'out-of-pocket spending less the fine-particle share, which is counted in M7' } : {}) },
    M2: { usd: v('workersCompBenefits') / workShare, quality: 'proxy', rel: 0.35, uses: ['workersCompBenefits', 'injuryCostWork', 'injuryCostHome', 'injuryCostPublic'], note: 'workers’ compensation benefits ÷ the work share of injury costs' },
    M3: { usd: v('crashMedical') + v('crashProductivity') + v('crashProperty'), quality: 'official', rel: 0.2, uses: ['crashMedical', 'crashProductivity', 'crashProperty'], note: 'what crash victims lose: medical, work, damaged vehicles and property' },
    M4: { usd: v('unemployed') * Yref, quality: 'proxy', rel: 0.35, uses: ['unemployed'], note: 'unemployed people × the mean yearly wage' },
    M5: { usd: v('fireHome'), quality: 'narrow', rel: 0.5, uses: ['fireHome'], note: 'home fires only: the U.S. has no counterpart to the Korean deposit-loss figure' },
    M6: { usd: v('propertyCrime') + v('fraudReported'), quality: 'narrow', rel: 0.5, uses: ['propertyCrime', 'fraudReported'], note: 'reported losses of households and consumers only' },
    M7: { usd: homeHazard + v('fireVehicle') + air, quality: 'official', rel: 0.25, uses: air ? ['fireVehicle', 'healthOutOfPocket'] : ['fireVehicle'],
      agencies: ['FEMA National Risk Index', 'U.S. Bureau of Economic Analysis', ...(air ? ['U.S. EPA AirData', 'World Health Organization'] : [])],
      note: 'FEMA expected annual building loss × the residential share of building value + vehicle fires' + (air ? ' + the fine-particle share of out-of-pocket health spending (EPA PM2.5 by county, WHO 2021: ×1.08 per 10 µg/m³ above 5)' : '') },
    M8: { usd: v('mentalTreatment'), quality: 'narrow', rel: 0.5, uses: ['mentalTreatment'] },
    M9: { usd: v('civilCases') * v('judgmentShare') * v('meanJudgment'), quality: 'proxy', rel: 0.5, uses: ['civilCases', 'judgmentShare', 'meanJudgment'], note: 'civil cases × the share ending in a money judgment × the mean judgment' },
  };
  const L = Object.fromEntries(Object.keys(areas).map((k) => {
    const a = areas[k], perAdult = a.usd / adults;
    /* every source is written 'Publisher, dataset · detail': the publisher is what the site shows */
    const agencies = [...new Set([...(a.agencies || []), ...a.uses.filter((u) => F[u].checked !== 'assumption').map((u) => F[u].source.split(',')[0])])];
    return [k, { usd: Math.round(a.usd), perAdult: Math.round(perAdult), f: perAdult / Yref, quality: a.quality, rel: a.rel, agency: agencies.join(' · '), ...(a.note ? { note: a.note } : {}),
      source: a.uses.map((u) => F[u].source + (F[u].year ? ' · ' + F[u].year : '')).join(' + '), checked: a.uses.map((u) => F[u].checked) }];
  }));
  const total = Object.keys(L).reduce((s, k) => s + L[k].f, 0);
  const W = Object.fromEntries(Object.keys(L).map((k) => [k, round(L[k].f / total, 3)]));
  /* rounding can leave the weights at 0.999 or 1.001: the largest one takes the difference, so they add up to 1 */
  const big = Object.keys(W).reduce((a, k) => (W[k] > W[a] ? k : a)), gap = round(1 - Object.values(W).reduce((a, b) => a + b, 0), 3);
  if (gap) W[big] = round(W[big] + gap, 3);
  return { meta: { Yref, creditRef: B.avgCreditScore.value, F: round(total, 6), adults, popYear: B.adults.year, incomeSource: B.meanWage.source, hazardShare: round(homeHazard / (homeHazard + v('fireVehicle') + air), 3), ...(air ? { airShare: round(air / (homeHazard + v('fireVehicle') + air), 3), airPaf: pafA } : {}), workShare: round(workShare, 3), crimeShare: round(v('propertyCrime') / (v('propertyCrime') + v('fraudReported')), 3),
    ...(input && !input.AGE ? {} : { age: ageTables(input && input.AGE) }), ...(input && !input.INVEST ? {} : { invest: investTable(input && input.INVEST) }), ...(input && !input.PERSON ? {} : { person: personTables(adults, input && input.PERSON) }), ...(input && !input.STAGE2 ? {} : { stage2: stage2Tables(input && input.STAGE2) }) }, L, W };
}

module.exports = { BASIS, FIGURES, AGE, INVEST, PERSON, calibration, ageTables, investTable, personTables, STAGE2, stage2Tables };
