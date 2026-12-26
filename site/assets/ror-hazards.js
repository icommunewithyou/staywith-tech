/* ROR Labs — hazard spots, the public page: read the spots, the county counts and ranking with no sign-in; a signed-up
   account posts a spot (photos shrunk and redrawn on this device, which drops the camera's hidden data), says "I've seen
   this too", marks one fixed, flags one, or deletes its own. Everything a person typed is put on the page as text only. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.RORHazards = api;
})(typeof window !== 'undefined' ? window : this, function (win) {
  'use strict';
  var PHOTO_SIDE = 1600, PHOTO_QUALITIES = [0.8, 0.65, 0.5, 0.35], PHOTO_SEND_BYTES = 560 * 1024, PHOTO_REUSE_MS = 45 * 60000, PHOTOS_MAX = 10, TEXT_MIN = 10, TEXT_MAX = 300, LOOKUP_MS = 12000;
  var PHOTO_NAME = /^[0-9a-f]{16}\.jpg$/;
  var MAP = 'https://nominatim.openstreetmap.org';
  var STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI'.split(' ');
  /* the map names a territory either as part of the U.S. or by its own country code */
  var MAP_COUNTRIES = ['us', 'pr', 'gu', 'vi', 'as', 'mp'];
  var KINDS = ['road', 'sidewalk', 'crossing', 'lighting', 'building', 'water', 'fire', 'other'];

  var TEXT = {
    en: {
      title: 'Hazard spots', lead: 'Dangerous places people have seen, with photos and the exact spot. Anyone can read this page. Counts are kept per county so a public agency can see where the same problem keeps coming up.',
      call911: 'If someone is in danger right now, call 911. This page is not watched.',
      unchecked: 'These are posts from people who use this site. They are not checked by us or by any agency.',
      post: 'Post a spot', back: 'Back to all spots', more: 'Show more', none: 'No spots here yet.', loading: 'Loading…',
      fState: 'State', fKind: 'Kind', fOpen: 'Status', fSort: 'Order', all: 'All', open: 'Still open', fixedOnly: 'Fixed', newest: 'Newest', mostAgreed: 'Most agreed',
      rankTitle: 'Counties', rankPosted: 'Most spots posted', rankOpen: 'Most still open', rankNone: 'No county has three spots yet.',
      rankNote: 'These counts show where people have posted, not how dangerous a county is.',
      spots: 'spots', stillOpen: 'still open', fixedCount: 'fixed', shareFixed: 'fixed share', byKind: 'By kind', csv: 'Download this county’s spots (CSV)',
      seen: 'I’ve seen this too', fixed: 'It’s been fixed', flag: 'Flag', del: 'Delete', isFixed: 'Fixed', map: 'Open in a map', by: 'Posted by', photos: 'photos',
      askDel: 'Delete this spot and its photos?', askFlag: 'Flag this spot for the operator to look at? It stays shown.', flagged: 'Flagged. The operator will look at it.',
      needAccount: 'You need an account to do that.', signUp: 'Make an account on the first page',
      formTitle: 'Post a spot', isPublic: 'Everything you post here is public: the photos, the exact spot and your ID.',
      notHome: 'Do not post your own home. Faces, house numbers and licence plates must be covered: we cover what we can find, and you check every photo.', noAgency: 'Posting here does not report it to any agency.',
      kind: 'What kind of hazard', words: 'What is wrong (10 to 300 characters)', pick: 'Photos (1 to 10)', picked: function (n) { return n + (n === 1 ? ' photo chosen' : ' photos chosen'); },
      where: 'Where it is', here: 'Use where I am', hereNote: 'This spot will be public. Do not use it from your own home. The coordinates go to a map service (OpenStreetMap) to find the ZIP code, and to our server when you post.',
      addr: 'Or type the street address', addrPh: '200 N Spring St, Los Angeles, CA', find: 'Find', isPlace: 'Is this the place?', near: 'Near',
      agreeBox: 'I understand that this post is public.', send: 'Post it', sending: 'Posting…', sent: 'Posted. Thank you.',
      upload: function (i, n) { return 'Sending photo ' + i + ' of ' + n + '…'; },
      kinds: { road: 'Road', sidewalk: 'Sidewalk', crossing: 'Crossing', lighting: 'Lighting', building: 'Building', water: 'Water', fire: 'Fire', other: 'Other' },
      err: {
        account: 'You need an account to do that.', consent: 'Tick the box that says you understand this post is public.', blocked: 'This account cannot post here.',
        kind: 'Pick the kind of hazard.', short: 'Say a little more: at least 10 characters.', long: 'That is too long: up to 300 characters.', unsafe: 'Remove the < and > signs.',
        contact: 'Leave out phone numbers, links and e-mail addresses.', place: 'That point is not in the United States.', county: 'We could not find the county for that place.',
        photos: 'Add 1 to 10 photos.', image: 'That file is not a photo we can read.', large: 'That photo is too large even after shrinking.', rate: 'That is enough for today. Try again tomorrow.',
        own: 'This one is yours.', none: 'That spot is no longer here.', forbidden: 'Only the person who posted it can do that.', origin: 'Open this page on staywith.tech.', save: 'We could not store that. Try again.',
        nomatch: 'We could not find that place in the United States. Type a street address with its number, city and state.', noloc: 'We could not read your location. Type the address instead.', full: 'No more photos can be taken right now. Try again later.', nocover: 'The photo check did not load, so photos cannot be added. Reload the page and try again.', other: 'Something went wrong. Try again.'
      }
    },
    ko: {
      title: '위험한 곳', lead: '사람들이 직접 본 위험한 곳을 사진과 정확한 위치로 모았어요. 누구나 볼 수 있어요. 카운티별로 숫자를 세어 두어서, 같은 문제가 어디에서 되풀이되는지 공공기관이 볼 수 있어요.',
      call911: '지금 누군가 위험하면 911에 전화하세요. 이 페이지는 지켜보는 사람이 없어요.',
      unchecked: '이 사이트를 쓰는 사람들이 올린 글이에요. 저희나 어떤 기관도 확인하지 않았어요.',
      post: '위험한 곳 올리기', back: '전체 목록으로', more: '더 보기', none: '아직 올라온 곳이 없어요.', loading: '불러오는 중…',
      fState: '주', fKind: '종류', fOpen: '상태', fSort: '순서', all: '전체', open: '아직 그대로', fixedOnly: '고쳐짐', newest: '최신순', mostAgreed: '동의 많은 순',
      rankTitle: '카운티', rankPosted: '많이 올라온 곳', rankOpen: '아직 안 고쳐진 곳', rankNone: '세 건 이상 올라온 카운티가 아직 없어요.',
      rankNote: '이 숫자는 사람들이 어디에 올렸는지를 보여 줄 뿐, 그 카운티가 얼마나 위험한지를 뜻하지 않아요.',
      spots: '건', stillOpen: '아직 그대로', fixedCount: '고쳐짐', shareFixed: '고쳐진 비율', byKind: '종류별', csv: '이 카운티의 기록 내려받기 (CSV)',
      seen: '나도 봤어요', fixed: '고쳐졌어요', flag: '신고', del: '삭제', isFixed: '고쳐짐', map: '지도에서 열기', by: '올린 사람', photos: '장',
      askDel: '이 글과 사진을 삭제할까요?', askFlag: '운영자가 보도록 신고할까요? 글은 그대로 보여요.', flagged: '신고했어요. 운영자가 볼 거예요.',
      needAccount: '계정이 있어야 할 수 있어요.', signUp: '첫 화면에서 계정 만들기',
      formTitle: '위험한 곳 올리기', isPublic: '여기에 올리는 것은 모두 공개돼요. 사진, 정확한 위치, 내 ID가 누구에게나 보여요.',
      notHome: '자기 집은 올리지 마세요. 얼굴, 번지수, 번호판은 가려야 해요. 찾을 수 있는 것은 저희가 가리고, 사진마다 직접 확인해 주세요.', noAgency: '여기에 올려도 어떤 기관에도 신고되지 않아요.',
      kind: '위험의 종류', words: '무엇이 문제인지 (10~300자)', pick: '사진 (1~10장)', picked: function (n) { return '사진 ' + n + '장 선택함'; },
      where: '어디인지', here: '지금 있는 곳 사용', hereNote: '이 위치는 공개돼요. 자기 집에서는 누르지 마세요. 좌표는 우편번호를 찾으려고 지도 서비스(OpenStreetMap)에 가고, 올릴 때 우리 서버에도 가요.',
      addr: '또는 도로명 주소 입력', addrPh: '200 N Spring St, Los Angeles, CA', find: '찾기', isPlace: '이곳이 맞나요?', near: '근처',
      agreeBox: '이 글이 공개된다는 것을 알고 있어요.', send: '올리기', sending: '올리는 중…', sent: '올렸어요. 고마워요.',
      upload: function (i, n) { return '사진 ' + n + '장 중 ' + i + '번째 보내는 중…'; },
      kinds: { road: '도로', sidewalk: '인도', crossing: '횡단보도', lighting: '조명', building: '건물', water: '물', fire: '화재', other: '기타' },
      err: {
        account: '계정이 있어야 할 수 있어요.', consent: '공개된다는 것을 안다는 칸에 표시해 주세요.', blocked: '이 계정은 여기에 올릴 수 없어요.',
        kind: '위험의 종류를 골라 주세요.', short: '조금 더 적어 주세요. 10자 이상이에요.', long: '너무 길어요. 300자까지예요.', unsafe: '< 와 > 기호는 빼 주세요.',
        contact: '전화번호, 링크, 이메일 주소는 빼 주세요.', place: '그 지점은 미국 안이 아니에요.', county: '그곳의 카운티를 찾지 못했어요.',
        photos: '사진을 1~10장 넣어 주세요.', image: '읽을 수 있는 사진 파일이 아니에요.', large: '줄여도 사진이 너무 커요.', rate: '오늘은 여기까지예요. 내일 다시 해 주세요.',
        own: '내가 올린 글이에요.', none: '그 글은 이제 없어요.', forbidden: '올린 사람만 할 수 있어요.', origin: 'staywith.tech에서 이 페이지를 열어 주세요.', save: '저장하지 못했어요. 다시 해 주세요.',
        nomatch: '미국 안에서 그곳을 찾지 못했어요. 번지, 도시, 주가 들어간 도로명 주소를 적어 주세요.', full: '지금은 사진을 더 받을 수 없어요. 나중에 다시 해 주세요.', nocover: '사진 확인 기능을 불러오지 못해서 사진을 넣을 수 없어요. 페이지를 새로 고친 뒤 다시 해 주세요.', noloc: '위치를 읽지 못했어요. 주소를 입력해 주세요.', other: '문제가 생겼어요. 다시 해 주세요.'
      }
    }
  };

  /* ---- pure helpers (tested without a browser) ---- */
  function shrinkSize(w, h, max) {
    if (!(w > 0) || !(h > 0)) return null;
    var k = Math.min(1, max / Math.max(w, h));
    return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
  }
  function mapLink(lat, lon) {
    if (typeof lat !== 'number' || typeof lon !== 'number' || !isFinite(lat) || !isFinite(lon)) return null;
    return 'https://www.openstreetmap.org/?mlat=' + lat + '&mlon=' + lon + '#map=18/' + lat + '/' + lon;
  }
  function query(f) {
    var parts = [];
    ['state', 'county', 'kind', 'open', 'sort', 'after'].forEach(function (k) { if (f && f[k]) parts.push(k + '=' + encodeURIComponent(f[k])); });
    return '/hazards' + (parts.length ? '?' + parts.join('&') : '');
  }
  function usPlace(j) {
    var a = j && j.address;
    if (!a || MAP_COUNTRIES.indexOf(a.country_code) < 0) return null;
    var zip = String(a.postcode || '').slice(0, 5), lat = parseFloat(j.lat), lon = parseFloat(j.lon);
    if (!/^[0-9]{5}$/.test(zip) || !isFinite(lat) || !isFinite(lon)) return null;
    return { lat: lat, lon: lon, zip: zip, label: String(j.display_name || '').slice(0, 200) };
  }
  function photoUrl(name) { return typeof name === 'string' && PHOTO_NAME.test(name) ? '/api/hazards/photo/' + name : null; }

  var api = { TEXT: TEXT, KINDS: KINDS, shrinkSize: shrinkSize, mapLink: mapLink, query: query, usPlace: usPlace, photoUrl: photoUrl };
  var doc = win && win.document;
  if (!doc || !doc.getElementById) return api;

  /* ---- the page ---- */
  function start() {
    var app = doc.getElementById('hz-app');
    if (!app) return;
    /* the U.S. site is in English for everyone, whatever language the browser asks for */
    var lang = 'en', T = TEXT[lang];
    var filters = { state: '', kind: '', open: '', sort: '' }, county = null, zipTable = null;

    function el(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = text; return e; }
    function button(cls, text, onTap) { var b = el('button', cls, text); b.type = 'button'; b.addEventListener('click', onTap); return b; }
    function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
    function account() { try { var a = JSON.parse(win.localStorage.getItem('ror-account') || 'null'); return a && typeof a.id === 'string' && typeof a.token === 'string' && a.registered ? { id: a.id, token: a.token } : null; } catch (e) { return null; } }
    /* which spots are this account's own and which it has already marked: asked from the server, so it is the same on every device */
    var own = { spots: {}, agree: {}, fixed: {} }, ownAsked = null;
    function ids(list) { var o = {}; (Array.isArray(list) ? list : []).forEach(function (id) { if (typeof id === 'string') o[id] = true; }); return o; }
    function loadOwn() {
      if (!account()) return Promise.resolve();
      if (!ownAsked) ownAsked = send('/hazards/mine', {}).then(function (r) { own = { spots: ids(r.spots), agree: ids(r.agree), fixed: ids(r.fixed) }; }, function () { ownAsked = null; });
      return ownAsked;
    }
    function errText(code) { return T.err[code] || T.err.other; }
    function get(path) { return win.fetch('/api' + path, { headers: { 'Accept': 'application/json' } }).then(function (r) { return r.json().then(function (j) { if (!r.ok) throw (j && j.error) || 'other'; return j; }, function () { throw 'other'; }); }, function () { throw 'other'; }); }
    function send(path, body) {
      var a = account();
      if (!a) return Promise.reject('account');
      body.account = a;
      return win.fetch('/api' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw (j && j.error) || 'other'; return j; }, function () { throw r.status === 413 ? 'large' : 'other'; }); }, function () { throw 'other'; });
    }

    var status = el('p', 'hz-status'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
    function say(text) { status.textContent = text || ''; }

    /* ---- a spot ---- */
    function spotCard(s) {
      var card = el('article', 'hz-card');
      var names = (Array.isArray(s.photos) ? s.photos : []).map(photoUrl).filter(Boolean);
      var shots = el('div', 'hz-shots');
      function shot(src) { var i = doc.createElement('img'); i.loading = 'lazy'; i.decoding = 'async'; i.alt = T.kinds[s.kind] || ''; i.src = src; return i; }
      if (names.length) shots.appendChild(shot(names[0]));
      if (names.length > 1) {
        var rest = button('hz-link', '+' + (names.length - 1) + ' ' + T.photos, function () { rest.remove(); names.slice(1).forEach(function (n) { shots.appendChild(shot(n)); }); });
        shots.appendChild(rest);
      }
      card.appendChild(shots);
      var head = el('div', 'hz-head');
      head.appendChild(el('span', 'hz-kind', T.kinds[s.kind] || s.kind));
      if (s.fixed) head.appendChild(el('span', 'hz-fixed', T.isFixed));
      var where = button('hz-link', s.countyName + ', ' + s.state, function () { go('#county=' + s.county); });
      head.appendChild(where);
      head.appendChild(el('span', 'hz-day', s.day));
      card.appendChild(head);
      card.appendChild(el('p', 'hz-text', s.text));
      var meta = el('p', 'hz-meta', T.by + ' ' + s.name + ' · ');
      var link = mapLink(s.lat, s.lon);
      if (link) { var a = el('a', '', T.map); a.href = link; a.target = '_blank'; a.rel = 'noopener noreferrer'; meta.appendChild(a); }
      card.appendChild(meta);
      var acts = el('div', 'hz-acts');
      var seen = button('hz-btn', T.seen + ' · ' + s.agree, function () { mark('/hazards/agree', seen, T.seen, 'agree'); });
      var fix = button('hz-btn', T.fixed, function () { mark('/hazards/fixed', fix, null, 'fixed'); });
      seen.setAttribute('aria-pressed', own.agree[s.id] ? 'true' : 'false'); fix.setAttribute('aria-pressed', own.fixed[s.id] ? 'true' : 'false');
      function mark(path, b, label, what) {
        b.disabled = true;
        send(path, { id: s.id }).then(function (r) { b.disabled = false; own[what][s.id] = r.on === true; b.setAttribute('aria-pressed', r.on ? 'true' : 'false'); if (label) b.textContent = label + ' · ' + r.count; say(''); }, function (code) { b.disabled = false; say(errText(code)); });
      }
      acts.appendChild(seen); acts.appendChild(fix);
      acts.appendChild(button('hz-btn quiet', T.flag, function () {
        if (!win.confirm(T.askFlag)) return;
        send('/hazards/flag', { id: s.id }).then(function () { say(T.flagged); }, function (code) { say(errText(code)); });
      }));
      if (own.spots[s.id]) acts.appendChild(button('hz-btn quiet', T.del, function () {
        if (!win.confirm(T.askDel)) return;
        send('/hazards/delete', { id: s.id }).then(function () { card.remove(); }, function (code) { say(errText(code)); });
      }));
      card.appendChild(acts);
      return card;
    }

    /* ---- the list, with its filters ---- */
    var listBox = el('div', 'hz-list'), moreBox = el('div', 'hz-more');
    var listRun = 0;
    function loadList(after) {
      var run = ++listRun;
      if (!after) { clear(listBox); listBox.appendChild(el('p', 'hz-note', T.loading)); }
      clear(moreBox);
      var f = { state: filters.state, kind: filters.kind, open: filters.open, sort: filters.sort, county: county || '', after: after || '' };
      loadOwn().then(function () { return get(query(f)); }).then(function (r) {
        if (run !== listRun) return;
        if (!after) clear(listBox);
        if (!after && !r.items.length) listBox.appendChild(el('p', 'hz-note', T.none));
        r.items.forEach(function (s) { listBox.appendChild(spotCard(s)); });
        if (r.next) moreBox.appendChild(button('hz-btn', T.more, function () { loadList(r.next); }));
      }, function (code) {
        if (run !== listRun) return;
        /* more could not be fetched: what is already shown stays, and the button comes back */
        if (after) { say(errText(code)); moreBox.appendChild(button('hz-btn', T.more, function () { say(''); loadList(after); })); return; }
        clear(listBox); listBox.appendChild(el('p', 'hz-note', errText(code)));
      });
    }
    function select(label, key, options) {
      var wrap = el('label', 'hz-f'); wrap.appendChild(el('span', '', label));
      var s = doc.createElement('select');
      options.forEach(function (o) { var op = doc.createElement('option'); op.value = o[0]; op.textContent = o[1]; s.appendChild(op); });
      s.value = filters[key];
      s.addEventListener('change', function () { filters[key] = s.value; if (key === 'state') loadRank(); loadList(); });
      wrap.appendChild(s);
      return wrap;
    }
    function filterBar() {
      var bar = el('div', 'hz-filters');
      if (!county) bar.appendChild(select(T.fState, 'state', [['', T.all]].concat(STATES.map(function (x) { return [x, x]; }))));
      bar.appendChild(select(T.fKind, 'kind', [['', T.all]].concat(KINDS.map(function (k) { return [k, T.kinds[k]]; }))));
      bar.appendChild(select(T.fOpen, 'open', [['', T.all], ['open', T.open], ['fixed', T.fixedOnly]]));
      bar.appendChild(select(T.fSort, 'sort', [['', T.newest], ['agree', T.mostAgreed]]));
      return bar;
    }

    /* ---- counties ---- */
    var rankBox = el('section', 'hz-rank');
    function rankList(title, rows, value) {
      var box = el('div', 'hz-rank-col'); box.appendChild(el('h3', '', title));
      var ol = el('ol', '');
      rows.forEach(function (r) { var li = el('li', ''); li.appendChild(button('hz-link', r.name + ', ' + r.state, function () { go('#county=' + r.county); })); li.appendChild(el('span', 'hz-n', ' ' + value(r))); ol.appendChild(li); });
      box.appendChild(ol);
      return box;
    }
    function loadRank() {
      clear(rankBox);
      rankBox.appendChild(el('h2', '', T.rankTitle));
      get('/hazards/rank' + (filters.state ? '?state=' + encodeURIComponent(filters.state) : '')).then(function (r) {
        if (!r.posted.length) { rankBox.appendChild(el('p', 'hz-note', T.rankNone)); return; }
        var cols = el('div', 'hz-rank-cols');
        cols.appendChild(rankList(T.rankPosted, r.posted, function (x) { return x.spots + ' ' + T.spots; }));
        cols.appendChild(rankList(T.rankOpen, r.open, function (x) { return x.open + ' ' + T.stillOpen; }));
        rankBox.appendChild(cols);
        rankBox.appendChild(el('p', 'hz-note', T.rankNote));
      }, function () { rankBox.appendChild(el('p', 'hz-note', T.err.other)); });
    }
    function countyHead(box, fips) {
      get('/hazards/county/' + encodeURIComponent(fips)).then(function (c) {
        box.appendChild(el('h2', '', c.name + ', ' + c.state));
        var share = c.spots ? Math.round(100 * c.fixed / c.spots) + '%' : '–';
        box.appendChild(el('p', 'hz-totals', c.spots + ' ' + T.spots + ' · ' + c.open + ' ' + T.stillOpen + ' · ' + c.fixed + ' ' + T.fixedCount + ' · ' + T.shareFixed + ' ' + share));
        var kinds = Object.keys(c.kinds || {}).filter(function (k) { return KINDS.indexOf(k) >= 0; });
        if (kinds.length) box.appendChild(el('p', 'hz-note', T.byKind + ': ' + kinds.map(function (k) { return T.kinds[k] + ' ' + c.kinds[k]; }).join(' · ')));
        var a = el('a', 'hz-btn', T.csv); a.href = '/api/hazards/county/' + c.county + '.csv'; a.setAttribute('download', '');
        box.appendChild(a);
        box.appendChild(el('p', 'hz-note', T.rankNote));
      }, function (code) { box.appendChild(el('p', 'hz-note', errText(code === 'none' ? 'county' : code))); });
    }

    /* ---- posting ---- */
    function zipCounty(zip) {
      var table = zipTable ? Promise.resolve(zipTable) : win.fetch('/assets/us/zip-county.json').then(function (r) { if (!r.ok) throw 'county'; return r.json(); }).then(function (j) { zipTable = j; return j; }, function () { throw 'county'; });
      return table.then(function (t) { var c = t[zip]; if (typeof c !== 'string' || !/^[0-9]{5}$/.test(c)) throw 'county'; return c; });
    }
    function lookup(url) {
      var ac = win.AbortController ? new win.AbortController() : null, tm = win.setTimeout(function () { if (ac) ac.abort(); }, LOOKUP_MS);
      return win.fetch(url, { headers: { 'Accept': 'application/json' }, signal: ac ? ac.signal : undefined })
        .then(function (r) { win.clearTimeout(tm); if (!r.ok) throw 'nomatch'; return r.json(); }, function () { win.clearTimeout(tm); throw 'nomatch'; });
    }
    function reverse(lat, lon) {
      return lookup(MAP + '/reverse?format=jsonv2&zoom=18&accept-language=en&lat=' + lat.toFixed(5) + '&lon=' + lon.toFixed(5))
        .then(function (j) { var p = usPlace(j); if (!p) throw 'nomatch'; return { lat: lat, lon: lon, zip: p.zip, label: p.label }; });
    }
    function search(words) {
      return lookup(MAP + '/search?format=jsonv2&addressdetails=1&countrycodes=' + MAP_COUNTRIES.join(',') + '&limit=1&accept-language=en&q=' + encodeURIComponent(words))
        .then(function (list) {
          var j = Array.isArray(list) ? list[0] : null, lat = j ? parseFloat(j.lat) : NaN, lon = j ? parseFloat(j.lon) : NaN;
          if (!j || !isFinite(lat) || !isFinite(lon)) throw 'nomatch';
          /* a crossing or a road often comes back without a ZIP code: ask for the one at that point */
          return usPlace(j) || reverse(lat, lon).then(function (p) { return { lat: lat, lon: lon, zip: p.zip, label: String(j.display_name || p.label).slice(0, 200) }; });
        });
    }
    function here() {
      return new Promise(function (resolve, reject) {
        if (!win.navigator || !win.navigator.geolocation) return reject('noloc');
        win.navigator.geolocation.getCurrentPosition(function (p) { resolve(p.coords); }, function () { reject('noloc'); }, { enableHighAccuracy: true, timeout: LOOKUP_MS, maximumAge: 0 });
      }).then(function (c) { return reverse(c.latitude, c.longitude); });
    }
    /* redrawn on a canvas at no more than 1600 px and saved as JPEG: the copy has none of the camera's hidden data */
    function toCanvas(file) {
      return new Promise(function (resolve, reject) {
        var url = win.URL.createObjectURL(file), img = new win.Image();
        img.onload = function () {
          var size = shrinkSize(img.naturalWidth, img.naturalHeight, PHOTO_SIDE);
          win.URL.revokeObjectURL(url);
          if (!size) return reject('image');
          var c = doc.createElement('canvas'); c.width = size[0]; c.height = size[1];
          c.getContext('2d').drawImage(img, 0, 0, size[0], size[1]);
          resolve(c);
        };
        img.onerror = function () { win.URL.revokeObjectURL(url); reject('image'); };
        img.src = url;
      });
    }
    /* what is sent: a copy of the picture with every cover painted into it, as JPEG; a detailed picture that comes out too
       large is saved again with less detail until it fits */
    function toBase64(canvas, boxes) {
      return new Promise(function (resolve, reject) {
        var c = doc.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
        c.getContext('2d').drawImage(canvas, 0, 0);
        if (boxes.length) { if (!win.RORRedact) return reject('nocover'); win.RORRedact.apply(c, boxes); }
        function attempt(i) {
          c.toBlob(function (blob) {
            if (!blob) return reject('image');
            if (blob.size > PHOTO_SEND_BYTES) return i + 1 < PHOTO_QUALITIES.length ? attempt(i + 1) : reject('large');
            var fr = new win.FileReader();
            fr.onload = function () { resolve(String(fr.result).split(',')[1] || ''); };
            fr.onerror = function () { reject('image'); };
            fr.readAsDataURL(blob);
          }, 'image/jpeg', PHOTO_QUALITIES[i]);
        }
        attempt(0);
      });
    }
    function field(label, control) { var w = el('label', 'hz-field'); w.appendChild(el('span', '', label)); w.appendChild(control); return w; }
    function showForm() {
      clear(app);
      app.appendChild(button('hz-link', '← ' + T.back, function () { go(''); }));
      var box = el('section', 'hz-form'); app.appendChild(box);
      box.appendChild(el('h2', '', T.formTitle));
      box.appendChild(el('p', 'hz-911', T.call911));
      [T.isPublic, T.notHome, T.noAgency].forEach(function (line) { box.appendChild(el('p', 'hz-warn', line)); });
      if (!account()) {
        box.appendChild(el('p', 'hz-note', T.needAccount));
        var signUp = el('a', 'hz-btn go', T.signUp); signUp.href = '/'; box.appendChild(signUp);
        return;
      }
      var place = null;
      var kind = doc.createElement('select');
      [['', '—']].concat(KINDS.map(function (k) { return [k, T.kinds[k]]; })).forEach(function (o) { var op = doc.createElement('option'); op.value = o[0]; op.textContent = o[1]; kind.appendChild(op); });
      box.appendChild(field(T.kind, kind));
      var words = doc.createElement('textarea'); words.maxLength = TEXT_MAX; words.rows = 4;
      box.appendChild(field(T.words, words));
      var files = doc.createElement('input'); files.type = 'file'; files.accept = 'image/*'; files.multiple = true;
      var picked = el('p', 'hz-note', ''), shotsBox = el('div', 'hz-prep'), coverNote = el('p', 'hz-warn', '');
      var RD = win.RORRedact, RT = RD ? RD.TEXT[lang] : null, prepared = [], round = 0, ready = true;
      /* every chosen photo is redrawn small, looked over for faces and house numbers, and shown with its covers to be corrected */
      files.addEventListener('change', function () {
        var list = Array.prototype.slice.call(files.files || []).slice(0, PHOTOS_MAX), mine = ++round;
        prepared = []; clear(shotsBox); coverNote.textContent = '';
        picked.textContent = list.length ? T.picked(list.length) : '';
        if (!list.length) { ready = true; return; }
        /* without the cover-up nothing can be checked or covered, so no photo is taken */
        if (!RD) { files.value = ''; picked.textContent = ''; return say(errText('nocover')); }
        ready = false;
        var auto = 0, faces = true, numbers = true;
        list.reduce(function (p, file, i) {
          return p.then(function () { if (mine !== round) throw 'stale'; say(RT ? RT.looking(i + 1, list.length) : T.loading); return toCanvas(file); })
            .then(function (canvas) { return (RD ? RD.find(canvas) : Promise.resolve({ boxes: [], faces: false, numbers: false })).then(function (f) { return { canvas: canvas, f: f }; }); })
            .then(function (x) {
              if (mine !== round) throw 'stale';
              auto += x.f.boxes.length; faces = faces && x.f.faces; numbers = numbers && x.f.numbers;
              if (RD) { var ed = RD.editor(x.canvas, x.f.boxes, lang, RT.photo(i + 1)); shotsBox.appendChild(el('p', 'hz-note', RT.photo(i + 1))); shotsBox.appendChild(ed.node); prepared.push({ canvas: x.canvas, boxes: ed.boxes, sent: null }); }
            });
        }, Promise.resolve()).then(function () {
          if (RD) RD.done();
          ready = true; say('');
          if (RT) coverNote.textContent = [!numbers ? RT.failed : RT.found(auto), numbers && !faces ? RT.noFaces : '', RT.how].filter(Boolean).join(' ');
        }, function (code) { if (code === 'stale' || mine !== round) return; if (RD) RD.done(); ready = true; prepared = []; clear(shotsBox); say(errText(code === 'image' ? 'image' : 'other')); });
      });
      box.appendChild(field(T.pick, files)); box.appendChild(picked); box.appendChild(coverNote); box.appendChild(shotsBox);
      box.appendChild(el('h3', '', T.where));
      box.appendChild(el('p', 'hz-note', T.hereNote));
      var placeLine = el('p', 'hz-place', ''); placeLine.setAttribute('role', 'status');
      function found(p) { return zipCounty(p.zip).then(function (c) { place = { lat: p.lat, lon: p.lon, county: c }; placeLine.textContent = T.isPlace + ' ' + T.near + ' ' + p.label; say(''); }); }
      function failed(code) { place = null; placeLine.textContent = ''; say(errText(code)); }
      var hereB = button('hz-btn', T.here, function () { hereB.disabled = true; here().then(found).then(function () { hereB.disabled = false; }, function (code) { hereB.disabled = false; failed(code); }); });
      box.appendChild(hereB);
      var addr = doc.createElement('input'); addr.type = 'text'; addr.placeholder = T.addrPh; addr.maxLength = 200; addr.autocomplete = 'off';
      var findB = button('hz-btn', T.find, function () {
        var w = addr.value.trim(); if (w.length < 5) return failed('nomatch');
        findB.disabled = true; search(w).then(found).then(function () { findB.disabled = false; }, function (code) { findB.disabled = false; failed(code); });
      });
      var row = el('div', 'hz-row'); row.appendChild(addr); row.appendChild(findB);
      box.appendChild(field(T.addr, row));
      box.appendChild(placeLine);
      var agreeWrap = el('label', 'hz-check'), agree = doc.createElement('input'); agree.type = 'checkbox';
      agreeWrap.appendChild(agree); agreeWrap.appendChild(el('span', '', T.agreeBox));
      box.appendChild(agreeWrap);
      var sendB = button('hz-btn go', T.send, function () {
        var text = words.value.replace(/\s+/g, ' ').trim(), list = prepared.slice();
        if (!ready) return say(T.loading);
        if (!kind.value) return say(errText('kind'));
        if (text.length < TEXT_MIN) return say(errText('short'));
        if (!list.length || list.length > PHOTOS_MAX) return say(errText('photos'));
        if (!place) return say(errText('county'));
        if (!agree.checked) return say(errText('consent'));
        sendB.disabled = true;
        var ids = [], at = place, kindNow = kind.value;
        /* a photo that already went up with the same covers is not sent again when posting is tried a second time */
        var chain = list.reduce(function (p, file, i) {
          return p.then(function () {
            var boxes = file.boxes(), sig = JSON.stringify(boxes);
            if (file.sent && file.sent.sig === sig && Date.now() - file.sent.t < PHOTO_REUSE_MS) { ids.push(file.sent.id); return null; }
            say(T.upload(i + 1, list.length));
            return toBase64(file.canvas, boxes).then(function (b64) { return send('/hazards/photo', { agree: true, image: b64 }); })
              .then(function (r) { file.sent = { sig: sig, id: r.photo, t: Date.now() }; ids.push(r.photo); });
          });
        }, Promise.resolve());
        chain.then(function () { say(T.sending); return send('/hazards', { agree: true, kind: kindNow, text: text, lat: at.lat, lon: at.lon, county: at.county, photos: ids }); })
          .then(function (r) { own.spots[r.spot.id] = true; go('', true); say(T.sent); }, function (code) { sendB.disabled = false; if (code === 'photos') list.forEach(function (f) { f.sent = null; }); say(errText(code)); });
      });
      box.appendChild(sendB);
      box.appendChild(status);
    }

    /* ---- screens ---- */
    function top() {
      clear(app);
      app.appendChild(el('p', 'hz-911', T.call911));
      app.appendChild(el('p', 'hz-lead', T.lead));
      app.appendChild(el('p', 'hz-note', T.unchecked));
      app.appendChild(button('hz-btn go', T.post, function () { go('#post'); }));
      app.appendChild(status);
    }
    function showAll() {
      county = null; say('');
      top();
      app.appendChild(rankBox); loadRank();
      app.appendChild(filterBar()); app.appendChild(listBox); app.appendChild(moreBox);
      loadList();
    }
    function showCounty(fips) {
      county = fips; say('');
      top();
      app.appendChild(button('hz-link', '← ' + T.back, function () { go(''); }));
      var head = el('section', 'hz-county'); app.appendChild(head); countyHead(head, fips);
      app.appendChild(filterBar()); app.appendChild(listBox); app.appendChild(moreBox);
      loadList();
      win.scrollTo(0, 0);
    }
    /* each screen has its own address, so the phone's Back button goes to the screen before, not off the page */
    function render() {
      var m = /^#county=([0-9]{5})$/.exec(win.location.hash || '');
      if (m) showCounty(m[1]); else if (win.location.hash === '#post') showForm(); else showAll();
    }
    function go(hash, replaces) {
      try { win.history[replaces ? 'replaceState' : 'pushState'](null, '', hash || (win.location.pathname + win.location.search)); } catch (e) { /* the screen still changes; only Back is less exact */ }
      render();
    }
    win.addEventListener('popstate', render);
    var title = doc.getElementById('hz-title'); if (title) title.textContent = T.title;
    doc.documentElement.lang = lang;
    render();
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', start); else start();
  return api;
});
