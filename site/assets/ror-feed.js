/* ROR Labs — the community feed: people who signed up post a short tip or talk under their ID; others reply,
   mark it helpful or report it. Reading needs no account. Everything a person wrote, their ID included, is put on
   the page with textContent, never as HTML. The same file serves the English and the Korean pages. */
(function () {
  'use strict';
  var doc = document;
  var WORDS = {
    en: {
      areas: { M1: 'Health', M2: 'Accidents', M3: 'Driving', M4: 'Money', M5: 'Home', M6: 'Crime', M7: 'Disaster', M8: 'Mind', M9: 'Legal' },
      kinds: { tip: 'Tip', talk: 'Talk' },
      tabs: ['All', 'Tips', 'Talk'],
      allRegions: 'All places', allAreas: 'All areas', general: 'General (no area)', pickArea: 'Pick an area', pickRegion: 'Pick your state',
      fRegion: 'Show posts from', fArea: 'Show area',
      kindLabel: 'What is this?', tipHint: 'Something that lowered a risk for you', talkHint: 'Anything else you want to talk about',
      areaLabel: 'Area', regionLabel: 'Where you are', textLabel: 'Your post',
      tipPh: 'e.g., I moved my commute 30 minutes earlier and miss the worst hour.', talkPh: 'e.g., Does anyone else find winter driving harder here?',
      postAs: 'Posting as ', post: 'Post', left: ' characters left',
      health: 'A post in this area can say something about your health. Share only what you are fine with anyone reading.',
      joinLead: 'Reading is open to everyone. To post or reply, sign up with an ID. The ID is the name other people see.', join: 'Sign up to post',
      helpful: 'Helpful', reply: 'Reply', report: 'Report', reported: 'Reported', del: 'Delete',
      block: 'Block', unblock: 'Unblock',
      askBlock: function (name) { return 'Stop showing posts and replies from ' + name + ' on this device? You can undo this any time.'; },
      askBlockReport: 'Report it to the operator too?',
      blockedN: function (n) { return 'Blocked: ' + n; },
      blockedNote: 'Blocked. You won’t see their posts on this device.', unblockedNote: 'Unblocked.',
      replyPh: 'Write a reply', send: 'Send',
      askReport: 'Report this to the operator? Enough reports hide it until someone looks.', askDelete: 'Delete this? It cannot be brought back.',
      more: 'Show more', empty: 'Nothing here yet. Yours could be the first.', unread: 'The feed isn’t available right now. Please try again in a moment.',
      posted: 'Posted.', replied: 'Reply added.', reportedNote: 'Thank you. The operator will see your report.', deleted: 'Deleted.',
      consentTitle: 'Before your first post',
      consent: ['Anyone can see your ID, the place and area you pick, and what you write.', 'Nothing from your answers or your index is posted for you. Only what you type here is.', 'A post about health or mind can reveal something about you. You can delete your posts at any time, and deleting your account deletes them all.'],
      age: { US: 'Posting is for people 18 or older.', KR: 'Posting is for people 15 or older.' },
      agree: 'I agree, post it', cancel: 'Cancel',
      err: {
        account: 'We couldn’t check your ID just now, so this wasn’t sent. Open "My account" and try again.',
        blocked: 'You can’t post right now.',
        kind: 'Pick whether this is a tip or talk.',
        area: 'Pick the area this tip belongs to.',
        region: 'Pick where you are.',
        short: 'A little more, please: at least 10 characters for a post, 1 for a reply.',
        long: 'That is too long: up to 500 characters for a post, 300 for a reply.',
        contact: 'Please leave out links, e-mail addresses, phone numbers and messenger names.',
        unsafe: 'Please leave out angle brackets and special invisible characters.',
        rate: 'That’s enough for today. Come back tomorrow.',
        full: 'This post has all the replies it can hold.',
        none: 'That post is no longer here.',
        own: 'That one is yours, so this button does nothing.',
        forbidden: 'Only the person who wrote it can delete it.',
        offline: 'That didn’t go through. Please try again in a moment.'
      }
    },
    ko: {
      areas: { M1: '건강', M2: '사고', M3: '교통', M4: '돈', M5: '집', M6: '범죄·보안', M7: '재해·환경', M8: '마음·관계', M9: '법·제도' },
      kinds: { tip: '팁', talk: '이야기' },
      tabs: ['전체', '팁', '이야기'],
      allRegions: '모든 지역', allAreas: '모든 영역', general: '일반 (영역 없음)', pickArea: '영역을 골라 주세요', pickRegion: '지역을 골라 주세요',
      fRegion: '볼 지역', fArea: '볼 영역',
      kindLabel: '어떤 글인가요?', tipHint: '위험을 낮추는 데 도움이 된 방법', talkHint: '그 밖에 나누고 싶은 이야기',
      areaLabel: '영역', regionLabel: '내 지역', textLabel: '올릴 글',
      tipPh: '예: 출근 시간을 30분 앞당겼더니 가장 막히는 시간을 피하게 됐어요.', talkPh: '예: 겨울철 운전이 유난히 어려운 분 또 계신가요?',
      postAs: '올리는 이름: ', post: '올리기', left: '자 남음',
      health: '이 영역의 글은 내 건강에 대한 정보를 드러낼 수 있어요. 누가 읽어도 괜찮은 내용만 올려 주세요.',
      joinLead: '읽기는 누구나 할 수 있어요. 글이나 답글을 쓰려면 아이디로 가입해 주세요. 아이디는 다른 사람에게 보이는 이름이에요.', join: '가입하고 글 쓰기',
      helpful: '도움돼요', reply: '답글', report: '신고', reported: '신고함', del: '삭제',
      block: '차단', unblock: '풀기',
      askBlock: function (name) { return name + ' 님의 글과 답글을 이 기기에서 더는 보지 않을까요? 언제든 풀 수 있어요.'; },
      askBlockReport: '운영자에게 신고도 할까요?',
      blockedN: function (n) { return '차단한 사람 ' + n + '명'; },
      blockedNote: '차단했어요. 이 기기에서 더는 보이지 않아요.', unblockedNote: '차단을 풀었어요.',
      replyPh: '답글 쓰기', send: '보내기',
      askReport: '이 글을 운영자에게 신고할까요? 신고가 여러 번 쌓이면 운영자가 확인할 때까지 가려져요.', askDelete: '삭제할까요? 되돌릴 수 없어요.',
      more: '더 보기', empty: '아직 글이 없어요. 첫 글을 남겨 보세요.', unread: '지금은 피드를 불러올 수 없어요. 잠시 뒤 다시 시도해 주세요.',
      posted: '올렸어요.', replied: '답글을 올렸어요.', reportedNote: '고마워요. 운영자가 신고를 확인할게요.', deleted: '삭제했어요.',
      consentTitle: '첫 글을 올리기 전에',
      consent: ['내 아이디, 고른 지역과 영역, 쓴 글은 이 페이지를 여는 누구에게나 보여요.', '내 답변이나 지수는 대신 올라가지 않아요. 여기에 직접 쓴 글만 올라가요.', '건강이나 마음에 대한 글은 나에 대한 정보를 드러낼 수 있어요. 내 글은 언제든 삭제할 수 있고, 계정을 삭제하면 모두 지워져요.'],
      age: { US: '글쓰기는 만 18세 이상만 할 수 있어요.', KR: '글쓰기는 만 15세 이상만 할 수 있어요.' },
      agree: '동의하고 올리기', cancel: '취소',
      err: {
        account: '지금 아이디를 확인하지 못해 보내지 않았어요. "내 계정"을 열어 본 뒤 다시 시도해 주세요.',
        blocked: '지금은 글을 올릴 수 없어요.',
        kind: '팁인지 이야기인지 골라 주세요.',
        area: '이 팁이 속한 영역을 골라 주세요.',
        region: '지역을 골라 주세요.',
        short: '조금만 더 써 주세요. 글은 10자 이상, 답글은 1자 이상이에요.',
        long: '너무 길어요. 글은 500자, 답글은 300자까지예요.',
        contact: '링크, 이메일 주소, 전화번호, 메신저 이름은 빼고 써 주세요.',
        unsafe: '꺾쇠 괄호와 보이지 않는 특수 문자는 빼고 써 주세요.',
        rate: '오늘은 여기까지예요. 내일 다시 와 주세요.',
        full: '이 글에는 답글을 더 달 수 없어요.',
        none: '그 글은 이제 없어요.',
        own: '내가 쓴 글이라 이 버튼은 쓸 수 없어요.',
        forbidden: '쓴 사람만 삭제할 수 있어요.',
        offline: '보내지 못했어요. 잠시 뒤 다시 시도해 주세요.'
      }
    }
  };
  function wordsFor(lang) { return /^ko/i.test(String(lang || '')) ? WORDS.ko : WORDS.en; }
  var US_REGIONS = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split(' ');
  var KR_REGIONS = ['서울특별시', '부산광역시', '대구광역시', '인천광역시', '광주광역시', '대전광역시', '울산광역시', '세종특별자치시', '경기도', '강원특별자치도', '충청북도', '충청남도', '전북특별자치도', '전라남도', '경상북도', '경상남도', '제주특별자치도'];
  var AREA_KEYS = ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7', 'M8', 'M9'];
  var HEALTH_AREAS = ['M1', 'M8'];
  var POST_MIN = 10, POST_MAX = 500, REPLY_MAX = 300, REMEMBERED = 300, BLOCKED_MAX = 200;
  var lang = doc.documentElement.lang;
  /* which country's places: the site says so when its page language does not (the English page of the Korean site) */
  var country = window.ROR_REGION === 'KR' || window.ROR_REGION === 'US' ? window.ROR_REGION : (/^ko/i.test(String(lang || '')) ? 'KR' : 'US');
  var REGIONS = country === 'KR' ? KR_REGIONS : US_REGIONS;
  var W = wordsFor(lang);
  window.RORFeed = { wordsFor: wordsFor, regions: function () { return REGIONS.slice(); } };

  var app = doc.getElementById('feedApp'), list = doc.getElementById('feedList');
  if (!app || !list) return;

  function el(tag, cls, words) { var e = doc.createElement(tag); if (cls) e.className = cls; if (words != null) e.textContent = words; return e; }
  function button(cls, words, onClick) { var b = el('button', cls, words); b.type = 'button'; if (onClick) b.addEventListener('click', onClick); return b; }
  function option(value, words) { var o = el('option', '', words); o.value = value; return o; }
  function select(cls, label, first, values, names) {
    var s = el('select', cls);
    s.setAttribute('aria-label', label);
    s.appendChild(option('', first));
    values.forEach(function (v) { s.appendChild(option(v, names ? names[v] : v)); });
    s.value = '';
    return s;
  }
  function stored(key) { try { return JSON.parse(window.localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
  function keep(key, value) { try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode: nothing is remembered */ } }
  function account() { var a = stored('ror-account'); return a && a.registered && typeof a.id === 'string' && typeof a.token === 'string' ? { id: a.id, token: a.token } : null; }
  function same(a, b) { return String(a || '').normalize('NFC').toLowerCase() === String(b || '').normalize('NFC').toLowerCase(); }
  function tidy(text) { return String(text || '').replace(/\s+/g, ' ').trim(); }
  function send(path, body) {
    return window.fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d || {} }; }, function () { return { ok: false, d: {} }; }); });
  }

  /* what this browser marked helpful or reported, so the buttons look the same on the next visit */
  var mine = stored('ror-feed-mine');
  if (!mine || typeof mine !== 'object' || !Array.isArray(mine.h) || !Array.isArray(mine.r)) mine = { h: [], r: [] };
  function mark(kind, id, on) {
    var rest = mine[kind].filter(function (x) { return x !== id; });
    mine[kind] = (on ? rest.concat(id) : rest).slice(-REMEMBERED);
    keep('ror-feed-mine', mine);
  }
  /* IDs this visitor chose to stop seeing: kept on this device only, never sent anywhere. Junk in the stored value is dropped. */
  function readBlocked() {
    var v = stored('ror-feed-blocked');
    return Array.isArray(v) ? v.filter(function (x) { return typeof x === 'string' && x; }).slice(-BLOCKED_MAX) : [];
  }
  var blocked = readBlocked();
  function isBlocked(name) { return blocked.some(function (b) { return same(b, name); }); }
  /* my own posts and replies are never hidden, even if my own ID ended up in the list */
  function hides(name) { var me = account(); return isBlocked(name) && !(me && same(name, me.id)); }
  /* the list is read again before every change, so a second tab cannot overwrite what the first one saved */
  function block(name) {
    blocked = readBlocked();
    if (!tidy(name) || isBlocked(name)) return;
    blocked = blocked.concat(String(name)).slice(-BLOCKED_MAX);
    keep('ror-feed-blocked', blocked); say(W.blockedNote, true); render(); settleFocus();
  }
  function unblock(name) {
    blocked = readBlocked().filter(function (b) { return !same(b, name); });
    keep('ror-feed-blocked', blocked); say(W.unblockedNote, true); render(); settleFocus();
  }
  /* the button that was pressed is gone after the redraw: keep the keyboard place on the blocked row, or on the note */
  function settleFocus() {
    var target = blockedRow.hidden ? note : blockedRow;
    if (target.focus) target.focus();
  }
  /* the view picked last time; anything that is not one of the choices is dropped */
  var saved = stored('ror-feed-view') || {};
  var view = {
    region: REGIONS.indexOf(saved.region) >= 0 ? saved.region : '',
    area: AREA_KEYS.indexOf(saved.area) >= 0 ? saved.area : '',
    kind: saved.kind === 'tip' || saved.kind === 'talk' ? saved.kind : ''
  };
  var items = [], next = null, open = {};

  var note = el('p', 'feed-note');
  note.setAttribute('role', 'status'); note.setAttribute('aria-live', 'polite'); note.setAttribute('tabindex', '-1');
  function say(words, good) { note.textContent = words; note.className = 'feed-note' + (good ? ' ok' : ''); }
  function refused(r) { say(W.err[r && r.d && r.d.error] || W.err.offline); }

  /* ---- first post or reply: the server asks once for agreement that posts are public */
  var consent = el('div', 'feed-consent'), retry = null;
  consent.hidden = true;
  consent.appendChild(el('b', '', W.consentTitle));
  W.consent.concat(W.age[country]).forEach(function (line) { consent.appendChild(el('p', '', line)); });
  var consentBar = el('div', 'feed-bar');
  consentBar.appendChild(button('btn btn-navy go', W.agree, function () { var again = retry; retry = null; consent.hidden = true; if (again) again(); }));
  consentBar.appendChild(button('btn btn-ghost', W.cancel, function () { retry = null; consent.hidden = true; }));
  consent.appendChild(consentBar);
  /* sends, and if the server wants agreement first, shows the box and sends once more with it */
  var writing = false;
  function write(path, body, done) {
    function go(agreed) {
      var b = {}; Object.keys(body).forEach(function (k) { b[k] = body[k]; });
      if (agreed) b.agree = true;
      writing = true;
      return send(path, b).then(function (r) {
        writing = false;
        if (r.ok && r.d.ok) return done(r.d);
        if (r.d.error === 'consent' && !agreed) { retry = function () { go(true); }; consent.hidden = false; if (consent.scrollIntoView) consent.scrollIntoView({ block: 'nearest' }); return; }
        refused(r);
      }).catch(function () { writing = false; say(W.err.offline); });
    }
    /* one at a time: a press while the last one is still on its way would post twice */
    return writing ? Promise.resolve() : go(false);
  }

  /* ---- one post */
  function meta(p) { return [p.region, W.areas[p.area] || '', W.kinds[p.kind] || '', p.day].filter(Boolean).join(' · '); }
  function replyRow(p, r, me) {
    var row = el('div', 'freply'), words = el('p', '');
    words.appendChild(el('b', '', String(r.name || '')));
    words.appendChild(doc.createTextNode(' ' + String(r.text || '')));
    row.appendChild(words);
    var bar = el('div', 'fbar');
    bar.appendChild(el('span', '', String(r.day || '')));
    if (me && same(r.name, me.id)) {
      bar.appendChild(button('f-del', W.del, function () {
        if (!window.confirm(W.askDelete)) return;
        send('/api/feed/delete', { account: me, postId: p.id, replyId: r.id }).then(function (a) {
          if (!a.ok) return refused(a);
          p.replies = p.replies.filter(function (x) { return x.id !== r.id; }); say(W.deleted, true); render();
        }).catch(function () { say(W.err.offline); });
      }));
    } else {
      if (me) {
        var rep = button('f-report', mine.r.indexOf(r.id) >= 0 ? W.reported : W.report, function () { if (window.confirm(W.askReport)) sendReport(p, r, rep); });
        rep.disabled = mine.r.indexOf(r.id) >= 0;
        bar.appendChild(rep);
      }
      if (tidy(r.name)) bar.appendChild(blockButton(p, r));     /* blocking goes by name: with none there is nothing to block */
    }
    row.appendChild(bar);
    return row;
  }
  /* asks first; a signed-in visitor is then asked whether to report it too, unless it was reported already */
  function blockButton(p, r) {
    var item = r || p;
    return button('f-block', W.block, function () {
      if (!window.confirm(W.askBlock(item.name))) return;
      if (account() && mine.r.indexOf(item.id) < 0 && window.confirm(W.askBlockReport)) sendReport(p, r, null);
      block(item.name);
    });
  }
  function sendReport(p, r, btn) {
    var me = account();
    if (!me) return;
    var body = { account: me, postId: p.id };
    if (r) body.replyId = r.id;
    send('/api/feed/report', body).then(function (a) {
      if (!a.ok) return refused(a);
      mark('r', r ? r.id : p.id, true); if (btn) { btn.disabled = true; btn.textContent = W.reported; } say(W.reportedNote, true);
    }).catch(function () { say(W.err.offline); });
  }
  function postCard(p) {
    var me = account(), own = !!me && same(p.name, me.id);
    var card = el('article', 'post fpost');
    var who = el('div', 'who'), about = el('div', '');
    who.appendChild(el('div', 'av', String(p.name || '?').slice(0, 1).toUpperCase()));
    about.appendChild(el('b', '', String(p.name || '')));
    about.appendChild(doc.createTextNode(meta(p)));
    who.appendChild(about);
    card.appendChild(who);
    card.appendChild(el('p', 'body', String(p.text || '')));

    var bar = el('div', 'fbar');
    var helped = mine.h.indexOf(p.id) >= 0;
    var help = button('f-help' + (helped ? ' on' : ''), W.helpful + ' · ' + (p.helpful || 0), function () {
      var who2 = account();
      if (!who2) return say(W.joinLead);
      send('/api/feed/helpful', { account: who2, postId: p.id }).then(function (a) {
        if (!a.ok) return refused(a);
        p.helpful = a.d.count; mark('h', p.id, a.d.on === true);
        help.textContent = W.helpful + ' · ' + a.d.count; help.className = 'f-help' + (a.d.on ? ' on' : '');
        help.setAttribute('aria-pressed', a.d.on ? 'true' : 'false');
      }).catch(function () { say(W.err.offline); });
    });
    help.disabled = own;
    help.setAttribute('aria-pressed', helped ? 'true' : 'false');
    bar.appendChild(help);
    var replies = el('div', 'freplies');
    replies.hidden = !open[p.id];
    var shown = (p.replies || []).filter(function (r) { return !hides(r.name); });
    var toggle = button('f-reply', W.reply + ' · ' + shown.length, function () { open[p.id] = !open[p.id]; replies.hidden = !open[p.id]; toggle.setAttribute('aria-expanded', open[p.id] ? 'true' : 'false'); });
    toggle.setAttribute('aria-expanded', open[p.id] ? 'true' : 'false');
    bar.appendChild(toggle);
    if (own) {
      bar.appendChild(button('f-del', W.del, function () {
        if (!window.confirm(W.askDelete)) return;
        send('/api/feed/delete', { account: me, postId: p.id }).then(function (a) {
          if (!a.ok) return refused(a);
          items = items.filter(function (x) { return x.id !== p.id; }); say(W.deleted, true); render();
        }).catch(function () { say(W.err.offline); });
      }));
    } else {
      if (me) {
        var rep = button('f-report', mine.r.indexOf(p.id) >= 0 ? W.reported : W.report, function () { if (window.confirm(W.askReport)) sendReport(p, null, rep); });
        rep.disabled = mine.r.indexOf(p.id) >= 0;
        bar.appendChild(rep);
      }
      if (tidy(p.name)) bar.appendChild(blockButton(p, null));
    }
    card.appendChild(bar);

    shown.forEach(function (r) { replies.appendChild(replyRow(p, r, me)); });
    if (me) {
      var line = el('form', 'freply-new'), input = el('input', 'freply-text'), go = el('button', 'btn btn-navy', W.send);
      input.type = 'text'; input.maxLength = REPLY_MAX; input.placeholder = W.replyPh; input.setAttribute('aria-label', W.replyPh); go.type = 'submit';
      line.appendChild(input); line.appendChild(go);
      line.addEventListener('submit', function (e) {
        e.preventDefault();
        var words = tidy(input.value), who3 = account();
        if (!who3) return say(W.joinLead);
        if (!words) return say(W.err.short);
        go.disabled = true;
        write('/api/feed/reply', { account: who3, postId: p.id, text: words }, function (d) {
          p.replies = (p.replies || []).concat(d.reply); open[p.id] = true; say(W.replied, true); render();
        }).then(function () { go.disabled = false; });
      });
      replies.appendChild(line);
    }
    card.appendChild(replies);
    return card;
  }
  function render() {
    list.textContent = '';
    showBlocked();
    var visible = items.filter(function (p) { return !hides(p.name); });
    if (!visible.length) { list.appendChild(el('p', 'feed-empty', W.empty)); return; }
    visible.forEach(function (p) { list.appendChild(postCard(p)); });
  }
  /* a line under the list: how many are blocked, and a way to undo each */
  var blockedRow = button('btn btn-ghost feed-blocked', '', function () {
    blockedList.hidden = !blockedList.hidden; blockedRow.setAttribute('aria-expanded', blockedList.hidden ? 'false' : 'true');
  });
  var blockedList = el('div', 'feed-blocked-list');
  blockedList.id = 'feedBlockedList';
  blockedRow.setAttribute('aria-controls', 'feedBlockedList'); blockedRow.setAttribute('aria-expanded', 'false');
  blockedRow.hidden = true; blockedList.hidden = true;
  function showBlocked() {
    blockedRow.hidden = !blocked.length;
    blockedRow.textContent = W.blockedN(blocked.length);
    blockedList.textContent = '';
    if (!blocked.length) { blockedList.hidden = true; blockedRow.setAttribute('aria-expanded', 'false'); }
    blocked.forEach(function (name) {
      var line = el('div', 'feed-blocked-item');
      line.appendChild(el('span', '', name));
      line.appendChild(button('btn btn-ghost f-unblock', W.unblock, function () { unblock(name); }));
      blockedList.appendChild(line);
    });
  }

  /* ---- reading */
  var more = button('btn btn-ghost feed-more', W.more, function () { load(true); });
  more.hidden = true;
  function address(after) {
    var q = ['sort=' + (view.kind === 'tip' ? 'helpful' : 'new')];
    if (view.region) q.push('region=' + encodeURIComponent(view.region));
    if (view.area) q.push('area=' + view.area);
    if (view.kind) q.push('kind=' + view.kind);
    if (after) q.push('after=' + encodeURIComponent(after));
    return '/api/feed?' + q.join('&');
  }
  var asked = 0;
  function load(further) {
    var mineTurn = ++asked;
    return window.fetch(address(further ? next : null), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('status ' + r.status); return r.json(); })
      .then(function (d) {
        /* a newer request has been made since: its answer is the one to show */
        if (mineTurn !== asked) return;
        var got = Array.isArray(d && d.items) ? d.items : [];
        var have = {}; (further ? items : []).forEach(function (p) { have[p.id] = true; });
        items = (further ? items : []).concat(got.filter(function (p) { return p && !have[p.id]; }));
        next = d && typeof d.next === 'string' ? d.next : null;
        more.hidden = !next;
        render();
      })
      .catch(function () { if (mineTurn !== asked) return; if (!further) { more.hidden = true; items = []; list.textContent = ''; list.appendChild(el('p', 'feed-empty', W.unread)); } else say(W.unread); });
  }

  /* ---- choosing what to read */
  var filters = el('div', 'feed-filters');
  var fRegion = select('feed-f-region', W.fRegion, W.allRegions, REGIONS), fArea = select('feed-f-area', W.fArea, W.allAreas, AREA_KEYS, W.areas);
  fRegion.value = view.region; fArea.value = view.area;
  var tabs = el('div', 'feed-tabs'), tabKinds = ['', 'tip', 'talk'], tabButtons = [];
  function showTabs() { tabButtons.forEach(function (b, i) { b.className = 'feed-tab' + (tabKinds[i] === view.kind ? ' on' : ''); b.setAttribute('aria-pressed', tabKinds[i] === view.kind ? 'true' : 'false'); }); }
  function changed() { keep('ror-feed-view', view); showTabs(); load(false); }
  tabKinds.forEach(function (k, i) { var b = button('feed-tab', W.tabs[i], function () { view.kind = k; changed(); }); tabButtons.push(b); tabs.appendChild(b); });
  showTabs();
  fRegion.addEventListener('change', function () { view.region = REGIONS.indexOf(fRegion.value) >= 0 ? fRegion.value : ''; changed(); });
  fArea.addEventListener('change', function () { view.area = AREA_KEYS.indexOf(fArea.value) >= 0 ? fArea.value : ''; changed(); });
  filters.appendChild(tabs); filters.appendChild(fRegion); filters.appendChild(fArea);

  /* ---- writing */
  var writer = el('div', 'feed-writer');
  /* where the visitor said they live, if this browser knows; only used to pre-pick the place */
  function homeRegion() {
    try {
      var s1 = window.RORLabs && window.RORLabs._ && window.RORLabs._.state && window.RORLabs._.state.s1;
      var r = s1 && (country === 'KR' ? s1.sido : s1.us && s1.us.st);
      return REGIONS.indexOf(r) >= 0 ? r : '';
    } catch (e) { return ''; }
  }
  function field(label, control) { var f = el('label', 'feed-field'); f.appendChild(el('span', '', label)); f.appendChild(control); return f; }
  function composer(me) {
    var form = el('form', 'feed-new'), kind = 'tip';
    var kinds = el('div', 'feed-tabs'), kindButtons = [];
    var area = select('feed-area', W.areaLabel, W.pickArea, AREA_KEYS, W.areas), region = select('feed-region', W.regionLabel, W.pickRegion, REGIONS);
    var text = el('textarea', 'feed-text'), left = el('span', 'feed-left'), health = el('p', 'feed-health', W.health), hint = el('p', 'feed-hint');
    var go = el('button', 'btn btn-navy', W.post);
    go.type = 'submit'; text.rows = 3; text.maxLength = POST_MAX; text.setAttribute('aria-label', W.textLabel);
    region.value = homeRegion();
    function count() { left.textContent = (POST_MAX - String(text.value || '').length) + W.left; }
    function show() {
      kindButtons.forEach(function (b, i) { var on = (i === 0) === (kind === 'tip'); b.className = 'feed-tab' + (on ? ' on' : ''); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      hint.textContent = kind === 'tip' ? W.tipHint : W.talkHint;
      text.placeholder = kind === 'tip' ? W.tipPh : W.talkPh;
      area.firstChild.textContent = kind === 'tip' ? W.pickArea : W.general;
      health.hidden = HEALTH_AREAS.indexOf(area.value) < 0;
    }
    ['tip', 'talk'].forEach(function (k) { var b = button('feed-tab', W.kinds[k], function () { kind = k; show(); }); kindButtons.push(b); kinds.appendChild(b); });
    area.addEventListener('change', show);
    text.addEventListener('input', count);
    text.addEventListener('focus', function () { if (!region.value) region.value = homeRegion(); });
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var words = tidy(text.value), who = account();
      if (!who) return build();
      if (kind === 'tip' && AREA_KEYS.indexOf(area.value) < 0) return say(W.err.area);
      if (REGIONS.indexOf(region.value) < 0) return say(W.err.region);
      if (words.length < POST_MIN) return say(W.err.short);
      if (words.length > POST_MAX) return say(W.err.long);
      go.disabled = true;
      write('/api/feed', { account: who, kind: kind, area: area.value || '', region: region.value, text: words }, function (d) {
        text.value = ''; count(); say(W.posted, true);
        /* it joins the list on screen only when it fits what is being shown */
        var fits = (!view.region || view.region === d.post.region) && (!view.area || view.area === d.post.area) && (!view.kind || view.kind === d.post.kind);
        if (fits) { items = [d.post].concat(items.filter(function (x) { return x.id !== d.post.id; })); render(); }
      }).then(function () { go.disabled = false; });
    });
    var top = el('div', 'feed-row');
    top.appendChild(kinds); top.appendChild(hint);
    var picks = el('div', 'feed-row');
    picks.appendChild(field(W.areaLabel, area)); picks.appendChild(field(W.regionLabel, region));
    var foot = el('div', 'feed-row');
    foot.appendChild(el('span', 'feed-as', W.postAs + me.id)); foot.appendChild(left); foot.appendChild(go);
    form.appendChild(top); form.appendChild(picks); form.appendChild(text); form.appendChild(health); form.appendChild(foot);
    show(); count();
    return form;
  }
  function joinBox() {
    var box = el('div', 'feed-join');
    box.appendChild(el('p', '', W.joinLead));
    box.appendChild(button('btn btn-navy', W.join, function () {
      var A = window.RORAccount;
      /* signed up elsewhere on the page a moment ago: straight to the text box */
      if (account()) { build(); render(); return; }
      if (A && typeof A.setup === 'function') A.setup(function () { build(); render(); });
      else say(W.err.account);
    }));
    return box;
  }
  var signedIn = null;
  function build() {
    var me = account();
    signedIn = me ? me.id : '';
    writer.textContent = '';
    writer.appendChild(me ? composer(me) : joinBox());
  }
  /* signing up, deleting the account or opening the page in another tab changes who is writing */
  function recheck() { var me = account(); if ((me ? me.id : '') !== signedIn) { build(); render(); } }
  doc.addEventListener('visibilitychange', recheck);
  doc.addEventListener('ror:account', recheck);
  /* sign-up happens higher on the same page and sends no signal of its own, so the page is asked again whenever the visitor
     gets a result, scrolls or taps: one read of local storage each time */
  doc.addEventListener('ror:score', recheck);
  doc.addEventListener('scroll', recheck, { passive: true });
  doc.addEventListener('pointerdown', recheck, { passive: true });
  if (window.addEventListener) {
    window.addEventListener('storage', function (e) {
      /* another tab changed the blocked list; a null key means all storage was cleared */
      if (e && (e.key === null || e.key === 'ror-feed-blocked')) { blocked = readBlocked(); render(); }
      recheck();
    });
    window.addEventListener('focus', recheck);
  }

  app.textContent = '';
  app.appendChild(writer); app.appendChild(consent); app.appendChild(note); app.appendChild(filters); app.appendChild(list); app.appendChild(more); app.appendChild(blockedRow); app.appendChild(blockedList);
  build();
  load(false);
})();
