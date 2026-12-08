/* ROR Labs — 기상특보(경보) 자동 알림.
   Every 10 minutes: 기상청 WthrWrnInfoService/getPwnStatus → warnings in effect (t6 text) → keep 경보 only (no 주의보,
   no sea areas) → match the areas against each subscriber's registered places (시·도 / 시·군·구, topic 'risk') → push.
   Limits: the same warning is sent to a person once; at most 2 alerts per person per KST day.
   Key: DATA_GO_KR_KEY (공공데이터포털 일반 인증키). Without it the module stays off.
   State (api_data/wrn-state.json): per subscription id → {day, n, sent:{eventKey: ts}}; nothing else. */
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const MAX_PER_DAY = 2, FAMILY_MAX_PER_DAY = 3, EVERY_MS = 10 * 60 * 1000;
const SIDO = { 서울: '서울특별시', 서울특별시: '서울특별시', 부산: '부산광역시', 부산광역시: '부산광역시', 대구: '대구광역시', 대구광역시: '대구광역시', 인천: '인천광역시', 인천광역시: '인천광역시',
  광주: '광주광역시', 광주광역시: '광주광역시', 대전: '대전광역시', 대전광역시: '대전광역시', 울산: '울산광역시', 울산광역시: '울산광역시', 세종: '세종특별자치시', 세종특별자치시: '세종특별자치시',
  경기: '경기도', 경기도: '경기도', 강원: '강원특별자치도', 강원도: '강원특별자치도', 강원특별자치도: '강원특별자치도', 충북: '충청북도', 충청북도: '충청북도', 충남: '충청남도', 충청남도: '충청남도',
  전북: '전북특별자치도', 전라북도: '전북특별자치도', 전북특별자치도: '전북특별자치도', 전남: '전라남도', 전라남도: '전라남도', 경북: '경상북도', 경상북도: '경상북도', 경남: '경상남도', 경상남도: '경상남도',
  제주: '제주특별자치도', 제주도: '제주특별자치도', 제주특별자치도: '제주특별자치도' };
