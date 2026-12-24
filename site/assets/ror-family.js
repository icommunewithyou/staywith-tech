/* ROR Labs — family: a small group of accounts that choose, item by item, what each shows the others.
   Opened from the account card. A member sees another's value only when both turned that item on; the server decides that.
   Nicknames stay on this device. Every word goes on the page as text. */
(function (root) {
  'use strict';
  /* IN_KEY only says "this device saw a family", so people without one make no request on page load */
  var NAMES_KEY = 'ror-family-names', IN_KEY = 'ror-family-in', KEYS = [NAMES_KEY, IN_KEY], SNAP_WAIT_MS = 3000;
  var ITEMS = ['alerts', 'score', 'top'], SNAP_ITEMS = ['score', 'top'];

  var WORDS = {
    ko: {
      title: '우리 가족', count: function (n) { return n + '명'; }, invite: '초대 코드 만들기', inviteHas: '초대 코드', until: function (d) { return d.getMonth() + 1 + '월 ' + d.getDate() + '일 ' + (d.getHours() < 12 ? '오전 ' : '오후 ') + (d.getHours() % 12 || 12) + '시까지, 한 번만 쓸 수 있어요.'; },
      create: '가족 만들기', lead: '가족과 묶으면, 서로 켠 항목만 볼 수 있어요. 켜지 않은 항목은 아무도 못 봐요.',
      joinHead: '초대 코드가 있나요?', code: '초대 코드', join: '합류하기', joinAsk: function (by, size) { return by ? by + '님의 가족(' + size + '명)에 들어갈까요?' : '이 가족(' + size + '명)에 들어갈까요?'; }, joinNote: '들어가도 아무것도 자동으로 보이지 않아요. 같이 볼 항목은 각자 켜요.', joinYes: '들어가기',
      me: '나', alerts: '동네 특보·재난 알림 같이 받기', score: '종합 지수와 단계', top: '가장 큰 위험 3가지', on: '켬', off: '끔',
      short: { alerts: '동네 특보·재난 알림', score: '종합 지수', top: '큰 위험 3가지' }, lockSync: '점수를 서버에 남기면 켤 수 있어요', needAccount: '계정을 만들면 가족과 묶을 수 있어요',
      risk: '큰 위험: ', idx: '지수 ', offer: function (who, item) { return who + subject(who) + " '" + item + "'" + objectOf(item) + ' 켰어요. 켜면 서로 봐요.'; }, homeAt: function (p) { return '(집: ' + p + ')'; }, noHome: '이 기기에 집이 등록돼 있지 않아요', needAlerts: '동네 특보·재난 알림을 켜면 쓸 수 있어요', turnOn: '켜기', nick: '별명',
      device: '이 기기를 가족 알림에 쓰기', needPush: '내 장소·알림에서 알림을 켜 주세요', leave: '가족에서 나가기', leaveSure: '한 번 더 누르면 나가요',
      remove: '내보내기', removeSure: '한 번 더 누르면 내보내요', left: '가족에서 나왔어요.', removed: '내보냈어요.', joined: '가족에 들어왔어요.',
      made: '가족을 만들었어요.', loading: '불러오는 중…', day: function (m, d) { return m + '월 ' + d + '일'; },
      grades: { 'safe+': '매우 안전', safe: '안전', ok: '양호', watch: '주의', risk: '위험', 'risk+': '매우 위험' },
      mods: { M1: '건강', M2: '사고', M3: '교통', M4: '돈', M5: '집', M6: '범죄·보안', M7: '재해·환경', M8: '마음·관계', M9: '법·제도' },
      err: { auth: '이 기기는 이 계정에 연결돼 있지 않아요.', code: '코드가 맞지 않거나 시간이 지났어요.', creator: '가족을 만든 사람만 할 수 있어요.',
        rate: '시도가 너무 많아요. 잠시 뒤에 다시 해 주세요.', full: '가족이 가득 찼어요.', already: '이미 가족에 들어 있어요.',
        invites: '지금 열려 있는 초대 코드가 너무 많아요. 시간이 지난 뒤에 다시 해 주세요.', devices: '가족 알림에 쓸 수 있는 기기가 가득 찼어요.',
        net: '서버에 연결하지 못했어요. 잠시 뒤에 다시 해 주세요.', none: '이제 가족에 들어 있지 않아요.', off: '그 항목이 꺼져 있어요. 먼저 켜 주세요.', other: '지금은 할 수 없어요. 잠시 뒤에 다시 해 주세요.' }
    },
    en: {
      title: 'Our family', count: function (n) { return n === 1 ? '1 person' : n + ' people'; }, invite: 'Make an invite code', inviteHas: 'Invite code', until: function (d) { return 'Works once, until ' + MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + (d.getHours() % 12 || 12) + ' ' + (d.getHours() < 12 ? 'AM' : 'PM') + '.'; },
      create: 'Start a family', lead: 'Link up, and each of you sees only what you both turned on. Anything left off stays private.',
      joinHead: 'Have an invite code?', code: 'Invite code', join: 'Join', joinAsk: function (by, size) { return 'Join ' + (by ? by + '’s family' : 'this family') + ' (' + (size === 1 ? '1 person' : size + ' people') + ')?'; }, joinNote: 'Joining shows nothing by itself — each of you turns on what to share.', joinYes: 'Join',
      me: 'Me', alerts: 'Share local warnings and disaster alerts', score: 'Overall index and level', top: 'Top 3 risks', on: 'On', off: 'Off',
      short: { alerts: 'local warnings', score: 'overall index', top: 'top risks' }, lockSync: 'Keep your score on the server to turn this on', needAccount: 'Create an account to link up with family',
      risk: 'Top risks: ', idx: 'Index ', offer: function (who, item) { return who + " turned on '" + item + "'. Turn it on too to see each other's."; }, homeAt: function (p) { return '(home: ' + p + ')'; }, noHome: 'No home is set on this device', needAlerts: 'Turn on local warnings and alerts to use this', turnOn: 'Turn on', nick: 'Nickname',
      device: 'Use this device for family alerts', needPush: 'Turn on alerts in My places and travel alerts first', leave: 'Leave the family', leaveSure: 'Tap again to leave',
      remove: 'Remove', removeSure: 'Tap again to remove', left: 'You left the family.', removed: 'Removed.', joined: 'You joined the family.',
      made: 'Family created.', loading: 'Loading…', day: function (m, d) { return MONTHS[m - 1] + ' ' + d; },
      grades: { 'safe+': 'Very safe', safe: 'Safe', ok: 'OK', watch: 'Watch', risk: 'At risk', 'risk+': 'High risk' },
      mods: { M1: 'Health', M2: 'Accidents', M3: 'Transport', M4: 'Money', M5: 'Home', M6: 'Crime', M7: 'Disaster', M8: 'Mind', M9: 'Legal' },
      err: { auth: 'This device isn’t connected to this account.', code: 'That code is wrong or has expired.', creator: 'Only the person who started the family can do that.',
        rate: 'Too many tries. Try again in a moment.', full: 'This family is full.', already: 'You’re already in a family.',
        invites: 'Too many invite codes are open. Try again later.', devices: 'No more devices can be used for family alerts.',
        net: 'Couldn’t reach the server. Try again in a moment.', none: 'You’re no longer in a family.', off: 'That item is off. Turn it on first.', other: 'Couldn’t do that. Try again in a moment.' }
    }
  };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  /* Korean particles follow the last syllable: a final consonant takes 이/을, none takes 가/를; an ID in Latin letters gets 님 */
  function hasFinal(ch) { var c = ch.charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 !== 0; }
  function subject(who) { var ch = who.slice(-1); return /[가-힣]/.test(ch) ? (hasFinal(ch) ? '이' : '가') : '님이'; }
  function objectOf(item) { return hasFinal(item.slice(-1)) ? '을' : '를'; }
  /* score and top can only be turned on by someone who keeps a score on the server; the server does not check, so the device does */
  function canTurnOn(item, synced) { return item === 'alerts' || !!synced; }
  function langOf(lang) { return /^ko/i.test(lang || '') ? 'ko' : 'en'; }
  function modsOf(w, T) { var site = w && w.RORLabs && w.RORLabs._ && w.RORLabs._.T; return { mods: (site && site.mods) || T.mods, grades: (site && site.grades) || T.grades }; }

  /* ---- what is sent: only a score kept on the server, and only the pieces that changed ---- */
  function snapOf(state) {
    var r = state && state.synced ? (state.r2 || state.r1) : null;
    if (!r) return null;
    var out = {}, total = (r.shared && r.shared.out) || r;   /* without the answers about filing, a Marketplace plan and gasoline (api/engine.js, 2026-12-24) */
    if (typeof total.idx === 'number' && isFinite(total.idx)) out.score = Math.round(total.idx);
    /* the SNS part of M8 stays on the device: r.shared is the result without SNS steps (api/engine.js, 2026-12-21) */
    var top = r.shared && Array.isArray(r.shared.top) ? r.shared.top : r.top;
    if (Array.isArray(top) && top.length) out.top = top.slice(0, 3);
    return out.score === undefined && !out.top ? null : out;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function localDay(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  /* compared with what the server keeps for me (my own row of the view), not with a copy on this device:
     that copy goes stale when I am removed, rejoin, or use another device */
  function needsSnap(me, snap, day) {
    if (!me || !me.items || !snap) return false;
    return SNAP_ITEMS.some(function (k) {
      if (me.items[k] !== true || snap[k] === undefined) return false;
      var kept = me[k];
      if (!kept || kept.day !== day) return true;
      return k === 'score' ? kept.idx !== snap.score : JSON.stringify(kept.mods) !== JSON.stringify(snap.top);
    });
  }

  /* ---- what is shown: the other members, in the server's own shape ---- */
  function dayWords(day, T) { var m = /^\d{4}-(\d\d)-(\d\d)$/.exec(day || ''); return m ? T.day(+m[1], +m[2]) : ''; }
  function rowsOf(view, names, lang, w) {
    var T = WORDS[langOf(lang)], f = view && view.family;
    if (!f || !f.members) return [];
    var look = modsOf(w, T), mine = {}, rows = [];
    f.members.forEach(function (m) { if (m.me) mine = m.items || {}; });
    f.members.forEach(function (m) {
      if (m.me) return;
      var who = (names && names[m.id]) || m.id, theirs = m.items || {};
      var parts = [];
      if (mine.score && theirs.score && m.score) parts.push(T.idx + m.score.idx + (look.grades[m.score.band] ? ' (' + look.grades[m.score.band] + ')' : '') + (dayWords(m.score.day, T) ? ' · ' + dayWords(m.score.day, T) : ''));
      if (mine.top && theirs.top && m.top && m.top.mods) parts.push(T.risk + m.top.mods.map(function (k) { return look.mods[k] || k; }).join(', '));
      parts.forEach(function (line) { rows.push({ who: who, line: line }); });
      ITEMS.forEach(function (k) {
        if (theirs[k] && !mine[k]) rows.push({ who: who, offer: k, line: T.offer(who, T.short[k]) });
      });
    });
    return rows;
  }

  /* the home named next to the family alert switch. The places page registers only U.S. places, with the home from the
     county the ZIP code found, so that county is the only home a family alert can come from: staywith.tech takes no
     Korean address (2026-12-08), on a page in any language */
  function homeOf(state) {
    var u = state && state.s1 && state.s1.us;
    if (u && /^[0-9]{5}$/.test(u.fips || '')) return u.name ? u.name + (u.st ? ', ' + u.st : '') : (u.st || u.fips);
    return null;
  }

  if (typeof module === 'object' && module.exports) { module.exports = { canTurnOn: canTurnOn, rowsOf: rowsOf, snapOf: snapOf, needsSnap: needsSnap, localDay: localDay, homeOf: homeOf, KEYS: KEYS, WORDS: WORDS }; return; }
  if (!root || !root.RORLabs || !root.RORLabs._) return;

  var I = root.RORLabs._, state = I.state, ls = I.ls, doc = root.document;
  var KO = /^ko/i.test(doc.documentElement.lang || ''), T = WORDS[KO ? 'ko' : 'en'];

  function account() { var a = root.RORAccount ? root.RORAccount.account() : null; return a && a.id && a.token ? a : null; }
  function post(path, extra) {
    var a = account();
    if (!a) return Promise.resolve({ error: 'auth' });
    return I.api('/family/' + path, Object.assign({ id: a.id, token: a.token }, extra || {}), 'POST', true).then(function (r) { return r || { error: 'net' }; }, function () { return { error: 'net' }; });
  }
  function refusal(r) { return T.err[r && r.error] || T.err.other; }
  /* the view carries this device's push address, so the server can say whether this device is the one used for family alerts */
  function viewCall() {
    return pushSub().then(function (sub) { return post('view', sub ? { endpoint: sub.endpoint } : {}).then(function (v) { v.sub = sub; return v; }); });
  }
  /* the home this device keeps, read as the places page reads it */
  function homeLabel() { return homeOf(state); }
  function nicknames() { return ls(NAMES_KEY) || {}; }
  function rememberName(id, value) { var n = Object.assign({}, nicknames()); if (value) n[id] = value; else delete n[id]; ls(NAMES_KEY, n); }

  /* ---- sending this device's score, when the person turned it on and it changed ---- */
  /* a send asked for while one runs is not dropped: one more runs after it, with the state as it is then */
  var sending = false, again = false;
  function noteFamily(v) { if (v && v.family) ls(IN_KEY, true); else if (v && v.family === null) ls(IN_KEY, null); }
  function sendSnap() {
    if (!account() || !ls(IN_KEY)) return Promise.resolve(false);
    if (sending) { again = true; return Promise.resolve(false); }
    var snap = snapOf(state);
    if (!snap) return Promise.resolve(false);
    sending = true;
    function done(x) { sending = false; if (again) { again = false; sendSnap(); } return x; }
    return viewCall().then(function (v) {
      noteFamily(v);
      var me = v.family && v.family.members.filter(function (m) { return m.me; })[0], day = localDay(new Date());
      if (!needsSnap(me, snap, day)) return false;
      var body = { day: day };
      SNAP_ITEMS.forEach(function (k) { if (me.items[k] && snap[k] !== undefined) body[k] = snap[k]; });
      return post('snap', { snap: body }).then(function (r) { return !r.error; });
    }).then(done, function () { return done(false); });
  }

  /* ---- screen ---- */
  function mk(tag, cls, text) { var e = doc.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function button(cls, text, onTap) { var b = mk('button', cls, text); b.type = 'button'; b.addEventListener('click', onTap); return b; }
  /* an on/off switch: the screen reader hears what it switches and whether it is on */
  function toggle(label, on, onTap) {
    var b = button('ob-b gh sm', on ? T.on : T.off, onTap);
    b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.setAttribute('aria-label', label + ' ' + (on ? T.on : T.off));
    return b;
  }
  function pushSub() {
    if (!root.navigator.serviceWorker || !root.navigator.serviceWorker.ready) return Promise.resolve(null);
    return root.navigator.serviceWorker.ready.then(function (reg) { return reg.pushManager.getSubscription(); }).then(null, function () { return null; });
  }
  function openPanel() {
    sendSnap();
    I.open(function (m) {
      var body = mk('div', 'ob-body'), stage = mk('div', ''), err = mk('div', 'ob-note warn', '');
      err.hidden = true; err.setAttribute('role', 'alert');
      body.appendChild(mk('div', 'ob-eb', T.title)); body.appendChild(stage); body.appendChild(err);
      m.appendChild(body);
      var codeShown = null, sub = null;
      function fail(r) { err.textContent = refusal(r); err.hidden = false; }
      function reload(keep) { if (keep !== true) err.hidden = true; stage.textContent = T.loading; viewCall().then(function (v) { if (v.error) { stage.textContent = ''; return fail(v); } draw(v); }); }
      function act(path, extra, done) { err.hidden = true; return post(path, extra).then(function (r) { if (r.error) { fail(r); if (r.error === 'none') reload(true); return r; } if (done) done(r); return r; }); }
      function draw(v) {
        sub = v.sub;
        stage.textContent = '';
        noteFamily(v);
        if (!v.family) return drawNone();
        drawFamily(v.family);
      }
      function drawNone() {
        stage.appendChild(mk('p', 'ob-h', T.lead));
        stage.appendChild(button('ob-b pri', T.create, function () { act('create', {}, function () { I.toast(T.made); reload(); }); }));
        stage.appendChild(mk('p', 'ob-h', T.joinHead));
        var code = mk('input', 'ob-num'); code.type = 'text'; code.style.fontSize = '16px'; code.placeholder = T.code; code.setAttribute('aria-label', T.code); code.autocomplete = 'off';
        var ask = mk('div', 'ob-note', ''); ask.hidden = true;
        var go = button('ob-b gh', T.join, function () {
          var c = code.value.replace(/\s+/g, '');
          if (!c) return;
          act('peek', { code: c }, function (r) {
            ask.textContent = T.joinAsk(r.by, r.size) + ' ' + T.joinNote; ask.hidden = false;
            ask.appendChild(button('ob-b pri sm', T.joinYes, function () { act('join', { code: c }, function () { I.toast(T.joined); reload(); }); }));
          });
        });
        stage.appendChild(code); stage.appendChild(go); stage.appendChild(ask);
      }
      function toggleRow(f, k, me, others) {
        var row = mk('div', 'ob-note', ''), label = mk('span', '', T[k] + ' '), locked = k !== 'alerts' && !state.synced && !me.items[k];
        row.appendChild(label);
        if (locked) { row.appendChild(mk('em', '', T.lockSync)); return row; }
        row.appendChild(toggle(T[k], !!me.items[k], function () {
          var next = {}; next[k] = !me.items[k];
          act('items', { items: next }, function () { reload(); sendSnap(); });
        }));
        row.appendChild(mk('span', '', ' · ' + others.map(function (o) { return (nicknames()[o.id] || o.id) + ' ' + (o.items[k] ? T.on : T.off); }).join(', ')));
        return row;
      }
      function drawFamily(f) {
        var me = f.members.filter(function (x) { return x.me; })[0] || { items: {} }, others = f.members.filter(function (x) { return !x.me; });
        stage.appendChild(mk('div', 'ob-h', T.count(f.members.length)));
        ITEMS.forEach(function (k) { stage.appendChild(toggleRow(f, k, me, others)); });
        rowsOf({ family: f }, nicknames(), KO ? 'ko' : 'en', root).forEach(function (r) {
          var line = mk('div', 'ob-h', r.offer ? r.line : r.who + ' · ' + r.line);
          if (r.offer && !canTurnOn(r.offer, state.synced)) line.appendChild(mk('em', '', ' ' + T.lockSync));
          else if (r.offer) line.appendChild(button('ob-b gh sm', T.turnOn, function () { var n = {}; n[r.offer] = true; act('items', { items: n }, function () { reload(); sendSnap(); }); }));
          stage.appendChild(line);
        });
        others.forEach(function (o) { stage.appendChild(memberRow(o, me)); });
        if (f.members.length < f.max) {
          stage.appendChild(button('ob-b pri sm', T.invite, function () { act('invite', {}, function (r) { codeShown.textContent = T.inviteHas + ': ' + r.code + ' · ' + T.until(new Date(r.exp)); codeShown.hidden = false; }); }));
        }
        codeShown = mk('div', 'ob-note ok', ''); codeShown.hidden = true; stage.appendChild(codeShown);
        drawDevice(f, me, sub);
        var sure = false, leave = button('ob-b gh sm', T.leave, function () {
          if (!sure) { sure = true; leave.textContent = T.leaveSure; return; }
          act('leave', {}, function () { ls(IN_KEY, null); I.toast(T.left); reload(); });
        });
        stage.appendChild(leave);
      }
      function memberRow(o, me) {
        var row = mk('div', 'ob-h', ''), nick = mk('input', 'ob-num');
        nick.type = 'text'; nick.maxLength = 12; nick.style.fontSize = '16px'; nick.placeholder = T.nick + ' (' + o.id + ')'; nick.value = nicknames()[o.id] || ''; nick.setAttribute('aria-label', T.nick + ' ' + o.id);
        nick.addEventListener('change', function () { rememberName(o.id, nick.value.trim()); });
        row.appendChild(nick);
        if (me.creator) {
          var sure = false, rm = button('ob-b gh sm', T.remove, function () {
            if (!sure) { sure = true; rm.textContent = T.removeSure; return; }
            act('remove', { member: o.id }, function () { rememberName(o.id, ''); I.toast(T.removed); reload(); });
          });
          row.appendChild(rm);
        }
        return row;
      }
      function drawDevice(f, me, sub) {
        var box = mk('div', 'ob-h', ''), on = !!(f.device && f.device.on), home = homeLabel();
        stage.appendChild(box);
        if (!me.items.alerts) { box.textContent = T.needAlerts; return; }
        if (!sub) { box.textContent = T.needPush; return; }
        box.appendChild(mk('span', '', T.device + ' '));
        box.appendChild(toggle(T.device, on, function () { act('device', { endpoint: sub.endpoint, on: !on }, reload); }));
        box.appendChild(mk('span', '', ' ' + (home ? T.homeAt(home) : T.noHome)));
      }
      reload();
    });
  }
  function panel() {
    if (!account()) { I.toast(T.needAccount); return; }
    openPanel();
  }

  root.RORFamily = { panel: panel, sendSnap: sendSnap };
  root.setTimeout(sendSnap, SNAP_WAIT_MS);
})(typeof window !== 'undefined' ? window : null);
