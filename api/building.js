/* ROR Labs — building check (이 건물 확인). The server only relays; nothing is logged or stored.
   GET /api/building/search?q=<주소·건물명>        → 도로명주소 API (juso.go.kr) candidates with 법정동코드·번지
   GET /api/building/info?adm=<10자리>&bun=&ji=&mt= → 건축HUB 건축물대장 표제부 (주용도·구조·층수·사용승인일·내진설계)
   The client sends an address or lot number, never the user's coordinates. Answers are cached in memory for 24 h.
   Keys: JUSO_KEY (juso 승인키), DATA_GO_KR_KEY (data.go.kr 일반키). */
'use strict';

function init(jusoKey, goKey) {
  const cache = new Map(), TTL = 24 * 60 * 60 * 1000, MAX = 3000;
  function remember(k, v) { if (cache.size >= MAX) cache.delete(cache.keys().next().value); cache.set(k, { at: Date.now(), v: v }); return v; }
  function recall(k) { const h = cache.get(k); return h && Date.now() - h.at < TTL ? h.v : null; }

  async function search(q) {
    if (!jusoKey) return { ok: false, reason: 'off' };
    const k = 's|' + q, hit = recall(k); if (hit) return hit;
    const u = 'https://business.juso.go.kr/addrlink/addrLinkApi.do?' + new URLSearchParams({ confmKey: jusoKey, currentPage: 1, countPerPage: 7, keyword: q, resultType: 'json' });
    let j;
    try { j = await (await fetch(u)).json(); } catch (e) { return { ok: false, reason: 'upstream' }; }
    const c = (j.results || {}).common || {};
    if (c.errorCode !== '0') return { ok: false, reason: 'juso', message: c.errorMessage };
    const items = ((j.results || {}).juso || []).map(x => ({ road: x.roadAddr, jibun: x.jibunAddr, name: x.bdNm || '', sido: x.siNm, sgg: x.sggNm, emd: x.emdNm,
      adm: x.admCd, bun: x.lnbrMnnm, ji: x.lnbrSlno, mt: x.mtYn === '1' ? 1 : 0, apt: x.bdKdcd === '1' }));
    return remember(k, { ok: true, items: items });
  }

  /* the register sometimes answers NORMAL SERVICE with no items for a lot that has buildings: ask once more, and never
     cache an empty answer */
  async function info(adm, bun, ji, mt) {
    const r = await infoOnce(adm, bun, ji, mt);
    return r.ok && !r.items.length ? infoOnce(adm, bun, ji, mt) : r;
  }
  async function infoOnce(adm, bun, ji, mt) {
    if (!goKey) return { ok: false, reason: 'off' };
    const k = 'i|' + [adm, bun, ji, mt].join('|'), hit = recall(k); if (hit) return hit;
    const q = { serviceKey: goKey, sigunguCd: adm.slice(0, 5), bjdongCd: adm.slice(5, 10), platGbCd: mt ? '1' : '0',
      bun: String(bun).padStart(4, '0'), ji: String(ji).padStart(4, '0'), numOfRows: 50, pageNo: 1, _type: 'json' };
    let j;
    for (let t = 0; t < 3 && !j; t++) {                  /* the service sometimes answers 200 with an empty body */
      try { const txt = await (await fetch('https://apis.data.go.kr/1613000/BldRgstHubService/getBrTitleInfo?' + new URLSearchParams(q))).text(); if (txt) j = JSON.parse(txt); } catch (e) { j = null; }
      if (!j) await new Promise(r => setTimeout(r, 700));
    }
    if (!j) return { ok: false, reason: 'upstream' };
    const body = ((j || {}).response || {}).body || {}, it = (body.items || {}).item;
    const rows = (Array.isArray(it) ? it : it ? [it] : []).filter(r => r.mainAtchGbCd !== '1');     /* 주건축물 only */
    const ymd = s => /^\d{8}$/.test(String(s || '').trim()) ? String(s).trim() : null;
    const items = rows.map(r => ({ name: String(r.bldNm || '').trim(), dong: String(r.dongNm || '').trim(), purpose: r.mainPurpsCdNm || r.etcPurps || '',
      structure: r.strctCdNm || r.etcStrct || '', floors: +r.grndFlrCnt || 0, basement: +r.ugrndFlrCnt || 0, approved: ymd(r.useAprDay),
      quake: r.rserthqkDsgnApplyYn === '1' || r.rserthqkDsgnApplyYn === 'Y' ? 1 : r.rserthqkDsgnApplyYn === '0' || r.rserthqkDsgnApplyYn === 'N' ? 0 : null,
      area: Math.round(+r.totArea || 0), height: +r.heit || 0, kind: r.regstrGbCdNm || '', address: String(r.newPlatPlc || r.platPlc || '').trim() }));
    const res = { ok: true, items: items };
    return items.length ? remember(k, res) : res;
  }
  return { search: search, info: info };
}
module.exports = { init: init };