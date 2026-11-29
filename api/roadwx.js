/* ROR Labs — live road weather near a district (기상청 CCTV 기반 도로날씨정보 조회서비스).
   GET /api/road-weather?sido=…&sgg=… → up to 3 nearby expressway CCTVs with the latest image-analysed weather.
   The district → CCTV list comes from tools/build-roadwx.js (roadwx-map.json, matched by name — no coordinates exist).
   Each CCTV answer is cached 10 minutes so page views do not burn the daily quota. Key: DATA_GO_KR_KEY. */
'use strict';
const fs = require('fs');
const path = require('path');

function init(key) {
  let MAP = {}; try { MAP = JSON.parse(fs.readFileSync(path.join(__dirname, 'roadwx-map.json'), 'utf8')).map || {}; } catch (e) { MAP = {}; }
  const cache = new Map(), TTL = 10 * 60 * 1000;
  async function one(c) {
    const hit = cache.get(c.id); if (hit && Date.now() - hit.at < TTL) return hit.v;
    let v = null;
    try {
      const u = 'https://apis.data.go.kr/1360000/RoadWthrInfoService/getCctvStnRoadWthr?serviceKey=' + encodeURIComponent(key) + '&pageNo=1&numOfRows=1&dataType=JSON&eqmtId=' + encodeURIComponent(c.id) + '&hhCode=00';
      const j = await (await fetch(u)).json();
      const it = (((((j || {}).response || {}).body || {}).items || {}).item || [])[0];
      if (it) v = { name: c.name, road: c.road, weather: it.weatherNm, date: it.baseDate, time: it.baseTime };
    } catch (e) { v = null; }
    cache.set(c.id, { at: Date.now(), v: v });
    return v;
  }
  async function near(sido, sgg) {
    if (!key) return { ok: false, reason: 'off' };
    const list = MAP[sido + '|' + sgg];
    if (!list) return { ok: true, items: [] };
    const items = (await Promise.all(list.map(one))).filter(Boolean);
    return { ok: true, items: items };
  }
  return { near: near, has: (sido, sgg) => !!MAP[sido + '|' + sgg] };
}
module.exports = { init: init };
