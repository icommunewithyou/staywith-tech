/* ROR Labs risk engine — runs on the device (browser and app) and in the API (no-store compute).
   Scale: the ROR index. 100 = one month of your own pay lost per year (T below) — a fixed, published line that
   does not move when other people change. The index is b/T, so 1 point = 1% of a month's pay, and the area
   indices add up to the total exactly. Module points (m) stay internal: they are how the data steps compose.
   Expected yearly loss = your yearly income × the average loss rate of each area (calib-data.js), so the same risk
   is a bigger won amount for a bigger income.
   Data comes through one door, get(globalName, fileName): the server reads the files next to this one; the browser
   build (web-src/ror-core.js) hands in the model it decrypted, kept in a closure — no tables on window. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory(function (g, file) { try { return require('./' + file); } catch (e) { return null; } });
  else if (root.__rorCore) root.__rorFactory = factory;   /* inside the browser core bundle: hand the factory over, publish nothing */
  else root.ROREngine = factory(function (g) { return root[g] || null; });
})(typeof self !== 'undefined' ? self : this, function (get) {
  'use strict';
  var VERSION = '3.5.0';   /* 3.4.0 + what a weaker dollar and higher loan rates cost, in M4 (docs/specs/2026-12-25-us-macro-design.md) */
  /* calibration (tools/build-calibration.js): national loss per adult for each area → weights W and the average loss
     rate C. Without it the engine falls back to the old hand-set starting points. */
  var CAL = get('RORCalib', 'calib-data.js');
  var USC = get('RORUSCalib', 'us/calib-data.js');
  var AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
  function calOk(c) {                                               /* complete and numeric, or it is not used at all */
    if (!c || !c.W || !c.L || !c.meta || !(c.meta.F > 0) || !(c.meta.Yref > 0)) return false;
    for (var i = 0; i < AREAS.length; i++) { var k = AREAS[i], l = c.L[k]; if (!(c.W[k] > 0) || !l || !(l.f > 0) || !(l.rel >= 0)) return false; }
    return true;
  }
  /* either national calibration puts every area at 500 = the average adult: the English site is sent the U.S. one alone */
  var USOK = calOk(USC);
  var BASE = CAL || USOK ? { M1: 500, M2: 500, M3: 500, M4: 500, M5: 500, M6: 500, M7: 500, M8: 500, M9: 500 }
    : { M1: 690, M2: 760, M3: 610, M4: 640, M5: 820, M6: 790, M7: 850, M8: 720, M9: 800 };
  var W = CAL ? CAL.W : { M1: .16, M2: .14, M3: .10, M4: .16, M5: .10, M6: .10, M7: .08, M8: .08, M9: .08 };
  var C = CAL ? CAL.meta.F : 0.05;
  /* each country has its own baseline: W (share of the average adult's loss by area), C (loss as a share of income) and L (the
     national figures, for their error). The U.S. one is api/us/calib-data.js (tools/us/us-calib.js); without it U.S. users are
     scored on the Korean baseline as before. */
  var KRCAL = { id: 'KR', W: W, C: C, L: CAL ? CAL.L : null };
  var USCAL = USOK ? { id: 'US', W: USC.W, C: USC.meta.F, L: USC.L } : KRCAL;
  function calOf(country) { return country === 'US' ? USCAL : KRCAL; }
  /* T = the reference line: one month of income lost per year. Fixed and published; never recomputed from a
     population. (For reference only: the national average adult sits at C = 8.57% = 1.03 months.) */
  var T = 1 / 12;
  var GRADES = [[50, 'safe+'], [75, 'safe'], [100, 'ok'], [150, 'watch'], [300, 'risk'], [Infinity, 'risk+']];
  function gradeOf(idx) { for (var i = 0; i < GRADES.length; i++) if (idx < GRADES[i][0]) return GRADES[i][1]; return 'risk+'; }

  /* ---- Korea regions: 시·도 → 시·군·구 (특례시 marked with *) ---- */
  var KR_REGIONS = {
    /*@KR-REGIONS@*/
    '서울특별시': '종로구 중구 용산구 성동구 광진구 동대문구 중랑구 성북구 강북구 도봉구 노원구 은평구 서대문구 마포구 양천구 강서구 구로구 금천구 영등포구 동작구 관악구 서초구 강남구 송파구 강동구',
    '부산광역시': '중구 서구 동구 영도구 부산진구 동래구 남구 북구 해운대구 사하구 금정구 강서구 연제구 수영구 사상구 기장군',
    '대구광역시': '중구 동구 서구 남구 북구 수성구 달서구 달성군 군위군',
    '인천광역시': '중구 동구 미추홀구 연수구 남동구 부평구 계양구 서구 강화군 옹진군',
    '광주광역시': '동구 서구 남구 북구 광산구',
    '대전광역시': '동구 중구 서구 유성구 대덕구',
    '울산광역시': '중구 남구 동구 북구 울주군',
    '세종특별자치시': '세종시',
    '경기도': '수원시* 고양시* 용인시* 화성시* 성남시 부천시 안산시 안양시 남양주시 평택시 의정부시 파주시 시흥시 김포시 광명시 광주시 군포시 하남시 오산시 양주시 이천시 구리시 안성시 의왕시 포천시 여주시 동두천시 과천시 양평군 가평군 연천군',
    '강원특별자치도': '춘천시 원주시 강릉시 동해시 태백시 속초시 삼척시 홍천군 횡성군 영월군 평창군 정선군 철원군 화천군 양구군 인제군 고성군 양양군',
    '충청북도': '청주시 충주시 제천시 보은군 옥천군 영동군 증평군 진천군 괴산군 음성군 단양군',
    '충청남도': '천안시 공주시 보령시 아산시 서산시 논산시 계룡시 당진시 금산군 부여군 서천군 청양군 홍성군 예산군 태안군',
    '전북특별자치도': '전주시 군산시 익산시 정읍시 남원시 김제시 완주군 진안군 무주군 장수군 임실군 순창군 고창군 부안군',
    '전라남도': '목포시 여수시 순천시 나주시 광양시 담양군 곡성군 구례군 고흥군 보성군 화순군 장흥군 강진군 해남군 영암군 무안군 함평군 영광군 장성군 완도군 진도군 신안군',
    '경상북도': '포항시 경주시 김천시 안동시 구미시 영주시 영천시 상주시 문경시 경산시 의성군 청송군 영양군 영덕군 청도군 고령군 성주군 칠곡군 예천군 봉화군 울진군 울릉군',
    '경상남도': '창원시* 진주시 통영시 사천시 김해시 밀양시 거제시 양산시 의령군 함안군 창녕군 고성군 남해군 하동군 산청군 함양군 거창군 합천군',
    '제주특별자치도': '제주시 서귀포시'
    /*@/KR-REGIONS@*/
  };
  function regionList(sido) { return (KR_REGIONS[sido] || '').split(' ').filter(Boolean).map(function (n) { return { name: n.replace('*', ''), special: n.indexOf('*') > -1 }; }); }
  /* 0 서울 · 1 수도권 시/구 · 2 광역시·세종·특례시 · 3 도의 시 · 4 군(농어촌) */
  function regionCat(sido, sgg) {
    if (!sido) return 2;
    if (/군$/.test(sgg || '')) return 4;
    if (sido === '서울특별시') return 0;
    if (sido === '경기도' || sido === '인천광역시') { return /\*/.test(sgg || '') || regionList(sido).some(function (r) { return r.name === sgg && r.special; }) ? 2 : 1; }
    if (/광역시|세종/.test(sido)) return 2;
    if (regionList(sido).some(function (r) { return r.name === sgg && r.special; })) return 2;
    return 3;
  }

  /* ---- stage 1 effect tables ---- */
  var AGE = [[20, { M1: 30, M2: 10 }], [30, { M1: 15, M2: 5 }], [40, { M1: 0, M2: 0 }], [50, { M1: -15, M2: -5 }], [60, { M1: -35, M2: -15 }], [75, { M1: -55, M2: -28 }], [90, { M1: -70, M2: -40 }]];
  function ageEffect(age) {
    age = Math.max(15, Math.min(99, +age || 40)); var out = {};
    for (var i = 0; i < AGE.length - 1; i++) {
      var x0 = AGE[i][0], x1 = AGE[i + 1][0];
      if (age <= x1 || i === AGE.length - 2) { var t = Math.max(0, Math.min(1, (age - x0) / (x1 - x0))); for (var k in AGE[i][1]) out[k] = AGE[i][1][k] + (AGE[i + 1][1][k] - AGE[i][1][k]) * t; return out; }
    }
    return out;
  }
  var SEX = { m: { M1: -4, M2: -8 }, f: { M1: 4, M2: 8, M6: -6 } };
  var REGION = { M3: [-10, -5, 0, 5, -20], M6: [-10, 0, 5, 15, 20], M7: [0, -5, 0, -10, -25] };
  /* ---- district table (KOSIS: 행정안전부 지역안전지수 등급, 한국도시통계 교통사고, 소방청 화재) ----
     Loaded from region-data.js (window.RORRegion in the browser, require() on the server). When the district is in the
     table its own statistics replace the 5-type REGION effect above; otherwise the type effect is the fallback. */
  function regionData() { return get('RORRegion', 'region-data.js'); }
  function districtEffect(sido, sgg) {
    var RD = regionData(); if (!RD || !sido) return null;
    var o = sgg ? RD.d[sido + '|' + sgg] : null, level = 'district';
    if (!o) { o = RD.sido[sido]; level = 'sido'; }
    if (!o) return null;
    var g = o.g || [], ref = RD.meta.ref || {};
    var gd = function (i, w) { return g[i] != null ? (3 - g[i]) * w : 0; };                       /* grade 1 best … 5 worst */
    var lr = function (v, r, w, cap) { if (v == null || !r || v <= 0) return 0; var x = -w * Math.log2(v / r); return Math.max(-cap, Math.min(cap, x)); };
    var e = {};
    e.M3 = gd(0, 7) + lr(o.ti, ref.ti, 5, 10) + lr(o.td, ref.td, 3, 8);   /* 교통: grade + injuries/deaths per 100k vs national median */
    e.M7 = gd(1, 6) + lr(o.fr, ref.fr, 5, 10);                             /* 재해·환경: fire grade + fires per 10k residents */
    e.M6 = gd(2, 8) + gd(3, 3);                                            /* 범죄·보안: crime grade, a little life-safety */
    e.M2 = gd(3, 5);                                                       /* 사고: life-safety grade */
    e.M8 = gd(4, 4);                                                       /* 마음·관계: suicide grade */
    e.M1 = gd(5, 3);                                                       /* 건강: infectious-disease grade */
    for (var k in e) e[k] = Math.round(e[k] * 10) / 10;
    return { e: e, level: level, grades: g, years: RD.meta.years, src: o };
  }
  /* ---- voice phishing (전화금융사기) — fraud-data.js from tools/build-fraud-risk.js (경찰청 + KOSIS population).
     The crime area's loss is scaled by (1 − f + f × ageRR × regionRR), f = voice phishing's share of property-crime
     damage (검찰청), so the adjustment in points is −100·log2 of that factor. */
  function fraudData() { return get('RORFraud', 'fraud-data.js'); }
  function fraudEffect(age, sido, sgg) {
    var FD = fraudData(); if (!FD) return null;
    age = +age || 40; var band = FD.age[0];
    for (var i = 0; i < FD.age.length; i++) if (age >= FD.age[i].from) band = FD.age[i];
    var agency = null, name = null;
    if (sido) for (var k in FD.agency) {
      if (FD.agency[k].sido !== sido) continue;
      if (sido === '경기도') { var north = FD.north.indexOf(sgg) > -1; if ((k === '경기북부') !== north) continue; }
      agency = FD.agency[k]; name = k; break;
    }
    var rrR = agency ? agency.rr : 1, f = FD.meta.f, factor = 1 - f + f * band.rr * rrR;
    return { v: Math.round(-100 * Math.log(factor) / Math.LN2 * 10) / 10, band: band.band, rrAge: band.rr, rrRegion: rrR, agency: name,
      perCap: FD.meta.nat.perCap, perCase: FD.meta.nat.perCase, mine: Math.round(FD.meta.nat.perCap * band.rr * rrR), f: f, year: FD.meta.year, fYear: FD.meta.fYear };
  }
  /* ---- road-accident casualties by age — road-data.js from tools/build-road-cost.js (도로교통공단 사고비용 추계 + KOSIS).
     Transport loss × (1 − s + s × ageRR); s = casualty share of total road-accident cost, ageRR = casualty cost per
     person in the age band ÷ national. The regional difference already comes from the district statistics. */
  function dataFile(g, file) { return get(g, file); }
  function roadEffect(age) {
    var RD = dataFile('RORRoad', 'road-data.js'); if (!RD) return null;
    age = +age || 40; var band = RD.age[0];
    for (var i = 0; i < RD.age.length; i++) if (age >= RD.age[i].from) band = RD.age[i];
    var s = RD.meta.s, factor = 1 - s + s * band.rr;
    return { v: Math.round(-100 * Math.log(factor) / Math.LN2 * 10) / 10, from: band.from, to: band.to, rr: band.rr, s: s,
      perCap: RD.meta.natPerCap, mine: Math.round(RD.meta.natPerCap * band.rr), year: RD.meta.year };
  }
  /* ---- work risk — work-data.js from tools/build-work-risk.js.
     Accident (M2): my industry's injury rate against the average adult (only e of adults work), scaled by s, the share of
     injuries that happen at work: −100·log2(1 − s + s·ratio). Non-workers have no work exposure (ratio 0).
     Mind (M8): weekly hours change the work-related part of depression and anxiety (근로환경조사), s8 = 0.5, capped. */
  function workEffect(occ) {
    var WD = dataFile('RORWork', 'work-data.js'); if (!WD) return null;
    var o = WD.occ[+occ || 0]; if (!o) return null;
    var s = WD.meta.s, ratio = o.work ? o.ratio : 0, factor = 1 - s + s * ratio;
    return { v: Math.round(-100 * Math.log(factor) / Math.LN2 * 10) / 10, occ: +occ || 0, work: o.work, rate: o.rate, death: o.death, ratio: ratio, s: s, e: WD.meta.e,
      allRate: WD.meta.allRate, year: WD.meta.year, ind: o.ind, pay: o.pay };
  }
  function hoursEffect(hours, occ) {
    var WD = dataFile('RORWork', 'work-data.js'); if (!WD || hours == null || hours === '') return null;
    var o = WD.occ[+occ || 0], H = WD.hours, i = +hours; if (!o || !o.work || !(i >= 0 && i < H.bands.length)) return null;
    var factor = 1 - H.s8 + H.s8 * H.ratio[i], v = -100 * Math.log(factor) / Math.LN2;
    var used = Math.max(H.cap[0], Math.min(H.cap[1], v));
    return { v: Math.round(used * 10) / 10, raw: Math.round(v * 10) / 10, band: H.bands[i], i: i, ratio: H.ratio[i], work: H.work[i], workAll: H.workAll,
      s8: H.s8, year: H.year };
  }
  /* ---- age-adjusted medical cost of the district — health-data.js from tools/build-health-cost.js (건보공단 지역별의료이용통계).
     Health loss × (1 − s + s × index), s = 0.5, index clipped to the build's range. */
  function healthEffect(sido, sgg) {
    var HD = dataFile('RORHealth', 'health-data.js'); if (!HD || !sido) return null;
    var o = sgg ? HD.d[sido + '|' + sgg] : null, level = 'district';
    if (!o) { o = HD.sido[sido]; level = 'sido'; }
    if (!o) return null;
    var c = HD.meta.clip, idx = Math.max(c[0], Math.min(c[1], o.i)), s = HD.meta.s, factor = 1 - s + s * idx;
    return { v: Math.round(-100 * Math.log(factor) / Math.LN2 * 10) / 10, i: o.i, used: idx, s: s, level: level, sido: sido, sgg: sgg,
      perCap: o.pc || null, natPerCap: HD.meta.natPerCap, year: HD.meta.year };
  }
  /* occupation: [M2 accidents, M3 transport, M4 money, M8 mind] */
  var OCC = [[0, 0, 0, 0], [-5, 0, 15, -10], [0, 5, 5, -5], [-5, -10, -5, -5], [0, 0, 0, 0], [-10, 0, 0, -15], [-40, -5, -5, -5], [-30, -35, -10, -10], [-5, -5, -25, -10], [0, 0, 10, 0], [0, 0, -20, -5], [0, 5, -20, 0], [-5, 5, -10, -5], [0, 5, -30, -15], [-5, 5, -10, -10]];
  /* household: [M8 mind, M4 money] */
  var HOUSE = [[-20, 0], [10, 5], [5, -10], [5, -18], [-5, -10], [0, -12], [0, -20], [-3, -28]];
  var HEALTH = [25, 10, -10, -40, -70];
  /* housing tenure: [M5 home, M4 money] 자가 · 전세 · 반전세 · 월세 */
  var HOUSING = [[-8, 5], [-20, 0], [-10, -5], [0, -12]];

  /* savings buffer (months of spending covered) and risky-asset share → money domain */
  function assetEffect(income, a, country) {
    a = a || {}; var dep = +a.dep || 0, stock = +a.stock || 0, deriv = +a.deriv || 0, coin = +a.coin || 0;
    var spend = Math.max(1, (+income || 0) * 0.7); var months = (dep + 0.7 * stock) / spend;
    var delta = lerp([[0, -40], [1, -15], [3, 10], [6, 25], [12, 30]], months);
    var total = dep + stock + deriv + coin; var risky = total > 0 ? (deriv + coin) / total : 0;
    if (!investRates(country)) delta -= 50 * risky + (deriv > 0 ? 5 : 0);   /* with loss rates, investments are a direct-loss step */
    return { delta: delta, months: months, risky: risky };
  }
  function lerp(pts, x) { for (var i = 0; i < pts.length - 1; i++) { if (x <= pts[i + 1][0] || i === pts.length - 2) { var t = Math.max(0, Math.min(1, (x - pts[i][0]) / (pts[i + 1][0] - pts[i][0]))); return pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t; } } return pts[0][1]; }
  function clip(v) { return Math.max(0, Math.min(1000, Math.round(v))); }
  function pts(factor) { return -100 * Math.log(factor) / Math.LN2; }        /* loss × factor → points */
  function r1(v) { return Math.round(v * 10) / 10; }
  /* burden = expected yearly loss as a share of income. Module points m are the internal substrate; the index the
     user sees is burden / T. Nothing in the index is anchored to the national average any more. */
  function burden(m, country) { var K = calOf(country), b = 0, k; for (k in m) b += K.C * K.W[k] * Math.pow(2, (500 - m[k]) / 100); return b; }
  function shares(m, country) { var K = calOf(country), b = burden(m, country), o = {}, k; for (k in m) o[k] = K.C * K.W[k] * Math.pow(2, (500 - m[k]) / 100) / b; return o; }
  function weights(country) { return calOf(country).W; }
  function baseline(country) { return calOf(country).id; }

  /* ---- U.S. age steps — api/us/calib-data.js meta.age (tools/us/us-calib.js ageTables): fraud loss per person (FTC) and the cost
     of road deaths and injuries per person (NHTSA) at each life stage ÷ the national figure. The area's loss is scaled by
     (1 − s + s × rr): s is fraud's share of the U.S. crime loss (1 − meta.crimeShare) or the share of crash cost that follows
     injuries (meta.age.road.s). Without the table there is no step: Korean age figures are never used for U.S. scores. */
  function usAgeEffect(kind, age) {
    var A = USC && USC.meta && USC.meta.age, T = A && A[kind], st = A && A.stages; if (!T || !Array.isArray(st) || !Array.isArray(T.rr) || T.rr.length !== st.length) return null;
    var s = kind === 'fraud' ? 1 - USC.meta.crimeShare : T.s; if (!(s > 0 && s <= 1)) return null;
    age = +age || 40; var i = 0;
    for (var j = 0; j < st.length; j++) { if (!Array.isArray(st[j])) return null; if (age >= st[j][0]) i = j; }
    var rr = T.rr[i]; if (!(rr > 0)) return null;
    return { v: Math.round(-100 * Math.log(1 - s + s * rr) / Math.LN2 * 10) / 10, from: st[i][0], to: st[i][1], rr: rr, s: Math.round(s * 1000) / 1000, year: T.year };
  }

  /* ---- uncertainty: every step carries a relative error (data-driven steps less, hand-set tables more), every area
     carries the error of its national calibration; the band is 1.96 × the share-weighted combination. */
  var REL = { hazard: .35, district: .25, fraud: .25, roadAge: .25, medCost: .3, occInj: .3, hours: .35, medAge: .25, suicide: .3, tenure: .35, disaster: .35, court: .4, invest: .3, usFines: .4, usHazard: .35, usJobs: .4, usHealth: .4, usMind: .4, usAir: .3, usAirPm: .35, usCrime: .35, usFraudAge: .35, usRoadAge: .3, usOccJobs: .3, usOccInj: .3, usMedAge: .25, usAlone: .4, usOccRoad: .35, usOccMind: .4, usHouseJobs: .35, usSelfHealth: .3, usAccAge: .3, usFraudSex: .4, macro: .35, macro2: .35,
    usChronic: .35, usCoverage: .35, usWorkClass: .35, usUI: .35, usPriorCrash: .35, usCarIns: .45, usTenure: .45, usCredit: .45 };   /* the last line: U.S. Stage 2 steps, the approximate ones wider */
  function ownErr(s) { return s.x && typeof s.x.err === 'number' ? s.x.err : null; }   /* a step that adds an amount (law, law2) carries its error in points */
  function bandOf(tr, sh, tr2, K) {
    var se2 = 0, k;
    for (k in sh) {
      var base = K.L ? pts(1 / (1 + K.L[k].rel)) : 15, v2 = base * base, two = (tr2 && tr2[k]) || [];
      /* a Stage 2 step that takes the place of a Stage 1 step takes the place of its error too */
      var swapped = k === 'M1' && two.some(function (s) { return s.f === 'usChronic'; }), again = two.some(function (s) { return s.f === 'law2'; });
      (tr[k] || []).forEach(function (s) { if (s.f === 'base' || (swapped && (s.f === 'usSelfHealth' || s.f === 'health')) || (again && s.f === 'law')) return; var e = ownErr(s); if (e == null) e = (REL[s.f] || .5) * Math.abs(s.v); v2 += e * e; });
      two.forEach(function (s) { var e = ownErr(s); if (e == null) e = (REL[s.f] || .2) * Math.abs(s.v); v2 += e * e; });
      se2 += sh[k] * sh[k] * v2;
    }
    return Math.max(10, Math.round(1.96 * Math.sqrt(se2)));
  }
  /* the area indices, the areas ordered by index, and each area's share of the loss, for module points m (clipped here,
     m itself is not changed). top = where the money actually goes (biggest index), not the lowest module points: a
     small-weight area with low points can cost less than a big-weight area with average points. */
  function spread(m, country) {
    var K = calOf(country), c = {}, mi = {}, k; for (k in m) { c[k] = clip(m[k]); mi[k] = r1(K.C * K.W[k] * Math.pow(2, (500 - c[k]) / 100) / T * 100); }
    return { mi: mi, sorted: Object.keys(mi).sort(function (a, b) { return mi[b] - mi[a]; }), shares: shares(c, country) };
  }
  function finish(m, A, meta, tr, tr2, country) {
    var k; for (k in m) m[k] = clip(m[k]);
    var K = calOf(country), b = burden(m, country), idx = b / T * 100;
    var sp = spread(m, country), mi = sp.mi, sorted = sp.sorted;
    var sh = sp.shares, bp = bandOf(tr, sh, tr2, K);
    /* the uncertainty band is computed in points; ±p points is ×2^(∓p/100) on the index */
    var lo = idx * Math.pow(2, -bp / 100), hi = idx * Math.pow(2, bp / 100);
    var out = { m: m, mi: mi, idx: r1(idx), idxLo: r1(lo), idxHi: r1(hi), band: bp, grade: gradeOf(idx),
      el: b * A, elLo: lo / 100 * T * A, elHi: hi / 100 * T * A, elMonths: Math.round(b * 1200) / 100,
      A: A, T: T, top: sorted.slice(0, 3), best: sorted[sorted.length - 1], shares: sh, version: VERSION, cal: K.id };
    for (k in meta) out[k] = meta[k];
    return out;
  }

  /* ---- calibrated, data-driven steps (calib-data.js from tools/build-calibration.js) ---- */
  var CAP = 200;                                                   /* no single data step moves an area more than this */
  function capped(v) { return Math.max(-CAP, Math.min(CAP, v)); }
  function band(list, age) { var b = list[0]; for (var i = 0; i < list.length; i++) if (age >= list[i][0]) b = list[i]; return b; }
  function medAgeEffect(age) {                                     /* M1: medical cost per person by age ÷ national */
    if (!CAL) return null; age = +age || 40; var b = band(CAL.medAge, age);
    return { v: r1(capped(pts(b[1]))), from: b[0], rr: b[1] };
  }
  function suicideEffect(age, sex) {                               /* M8: suicide rate by age × sex ÷ adult rate, s = 0.5 */
    if (!CAL || (sex !== 'm' && sex !== 'f')) return null; age = +age || 40;
    var S = CAL.suicide, b = band(S[sex], age), s = S.s;
    return { v: r1(capped(pts(1 - s + s * b[1]))), from: b[0], rr: b[1], s: s, sex: sex, year: S.year, adultRate: S.adultRate };
  }
  function tenureEffect(housing, protect) {                        /* M5: who carries unrecovered deposit losses */
    if (!CAL) return null; var T = CAL.tenure, i = +housing || 0, rr0 = T.rr[i], k = 1, p = null;
    /* 전세·반전세: how the deposit is protected changes what a default would actually cost (보증보험 · 1순위 · 선순위/깡통) */
    if ((i === 1 || i === 2) && T.protect && given(protect) && T.protect.k[+protect] != null) { p = +protect; k = T.protect.k[p]; }
    var rr = rr0 * k, raw = pts(1 - T.s + T.s * rr);
    return { v: r1(capped(raw)), raw: r1(raw), rr: Math.round(rr * 1000) / 1000, rr0: rr0, k: k, p: p, s: T.s, i: i, share: T.share };
  }
  function disasterEffect(sido) {                                  /* M7: private natural-disaster damage per person by 시·도 */
    if (!CAL || !sido || CAL.disaster.sido[sido] == null) return null; var D = CAL.disaster, rr = D.sido[sido];
    return { v: r1(capped(pts(1 - D.s + D.s * rr))), rr: rr, s: D.s, sido: sido };
  }
  /* M7: fire damage per person in the district (소방청 지역별 화재피해, fire-data.js) and private natural-disaster damage
     by 시·도, mixed by their shares of the national disaster loss. Replaces the fire grade/count part of the district step. */
  function hazardEffect(sido, sgg) {
    if (!CAL || !sido) return null; var D = CAL.disaster, FD = dataFile('RORFire', 'fire-data.js'), f = null, level = null;
    if (FD) { f = sgg ? FD.d[sido + '|' + sgg] : null; level = 'district'; if (!f) { f = FD.sido[sido] || null; level = f ? 'sido' : null; } }
    var rrD = D.sido[sido] != null ? D.sido[sido] : 1, sD = D.s;
    var rrF = f ? Math.max(FD.meta.clip[0], Math.min(FD.meta.clip[1], f.rr)) : 1, factor = sD * rrD + (1 - sD) * rrF;
    return { v: r1(capped(pts(factor))), factor: Math.round(factor * 1000) / 1000, rrD: rrD, sD: sD, rrF: rrF, rrFraw: f ? f.rr : null, level: level,
      fire: f ? { n: f.n, dead: f.dead, inj: f.inj, perCap: f.perCap } : null, natFire: FD ? FD.meta.perCap : null, years: FD ? FD.meta.years : null, sido: sido, sgg: sgg };
  }
  /* ---- United States: the county is looked up from a ZIP code on the device (site/assets/us, tools/us/build-us-data.js) and
     handed in as s.us = {fips, name, st, d: disaster-loss ratio, u: unemployment %, j: unemployment ratio, h: [CDC PLACES values], a/am/ab: air (see below), p: the state's price level (U.S. = 1, used by the income step),
     nh: [the national values], dl/jl/hl: 'county' or 'state' (which row each came from)}. Every figure is a ratio to the U.S.
     value, clipped, then mixed in by the share s of the area's loss it speaks for: loss × (1 − s + s × ratio).
     The shares are provisional until the U.S. national losses are calibrated:
       hazard  natural hazards' share of the U.S. disaster loss, from the U.S. calibration (meta.hazardShare); 0.85 without it
       jobs, health, mind  half the area's loss, the same weight the Korean district medical-cost step uses.
       crime   property crime's share of the U.S. crime loss, from the U.S. calibration (meta.crimeShare; the rest is fraud,
               which does not follow the neighbourhood); c = the county's property-crime rate ÷ the U.S. rate (FBI), cl its level.
       air     a tenth of the health loss (an assumption, kept small because illness rates already carry part of it);
               a = the county's median daily AQI ÷ the U.S. value (EPA AirData), am = that median, ab = days a year over AQI 100.
               Counties without monitors have no air figure and get no step. Not used once the calibration has airShare.
       airPm   (engine 3.2) fine particles' share of the disaster/environment loss (meta.airShare: the PM2.5 share of health
               spending moved from M1 to M7, tools/us/us-pm.js); ap = the county's PAF ÷ the U.S. PAF (EPA PM2.5 + a near-source
               addition for counties full of TRI facilities), apl its level ('state' where the county has no monitor),
               apm the PM2.5, apd the near-source addition. Replaces the AQI step on M1.
     health = mean ratio of diabetes, high blood pressure and heart disease; mind = depression and poor-mental-health days. */
  var US = { hazard: { s: USC && USC.meta && USC.meta.hazardShare > 0 && USC.meta.hazardShare <= 1 ? USC.meta.hazardShare : .85, clip: [.25, 4] }, jobs: { s: .5, clip: [.5, 2] }, health: { s: .5, clip: [.75, 1.35], at: [2, 3, 4] }, mind: { s: .5, clip: [.75, 1.35], at: [0, 1] }, air: { s: .1, clip: [.5, 1.7] }, airPm: { s: USC && USC.meta && USC.meta.airShare > 0 && USC.meta.airShare < 1 ? USC.meta.airShare : 0, clip: [.1, 4] },
    crime: { s: USC && USC.meta && USC.meta.crimeShare > 0 && USC.meta.crimeShare <= 1 ? USC.meta.crimeShare : .5, clip: [.25, 3] } };
  function usNum(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? v : null; }
  function usText(v, n) { return typeof v === 'string' ? v.slice(0, n) : null; }
  function usLevel(v) { return v === 'state' ? 'state' : 'county'; }
  function usStep(P, ratio, where, level) {
    if (!ratio) return null; var used = Math.max(P.clip[0], Math.min(P.clip[1], ratio));
    return { v: r1(capped(pts(1 - P.s + P.s * used))), rr: Math.round(Math.min(ratio, 1000) * 1000) / 1000, used: used, s: P.s, name: where.name, st: where.st, level: level };
  }
  function usIndex(P, h, nh) {                                       /* mean of county ÷ nation over the measures at P.at */
    if (!Array.isArray(h) || !Array.isArray(nh) || h.length !== nh.length) return null; var sum = 0;
    for (var i = 0; i < P.at.length; i++) { var a = usNum(h[P.at[i]]), b = usNum(nh[P.at[i]]); if (!a || !b) return null; sum += a / b; }
    return sum / P.at.length;
  }
  function usEffects(us) {
    if (!us || typeof us !== 'object' || Array.isArray(us)) return null;
    var where = { name: usText(us.name, 60), st: usText(us.st, 2) };
    var out = { hazard: usStep(US.hazard, usNum(us.d), where, usLevel(us.dl)), jobs: usStep(US.jobs, usNum(us.j), where, usLevel(us.jl)),
      health: usStep(US.health, usIndex(US.health, us.h, us.nh), where, usLevel(us.hl)), mind: usStep(US.mind, usIndex(US.mind, us.h, us.nh), where, usLevel(us.hl)) };
    if (out.jobs) out.jobs.u = usNum(us.u);
    out.crime = usStep(US.crime, usNum(us.c), where, usLevel(us.cl));
    out.air = US.airPm.s ? null : usStep(US.air, usNum(us.a), where, 'county');   /* the PM2.5 step below replaces it */
    out.airPm = US.airPm.s ? usStep(US.airPm, usNum(us.ap), where, usLevel(us.apl)) : null;
    if (out.airPm) { var apm = usNum(us.apm); out.airPm.pm = apm && apm < 200 ? apm : null; out.airPm.dpm = typeof us.apd === 'number' && us.apd >= 0 && us.apd <= 20 ? us.apd : null; }
    if (out.air) { var am = usNum(us.am); out.air.am = am && am <= 500 ? am : null; out.air.ab = typeof us.ab === 'number' && us.ab >= 0 && us.ab <= 366 ? us.ab : null; }   /* AQI tops out at 500, a year at 366 days */
    return out.hazard || out.jobs || out.health || out.mind || out.air || out.airPm || out.crime ? out : null;
  }
  /* ---- U.S. personal steps — api/us/calib-data.js meta.person (tools/us/us-calib.js personTables). Each is a ratio to the
     national figure, mixed in by the share s of the area's loss it speaks for: loss × (1 − s + s × ratio).
       usOccJobs  M4: unemployment rate of the kind of work ÷ the U.S. rate (BLS); s as for the county's unemployment, so the
                  two steps weigh the same. People not working have no figure and keep the hand-set OCC value.
       usOccInj   M2: work-injury rate of the kind of work ÷ the average adult's (BLS); s = the work share of injury costs
                  (meta.workShare). People not working have no work injuries (ratio 0).
       usMedAge   M1: out-of-pocket medical spending per person in the age group ÷ all adults (CMS); the whole area, like the
                  Korean medAge step.
       usAlone    M8: feelings of depression among adults living alone, or with others, ÷ all adults (NCHS); s as for the
                  county's mental-health step.
       usOccRoad  M3: work roadway-injury rate of the kind of work ÷ the average adult's (BLS); s = the share of road deaths
                  that happen at work (meta.person.occ.road.s).
       usOccMind  M8: diagnosed depression and frequent mental distress of workers in the kind of work ÷ all workers
                  (NIOSH, BRFSS); s as for the county's mental-health step.
     Without the table, or with a figure missing, there is no step and the hand-set table is used as before. */
  var USP = { jobs: { s: US.jobs.s, clip: [.25, 4] }, alone: { s: US.mind.s }, mind: { s: US.mind.s }, spouse: { s: US.jobs.s }, health: { s: .5 } };
  function usPerson() { var P = USC && USC.meta && USC.meta.person; return P && typeof P === 'object' ? P : null; }
  function usRatio(v) { return typeof v === 'number' && isFinite(v) && v >= 0 ? v : null; }
  /* kind: 'jobs' (M4) · 'injury' (M2) · 'road' (M3) · 'mind' (M8). People not working have no work injuries or work driving
     (ratio 0); for unemployment and mental health they have no figure, and neither do the self-employed and government
     workers for mental health: those keep the hand-set OCC value. */
  function usOccEffect(kind, occ) {
    var P = usPerson(), T = P && P.occ && P.occ[kind], i = +occ || 0; if (!T || !Array.isArray(T.rr)) return null;
    var rr = usRatio(T.rr[i]), s = kind === 'jobs' ? USP.jobs.s : kind === 'mind' ? USP.mind.s : kind === 'road' ? T.s : USC.meta.workShare;
    if (rr == null || !(s > 0 && s <= 1)) return null;
    if ((kind === 'jobs' || kind === 'mind') && !(rr > 0)) return null;
    var used = kind === 'jobs' ? Math.max(USP.jobs.clip[0], Math.min(USP.jobs.clip[1], rr)) : rr;
    return { v: r1(capped(pts(1 - s + s * used))), occ: i, rr: rr, work: rr > 0, s: Math.round(s * 1000) / 1000, year: T.year };
  }
  /* out-of-pocket medical spending of the age group, for the person's sex when it is given and the table has it */
  function usMedAgeEffect(age, sex) {
    var P = usPerson(), B = P && P.medAge && P.medAge.bands; if (!Array.isArray(B) || !B.length) return null;
    age = +age || 40; var at = 0;
    for (var j = 0; j < B.length; j++) { if (!Array.isArray(B[j])) return null; if (age >= B[j][0]) at = j; }
    var S = sex === 'm' || sex === 'f' ? P.medAge[sex] : null, own = Array.isArray(S) && S.length === B.length ? usRatio(S[at]) : null;
    var rr = own > 0 ? own : usRatio(B[at][2]); if (!(rr > 0)) return null;
    var out = { v: r1(capped(pts(rr))), from: B[at][0], to: B[at][1], rr: rr, year: P.medAge.year }; if (own > 0) out.sex = sex;
    return out;
  }
  /* usAccAge  M2: cost per person of unintentional injuries other than transportation (medical care and lost work) at the life
     stage, for the person's sex when it is given, ÷ everyone aged 20 and over (CDC WISQARS). s = the part of injury costs
     that is not work (1 − meta.workShare): the work part follows the kind of work (usOccInj). Replaces the M2 values of AGE
     and, when the sex is used, of SEX. */
  function usAccAgeEffect(age, sex) {
    var P = usPerson(), T = P && P.accAge, B = T && T.bands; if (!Array.isArray(B) || !B.length) return null;
    var s = 1 - USC.meta.workShare; if (!(s > 0 && s <= 1)) return null;
    age = +age || 40; var at = 0;
    for (var j = 0; j < B.length; j++) { if (!Array.isArray(B[j])) return null; if (age >= B[j][0]) at = j; }
    var S = sex === 'm' || sex === 'f' ? T[sex] : null, own = Array.isArray(S) && S.length === B.length ? usRatio(S[at]) : null;
    var rr = own > 0 ? own : usRatio(B[at][2]); if (!(rr > 0)) return null;
    var out = { v: r1(capped(pts(1 - s + s * rr))), from: B[at][0], to: B[at][1], rr: rr, s: Math.round(s * 1000) / 1000, year: T.year }; if (own > 0) out.sex = sex;
    return out;
  }
  /* usFraudSex  M6: adults of the person's sex who experienced financial fraud ÷ all adults (BJS); s = fraud's share of the
     U.S. crime loss, as for fraud by age. Replaces the M6 value of SEX. */
  function usFraudSexEffect(sex) {
    var P = usPerson(), T = P && P.fraudSex; if (!T || (sex !== 'm' && sex !== 'f')) return null;
    var rr = usRatio(T[sex]), s = 1 - USC.meta.crimeShare; if (!(rr > 0) || !(s > 0 && s <= 1)) return null;
    return { v: r1(capped(pts(1 - s + s * rr))), sex: sex, rr: rr, s: Math.round(s * 1000) / 1000, year: T.year };
  }
  function usAloneEffect(house) {
    var P = usPerson(), T = P && P.alone; if (!T || !Array.isArray(T.rr) || house == null || house === '') return null;
    if (!HOUSE[house]) return null;                                  /* an answer outside the list keeps the hand-set fallback */
    var alone = +house === 0, rr = usRatio(T.rr[alone ? 0 : 1]), s = USP.alone.s; if (!(rr > 0)) return null;
    return { v: r1(capped(pts(1 - s + s * rr))), alone: alone, rr: rr, s: s, year: T.year };
  }
  /* usHouseJobs  M4: unemployment rate of people married with a spouse present, or of everyone else, ÷ the U.S. rate (BLS);
     which household answers count as "with a spouse" comes with the table. Replaces the M4 column of HOUSE. */
  function usSpouseEffect(house) {
    var P = usPerson(), T = P && P.spouse; if (!T || !Array.isArray(T.rr) || !Array.isArray(T.withSpouse) || house == null || house === '' || !HOUSE[house]) return null;
    var w = T.withSpouse[+house]; if (typeof w !== 'boolean') return null;
    var rr = usRatio(T.rr[w ? 0 : 1]), s = USP.spouse.s; if (!(rr > 0)) return null;
    return { v: r1(capped(pts(1 - s + s * rr))), spouse: w, rr: rr, s: s, year: T.year };
  }
  /* usSelfHealth  M1: out-of-pocket medical spending of people who rate their health the same way ÷ everyone (AHRQ MEPS).
     Mixed in at half (an assumption): self-rated health worsens with age, and the age step already carries that part. */
  function usSelfHealthEffect(health) {
    var P = usPerson(), T = P && P.health; if (!T || !Array.isArray(T.rr) || T.rr.length !== HEALTH.length || health == null || health === '') return null;
    var i = +health; if (HEALTH[i] == null) return null;
    var rr = usRatio(T.rr[i]), s = USP.health.s; if (!(rr > 0)) return null;
    return { v: r1(capped(pts(1 - s + s * rr))), level: i, rr: rr, s: s, year: T.year };
  }
  function courtEffect(sido, sgg) {                                /* M9: first-instance cases per person by court district */
    if (!CAL || !sido) return null; var K = CAL.court, rr, part = null;
    if (sido === '경기도') { part = K.north.indexOf(sgg) > -1 ? 'north' : 'south'; rr = K.gyeonggi[part]; } else rr = K.sido[sido];
    if (rr == null) return null;
    return { v: r1(capped(pts(1 - K.s + K.s * rr))), rr: rr, s: K.s, sido: sido, part: part };
  }
  /* investments are direct: expected yearly loss in won (amount × downside rate of the asset class) added to the
     money area's own expected loss. loss_M4 = A × f_M4 × 2^((500 − m)/100). */
  /* U.S. scores use the U.S. loss rates (us/calib-data.js meta.invest); without a complete U.S. table, the Korean ones */
  function usInvest() {
    var I = USC && USC.meta && USC.meta.invest, k = ['dep', 'stock', 'deriv', 'coin'];
    for (var i = 0; i < k.length; i++) if (!I || !I[k[i]] || typeof I[k[i]].rate !== 'number' || !(I[k[i]].rate >= 0 && I[k[i]].rate <= 1)) return null;
    return I;
  }
  function investRates(country) { return (country === 'US' ? usInvest() : null) || (CAL && CAL.invest) || null; }
  function investEffect(a, fx, A, m4, country) {
    var I = investRates(country); if (!I || !a) return null;
    var items = [['dep', +a.dep || 0], ['stock', +a.stock || 0], ['deriv', +a.deriv || 0], ['coin', +a.coin || 0]].filter(function (x) { return x[1] > 0; });
    if (!items.length) return null;
    var X = 0; items = items.map(function (x) { var won = x[1] * fx, loss = won * I[x[0]].rate; X += loss; return { k: x[0], won: won, rate: I[x[0]].rate, loss: Math.round(loss) }; });
    if (X <= 0) return null;
    var K = calOf(country), l4 = (K.L || CAL.L).M4.f * A * Math.pow(2, (500 - m4) / 100);
    var out = { v: r1(pts(1 + X / l4)), loss: Math.round(X), before: Math.round(l4), items: items };
    if (I !== (CAL && CAL.invest)) out.us = true;                     /* which table was used: the site names its sources from this */
    return out;
  }

  /* ---- U.S. legal area. usFines: fines and forfeits per person in the state ÷ the U.S. figure (Census, state and local
     government finances; calib-data.js meta.legal), mixed in by their share s of the area's loss. */
  function usFinesEffect(us) {
    var G = USC && USC.meta && USC.meta.legal, st = us && typeof us === 'object' ? usText(us.st, 2) : null;
    if (!G || !(G.s > 0 && G.s < 1) || !G.st || !st || !Object.prototype.hasOwnProperty.call(G.st, st)) return null;
    return usStep({ s: G.s, clip: [.25, 4] }, usNum(G.st[st]), { name: null, st: st }, 'state');
  }
  /* a weaker dollar (dearer goods) and dearer loans, in dollars over the next year (us/calib-data.js meta.macro,
     tools/us/us-macro.js): own spending and own variable-rate debt × what they cost on average since 2000, counting only the
     rises. Added to M4 like the investments. floatLoan = the Stage 2 answer in dollars; without it the usual debt of the age
     and the kind of home, by income. */
  function macroEffect(s, floatLoan, A) {
    var X = USC && USC.meta && USC.meta.macro; if (!X || !X.dollar || !X.loan || !X.debt || !X.spend) return null;
    var debt = numberOf(floatLoan), own = debt != null && debt >= 0, D = X.debt;
    var spend = Math.round(A * lerp(X.spend, A / USC.meta.Yref));
    debt = Math.round(own ? debt : A * D.all * band(D.age, +s.age || 40)[1] * (+s.housing ? D.rent : D.own));
    var dollar = { spend: spend, loss: Math.round(spend * X.dollar.rate), worst: Math.round(spend * X.dollar.worst), from: X.dollar.worstFrom };
    var loan = { debt: debt, own: own, loss: Math.round(debt * X.loan.rate), worst: Math.round(debt * X.loan.worst), from: X.loan.worstFrom };
    return { loss: dollar.loss + loan.loss, dollar: dollar, loan: loan, since: X.from, to: X.to };
  }
  /* the same with the Stage 2 answers, after the linked balances: those take the first stage's investments out as a factor,
     which would shrink an amount added before. Shares of income, as that may have changed too */
  function macroAgain(s1, s2, r1s, A, m, add) {
    var was = r1s.macro, e = was && macroEffect(s1, s2.floatLoan, A); if (!e) return was;
    var more = e.loss / A - was.loss / r1s.A;
    if (Math.abs(more) > 1e-9) add('M4', pts(Math.max(.01, 1 + more / usLoss('M4', m.M4))), 'macro2', { loss: e.loss });
    return e;
  }
  /* Rule changes: what the next 12 months of enacted U.S. rules cost this person more than a year earlier (us/law-calc.js on
     the table us/law-data.js, dollars). Added to M9's own loss like the investments to M4, but not capped: the area's floor
     of 0 points is the limit, and law.items keep the real amounts. A total below zero counts as zero. Nothing without a
     month (s.asOf, 'YYYY-MM'), or on a device whose saved model has no table yet. */
  var LAW = get('RORUSLaw', 'us/law-data.js'), LAW_CALC = get('RORUSLawCalc', 'us/law-calc.js'), LAW_REL = .2;
  function numberOf(v) { return given(v) && typeof v !== 'boolean' && isFinite(+v) ? +v : null; }   /* a blank is a missing answer, not 0 */
  function lawEffect(s, monthly, a, A, m9) {
    if (!s.asOf || !LAW || !LAW_CALC) return null;
    var own = {}, k; for (k in a) own[k] = numberOf(a[k]);
    var c = LAW_CALC.compute(LAW, { age: numberOf(s.age), occ: numberOf(s.occ), monthly: monthly, st: s.us && typeof s.us === 'object' ? usText(s.us.st, 2) : null, a: own }, s.asOf);
    var used = Math.max(0, c.sum), l9 = usLoss('M9', m9);
    return { v: used ? pts(1 + used / (l9 * A)) : 0, used: used, change: c };
  }
  function usLoss(area, points) { return USCAL.C * USCAL.W[area] * Math.pow(2, (500 - points) / 100); }   /* yearly loss of an area as a share of income */
  /* the points the area would move if the amount were LAW_REL larger or smaller, whichever is more, inside 0–1000 */
  function lawErr(m9, e, A) {
    var share = e.used / A, l9 = usLoss('M9', m9 + e.v), shown = function (v) { return Math.max(0, Math.min(1000, v)); };
    return Math.max.apply(null, [LAW_REL, -LAW_REL].map(function (p) { return Math.abs(shown(m9 + e.v) - shown(m9 + e.v + pts(1 + p * share / l9))); }));
  }
  function lawResult(e, m9) { var c = e.change; return { asOf: c.asOf, sum: c.sum, used: e.used, over: m9 + e.v < 0, items: c.items, missing: c.missing, single: c.single }; }

  /* stage 1 input: {age, sex:'m'|'f', sido, sgg, occ, hours(0-4 weekly-hours band, workers only), house, income(만원/월), health, assets:{dep,stock,deriv,coin}(만원), housing, deposit(0 보증보험·1 1순위·2 선순위/깡통, 전세·반전세만), country:'KR'|'US', fx} */
  function stage1(s) { return firstStage(s).r; }
  /* {r: the result, m9: the M9 score before the rule changes, not rounded or clipped, lawV: their points}: stage 2 puts its
     own rule changes in from there. cut4: what rounding and the limit of 0–1000 took off M4; linked balances put it back before they
     take the first savings and investments out, so nothing of those answers is left */
  function firstStage(s) {
    /* every adjustment goes through add(), which also records it in trace[module] so the site can show
       "why is my transport score 565" step by step. The arithmetic is exactly the sum of the steps. */
    var m = {}, tr = {}, k, KR = s.country !== 'US';
    for (k in BASE) { m[k] = BASE[k]; tr[k] = [{ f: 'base', v: BASE[k] }]; }
    function add(mod, v, f, x) { if (!v) return; m[mod] += v; tr[mod].push({ f: f, v: r1(v), x: x }); }
    var e = ageEffect(s.age), ma = KR ? medAgeEffect(s.age) : usMedAgeEffect(s.age, s.sex);
    var ac = KR ? null : usAccAgeEffect(s.age, s.sex);
    for (k in e) if (!(k === 'M1' && ma) && !(k === 'M2' && ac)) add(k, e[k], 'age', +s.age || 40);
    if (ma) add('M1', ma.v, KR ? 'medAge' : 'usMedAge', ma);
    if (ac) add('M2', ac.v, 'usAccAge', ac);
    var fs = KR ? null : usFraudSexEffect(s.sex); if (fs) add('M6', fs.v, 'usFraudSex', fs);
    if (SEX[s.sex]) for (k in SEX[s.sex]) if (!(k === 'M1' && ma && ma.sex) && !(k === 'M2' && ac && ac.sex) && !(k === 'M6' && fs)) add(k, SEX[s.sex][k], 'sex', s.sex);   /* U.S. medical spending by age and sex already holds the M1 part */
    var su = KR ? suicideEffect(s.age, s.sex) : null; if (su) add('M8', su.v, 'suicide', su);
    var ue = KR ? null : usEffects(s.us);                           /* U.S. county figures replace the location-type guess */
    var de = s.regionCat == null ? districtEffect(s.sido, s.sgg) : null, hz = KR ? hazardEffect(s.sido, s.sgg) : null;
    if (de) { for (k in de.e) if (!(k === 'M7' && hz && hz.fire)) add(k, de.e[k], 'district', { sido: s.sido, sgg: s.sgg, level: de.level, src: de.src, years: de.years }); }
    else if (!ue) { var rc = s.regionCat != null ? s.regionCat : regionCat(s.sido, s.sgg); for (k in REGION) add(k, REGION[k][rc] || 0, 'regionType', { cat: rc, sido: s.sido, sgg: s.sgg }); }
    if (hz) add('M7', hz.v, 'hazard', hz);
    if (ue) { if (ue.hazard) add('M7', ue.hazard.v, 'usHazard', ue.hazard); if (ue.jobs) add('M4', ue.jobs.v, 'usJobs', ue.jobs);
      if (ue.health) add('M1', ue.health.v, 'usHealth', ue.health); if (ue.mind) add('M8', ue.mind.v, 'usMind', ue.mind); if (ue.air) add('M1', ue.air.v, 'usAir', ue.air); if (ue.airPm) add('M7', ue.airPm.v, 'usAirPm', ue.airPm); if (ue.crime) add('M6', ue.crime.v, 'usCrime', ue.crime); }
    var co = KR ? courtEffect(s.sido, s.sgg) : null; if (co) add('M9', co.v, 'court', co);
    var fe = KR ? fraudEffect(s.age, s.sido, s.sgg) : usAgeEffect('fraud', s.age); if (fe) add('M6', fe.v, KR ? 'fraud' : 'usFraudAge', fe);
    var re = KR ? roadEffect(s.age) : usAgeEffect('road', s.age); if (re) add('M3', re.v, KR ? 'roadAge' : 'usRoadAge', re);
    var he = healthEffect(s.sido, s.sgg); if (he) add('M1', he.v, 'medCost', he);
    var o = OCC[s.occ] || OCC[0];
    var we = KR ? workEffect(s.occ) : usOccEffect('injury', s.occ);   /* injury statistics replace the M2 column of OCC */
    if (we) add('M2', we.v, KR ? 'occInj' : 'usOccInj', we); else add('M2', o[0], 'occ', s.occ);
    var oj = KR ? null : usOccEffect('jobs', s.occ), occM4 = oj ? oj.v : o[2];   /* U.S. unemployment by kind of work replaces the M4 column */
    var or = KR ? null : usOccEffect('road', s.occ), om = KR ? null : usOccEffect('mind', s.occ);   /* and work driving and mental health by kind of work the M3 and M8 columns */
    if (or) add('M3', or.v, 'usOccRoad', or); else add('M3', o[1], 'occ', s.occ);
    if (oj) add('M4', oj.v, 'usOccJobs', oj); else add('M4', o[2], 'occ', s.occ);
    if (om) add('M8', om.v, 'usOccMind', om); else add('M8', o[3], 'occ', s.occ);
    var hw = KR ? hoursEffect(s.hours, s.occ) : null; if (hw) add('M8', hw.v, 'hours', hw);
    var h = HOUSE[s.house] || HOUSE[0], al = KR ? null : usAloneEffect(s.house);   /* U.S.: living alone or with others replaces the M8 column of HOUSE */
    if (al) add('M8', al.v, 'usAlone', al); else add('M8', h[0], 'house', s.house);
    var sp = KR ? null : usSpouseEffect(s.house); if (sp) add('M4', sp.v, 'usHouseJobs', sp); else add('M4', h[1], 'house', s.house);
    var income = Math.max(0, +s.income || 0);            /* monthly: 만원 (KR) or USD (US) */
    var fx = s.fx || 10000;                                 /* 만원 → KRW */
    var baseIncome = !KR ? (USCAL.id === 'US' ? Math.round(USC.meta.Yref / 12) : 4500) : CAL ? Math.round(CAL.meta.Yref / 12 / 10000) : 350;   /* neutral point: average wage */
    /* U.S.: a dollar buys less where prices are higher, so income is first divided by the state's price level (BEA regional price
       parities, U.S. = 1; s.us.p, limited to the range the states actually span) */
    var price = !KR && s.us && typeof s.us === 'object' ? usNum(s.us.p) : null, pUsed = price ? Math.max(.8, Math.min(1.25, price)) : 1;
    if (income > 0) add('M4', Math.max(-30, Math.min(25, 25 * Math.log2(income / pUsed / baseIncome))), 'income', price ? { income: income, ref: baseIncome, p: Math.round(pUsed * 1000) / 1000, st: usText(s.us.st, 2) } : { income: income, ref: baseIncome });
    var sh = KR ? null : usSelfHealthEffect(s.health), healthM1 = sh ? sh.v : HEALTH[s.health] || 0;
    if (sh) add('M1', sh.v, 'usSelfHealth', sh); else add('M1', HEALTH[s.health] || 0, 'health', s.health);
    var ae = assetEffect(income, s.assets, s.country); add('M4', ae.delta, 'assets', { months: Math.round(ae.months * 10) / 10, risky: Math.round(ae.risky * 100) });
    var months = ae.months, risky = ae.risky;
    var hs = HOUSING[s.housing] || HOUSING[0], te = KR ? tenureEffect(s.housing, s.deposit) : null;
    if (te) add('M5', te.v, 'tenure', te); else add('M5', hs[0], 'housing', s.housing);
    add('M4', hs[1], 'housing', s.housing);
    var A = Math.max(income * 12 * fx, KR ? 18000000 : 18000);
    var mc = KR ? null : macroEffect(s, null, A); if (mc && mc.loss) add('M4', pts(1 + mc.loss / A / usLoss('M4', m.M4)), 'macro', { loss: mc.loss });
    var iv = investEffect(s.assets, fx, A, m.M4, s.country); if (iv) add('M4', iv.v, 'invest', iv);
    var fi = KR ? null : usFinesEffect(s.us); if (fi) add('M9', fi.v, 'usFines', fi);
    var m9 = m.M9, la = KR ? null : lawEffect(s, given(s.income) ? +s.income : null, {}, A, m9);
    if (la) add('M9', la.v, 'law', { used: la.used, err: lawErr(m9, la, A) });
    var cut4 = m.M4 - clip(m.M4);                                    /* before finish(), which clips m itself */
    var r = finish(m, A, { stage: 1, months: Math.round(months * 10) / 10, risky: Math.round(risky * 100), assetDelta: ae.delta, investV: iv ? iv.v : 0, occM4: KR ? undefined : occM4, healthM1: KR ? undefined : healthM1,
      region: de ? de.level : ue ? 'us' : 'type', trace: tr }, tr, null, s.country);
    if (la) r.law = lawResult(la, m9);
    if (mc) r.macro = mc;
    return { r: r, m9: m9, lawV: la ? la.v : 0, cut4: cut4 };
  }

  /* stage 2 input: {credit(KR 0-1000 · US 300-850), annualIncome(만원), jobType(0 정규직·1 계약직·2 자영업·3 프리랜서·4 무직), tenure(years),
     loanBalance(만원), monthlyRepay(만원), visits(/yr), chronic(0|1|2), healthIns(bool), carIns(bool), deposits, invest, derivCoin (만원) …}
     Stage-2 answers replace the stage-1 guesses they overlap with (고용형태 → 직업의 돈 칸, 만성질환 → 스스로 본 건강,
     연결한 잔액 → 1단계 저축·투자), and every change is recorded in trace2 like stage 1. */
  var JOB = [10, -10, -15, -15, -35], CHRONIC = [10, -20, -45];
  /* credit score: Korea 0–1000 (KCB · NICE), neutral at 700, 5 points of credit score per engine point.
     U.S. 300–850 (FICO · VantageScore), neutral at the national average FICO Score (U.S. calibration, meta.creditRef);
     the step per engine point is scaled by the width of the range: 5 × (850 − 300) / 1000 = 2.75. */
  function creditScale(KR) {
    if (KR) return { min: 0, max: 1000, ref: 700, per: 5 };
    return { min: 300, max: 850, ref: USC && USC.meta && USC.meta.creditRef >= 300 && USC.meta.creditRef <= 850 ? USC.meta.creditRef : 715, per: 2.75 };
  }
  function given(v) { return v != null && v !== ''; }
  /* ---- U.S. Stage 2 steps — api/us/calib-data.js meta.stage2 (tools/us/us-calib.js stage2Tables). Each is the ratio of the
     person's group to everyone, mixed in by the share s of the area it speaks for, like the Stage 1 steps:
       usChronic     M1: out-of-pocket medical spending with 0–1 or 2+ treated chronic conditions ÷ the age group's (AHRQ MEPS);
                     takes the place of the self-rated health step.
       usCoverage    M1: out-of-pocket spending by insurance coverage ÷ the age group's (AHRQ MEPS).
       usWorkClass   M4: unemployment rate of private, government or self-employed workers ÷ the U.S. rate (BLS).
       usUI          M4: lost pay that unemployment insurance does not replace, covered or not ÷ everyone (U.S. DOL).
       usTenure      M4: job loss in three years at the length of service ÷ all workers (Farber, Displaced Workers Survey).
       usPriorCrash  M3: crashes in the next three years by crashes in the last three ÷ all drivers (California DMV).
       usCarIns      M3: crash costs an insurer does not pay, insured or not ÷ everyone (NHTSA, IRC). Approximate.
       usCredit      M4: card balances past due at the credit score ÷ all (Federal Reserve). Approximate; s is our assumption.
     A table that is missing or malformed gives no step. Blank answers give no step. */
  var US_S2_FIELDS = ['credit', 'annualIncome', 'workClass', 'tenure', 'deposits', 'invest', 'derivCoin', 'chronic2', 'coverage', 'carCover', 'accidents', 'uiCovered'];
  var KR_S2_FIELDS = ['credit', 'annualIncome', 'jobType', 'tenure', 'deposits', 'invest', 'derivCoin', 'loanBalance', 'monthlyRepay', 'visits', 'chronic', 'healthIns', 'carIns', 'pensionMonthly', 'employmentInsured', 'drivingScore', 'accidents', 'steps', 'screenHours', 'propertyOwned'];
  var COVERAGE = ['private', 'public', 'none', 'medicare', 'medicarePrivate', 'medicarePublic'], WORK_CLASS = ['private', 'government', 'self'];
  function usStage2() { var S = USC && USC.meta && USC.meta.stage2; return S && typeof S === 'object' && !Array.isArray(S) ? S : null; }
  function s2table(name) { var S = usStage2(), T = S && S[name]; return T && typeof T === 'object' && !Array.isArray(T) ? T : null; }
  function s2num(v) { if (!given(v) || typeof v === 'boolean') return null; var n = +v; return isFinite(n) ? n : null; }
  function s2pick(v, n) { var x = s2num(v); return x != null && x >= 0 && x < n && Math.floor(x) === x ? x : null; }   /* one of n choices */
  function s2frac(v) { return typeof v === 'number' && v > 0 && v < 1; }
  function s2step(rr, s, x, year) { if (usRatio(rr) == null || !(rr > 0) || !(s > 0 && s <= 1)) return null; x.v = r1(capped(pts(1 - s + s * rr))); x.rr = Math.round(rr * 10000) / 10000; x.s = s; x.year = year; return x; }
  function s2band(bands, at, closed) {                             /* the row whose range holds the value */
    if (!Array.isArray(bands)) return null;
    for (var i = 0; i < bands.length; i++) { var b = bands[i]; if (Array.isArray(b) && at >= b[0] && (closed ? at <= b[1] : at < b[1])) return b; }
    return null;
  }
  /* the names of the Stage 2 tables that are there: the site asks only for what can be scored */
  function s2Tables() { var S = usStage2(), out = [], k; if (S) for (k in S) if (k !== 'sources' && k !== 'sns' && s2table(k)) out.push(k); return out; }   /* sns is no form question */
  function usChronicEffect(age, c) {
    var T = s2table('chronic'), b = T && c != null ? s2band(T.bands, +age || 40, true) : null;
    return b ? s2step(b[2 + c], 1, { c: c }, T.year) : null;
  }
  function usCoverageEffect(age, code) {
    var T = s2table('coverage'); if (!T || code == null) return null;
    var old = (+age || 40) >= 65; if (code !== 2 && (code >= 3) !== old) return null;      /* Medicare answers are for 65 and over */
    var G = old ? T.over65 : T.under65, kind = COVERAGE[code];
    return G && typeof G === 'object' ? s2step(G[kind], 1, { kind: kind }, T.year) : null;
  }
  function usWorkClassEffect(wc) {
    var T = s2table('workClass'); if (!T || !T.rr || typeof T.rr !== 'object' || wc == null || wc > 2) return null;
    return s2step(T.rr[WORK_CLASS[wc]], USP.jobs.s, { wc: wc }, T.year);
  }
  function usUIEffect(covered) {
    var T = s2table('ui'); if (!T || covered == null) return null;
    var r = T.recipiency, p = T.replacement, c = T.covered; if (!s2frac(r) || !s2frac(p) || !(c > 0 && c <= 1) || r > c) return null;
    var everyone = 1 - p * r;                                      /* recipients are all covered workers */
    return s2step(covered ? (1 - p * r / c) / everyone : 1 / everyone, USP.jobs.s, { covered: !!covered }, T.year);
  }
  function usTenureEffect(years) {
    var T = s2table('tenure'); if (!T || years == null || years < 0) return null;
    var b = s2band(T.bands, years, false);
    return b ? s2step(b[2], USP.jobs.s, { years: years, approx: true }, T.year) : null;
  }
  function usPriorCrashEffect(n) {
    var T = s2table('priorCrash'); if (!T || !Array.isArray(T.rr) || n == null || n < 0) return null;
    var i = Math.min(3, Math.floor(n));
    return s2step(T.rr[i], 1, { n: i }, T.year);
  }
  function usCarInsEffect(code) {
    var T = s2table('carIns'); if (!T || code == null || code > 1) return null;
    var i = T.insurerShare, q = T.insuredRate; if (!s2frac(i) || !(q > i && q <= 1)) return null;
    return s2step(code === 0 ? (1 - i / q) / (1 - i) : 1 / (1 - i), 1, { insured: code === 0, approx: true }, T.year);
  }
  function usCreditEffect(score) {
    var T = s2table('credit'); if (!T || score == null) return null;
    var cs = creditScale(false), at = Math.max(cs.min, Math.min(cs.max, score)), b = s2band(T.bands, at, true);
    return b ? s2step(b[2], T.s, { score: at, approx: true, assumed: true }, T.year) : null;
  }
  /* SNS (spec §6) — the one exception to "only steps with a published figure" (operator decision 2026-12-21): not a public
     statistic but the change in the person's own record. sns = the six mind measures worked out on the device
     (site/assets/ror-mind.js forEngine), each { change, enough, level? }; limits in the U.S. calibration meta.stage2.sns.
     Item points = clamp(−c × bad-direction change, itemMin, itemMax); the bad direction is more use, night use, harsh words
     and burden signals, and less care and width. use · night also count how far the level is above a reference
     (max(0, level ÷ reference − 1)), only when the calibration and the screen time both give a level. For use the reference
     is 3 hours a day (papers and a press survey, tools/us/us-calib.js STAGE2.sns.level); night has none. x.over says the
     level counted. A measure that is not enough, or has no change, adds nothing. When all items together pass the total limits, every item is scaled by the same
     factor so they add up to the limit exactly; items are kept in tenths, so the trace adds up to the points applied.
     They move M8 a little and never leave the device on their own: r.shared is the result without them, and that is what
     is sent (serverPayload, the family, visitor-group and offer scripts). Offer conditions read r.shared.idx too. */
  var SNS_ITEMS = [['use', 'snsUse', 1, 'useMin'], ['night', 'snsNight', 1, 'nightShare'], ['harsh', 'snsHarsh', 1], ['burden', 'snsBurden', 1],
    ['care', 'snsCare', -1], ['width', 'snsWidth', -1]];
  function finite(v) { return typeof v === 'number' && isFinite(v); }
  function snsSteps(S, sns) {
    if (!S || !sns || typeof sns !== 'object') return [];
    var list = [], total = 0, i;
    for (i = 0; i < SNS_ITEMS.length; i++) {
      var it = SNS_ITEMS[i], x = sns[it[0]];
      if (!x || x.enough !== true || !finite(x.change)) continue;
      var bad = it[2] * x.change, ref = it[3] && S.level ? S.level[it[3]] : null;
      var above = finite(ref) && ref > 0 && finite(x.level) ? Math.max(0, x.level / ref - 1) : 0;
      bad += above;
      var tenths = Math.round(Math.max(S.itemMin, Math.min(S.itemMax, -S.c * bad)) * 10);
      if (!tenths) continue;
      list.push({ f: it[1], t: tenths, change: x.change, over: above > 0 }); total += tenths;
    }
    var lo = Math.round(S.totalMin * 10), hi = Math.round(S.totalMax * 10), bound = total < lo ? lo : total > hi ? hi : total;
    if (bound !== total) {
      /* out of bounds: every item, positive or negative, is scaled by the same factor bound ÷ total */
      var k = bound / total, left = bound, iMin = Math.round(S.itemMin * 10), iMax = Math.round(S.itemMax * 10);
      list.forEach(function (s) { s.t = Math.round(s.t * k); left -= s.t; });
      /* the few tenths lost to rounding go to items that still have room inside their own limits */
      for (i = list.length - 1; i >= 0 && left; i--) {
        var to = Math.max(iMin, Math.min(iMax, list[i].t + left)); left -= to - list[i].t; list[i].t = to;
      }
    }
    return list.filter(function (s) { return s.t; }).map(function (s) {
      var x = { change: s.change, own: true };
      if (s.over) x.over = true;
      return { f: s.f, v: s.t / 10, x: x };
    });
  }
  function usSns(S, sns, add) {
    var list = snsSteps(S, sns);
    list.forEach(function (s) { add('M8', s.v, s.f, s.x); });
    return list.length > 0;
  }
  /* the result as if no SNS step had applied: area indices, order, shares, and the overall index with its band, worked out
     by finish() itself on copies. Offer conditions read this total (site/assets/ror-offers.js), so the SNS steps never
     decide which offers a person sees. */
  function withoutSns(noSns, A, trace, tr2, country) {
    var c = {}, k, t2 = {}; for (k in noSns) c[k] = noSns[k];
    for (k in tr2) t2[k] = tr2[k].filter(function (s) { return !/^sns/.test(s.f); });
    var f = finish(c, A, {}, trace, t2, country);
    return { mi: f.mi, top: f.top, shares: f.shares, idx: f.idx, idxLo: f.idxLo, idxHi: f.idxHi };
  }
  /* The answers about filing, a spouse's pay, a Marketplace plan and gasoline (M9) and about variable-rate debt (M4) count
     in their area and in the overall index on this device only. With any of them the result is worked out a second time as if none had been given, and that is what leaves
     it: r.shared is its result without SNS steps, r.shared.out its overall index as before (SNS counted). */
  function stage2(s1, s2) {
    var r = secondStage(s1, s2), old = s1.country === 'US' ? withoutOwnAnswers(s2) : null; if (!old) return r;
    var before = secondStage(s1, old), sh = before.shared || before;
    r.shared = { mi: sh.mi, top: sh.top, shares: sh.shares, idx: sh.idx, idxLo: sh.idxLo, idxHi: sh.idxHi, out: { idx: before.idx, idxLo: before.idxLo, idxHi: before.idxHi } };
    return r;
  }
  /* the second-stage answers less the new ones; null when there are none */
  function withoutOwnAnswers(s2) {
    var F = (LAW_CALC ? LAW_CALC.FIELDS : []).concat('floatLoan'), old = {}, k, found = false;
    for (k in s2) { if (F.indexOf(k) < 0) old[k] = s2[k]; else if (given(s2[k])) found = true; }
    return found ? old : null;
  }
  function secondStage(s1, s2) {
    var one = firstStage(s1), r1s = one.r, m = {}, k, tr2 = {}, noSns = null, law = null, macro = null; for (k in r1s.m) m[k] = r1s.m[k];
    function add(mod, v, f, x) { if (!v) return; m[mod] += v; (tr2[mod] = tr2[mod] || []).push({ f: f, v: r1(v), x: x }); }
    var fx = s1.fx || 10000, KR = s1.country !== 'US';
    var annual = +s2.annualIncome > 0 ? +s2.annualIncome : (+s1.income || 0) * 12;   /* 만원 */
    var monthly = annual / 12;
    var A = Math.max(annual * fx, KR ? 18000000 : 18000);
    /* connected balances replace the self-reported savings/investments of stage 1 */
    if (given(s2.deposits) || given(s2.invest) || given(s2.derivCoin)) {
      m.M4 += one.cut4;                                            /* the score as it was: out of the rounded or limited one they would take too much or too little */
      var dc = +s2.derivCoin || 0, a2 = { dep: +s2.deposits || 0, stock: +s2.invest || 0, deriv: dc / 2, coin: dc / 2 };
      var ae2 = assetEffect(monthly, a2, s1.country); add('M4', ae2.delta - (r1s.assetDelta || 0), 'assets2', { months: Math.round(ae2.months * 10) / 10 });
      var iv2 = investEffect(a2, fx, A, m.M4 - (r1s.investV || 0), s1.country);
      add('M4', (iv2 ? iv2.v : 0) - (r1s.investV || 0), 'invest2', iv2 || { loss: 0 });
    }
    if (KR) {
    var cs = creditScale(KR), cr = given(s2.credit) && isFinite(+s2.credit) ? Math.max(cs.min, Math.min(cs.max, +s2.credit)) : null;
    if (cr != null) add('M4', Math.max(-40, Math.min(25, (cr - cs.ref) / cs.per)), 'credit', { score: cr });
    var dsr = monthly > 0 ? (+s2.monthlyRepay || 0) / monthly : 0;
    if (given(s2.monthlyRepay)) add('M4', lerp([[0, 5], [0.2, -10], [0.3, -25], [0.4, -40], [0.6, -60]], dsr), 'dsr', { dsr: Math.round(dsr * 100) });
    if (annual > 0 && (+s2.loanBalance || 0) / annual > 3) add('M4', -15, 'debt', { ratio: Math.round((+s2.loanBalance || 0) / annual * 10) / 10 });
    if (given(s2.jobType) && JOB[s2.jobType] != null) { var occM4 = typeof r1s.occM4 === 'number' ? r1s.occM4 : (OCC[s1.occ] || OCC[0])[2]; add('M4', JOB[s2.jobType] - occM4, 'jobType', { jt: +s2.jobType, replaced: occM4 }); }
    if (given(s2.tenure)) add('M4', Math.min(10, +s2.tenure || 0) * 2, 'jobYears', { years: +s2.tenure });
    if (given(s2.visits)) { var v = +s2.visits || 0; add('M1', v <= 2 ? 5 : v <= 6 ? 0 : v <= 12 ? -10 : -25, 'visits', { n: v }); }
    if (given(s2.chronic) && CHRONIC[s2.chronic] != null) { var hOld = typeof r1s.healthM1 === 'number' ? r1s.healthM1 : HEALTH[s1.health] || 0; add('M1', CHRONIC[s2.chronic] - hOld, 'chronic', { c: +s2.chronic, replaced: hOld }); }
    if (s2.healthIns) add('M1', 15, 'healthIns', true);
    if (s2.carIns) add('M3', 12, 'carIns', true);
    if (+s2.pensionMonthly > 0) add('M4', Math.min(12, (+s2.pensionMonthly) / (Math.max(1, monthly)) * 40), 'pension', { monthly: +s2.pensionMonthly });
    if (s2.employmentInsured) add('M4', 8, 'empIns', true);
    if (+s2.drivingScore > 0) add('M3', Math.max(-30, Math.min(25, ((+s2.drivingScore) - 70) * 1.2)), 'driving', { score: +s2.drivingScore });
    if (+s2.accidents > 0) add('M3', -Math.min(45, (+s2.accidents) * 15), 'accidents', { n: +s2.accidents });
    if (+s2.steps > 0) add('M1', Math.max(-10, Math.min(15, ((+s2.steps) - 6000) / 400)), 'steps', { n: +s2.steps });
    if (+s2.screenHours > 0) add('M8', -Math.max(0, Math.min(20, ((+s2.screenHours) - 4) * 4)), 'screen', { h: +s2.screenHours });
    if (s2.propertyOwned) add('M5', 6, 'owned', true);
    } else {
      /* U.S.: only steps with a published figure. The older hand-set fields (and their saved answers) are not read.
         The one exception is SNS (operator decision 2026-12-21, snsSteps above): the person's own record, applied last. */
      macro = macroAgain(s1, s2, r1s, A, m, add);
      var age = +s1.age || 40, occ1 = +s1.occ || 0, wc = s2pick(s2.workClass, 4), cc = s2pick(s2.carCover, 3);
      var works = wc != null ? wc !== 3 : !(occ1 >= 11 && occ1 <= 14);   /* student · homemaker · job hunting · retired */
      var e2 = usCreditEffect(s2num(s2.credit)); if (e2) add('M4', e2.v, 'usCredit', e2);
      if (works) {
        e2 = occ1 === 8 || occ1 === 9 ? null : usWorkClassEffect(wc); if (e2) add('M4', e2.v, 'usWorkClass', e2);   /* self-employed and public work are already in the Stage 1 step */
        e2 = usTenureEffect(s2num(s2.tenure)); if (e2) add('M4', e2.v, 'usTenure', e2);
        e2 = usUIEffect(s2pick(s2.uiCovered, 2)); if (e2) add('M4', e2.v, 'usUI', e2);
      }
      e2 = usChronicEffect(age, s2pick(s2.chronic2, 2));
      if (e2) { var hWas = typeof r1s.healthM1 === 'number' ? r1s.healthM1 : HEALTH[s1.health] || 0; e2.replaced = hWas; add('M1', e2.v - hWas, 'usChronic', e2); }
      e2 = usCoverageEffect(age, s2pick(s2.coverage, 6)); if (e2) add('M1', e2.v, 'usCoverage', e2);
      if (cc !== 2) {                                              /* 2: does not drive */
        e2 = usCarInsEffect(cc); if (e2) add('M3', e2.v, 'usCarIns', e2);
        e2 = usPriorCrashEffect(s2num(s2.accidents)); if (e2) add('M3', e2.v, 'usPriorCrash', e2);
      }
      if (r1s.law) {                                               /* the rule changes again with these answers, in place of the first ones; the same points are no step */
        m.M9 = one.m9; law = lawEffect(s1, annual > 0 ? annual / 12 : given(s1.income) ? +s1.income : null, s2, A, m.M9); m.M9 += one.lawV;
        if (law.v !== one.lawV) add('M9', law.v - one.lawV, 'law2', { used: law.used, err: lawErr(one.m9, law, A) });
      }
      /* last, after every published-figure step: noSns = the module points of every step but SNS */
      var SN = s2table('sns');
      if (SN && s2.sns) { noSns = {}; for (k in m) noSns[k] = m[k]; if (!usSns(SN, s2.sns, add)) noSns = null; }
      dsr = 0;
    }
    /* how much of the Stage 2 form was filled in: a yes/no box counts only when ticked (a "no" is stored like a blank) */
    var FIELDS = KR ? KR_S2_FIELDS : US_S2_FIELDS, filled = 0;
    for (var fi = 0; fi < FIELDS.length; fi++) { var fv = s2[FIELDS[fi]]; if (given(fv) && fv !== false) filled++; }
    var r = finish(m, A, { stage: 2, dsr: Math.round(dsr * 100), filled: filled, fields: FIELDS.length }, r1s.trace, tr2, s1.country);
    r.stage1Idx = r1s.idx; r.trace = r1s.trace; r.trace2 = tr2; r.m1 = r1s.m;   /* stage-1 steps, stage-2 changes, and the stage-1 module scores */
    if (law) r.law = lawResult(law, one.m9);
    if (macro) r.macro = macro;
    if (noSns) r.shared = withoutSns(noSns, A, r1s.trace, tr2, s1.country);   /* only when an SNS step applied */
    return r;
  }

  function bucket(share) { var p = share * 100; return p < 10 ? '0-10%' : p < 20 ? '10-20%' : p < 30 ? '20-30%' : p < 50 ? '30-50%' : '50%+'; }
  function ageBand(age) { age = +age || 0; return age < 25 ? '15-24' : age < 35 ? '25-34' : age < 45 ? '35-44' : age < 55 ? '45-54' : age < 65 ? '55-64' : age < 75 ? '65-74' : age < 85 ? '75-84' : '85+'; }
  /* the U.S. state or territory found from the ZIP code on the device; '' when only an area type was given (2026-12-26) */
  function stateOf(s1) { var st = s1.country === 'US' && s1.us && s1.us.st; return /^[A-Z]{2}$/.test(st || '') ? st : ''; }
  var OCC_GROUP = ['office', 'professional', 'it', 'sales', 'education', 'care', 'field', 'driving', 'self', 'public', 'creative', 'student', 'home', 'jobless', 'retired'];
  /* the only payload the server may keep (business plan §4.5) */
  /* the SNS part of M8 stays on the device (spec §6, 2026-12-21): the area indices and factors come from r.shared (the
     result without SNS steps) when there is one; the overall index is the one the device worked out. The answers of the rule
     changes count in nothing that is sent, the overall index included: r.shared.out is that index without them (2026-12-24) */
  function serverPayload(token, s1, r) {
    var sh = r.shared || r, total = sh.out || r;
    var factors = sh.top.map(function (k) { return { aru: k, share_bucket: bucket(sh.shares[k]), controllable: k === 'M3' || k === 'M4' || k === 'M1' }; });
    var mods = {}; for (var k in sh.mi) mods[k] = sh.mi[k];
    return { token: token, stage: r.stage, index_total: total.idx, index_modules: mods, index_band_95: [total.idxLo, total.idxHi], factors: factors,
      cohort_key: { country: s1.country || 'KR', age_band: ageBand(s1.age), region: stateOf(s1),   /* never a Korean 시·도: staywith.tech takes no Korean address (2026-12-08) */ occ: OCC_GROUP[s1.occ] || 'office' },
      data_completeness: r.stage === 2 && r.fields > 0 && r.filled >= 0 ? Math.round((0.45 + 0.40 * Math.min(1, r.filled / r.fields)) * 100) / 100 : 0.45, source_mode: r.stage === 2 ? 'secure' : 'local', versions: { engine: VERSION } };
  }

  var TABLES = { AGE: AGE, SEX: SEX, REGION: REGION, OCC: OCC, HOUSE: HOUSE, HEALTH: HEALTH, HOUSING: HOUSING };
  return { VERSION: VERSION, BASE: BASE, W: W, T: T, gradeOf: gradeOf, TABLES: TABLES, KR_REGIONS: KR_REGIONS, regionList: regionList, regionCat: regionCat, districtEffect: districtEffect, fraudEffect: fraudEffect, roadEffect: roadEffect, healthEffect: healthEffect, workEffect: workEffect, hoursEffect: hoursEffect, stage1: stage1, stage2: stage2, burden: burden, shares: shares, weights: weights, baseline: baseline, CAL: CAL, medAgeEffect: medAgeEffect, suicideEffect: suicideEffect, tenureEffect: tenureEffect, disasterEffect: disasterEffect, usEffects: usEffects, courtEffect: courtEffect, hazardEffect: hazardEffect, investEffect: investEffect, snsSteps: snsSteps, serverPayload: serverPayload, REL: REL, US_S2_FIELDS: US_S2_FIELDS, s2Tables: s2Tables, ageBand: ageBand, bucket: bucket };
});