/* 기상청 특보구역 that are not plain 시·군 names → 시·군·구 (sido fixed by the surrounding token) */
const ZONES = {
  서울특별시: { 서울동남권: ['강남구', '서초구', '송파구', '강동구'], 서울동북권: ['성동구', '광진구', '동대문구', '중랑구', '성북구', '강북구', '도봉구', '노원구'],
    서울서남권: ['양천구', '강서구', '구로구', '금천구', '영등포구', '동작구', '관악구'], 서울서북권: ['종로구', '중구', '용산구', '은평구', '서대문구', '마포구'] },
  강원특별자치도: { 강원북부산지: ['고성군', '속초시', '양양군', '인제군'], 강원중부산지: ['강릉시', '평창군', '홍천군'], 강원남부산지: ['동해시', '삼척시', '정선군', '태백시'],
    강원북부동해안: ['고성군', '속초시', '양양군'], 강원중부동해안: ['강릉시'], 강원남부동해안: ['동해시', '삼척시'] },
  경상북도: { 경북북동산지: ['봉화군', '영양군', '울진군'], 경북북부동해안: ['울진군', '영덕군'], 경북남부동해안: ['포항시', '경주시'], '울릉도.독도': ['울릉군'] },
  제주특별자치도: { 제주도북부: ['제주시'], 제주도남부: ['서귀포시'], 제주도동부: ['제주시', '서귀포시'], 제주도서부: ['제주시', '서귀포시'], 제주도산지: ['제주시', '서귀포시'], 추자도: ['제주시'] },
  인천광역시: { 서해5도: ['옹진군'], 강화: ['강화군'], 옹진: ['옹진군'] },
  전라남도: { '흑산도.홍도': ['신안군'], '거문도.초도': ['여수시'] }
};
/* top-level tokens that carry their own province */
const ZONE_SIDO = { 서울동남권: '서울특별시', 서울동북권: '서울특별시', 서울서남권: '서울특별시', 서울서북권: '서울특별시', '울릉도.독도': '경상북도', 서해5도: '인천광역시', '흑산도.홍도': '전라남도', '거문도.초도': '전라남도' };
const SEA = /바다|해상|앞바다|먼바다/;
const TIPS = {
  호우: ['하천·계곡·지하차도에 가까이 가지 마세요. 침수 우려가 있는 곳의 차량은 옮겨 두세요.', 'Keep away from rivers, valleys and underpasses; move cars out of low ground.'],
  대설: ['차량 운행을 줄이고, 비닐하우스·약한 지붕의 눈을 미리 치우세요.', 'Drive less and clear snow off weak roofs and greenhouses.'],
  강풍: ['간판·공사장 근처를 피하고, 창문과 베란다 물건을 고정하세요.', 'Avoid signs and building sites; secure windows and balcony items.'],
  태풍: ['외출을 삼가고, 창문을 고정하고, 저지대·해안가에서 떨어지세요.', 'Stay in, secure windows and keep away from low ground and the coast.'],
  폭염: ['낮 12~5시 야외 활동을 피하고, 물을 자주 드세요. 어르신께 안부를 전해 주세요.', 'Avoid outdoor work 12–5pm, drink water often and check on older people.'],
  한파: ['외출할 땐 보온에 신경 쓰고, 수도관 동파를 막아 두세요.', 'Dress warmly and protect water pipes from freezing.'],
  건조: ['산·논밭 근처에서 불씨를 조심하세요.', 'Be careful with any flame near hills and fields.'],
  황사: ['외출을 줄이고, 나갈 땐 보건용 마스크를 쓰세요.', 'Go out less and wear a KF mask outside.'],
  폭풍해일: ['해안가·방파제에서 멀리 떨어지세요.', 'Keep well away from the shore and sea walls.'],
  지진해일: ['해안가에서 즉시 높은 곳으로 대피하세요.', 'Move to high ground away from the coast now.']
};
const SHORT = { 서울특별시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주', 대전광역시: '대전', 울산광역시: '울산', 세종특별자치시: '세종',
  경기도: '경기', 강원특별자치도: '강원', 충청북도: '충북', 충청남도: '충남', 전북특별자치도: '전북', 전라남도: '전남', 경상북도: '경북', 경상남도: '경남', 제주특별자치도: '제주' };

/* English names for the kinds parse() keeps (풍랑 is sea only, kept for completeness); another kind keeps its Korean name */
const KIND_EN = { 호우: 'Heavy rain', 대설: 'Heavy snow', 강풍: 'Strong wind', 풍랑: 'High seas', 태풍: 'Typhoon', 폭염: 'Heat wave', 한파: 'Cold wave',
  건조: 'Dry air', 황사: 'Yellow dust', 폭풍해일: 'Storm surge', 지진해일: 'Tsunami' };

const tipOf = (kind, en) => (TIPS[kind] || ['', ''])[en ? 1 : 0];
const kindEn = kind => KIND_EN[kind] || kind;
/* the notification tag: a later push with the same tag replaces the earlier one on the device, so a family push carries
   its sender (a short hash, not the account key) and never replaces an own-place push or another member's */
const ownTag = p => 'wrn-' + p.w.kind;
const familyTag = p => 'wrn-fam-' + p.w.kind + '-' + (p.src || '');
const shortHash = text => crypto.createHash('sha256').update(String(text)).digest('hex').slice(0, 8);
const placeName = pl => pl.sgg ? SHORT[pl.sido] + ' ' + pl.sgg : SHORT[pl.sido];

/* split "a, b(c, d), e" at top-level commas */
function splitTop(s) { const out = []; let depth = 0, cur = ''; for (const ch of s) { if (ch === '(') depth++; if (ch === ')') depth--; if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim()) out.push(cur.trim()); return out; }
const stem = n => String(n).replace(/(특별자치시|특별자치도|특별시|광역시)$/, '').replace(/(시|군|구)$/, '');

