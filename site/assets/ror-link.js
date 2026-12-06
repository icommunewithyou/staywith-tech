/* ROR Labs — one account on several devices.
   A signed-in device proves its passphrase and makes a 6-digit code (good for 10 minutes). The new device types the ID,
   the code and the same passphrase, and joins with a token of its own. The passphrase never leaves a device: the code
   travels with a small "check": a random secret encrypted with a key made from the passphrase. The server keeps the check and
   the secret's hash (the lock). The new device opens the check with the passphrase typed there and sends the secret back as
   its key, so the ID and the code alone join nothing.
   Answers and index results stay on each device. Every word goes on the page as text. */
(function () {
  'use strict';
  if (!window.RORLabs || !window.RORLabs._ || !(window.crypto && crypto.subtle)) return;
  var I = window.RORLabs._, state = I.state, ls = I.ls, T0 = I.T;
  var enc = new TextEncoder();
  var SECRET_BYTES = 32, MAX_DEVICES = 5, CODE_MINUTES = 10;
  var ID_RE = /^[가-힣A-Za-z0-9_]{2,20}$/, CODE_RE = /^\d{6}$/;
  var PHONE_MAX_SHORT_SIDE = 600;

  var WORDS = {
    en: {
      shareTitle: 'Use this account on another device', shareLead: 'Type your passphrase to make a code. Then enter the code on your phone, tablet or other computer.',
      pass: 'Passphrase', makeCode: 'Make a code', passBad: 'That’s not the passphrase for this device.',
      codeFor: 'Good for ' + CODE_MINUTES + ' minutes. It works once.', codeHow: 'On the other device, choose Log in on the first screen and enter this code.',
      full: 'This account already has ' + MAX_DEVICES + ' devices. Remove one first.',
      listTitle: 'Devices on this account ({n} of {max})', thisDevice: 'This device', added: 'added {day}', used: 'last used {day}',
      computer: 'Computer', phone: 'Phone', tablet: 'Tablet', device: 'Device',
      remove: 'Remove', removeSure: 'Tap again to remove', removed: 'Device removed', removeFail: 'Couldn’t remove that device. Try again in a moment.',
      listFail: 'Couldn’t load the device list. Check your connection.', notYet: 'This account hasn’t reached our server yet. Try again when you’re online.',
      gone: 'This device is no longer connected to this account. It may have been removed from another device.', again: 'Connect again',
      joinTitle: 'Use my account on this device', joinLead: 'On a device where you’re already signed up, open “Use on another device” and make a code. Then enter it here.',
      id: 'ID', code: '6-digit code', passSame: 'Use the same passphrase as on your other device.', connect: 'Connect',
      stay: 'Your answers and index stay on each device. Answer the 8 questions here, or bring a backup file over.',
      idBad: 'Check the ID. It has 2–20 letters, numbers, or _.', codeBad: 'The code has 6 digits.', passNeed: 'Type your passphrase.',
      codeWrong: 'That ID and code don’t match, or the code has run out. Make a new code on your other device.',
      rate: 'Too many tries. Wait an hour, then make a new code.', passOther: 'That’s not the same passphrase as on your other device.',
      tokenBad: 'This device couldn’t join. Make a new code and try again.', saveFail: 'This device was added to your account but couldn’t save it here. On your other device, remove it from the list, then try again.', netErr: 'Couldn’t reach the server', joined: 'Connected. This device now uses your account.'
    },
    ko: {
      shareTitle: '다른 기기에서 이 계정 쓰기', shareLead: '비밀구절을 넣으면 코드를 만들어요. 그 코드를 휴대폰, 태블릿, 다른 컴퓨터에 넣어 주세요.',
      pass: '비밀구절', makeCode: '코드 만들기', passBad: '이 기기의 비밀구절이 아니에요.',
      codeFor: CODE_MINUTES + '분 동안 한 번만 쓸 수 있어요.', codeHow: '다른 기기의 첫 화면에서 “로그인”을 골라 이 코드를 넣어 주세요.',
      full: '이 계정에는 이미 기기가 ' + MAX_DEVICES + '개 있어요. 하나를 먼저 빼 주세요.',
      listTitle: '이 계정의 기기 ({max}개 중 {n}개)', thisDevice: '이 기기', added: '{day} 추가', used: '{day} 마지막 사용',
      computer: '컴퓨터', phone: '휴대폰', tablet: '태블릿', device: '기기',
      remove: '빼기', removeSure: '한 번 더 누르면 빼요', removed: '기기를 뺐어요', removeFail: '기기를 빼지 못했어요. 잠시 뒤에 다시 해 주세요.',
      listFail: '기기 목록을 불러오지 못했어요. 연결을 확인해 주세요.', notYet: '이 계정이 아직 서버에 등록되지 않았어요. 인터넷에 연결된 뒤 다시 해 주세요.',
      gone: '이 기기는 더 이상 이 계정에 연결돼 있지 않아요. 다른 기기에서 뺐을 수 있어요.', again: '다시 연결',
      joinTitle: '이 기기에서 내 계정 쓰기', joinLead: '이미 가입한 기기에서 “다른 기기에서 쓰기”를 열어 코드를 만든 뒤 여기에 넣어 주세요.',
      id: '아이디', code: '코드 6자리', passSame: '다른 기기와 같은 비밀구절을 써 주세요.', connect: '연결',
      stay: '답과 지수는 기기마다 따로 있어요. 여기서 8가지 질문에 답하거나 백업 파일을 가져오세요.',
      idBad: '아이디를 확인해 주세요. 2~20자예요.', codeBad: '코드는 숫자 6자리예요.', passNeed: '비밀구절을 넣어 주세요.',
      codeWrong: '아이디와 코드가 맞지 않거나 코드 시간이 지났어요. 다른 기기에서 코드를 새로 만들어 주세요.',
      rate: '시도가 너무 많아요. 한 시간 뒤에 코드를 새로 만들어 주세요.', passOther: '다른 기기의 비밀구절과 달라요.',
      tokenBad: '이 기기를 연결하지 못했어요. 코드를 새로 만들어 다시 해 주세요.', saveFail: '계정에는 이 기기가 더해졌지만 여기에 저장하지 못했어요. 다른 기기의 목록에서 이 기기를 뺀 뒤 다시 해 주세요.', netErr: '서버에 연결하지 못했어요', joined: '연결했어요. 이제 이 기기에서 내 계정을 써요.'
    }
  };
  function wordsFor(lang) { return /^ko/i.test(lang || '') ? WORDS.ko : WORDS.en; }
  var KO = /^ko/i.test(document.documentElement.lang || ''), T = wordsFor(KO ? 'ko' : 'en');
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  var style = document.createElement('style');
  style.textContent = '.lk-code{display:grid;gap:4px;justify-items:center;margin-top:12px;padding:14px;border-radius:14px;background:var(--surface-2,#F6F6F6)}' +
    '.lk-code b{font-size:30px;letter-spacing:.12em;font-variant-numeric:tabular-nums}.lk-code span{font-size:13px;color:var(--muted,#666);text-align:center}' +
    '.lk-list{display:grid;gap:8px;margin-top:8px}.lk-dev{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:var(--surface-2,#F6F6F6);font-size:14px}' +
    '.lk-make{display:grid;grid-template-columns:1fr auto;gap:8px;margin-top:10px}.lk-fields{display:grid;gap:8px;margin-top:10px}' +
    '.lk-code[hidden],.lk-make[hidden]{display:none}@media (max-width:480px){.lk-make{grid-template-columns:1fr}}';
  document.head.appendChild(style);

  function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fill(text, values) { return text.replace(/\{(\w+)\}/g, function (all, name) { return values[name]; }); }
  function heading(icon, text) { var h = mk('div', 'ob-eb'); var i = mk('i', 'ph ' + icon); i.setAttribute('aria-hidden', 'true'); h.appendChild(i); h.appendChild(document.createTextNode(' ' + text)); return h; }
  function field(placeholder, mode) { var i = mk('input', 'ob-num'); i.type = 'text'; i.style.fontSize = '16px'; i.placeholder = placeholder; i.autocomplete = 'off'; i.autocapitalize = 'off'; i.spellcheck = false; if (mode) i.inputMode = mode; i.setAttribute('aria-label', placeholder); return i; }
  function button(cls, text, onTap) { var b = mk('button', cls, text); b.type = 'button'; b.addEventListener('click', onTap); return b; }
  function note() { var n = mk('div', 'ob-note warn', ''); n.hidden = true; n.setAttribute('role', 'alert'); return n; }
  function say(n, text) { n.textContent = text; n.hidden = false; }
  function dayWords(day) { var p = String(day || '').split('-'); if (p.length !== 3) return ''; return KO ? Number(p[1]) + '월 ' + Number(p[2]) + '일' : MONTHS[Number(p[1]) - 1] + ' ' + Number(p[2]); }
  function account() { return window.RORAccount ? window.RORAccount.account() : null; }
  function newToken() { return I.b64(crypto.getRandomValues(new Uint8Array(30))).replace(/[^A-Za-z0-9]/g, '').slice(0, 32); }
  /* what the device says about itself: one of three words, from touch and screen size. No browser name, no model. */
  function kind() {
    if (!(navigator.maxTouchPoints > 0)) return 'computer';
    return Math.min(screen.width, screen.height) < PHONE_MAX_SHORT_SIDE ? 'phone' : 'tablet';
  }

  /* ---- the passphrase check: made where the code is made, opened where the code is used ---- */
  function makeCheck(pass) {
    var salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
    var secret = crypto.getRandomValues(new Uint8Array(SECRET_BYTES)), check = null;
    return I.deriveKey(pass, salt)
      .then(function (key) { return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, secret); })
      .then(function (ct) { check = { salt: I.b64(salt), iv: I.b64(iv), ct: I.b64(new Uint8Array(ct)) }; return crypto.subtle.digest('SHA-256', enc.encode(I.b64(secret))); })
      .then(function (hash) { return { check: check, lock: hex(new Uint8Array(hash)) }; });
  }
  function openCheck(pass, check) {
    return I.deriveKey(pass, I.unb64(check.salt))
      .then(function (key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: I.unb64(check.iv) }, key, I.unb64(check.ct)); })
      .then(function (secret) { return I.b64(new Uint8Array(secret)); });
  }
  function hex(bytes) { var out = ''; for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16); return out; }

  /* ---- a signed-in device: make a code, see and remove devices ---- */
  function deviceRow(d, acc, reload, err) {
    var row = mk('div', 'lk-dev'), label = d.current ? T.thisDevice : T[d.kind] || T.device;
    var parts = [label];
    if (d.current && d.kind) parts.push(T[d.kind].toLowerCase());
    parts.push(fill(T.added, { day: dayWords(d.added) }));
    if (!d.current && d.seen) parts.push(fill(T.used, { day: dayWords(d.seen) }));
    row.appendChild(mk('span', '', parts.join(' · ')));
    if (d.current) return row;
    var sure = false;
    var rm = button('ob-b gh sm', T.remove, function () {
      if (!sure) { sure = true; rm.textContent = T.removeSure; return; }
      rm.disabled = true;
      I.api('/account/devices/remove', { id: acc.id, token: acc.token, d: d.d }, 'POST', true)
        .then(function (r) { if (r && r.error) throw new Error(r.error); I.toast(T.removed); reload(); })
        .catch(function () { rm.disabled = false; say(err, T.removeFail); reload(); });
    });
    row.appendChild(rm);
    return row;
  }
  function share(cb) {
    var acc = account();
    if (!acc || !acc.id) return join(cb);
    I.open(function (m) {
      var body = mk('div', 'ob-body');
      body.appendChild(heading('ph-devices', T.shareTitle));
      var lead = mk('p', 'ob-h', T.shareLead); body.appendChild(lead);
      var pass = I.passField(T.pass, 'eye'); pass.autocomplete = 'current-password';
      var err = note(), codeBox = mk('div', 'lk-code'); codeBox.hidden = true;
      var make = button('ob-b pri', T.makeCode, function () {
        var typed = pass.value;
        if (!typed) return say(err, T.passNeed);
        make.disabled = true; err.hidden = true;
        Promise.resolve().then(function () { return window.RORAccount.prove(typed); })
          .then(function () { return makeCheck(typed); }, function () { throw 'pass'; })
          .then(function (made) { return I.api('/account/link/start', { id: acc.id, token: acc.token, check: made.check, lock: made.lock, kind: kind() }, 'POST', true); })
          .then(function (r) {
            make.disabled = false;
            if (r && r.error === 'full') return say(err, T.full);
            if (r && r.error === 'auth') return say(err, T.gone);
            if (!r || r.error || !CODE_RE.test(r.code)) return say(err, T.netErr);
            pass.value = '';
            codeBox.textContent = '';
            codeBox.appendChild(mk('b', '', r.code.slice(0, 3) + ' ' + r.code.slice(3)));
            codeBox.appendChild(mk('span', '', T.codeFor));
            codeBox.appendChild(mk('span', '', T.codeHow));
            codeBox.hidden = false;
          })
          .catch(function (e) { make.disabled = false; say(err, e === 'pass' ? T.passBad : T.netErr); });
      });
      var row = mk('div', 'lk-make'); row.appendChild(pass.box); row.appendChild(make);
      body.appendChild(row); body.appendChild(err); body.appendChild(codeBox);

      var listTitle = mk('div', 'ob-lbl', ''), list = mk('div', 'lk-list'), listErr = note();
      listTitle.style.marginTop = '18px';
      body.appendChild(listTitle); body.appendChild(list); body.appendChild(listErr);
      function gone() {
        list.textContent = ''; listTitle.textContent = ''; row.hidden = true; codeBox.hidden = true; lead.hidden = true; err.hidden = true;
        say(listErr, T.gone);
        var ft = mk('div', 'ob-ft'); ft.style.justifyContent = 'flex-end';
        ft.appendChild(button('ob-b pri', T.again, function () { I.close(); join(cb, { again: true }); }));
        body.appendChild(ft);
      }
      function load() {
        if (!acc.registered) return say(listErr, T.notYet);
        I.api('/account/devices', { id: acc.id, token: acc.token }, 'POST', true).then(function (r) {
          if (r && r.error === 'auth') return gone();
          if (!r || r.error || !Array.isArray(r.devices)) return say(listErr, T.listFail);
          listTitle.textContent = fill(T.listTitle, { n: r.devices.length, max: r.max || MAX_DEVICES });
          list.textContent = '';
          r.devices.forEach(function (d) { list.appendChild(deviceRow(d, acc, load, listErr)); });
        }).catch(function () { say(listErr, T.listFail); });
      }
      load();
      m.appendChild(body);
    });
  }

  /* ---- a new device: ID + code + the same passphrase ---- */
  function keepOnDevice(pass, acc, answer) {
    var salt = crypto.getRandomValues(new Uint8Array(16));
    return I.deriveKey(pass, salt).then(function (key) {
      state.key = key; state.vault = Object.assign({}, state.vault || {}, { salt: I.b64(salt) }); state.locked = false;
      return I.vaultWrite();
    }).then(function () {
      var now = Date.now();
      ls('ror-account', { id: acc.id, token: acc.token, at: now, registered: true, tos: now, mk: answer.marketing === true, sealSent: !!answer.rec });
      if (answer.rec) ls('ror-recover', answer.rec);
    });
  }
  function join(cb, opts) {
    var again = !!(opts && opts.again), had = account();
    if (!again && state.vault && state.locked && window.RORAccount && window.RORAccount.unlock) return window.RORAccount.unlock(function () { join(cb, opts); });
    I.open(function (m) {
      var body = mk('div', 'ob-body');
      body.appendChild(heading('ph-devices', T.joinTitle));
      body.appendChild(mk('p', 'ob-h', T.joinLead));
      var idI = field(T.id), codeI = field(T.code, 'numeric'), pass = I.passField(T.pass, 'eye');
      codeI.maxLength = 7; pass.autocomplete = 'current-password';
      if (again && had && had.id) { idI.value = had.id; idI.readOnly = true; }
      var fields = mk('div', 'lk-fields'); fields.appendChild(idI); fields.appendChild(codeI); fields.appendChild(pass.box);
      body.appendChild(fields);
      body.appendChild(mk('p', 'ob-h ob-pwh', T.passSame));
      var err = note(); body.appendChild(err);
      body.appendChild(mk('p', 'ob-h ob-pwh', T.stay));
      /* no old device to make a code on: a locked copy kept on the server is asked for with the ID and passphrase alone */
      if (!again && window.RORKeep) { var kept = mk('div', 'ac-links'); kept.appendChild(button('ob-b gh sm', window.RORKeep.words.noCode, function () { var typedId = idI.value.trim(), typedPass = pass.value; I.close(); window.RORKeep.openRestore(cb, { pre: { id: typedId, pass: typedPass } }); })); body.appendChild(kept); }
      var go = button('ob-b pri', T.connect, submit);
      function stop(text) { go.disabled = false; say(err, text); }
      function refused(r) { return r.error === 'rate' ? T.rate : r.error === 'full' ? T.full : r.error === 'token' ? T.tokenBad : r.error === 'proof' ? T.passOther : T.codeWrong; }
      function submit() {
        if (go.disabled) return;
        var idv = idI.value.trim(), code = codeI.value.replace(/\s+/g, ''), typed = pass.value;
        if (!ID_RE.test(idv)) return say(err, T.idBad);
        if (!CODE_RE.test(code)) return say(err, T.codeBad);
        if (!typed) return say(err, T.passNeed);
        go.disabled = true; err.hidden = true;
        var token = newToken(), key = null;
        I.api('/account/link/check', { id: idv, code: code }, 'POST', true)
          .then(function (r) {
            if (!r || r.error || !r.check) throw { words: refused(r || {}) };
            return openCheck(typed, r.check).then(function (opened) { key = opened; }, function () { throw { words: T.passOther }; });
          })
          .then(function () { return I.api('/account/link/claim', { id: idv, code: code, key: key, token: token, kind: kind() }, 'POST', true); })
          .then(function (r) {
            if (!r || r.error) throw { words: refused(r || {}) };
            if (again && had) { ls('ror-account', Object.assign({}, had, { token: token, registered: true })); if (r.rec && !ls('ror-recover')) ls('ror-recover', r.rec); return null; }
            return keepOnDevice(typed, { id: idv, token: token }, r).catch(function () { throw { words: T.saveFail }; });
          })
          .then(function () {
            I.updateLockBadge();
            if (window.RORAccount) window.RORAccount.renderCard();
            if (window.ROROffers) window.ROROffers.refresh();
            I.toast(T.joined); I.close(); if (cb) cb();
          })
          .catch(function (e) { stop(e && e.words ? e.words : T.netErr); });
      }
      pass.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
      var ft = mk('div', 'ob-ft'); ft.style.justifyContent = 'flex-end'; ft.appendChild(go); body.appendChild(ft);
      m.appendChild(body);
      /* the Log in tab on the first screen hands over what was typed there, and the joining starts at once */
      var pre = opts && opts.pre;
      if (pre) { if (!idI.readOnly) idI.value = pre.id || ''; codeI.value = pre.code || ''; pass.value = pre.pass || ''; submit(); }
    });
  }

  window.RORLink = { share: share, join: join, kind: kind, makeCheck: makeCheck, openCheck: openCheck, wordsFor: wordsFor };
})();
