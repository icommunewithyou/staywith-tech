/* ROR Labs — hazard spots, the operator's page: flagged spots first (they stay public until removed here), then the
   newest, then blocked accounts. The key is kept only while the page is open. Everything is put on the page as text. */
(function () {
  'use strict';
  var TEXT = {
    en: {
      title: 'Hazard spots · review', lead: 'Type the operator key. A flagged spot stays public until you remove it here.', keyLabel: 'Operator key', open: 'Open', needKey: 'Type the key first.',
      flagged: 'Flagged', recent: 'Newest spots', blocked: 'Blocked accounts', noFlagged: 'Nothing is flagged.', noRecent: 'No spots yet.', noBlocked: 'Nobody is blocked.',
      remove: 'Remove', keep: 'Keep (clear flags)', reopen: 'Not fixed (clear marks)', block: 'Block this account', unblock: 'Unblock',
      askRemove: 'Remove this spot and its photos for good?', askBlock: 'Stop this account from posting here?',
      flags: 'flags', agree: 'agree', fixedMarks: 'fixed marks', by: 'by', unnamed: '(no name kept)',
      summary: function (s) { return s.spots + ' spots · ' + s.flagged + ' flagged · ' + s.fixed + ' fixed · ' + s.blocked + ' blocked'; },
      why: { 400: 'That request was not understood.', 403: 'That key was not accepted.', 404: 'That one is already gone.', 429: 'Too many tries. Wait an hour and try again.' }, other: 'The server answered with an error.'
    },
    ko: {
      title: '위험한 곳 · 검토', lead: '운영자 키를 입력하세요. 신고된 글은 여기서 삭제하기 전까지 계속 공개돼요.', keyLabel: '운영자 키', open: '열기', needKey: '키를 먼저 입력하세요.',
      flagged: '신고된 글', recent: '최근 글', blocked: '차단한 계정', noFlagged: '신고된 글이 없어요.', noRecent: '아직 글이 없어요.', noBlocked: '차단한 계정이 없어요.',
      remove: '삭제', keep: '그대로 두기 (신고 지움)', reopen: '안 고쳐짐 (표시 지움)', block: '이 계정 차단', unblock: '차단 풀기',
      askRemove: '이 글과 사진을 완전히 삭제할까요?', askBlock: '이 계정이 여기에 올리지 못하게 할까요?',
      flags: '신고', agree: '동의', fixedMarks: '고쳐짐 표시', by: '작성', unnamed: '(이름 없음)',
      summary: function (s) { return '글 ' + s.spots + '개 · 신고됨 ' + s.flagged + '개 · 고쳐짐 ' + s.fixed + '개 · 차단 ' + s.blocked + '명'; },
      why: { 400: '요청을 이해하지 못했어요.', 403: '키가 맞지 않아요.', 404: '이미 없는 글이에요.', 429: '시도가 너무 많아요. 한 시간 뒤에 다시 해 주세요.' }, other: '서버가 오류로 답했어요.'
    }
  };
  var PHOTO_NAME = /^[0-9a-f]{16}\.jpg$/;
  /* the U.S. site is in English for everyone, the operator included */
  var T = TEXT.en, key = '';
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }
  function say(text) { $('msg').textContent = text || ''; }
  function call(method, path, body) {
    return fetch('/api' + path, { method: method, headers: body ? { 'Content-Type': 'application/json', 'X-Admin-Key': key } : { 'X-Admin-Key': key }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw r.status; return j; }, function () { throw r.status; }); });
  }
  function fail(status) { say(T.why[status] || T.other); }
  function decide(body, ask) { if (ask && !window.confirm(ask)) return; call('POST', '/hazards/decide', body).then(load, fail); }
  function act(label, cls, onTap) { var b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', onTap); return b; }
  function row(s, isFlagged) {
    var r = el('div', 'adm-row');
    r.appendChild(el('div', 'adm-k', s.kind + ' · ' + s.countyName + ', ' + s.state + ' · ' + s.day + ' · ' + T.by + ' ' + (s.name || T.unnamed) + ' · ' + s.flags + ' ' + T.flags + ' · ' + s.agree + ' ' + T.agree + ' · ' + s.fixedMarks + ' ' + T.fixedMarks));
    r.appendChild(el('div', 'adm-t', s.text));
    var pics = el('div', 'adm-p');
    (s.photos || []).filter(function (p) { return PHOTO_NAME.test(p); }).forEach(function (p) { var a = el('a', ''); a.href = '/api/hazards/photo/' + p; a.target = '_blank'; a.rel = 'noopener noreferrer'; var i = el('img', ''); i.loading = 'lazy'; i.alt = ''; i.src = a.href; a.appendChild(i); pics.appendChild(a); });
    r.appendChild(pics);
    var b = el('div', 'adm-b');
    b.appendChild(act(T.remove, 'go', function () { decide({ action: 'remove', id: s.id }, T.askRemove); }));
    if (isFlagged) b.appendChild(act(T.keep, '', function () { decide({ action: 'keep', id: s.id }); }));
    if (s.fixedMarks > 0) b.appendChild(act(T.reopen, '', function () { decide({ action: 'reopen', id: s.id }); }));
    b.appendChild(act(T.block, '', function () { decide({ action: 'block', key: s.key }, T.askBlock); }));
    r.appendChild(b);
    return r;
  }
  function fill(id, headId, title, rows, empty, make) {
    var box = $(id); while (box.firstChild) box.removeChild(box.firstChild);
    $(headId).hidden = false; $(headId).textContent = title + ' (' + rows.length + ')';
    if (!rows.length) box.appendChild(el('p', 'adm-msg', empty));
    rows.forEach(function (x) { box.appendChild(make(x)); });
  }
  function load() {
    call('GET', '/hazards/admin').then(function (d) {
      say(T.summary(d.stats));
      fill('flagged', 'flaggedH', T.flagged, d.flagged, T.noFlagged, function (s) { return row(s, true); });
      fill('recent', 'recentH', T.recent, d.recent, T.noRecent, function (s) { return row(s, false); });
      fill('blocked', 'blockedH', T.blocked, d.blocked, T.noBlocked, function (x) {
        var r = el('div', 'adm-row'); r.appendChild(el('div', 'adm-t', x.name || T.unnamed));
        var b = el('div', 'adm-b'); b.appendChild(act(T.unblock, '', function () { decide({ action: 'unblock', key: x.key }); })); r.appendChild(b);
        return r;
      });
    }, fail);
  }
  $('title').textContent = T.title; $('lead').textContent = T.lead; $('openBtn').textContent = T.open;
  $('key').placeholder = T.keyLabel; $('key').setAttribute('aria-label', T.keyLabel);
  $('keyForm').addEventListener('submit', function (e) { e.preventDefault(); key = $('key').value; if (!key) return say(T.needKey); load(); });
})();