/* "o 호우경보 : 서울, 경기도(가평, 양평)\no 강풍주의보 : ..." → [{kind:'호우', name:'호우경보', areas:[{sido, parts|null, zone}]}] (경보 only) */
function parse(text) {
  const lines = []; String(text || '').replace(/\r/g, '').split('\n').forEach(l => { l = l.trim(); if (!l) return; if (/^o\s/.test(l) || !lines.length) lines.push(l.replace(/^o\s*/, '')); else lines[lines.length - 1] += ' ' + l; });
  const out = [];
  lines.forEach(l => {
    const m = l.match(/^(\S+?)(경보|주의보)\s*:\s*(.+)$/); if (!m || m[2] !== '경보') return;
    const kind = m[1], areas = [];
    if (kind === '풍랑') return;                                   /* sea only */
    splitTop(m[3]).forEach(tok => {
      tok = tok.replace(/\s+/g, ''); if (!tok || SEA.test(tok)) return;
      const p = tok.match(/^([^()]+)\(([^)]*)\)$/);
      const head = p ? p[1] : tok, parts = p ? p[2].split(',').map(s => s.trim()).filter(Boolean).filter(s => !SEA.test(s)) : null;
      if (SIDO[head]) areas.push({ sido: SIDO[head], parts: parts && parts.length ? parts : null });
      else if (ZONE_SIDO[head]) areas.push({ sido: ZONE_SIDO[head], parts: [head] });
      else areas.push({ sido: null, parts: [head] });              /* unknown top-level token: matched by name below */
    });
    if (areas.length) out.push({ kind: kind, name: kind + '경보', areas: areas });
  });
  return out;
}

/* does area {sido, parts} cover place {sido, sgg}? → null | {exact:bool} */
function covers(area, place) {
  if (area.sido && area.sido !== place.sido) {
    return null;
  }
  if (!area.sido) {                                                /* bare name like "울릉도.독도" not in tables: try as 시·군 name anywhere */
    return area.parts.some(z => place.sgg && stem(z.replace(/(평지|산지)$/, '')) === stem(place.sgg)) ? { exact: true } : null;
  }
  if (!area.parts) return { exact: true };                         /* whole province */
  let unknown = false;
  for (const z of area.parts) {
    const zone = (ZONES[area.sido] || {})[z];
    if (zone) { if (place.sgg && zone.includes(place.sgg)) return { exact: true }; continue; }
    const base = z.replace(/(평지|산지)$/, '');
    if (place.sgg && (base === place.sgg || stem(base) === stem(place.sgg))) return { exact: true };
    const isPlaceName = /^[가-힣]{1,4}$/.test(base) && !/권|북부|남부|동부|서부|중부|동해안/.test(base);
    if (!isPlaceName) unknown = true;                              /* a regional zone we cannot map → whole province, marked "일부" */
  }
  return unknown ? { exact: false } : null;
}

