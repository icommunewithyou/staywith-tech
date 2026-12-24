/* ROR Labs — "My own risk index": the person's own weights for the nine areas, next to the site's index.
   The site's index is the sum of nine area indices, each already multiplied by the site's weight for that area. So with other
   weights the index is  Σ area index × (my weight ÷ site weight)  — with the site's weights it is the site's index again.
   The sliders do not show the weights themselves but what the cards above show: each area's share of the index ("21% of total").
   So they start exactly where the cards stand. Moving one slider moves the others in proportion (always 100% together); the
   shares asked for are turned back into weights (weight ∝ site weight × share asked ÷ share at the site's weights), and those
   weights are what is saved, so they still make sense when the answers, and with them the area indices, change.
   They were chosen next to the site's weights of that day, so these are saved with them ('of'): when the site's weight of an
   area changes, the person's own moves with it. A value without 'of' is from before 2026-12-24.
   The weights are kept on this device only (localStorage 'ror-myw') and are never sent anywhere.
   The pure functions are exported for node tests. */
(function (root) {
  'use strict';
  var AREAS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
  var MAX = 100, TOTAL = 100, SUM_SLACK = 0.01, GRAIN = 1e6, NOTHING = 1e-9, SAY_AFTER_MS = 500;

  /* the site's weights as per cent */
  function defaults(siteW) { var o = {}; AREAS.forEach(function (k) { o[k] = (siteW && siteW[k] > 0 ? siteW[k] : 0) * TOTAL; }); return o; }
  function totalOf(w) { return AREAS.reduce(function (a, k) { return a + w[k]; }, 0); }
  /* nine sound numbers that make 100, or null */
  function clean(saved) {
    if (!saved || typeof saved !== 'object') return null;
    var o = {}, ok = AREAS.every(function (k) { var v = saved[k]; o[k] = Math.min(MAX, v); return typeof v === 'number' && isFinite(v) && v >= 0 && v <= MAX + SUM_SLACK; });
    return ok && Math.abs(totalOf(o) - TOTAL) < SUM_SLACK ? o : null;
  }
  /* nine sums brought to 100 together, six decimals, the largest takes the crumb. null when there is nothing */
  function fit(o) {
    var sum = totalOf(o), n = {}, big = null, fixed = 0;
    if (!(sum > 0)) return null;
    AREAS.forEach(function (k) { n[k] = Math.round(o[k] / sum * TOTAL * GRAIN) / GRAIN; fixed += n[k]; if (big === null || n[k] > n[big]) big = k; });
    n[big] = Math.max(0, Math.min(MAX, Math.round((n[big] + TOTAL - fixed) * GRAIN) / GRAIN));
    return n;
  }
  function sound(w) { return !!w && AREAS.every(function (k) { return typeof w[k] === 'number' && isFinite(w[k]) && w[k] > 0; }); }
  /* what was saved, for the site's weights of today; null when it is damaged. before = the site's weights for a value without
     a mark. Nothing is written here: the saved value keeps the weights it was chosen with, so it is never turned twice.
     A mark that cannot be read was made by this page, next to weights like today's: those numbers are taken as they are. */
  function adopt(saved, siteW, before) {
    var o = clean(saved), from = o && (saved.of === undefined ? before : saved.of);
    if (!o || !sound(from) || !sound(siteW) || AREAS.every(function (k) { return from[k] === siteW[k]; })) return o;
    var turned = {}; AREAS.forEach(function (k) { turned[k] = o[k] * siteW[k] / from[k]; });
    return fit(turned);
  }
  /* a new set of weights with area k at v; the others keep their proportions and take what is left.
     "The others" is what the other eight really hold, not 100 minus this one: after many moves the two differ by a hair, and a hair
     over nothing would lose them all. The result is cut to six decimals and the largest of the others takes the crumb, so the
     total is 100 again after every move and nothing drifts. */
  function rebalance(w, k, v) {
    if (AREAS.indexOf(k) < 0 || typeof v !== 'number' || isNaN(v)) return w;
    var to = Math.max(0, Math.min(MAX, v)), rest = TOTAL - to, o = {}, big = null, sum = 0;
    var others = AREAS.reduce(function (a, x) { return x === k ? a : a + w[x]; }, 0);
    AREAS.forEach(function (a) {
      o[a] = Math.round((a === k ? to : others > NOTHING ? w[a] * rest / others : rest / (AREAS.length - 1)) * GRAIN) / GRAIN;
      sum += o[a];
      if (a !== k && (big === null || o[a] > o[big])) big = a;
    });
    o[big] = Math.max(0, Math.min(MAX, Math.round((o[big] + TOTAL - sum) * GRAIN) / GRAIN));
    return o;
  }
  /* whole per cent that add up to exactly 100 (largest remainders get the spare points) */
  function percents(w) {
    var o = {}, left = TOTAL, parts = AREAS.map(function (k) { var f = Math.floor(w[k]); o[k] = f; left -= f; return [k, w[k] - f]; });
    parts.sort(function (a, b) { return b[1] - a[1]; });
    for (var i = 0; i < parts.length && left > 0; i++, left--) o[parts[i][0]] += 1;
    return o;
  }
  function myIndex(mi, siteW, w) {
    if (!mi || !siteW || !w) return null;
    var s = 0, any = false, k;
    for (k in mi) if (siteW[k] > 0 && typeof w[k] === 'number') { s += mi[k] * (w[k] / TOTAL) / siteW[k]; any = true; }
    return any ? s : null;
  }

  /* each area's share of my index, in per cent: what its card would say with these weights. null when there is no index to share. */
  function sharesOf(mi, siteW, w) {
    var total = myIndex(mi, siteW, w), o = {};
    if (!(total > 0)) return null;
    AREAS.forEach(function (k) { o[k] = mi[k] > 0 && siteW[k] > 0 ? mi[k] * (w[k] / TOTAL) / siteW[k] / total * TOTAL : 0; });
    return o;
  }
  /* the weights that give these shares. An area with no index of its own cannot be given a share, so it keeps no weight. */
  function weightsFor(shares, mi, siteW) {
    var o = {};
    AREAS.forEach(function (k) { o[k] = mi && mi[k] > 0 && siteW[k] > 0 && shares[k] > 0 ? siteW[k] * shares[k] / mi[k] : 0; });
    return fit(o);
  }

  var API = { AREAS: AREAS, MAX: MAX, defaults: defaults, clean: clean, adopt: adopt, rebalance: rebalance, percents: percents, myIndex: myIndex, sharesOf: sharesOf, weightsFor: weightsFor };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  if (typeof document === 'undefined') return;

  var box = document.getElementById('mine'), E = root.ROREngine, L = root.RORLabs && root.RORLabs._;
  if (!box || !E || !L) return;
  var KEY='ror-myw';
  var KO = /^ko/i.test(document.documentElement.lang || '') || /[가-힣]/.test((document.querySelector('.hero h1') || {}).textContent || '');
  var T = KO ? {
    title:'내 기준 위험지수', sub:'내가 생각하는 나의 위험지수예요. 처음에는 위 카드의 비중과 같아요. 영역마다 얼마나 무겁게 볼지 손잡이를 위아래로 움직여 정해 보세요. 합은 늘 100%예요.',
    site:'사이트 지수', me:'내 지수', sample:'샘플', same:'사이트와 같아요',
    diff:function(d){return '사이트보다 '+(d>0?'+':'−')+Math.abs(d);},
    weightOf:function(n){return n+' 비중';}, valueText:function(n,p){return n+' '+p+'%';},
    reset:'사이트 기준으로 되돌리기',
    note:'내 지수는 내가 중요하게 보는 정도를 반영한 숫자예요. 등급과 안전 순위는 사이트 지수로 매겨요. 내가 정한 비중은 이 기기에만 저장하고 보내지 않아요.'
  } : {
    title:'My own risk index', sub:'Your index, weighed your way. It starts with the same shares as the cards above. Move a slider up or down to say how much each area matters to you. Together they always make 100%.',
    site:'Site index', me:'My index', sample:'sample', same:'Same as the site',
    diff:function(d){return (d>0?'+':'−')+Math.abs(d)+' vs. the site';},
    weightOf:function(n){return n+' share';}, valueText:function(n,p){return n+', '+p+'%';},
    reset:'Back to the site’s weights',
    note:'My index reflects how much each area matters to you. The grade and the safety rank use the site index. Your settings are saved on this device only and are never sent.'
  };
  var NAMES = (L.T && L.T.mods) || {};

  function siteW() { return (E.weights ? E.weights(KO ? 'KR' : 'US') : E.W) || {}; }
  /* the site's U.S. weights until fines and forfeits went into its legal area (api/us/calib-data.js W, engine 3.3.0) */
  var BEFORE = { M1: .302, M2: .162, M3: .142, M4: .258, M5: .006, M6: .014, M7: .039, M8: .06, M9: .017 };
  function beforeW() { return KO ? null : BEFORE; }
  function marked(v) { var o = {}; AREAS.forEach(function (k) { o[k] = v[k]; }); o.of = siteW(); return o; }
  function save(v) { try { if (v === null) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(marked(v))); } catch (e) { /* private mode: the weights last for this visit only */ } }
  function load() { try { return adopt(JSON.parse(localStorage.getItem(KEY) || 'null'), siteW(), beforeW()); } catch (e) { return null; } }
  function node(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }

  var w = load() || defaults(siteW()), r = null;
  var head = node('h2', '', T.title); head.id = 'mine-t';
  var top = node('div', 'mine-top');
  var siteBox = node('div', 'mine-site'), siteLbl = node('span', 'mine-l', T.site), siteNum = node('b', 'num');
  var meBox = node('div', 'mine-me'), meLbl = node('span', 'mine-l', T.me), meNum = node('b', 'num'), tag = node('i', 'mine-smp', T.sample);
  var diffBox = node('div', 'mine-diff');
  siteBox.appendChild(siteLbl); siteBox.appendChild(siteNum);
  meLbl.appendChild(tag); meBox.appendChild(meLbl); meBox.appendChild(meNum);
  /* read out a moment after the last move, with the difference: not on every step of a drag */
  var live = node('p', 'mine-live'), sayTimer = null;
  live.setAttribute('aria-live','polite');
  top.appendChild(siteBox);top.appendChild(meBox);top.appendChild(diffBox);
  var eq = node('div', 'mine-eq'), cols = {};
  AREAS.forEach(function (k) {
    var name = NAMES[k] || k, c = node('label', 'mine-c'), pc = node('span', 'mine-p'), s = document.createElement('input'), nm = node('span', 'mine-n', name);
    s.type='range';s.min='0';s.max=String(MAX);s.step='1';
    s.setAttribute('aria-label',T.weightOf(name));
    s.setAttribute('orient','vertical');
    s.oninput = function () {
      var now = r && r.mi ? sharesOf(r.mi, siteW(), w) : null;
      var next = now ? weightsFor(rebalance(now, k, Number(s.value)), r.mi, siteW()) : null;
      if (next) { w = next; save(w); }
      paint(k);
    };
    c.appendChild(pc); c.appendChild(s); c.appendChild(nm); eq.appendChild(c);
    cols[k] = { s: s, pc: pc, name: name };
  });
  var reset = node('button', 'mine-r', T.reset); reset.type = 'button';
  reset.onclick=function(){w=defaults(siteW());save(null);paint();live.textContent=T.me+' '+meNum.textContent+'. '+diffBox.textContent;};
  [head, node('p', 'mine-s', T.sub), top, eq, reset, node('p', 'mine-note', T.note), live].forEach(function (n) { box.appendChild(n); });

  /* moving: the slider under the finger keeps the value the browser gave it */
  function paint(moving) {
    if (!r || !r.mi) { box.hidden = true; return; }
    var mine = myIndex(r.mi, siteW(), w), shares = sharesOf(r.mi, siteW(), w);
    if (mine === null || !shares) { box.hidden = true; return; }
    var p = percents(shares);
    AREAS.forEach(function (k) {
      var c = cols[k];
      if (k !== moving) c.s.value = String(p[k]);
      c.s.disabled = !(r.mi[k] > 0);   /* nothing to weigh in an area whose index is 0 */
      c.pc.textContent = p[k] + '%';
      c.s.setAttribute('aria-valuetext', T.valueText(c.name, p[k]));
    });
    var a = Math.round(r.idx), b = Math.round(mine), d = b - a;
    siteNum.textContent = String(a); meNum.textContent = String(b);
    diffBox.textContent = d ? T.diff(d) : T.same;
    diffBox.className = 'mine-diff' + (d > 0 ? ' up' : d < 0 ? ' down' : '');
    tag.hidden = true;
    if(!r.stage) tag.hidden = false;
    box.hidden = false;
    if (moving) { clearTimeout(sayTimer); sayTimer = setTimeout(function () { live.textContent = T.me + ' ' + b + '. ' + diffBox.textContent; }, SAY_AFTER_MS); }
  }
  function set(res) { if (res && res.mi) r = res; paint(); }
  try { set(L.cur()); } catch (e) { box.hidden = true; }
  /* a new result, or the vault opening: the event carries the same fields this card reads */
  document.addEventListener('ror:score', function (e) { set(e.detail); });
  root.RORMine = { set: set };
})(typeof window !== 'undefined' ? window : this);