/* a 경보 at a family member's home → the other members' devices (family: alertSources/alertTargets from family.js) */
function planFamily(warnings, subs, family) {
  const out = [], byId = new Map(subs.map(s => [s.id, s]));
  family.alertSources().forEach(src => {
    const targets = family.alertTargets(src.key).map(id => byId.get(id)).filter(Boolean);
    if (!targets.length) return;
    const homes = [];
    src.pushIds.forEach(id => { const s = byId.get(id); if (s) (s.places || []).forEach(pl => { if (pl.role === 'home') homes.push(pl); }); });
    const srcTag = shortHash(src.key);
    warnings.forEach(w => w.areas.forEach(a => homes.forEach(pl => {
      const c = covers(a, pl); if (!c) return;
      const key = 'fam|' + w.name + '|' + (a.sido || '') + '|' + (a.parts || []).join(',') + '|' + src.key;
      targets.forEach(t => { if (!out.some(o => o.id === t.id && o.key === key)) out.push({ id: t.id, lang: t.lang, key: key, w: w, place: pl, exact: c.exact, from: src.name, src: srcTag, fam: true }); });
    })));
  });
  return out;
}
/* not exact: the warning is on a zone of the province that could not be mapped, so it may not reach the home itself */
function familyMessage(p) {
  const en = p.lang === 'en', tip = tipOf(p.w.kind, en), where = placeName(p.place), exact = p.exact !== false, area = SHORT[p.place.sido], at = p.place.sgg ? where : '';
  if (en) {
    const k = kindEn(p.w.kind), a = k.toLowerCase();
    return { t: k + ' warning · family ' + p.from, b: exact ? 'A ' + a + ' warning is in effect at your family member ' + p.from + "'s home (" + where + '). ' + tip
      : 'A ' + a + ' warning is in effect in parts of ' + area + ', where your family member ' + p.from + "'s home is" + (at ? ' (' + at + ')' : '') + '. ' + tip };
  }
  return { t: p.w.name + ' · 가족 ' + p.from, b: exact ? '가족 ' + p.from + '의 집(' + where + ')에 ' + p.w.name + '가 발효 중이에요. ' + tip
    : '가족 ' + p.from + '의 집' + (at ? '(' + at + ')' : '') + '이 있는 ' + area + ' 일부 지역에 ' + p.w.name + '가 발효 중이에요. ' + tip };
}
function message(p) {
  const en = p.lang === 'en', tip = tipOf(p.w.kind, en);
  const where = placeName(p.place) + (p.exact ? '' : (en ? ' (parts)' : ' 일부'));
  const role = { home: en ? 'home' : '집', work: en ? 'work' : '직장' }[p.place.role] || (en ? 'saved place' : '등록한 장소');
  return en ? { t: kindEn(p.w.kind) + ' warning · ' + where, b: 'A ' + kindEn(p.w.kind).toLowerCase() + ' warning is in effect where your ' + role + ' is. ' + tip }
    : { t: p.w.name + ' · ' + where, b: '등록한 ' + role + ' 지역에 ' + p.w.name + '가 발효 중이에요. ' + tip };
}

function init(dataDir, push, key, log, family, week) {
  log = log || console.log;
  const SFILE = path.join(dataDir, 'wrn-state.json');
  let state = {}; try { state = JSON.parse(fs.readFileSync(SFILE, 'utf8')); } catch (e) { state = {}; }
  const status = { enabled: !!key, lastPoll: null, lastError: null, lastTmFc: null, active: [], sent: 0, skippedCap: 0 };
  function save() { fs.writeFile(SFILE + '.tmp', JSON.stringify(state), () => fs.rename(SFILE + '.tmp', SFILE, () => {})); }
  function kstDay(t) { return new Date((t || Date.now()) + 9 * 3600e3).toISOString().slice(0, 10); }

  /* who would get what, without sending */
  function plan(warnings) {
    const out = [];
    push.list().forEach(sub => {
      if (!sub.topics || !sub.topics.risk) return;
      warnings.forEach(w => w.areas.forEach(a => sub.places.forEach(pl => {
        const c = covers(a, pl); if (!c) return;
        const key = w.name + '|' + (a.sido || '') + '|' + (a.parts || []).join(',');
        if (!out.some(o => o.id === sub.id && o.key === key)) out.push({ id: sub.id, lang: sub.lang, key: key, w: w, place: pl, exact: c.exact });
      })));
    });
    return out;
  }
  /* shared by both: one state entry per device (prefix keeps own-place and family counts apart) */
  async function deliverWith(items, dry, prefix, cap, compose, tagOf) {
    const now = Date.now(), day = kstDay(now), res = { matched: items.length, sent: 0, dup: 0, cap: 0, failed: 0 };
    for (const p of items) {
      const sk = prefix + p.id;
      const st = state[sk] = state[sk] && state[sk].day === day ? state[sk] : { day: day, n: 0, sent: (state[sk] || {}).sent || {} };
      /* forget events older than 3 days */
      for (const k in st.sent) if (now - st.sent[k] > 3 * 864e5) delete st.sent[k];
      if (st.sent[p.key]) { res.dup++; continue; }
      if (st.n >= cap) { res.cap++; status.skippedCap++; continue; }
      if (dry) { res.sent++; continue; }
      const m = compose(p), r = await push.deliver(p.id, { t: m.t, b: m.b, u: p.lang === 'en' ? '/' : 'https://rorlabs.ai/ko/', tag: tagOf(p), topic: 'risk' }, 6 * 3600);
      if (r === 'sent') {
        st.n++; st.sent[p.key] = now; res.sent++; status.sent++;
        /* the weekly summary remembers what was sent (week.js): warning name, place, family or not, title */
        if (week) week.record(p.id, { k: p.w.name, a: p.fam ? p.from : placeName(p.place), fam: !!p.fam, t: m.t });
      } else res.failed++;
    }
    if (!dry) save();
    return res;
  }
  const deliverPlan = (items, dry) => deliverWith(items, dry, '', MAX_PER_DAY, message, ownTag);
  const deliverFamily = (items, dry) => deliverWith(items, dry, 'fam:', FAMILY_MAX_PER_DAY, familyMessage, familyTag);
  async function poll() {
    if (!key) return;
    try {
      const url = 'https://apis.data.go.kr/1360000/WthrWrnInfoService/getPwnStatus?serviceKey=' + encodeURIComponent(key) + '&pageNo=1&numOfRows=10&dataType=JSON';
      const r = await fetch(url); const j = await r.json();
      const hd = j && j.response && j.response.header; if (!hd || (hd.resultCode !== '00' && hd.resultCode !== '03')) throw new Error('KMA ' + (hd ? hd.resultCode + ' ' + hd.resultMsg : r.status));
      const items = (((j.response.body || {}).items || {}).item) || [];
      const it = Array.isArray(items) ? items[0] : items;
      const warnings = it ? parse(it.t6) : [];
      status.lastPoll = new Date().toISOString(); status.lastTmFc = it ? String(it.tmFc) : null; status.lastError = null;
      status.active = warnings.map(w => ({ name: w.name, areas: w.areas.map(a => (a.sido ? SHORT[a.sido] : '') + (a.parts ? '(' + a.parts.join(',') + ')' : '')) }));
      if (warnings.length) {
        const res = await deliverPlan(plan(warnings), false); if (res.matched) log('wrn: ' + JSON.stringify(res));
        if (family) { const fr = await deliverFamily(planFamily(warnings, push.list(), family), false); if (fr.matched) log('wrn family: ' + JSON.stringify(fr)); }
      }
    } catch (e) { status.lastError = String(e.message || e); log('wrn poll failed: ' + status.lastError); }
  }
  if (key) { setTimeout(poll, 30 * 1000); setInterval(poll, EVERY_MS); }
  /* admin dry run: parse a sample text and report who would be alerted — nothing is sent, no state is written */
  async function dryRun(text) {
    const warnings = parse(text), items = plan(warnings);
    const res = await deliverPlan(items, true);
    return { warnings: warnings, wouldSend: res, sample: items.slice(0, 5).map(p => Object.assign({ place: p.place, exact: p.exact }, message(p))) };
  }
  return { status: () => status, poll: poll, dryRun: dryRun, deliverPlan: deliverPlan, deliverFamily: deliverFamily };
}

module.exports = { init: init, parse: parse, covers: covers, planFamily: planFamily, familyMessage: familyMessage, message: message, ownTag: ownTag, familyTag: familyTag };
