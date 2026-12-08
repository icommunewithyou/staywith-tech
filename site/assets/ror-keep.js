/* ROR Labs — safekeeping: a locked copy of this device's answers kept on the server, for someone whose only device is replaced.
   Off until the person turns it on. The copy is the backup file's content, encrypted here with the key made from the
   passphrase (AES-256-GCM) before it is sent: the server stores it and cannot open it.
   A new device asks for it with the ID and a proof made from the passphrase (PBKDF2-SHA256, salted with the ID). The
   passphrase itself never leaves a device. The same passphrase then opens the copy here.
   One copy per account: the device that turned it on last is the one whose answers are kept.
   Every word goes on the page as text. */
(function () {
  'use strict';
  if (!window.RORLabs || !window.RORLabs._ || !(window.crypto && crypto.subtle)) return;
  var I = window.RORLabs._, state = I.state, ls = I.ls;
  var enc = new TextEncoder(), dec = new TextDecoder();
  var ID_RE = /^[가-힣A-Za-z0-9_]{2,20}$/;
  var PROOF_ROUNDS = 250000, PROOF_SALT = 'ror-keep-v1:';
  /* the server takes this many base64 characters; a larger copy is not sent */
  var CT_MAX = 512 * 1024;
  var SEND_WAIT_MS = 4000;
  var STORE = 'ror-keep';
  /* a copy on the server can be guessed at by whoever gets hold of it, so the passphrase that locks one must be longer than the device alone asks for */
  var MIN_PASS = 10;

  var WORDS = {
    en: {
      title: 'Keep a locked copy on our server',
      lead: 'If this is your only device and you replace or lose it, your answers are gone with it. Turn this on and we keep a copy, locked on this device with your passphrase before it is sent. We can’t open it. On a new device, log in with your ID and passphrase to get it back.',
      what: 'What is kept: your answers, the numbers you confirmed from records, your to-do list, your weekly goal and streak, and your anonymous score number, all inside the locked copy. Original files are never sent. Anyone who knows your ID and passphrase can get the copy and use your account, so pick a passphrase others can’t guess.',
      one: 'One copy per account. If you turn this on from another device, that device’s answers replace the copy.',
      pass: 'Passphrase', turnOn: 'Turn on', turnOff: 'Turn off and delete the copy', offSure: 'Tap again to delete the copy',
      onNow: 'On. Your locked copy is kept.', lastKept: 'Last kept {day}.', notSent: 'A newer copy is waiting to be sent.',
      stale: 'Your passphrase changed since the copy was made. Type the new passphrase to keep it up to date.', renew: 'Update',
      moved: 'Another device has since left its own copy. Type this device’s passphrase to keep this device’s answers instead.',
      passShort: 'A kept copy needs a passphrase of at least 10 characters. Change your passphrase first, then turn this on.',
      passShortNew: 'To keep a locked copy, make your passphrase at least 10 characters, or untick that box.',
      passShortKept: 'While a locked copy is kept, your passphrase needs at least 10 characters. To use a shorter one, turn the copy off first.',
      passNeed: 'Type your passphrase.', passBad: 'That’s not the passphrase for this device.',
      needAccount: 'Sign up first. A copy is kept under your account.', notYet: 'This account hasn’t reached our server yet. Try again when you’re online.',
      needOpen: 'Open your locked answers first.', tooBig: 'This copy is too large to keep. Download a backup file instead.',
      gone: 'This device is no longer connected to this account.', rate: 'Too many tries. Wait an hour.', netErr: 'Couldn’t reach the server',
      turnedOn: 'Your locked copy is kept.', turnedOff: 'Turned off. The copy on our server is deleted.', later: 'Couldn’t keep a copy yet. Turn it on from your account box when you’re online.',
      getTitle: 'Get my answers back on this device', getLead: 'If you turned on “Keep a locked copy” on your old device, type the same ID and passphrase here. No code is needed.',
      id: 'ID', get: 'Get them back', idBad: 'Check the ID. It has 2–20 letters, numbers, or _.',
      wrong: 'That ID and passphrase don’t match, or no copy is kept for this account.',
      here: 'This device already has saved answers. Open them with your passphrase instead.',
      broken: 'The copy couldn’t be opened with that passphrase. Nothing on this device was changed.',
      tokenBad: 'This device couldn’t join. Try again.', saveFail: 'This device was added to your account but the copy couldn’t be saved here. Try again.',
      got: 'Your answers are back on this device.', noCode: 'No old device? Get my kept copy',
      row: 'Locked copy on the server', rowOn: 'Kept (we can’t open it)'
    },
    ko: {
      title: '잠근 사본을 서버에 맡겨 두기',
      lead: '기기가 이것 하나뿐인데 바꾸거나 잃어버리면 답도 함께 사라져요. 이걸 켜면 이 기기에서 비밀구절로 잠근 사본을 서버에 맡겨 둬요. 우리는 열어 볼 수 없어요. 새 기기에서 아이디와 비밀구절로 로그인하면 되찾아요.',
      what: '맡기는 것: 질문의 답, 기록에서 확인한 숫자, 할 일 목록, 이번 주 목표와 연속 기록, 익명 지수 번호. 모두 잠근 사본 안에 들어 있어요. 원본 파일은 보내지 않아요. 아이디와 비밀구절을 아는 사람은 사본을 받고 계정을 쓸 수 있으니, 남이 짐작하기 어려운 비밀구절을 써 주세요.',
      one: '사본은 계정마다 하나예요. 다른 기기에서 켜면 그 기기의 답으로 바뀌어요.',
      pass: '비밀구절', turnOn: '켜기', turnOff: '끄고 사본 지우기', offSure: '한 번 더 누르면 사본을 지워요',
      onNow: '켜져 있어요. 잠근 사본을 맡아 두고 있어요.', lastKept: '{day}에 마지막으로 맡겼어요.', notSent: '새 사본이 보내지기를 기다리고 있어요.',
      stale: '사본을 만든 뒤에 비밀구절이 바뀌었어요. 새 비밀구절을 넣어야 사본이 새로 맡겨져요.', renew: '새로 맡기기',
      moved: '그 뒤에 다른 기기가 자기 사본을 맡겼어요. 이 기기의 답으로 바꾸려면 이 기기의 비밀구절을 넣어 주세요.',
      passShort: '사본을 맡기려면 비밀구절이 10자 이상이어야 해요. 비밀구절을 먼저 바꾼 뒤에 켜 주세요.',
      passShortNew: '잠근 사본을 맡기려면 비밀구절을 10자 이상으로 해 주세요. 아니면 그 칸의 체크를 풀어 주세요.',
      passShortKept: '잠근 사본을 맡겨 둔 동안에는 비밀구절이 10자 이상이어야 해요. 더 짧게 쓰려면 먼저 사본 맡기기를 꺼 주세요.',
      passNeed: '비밀구절을 넣어 주세요.', passBad: '이 기기의 비밀구절이 아니에요.',
      needAccount: '먼저 가입해 주세요. 사본은 계정에 맡겨 둬요.', notYet: '이 계정이 아직 서버에 등록되지 않았어요. 인터넷에 연결된 뒤 다시 해 주세요.',
      needOpen: '먼저 잠긴 내 정보를 열어 주세요.', tooBig: '사본이 너무 커서 맡길 수 없어요. 백업 파일을 내려받아 주세요.',
      gone: '이 기기는 더 이상 이 계정에 연결돼 있지 않아요.', rate: '시도가 너무 많아요. 한 시간 뒤에 다시 해 주세요.', netErr: '서버에 연결하지 못했어요',
      turnedOn: '잠근 사본을 맡겨 두었어요.', turnedOff: '껐어요. 서버의 사본을 지웠어요.', later: '아직 사본을 맡기지 못했어요. 인터넷에 연결된 뒤 계정 상자에서 켜 주세요.',
      getTitle: '이 기기에서 내 답 되찾기', getLead: '예전 기기에서 “잠근 사본 맡겨 두기”를 켜 두었다면, 같은 아이디와 비밀구절을 넣어 주세요. 코드는 필요 없어요.',
      id: '아이디', get: '되찾기', idBad: '아이디를 확인해 주세요. 2~20자예요.',
      wrong: '아이디와 비밀구절이 맞지 않거나, 이 계정에 맡겨 둔 사본이 없어요.',
      here: '이 기기에는 이미 저장된 답이 있어요. 비밀구절로 열어 주세요.',
      broken: '그 비밀구절로 사본을 열지 못했어요. 이 기기에서 바뀐 것은 없어요.',
      tokenBad: '이 기기를 연결하지 못했어요. 다시 해 주세요.', saveFail: '계정에는 이 기기가 더해졌지만 사본을 여기에 저장하지 못했어요. 다시 해 주세요.',
      got: '내 답을 이 기기로 되찾았어요.', noCode: '예전 기기가 없어요 · 맡겨 둔 사본 되찾기',
      row: '잠근 사본 (서버에 맡김)', rowOn: '있음 (우리는 열 수 없음)'
    }
  };
  function wordsFor(lang) { return /^ko/i.test(lang || '') ? WORDS.ko : WORDS.en; }
  var KO = /^ko/i.test(document.documentElement.lang || ''), T = wordsFor(KO ? 'ko' : 'en');
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function account() { return window.RORAccount ? window.RORAccount.account() : null; }
  function hex(bytes) { var out = ''; for (var i = 0; i < bytes.length; i++) out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16); return out; }
  function normId(id) { var s = String(id || ''); return (s.normalize ? s.normalize('NFC') : s).trim().toLowerCase(); }
  function newToken() { return I.b64(crypto.getRandomValues(new Uint8Array(30))).replace(/[^A-Za-z0-9]/g, '').slice(0, 32); }
  function kind() { return window.RORLink && window.RORLink.kind ? window.RORLink.kind() : ''; }
  function dayWords(ms) { var d = new Date(ms); return KO ? (d.getMonth() + 1) + '월 ' + d.getDate() + '일' : MONTHS[d.getMonth()] + ' ' + d.getDate(); }

  /* ---- what this device remembers: that it is on, when the copy last went, the vault salt its proof was made for ---- */
  function saved() { var k = ls(STORE); return k && k.on === true ? k : null; }
  function isOn() { return !!saved(); }
  function remember(change) { ls(STORE, Object.assign({ on: true }, saved() || {}, change)); }
  function forget() { ls(STORE, null); clearTimeout(timer); timer = null; }
  /* after a passphrase change the vault has a new salt: the copy would be locked with a key the server's proof does not match */
  /* or another device left its own copy, locked with its own passphrase: this one must not write over it unasked */
  function stale() { var k = saved(); return !!(k && (k.moved === true || (state.vault && k.salt && k.salt !== state.vault.salt))); }

  /* ---- the proof: made from the passphrase and the ID, never the passphrase itself ---- */
  function proofOf(id, pass) {
    var typed = pass.normalize ? pass.normalize('NFC') : pass;
    return crypto.subtle.importKey('raw', enc.encode(typed), 'PBKDF2', false, ['deriveBits'])
      .then(function (material) { return crypto.subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(PROOF_SALT + normId(id)), iterations: PROOF_ROUNDS, hash: 'SHA-256' }, material, 256); })
      .then(function (bits) { return hex(new Uint8Array(bits)); });
  }
  /* ---- the copy: the backup file's content, locked with the key that is in memory while the answers are open ---- */
  function pack() {
    if (!state.key || !state.vault || !state.vault.salt) return Promise.reject({ words: T.needOpen });
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, state.key, enc.encode(JSON.stringify(I.backupData())))
      .then(function (ct) {
        var blob = { v: 1, salt: state.vault.salt, iv: I.b64(iv), ct: I.b64(new Uint8Array(ct)) };
        if (blob.ct.length > CT_MAX) throw { words: T.tooBig };
        return blob;
      });
  }
  function refusal(r) { return r.error === 'auth' ? T.gone : r.error === 'rate' ? T.rate : T.netErr; }

  /* ---- on, off, and a newer copy whenever the answers are saved ---- */
  function turnOn(pass, opts) {
    var acc = account();
    if (!acc || !acc.id) return Promise.reject({ words: T.needAccount });
    if (!acc.registered) return Promise.reject({ words: T.notYet });
    if (!state.key) return Promise.reject({ words: T.needOpen });
    if (String(pass || '').length < MIN_PASS) return Promise.reject({ words: T.passShort });
    var proof = null, salt = state.vault.salt;
    /* a passphrase that was just made or changed needs no second check against this device */
    var checked = opts && opts.trusted ? Promise.resolve() : Promise.resolve().then(function () { return window.RORAccount.prove(pass); }).then(null, function () { throw { words: T.passBad }; });
    return checked
      .then(function () { return proofOf(acc.id, pass); })
      .then(function (made) { proof = made; return pack(); })
      .then(function (blob) { return I.api('/account/keep', { id: acc.id, token: acc.token, proof: proof, blob: blob }, 'PUT', true).then(null, function () { throw { words: T.netErr }; }); })
      .then(function (r) {
        if (!r || r.error) throw { words: refusal(r || {}) };
        remember({ at: r.at || Date.now(), salt: salt, dirty: false, moved: false });
        return true;
      });
  }
  function turnOff() {
    var acc = account();
    if (!acc || !acc.id || !acc.registered) { forget(); return Promise.resolve(true); }
    return I.api('/account/keep/off', { id: acc.id, token: acc.token }, 'POST', true).then(function (r) {
      /* a device that was taken off the account can no longer reach the copy: only this device's switch goes off */
      if (r && r.error && r.error !== 'auth') throw { words: refusal(r) };
      forget();
      return true;
    }, function () { throw { words: T.netErr }; });
  }
  var timer = null;
  function send() {
    timer = null;
    var acc = account(), k = saved();
    if (!k || !acc || !acc.registered || !state.key || stale()) return Promise.resolve(false);
    return pack()
      .then(function (blob) { return I.api('/account/keep', { id: acc.id, token: acc.token, blob: blob }, 'PUT', true); })
      .then(function (r) {
        /* turned off from another device, or the account was made again: nothing is kept any more */
        if (r && r.error === 'off') { forget(); return false; }
        /* the copy on the server is now another device's: nothing is sent until the person says so with the passphrase */
        if (r && r.error === 'stale') { remember({ moved: true }); return false; }
        if (!r || r.error) return false;
        remember({ at: r.at || Date.now(), dirty: false });
        return true;
      })
      .catch(function () { return false; /* offline or too large: the copy stays marked as waiting and goes on a later save */ });
  }
  /* the answers were just saved on this device */
  function changed() {
    if (!isOn()) return;
    remember({ dirty: true });
    clearTimeout(timer);
    timer = setTimeout(send, SEND_WAIT_MS);
  }
  /* the answers were just opened: a copy that could not be sent earlier goes now */
  function opened() { var k = saved(); if (k && k.dirty) changed(); }

  /* ---- a new device: the ID and the passphrase bring the copy back ---- */
  /* the token this device offered for an ID, kept for this visit: if the answer to joining is lost on the way,
     the next try offers the same one and the account gains one device, not two */
  var offered = {};
  function openRefusal(r) { return r && r.error === 'rate' ? T.rate : r && r.error === 'token' ? T.tokenBad : r && r.error === 'proof' ? T.wrong : T.netErr; }
  function ask(body) { return I.api('/account/keep/open', body, 'POST', true).then(null, function () { throw { words: T.netErr }; }); }
  /* first the copy is fetched and unlocked here; only then does this device join the account. A copy that will not
     open, or a passphrase that is not the one it was locked with, changes nothing on the server or on this device. */
  /* the copy could not be saved here after this device joined: what was half written is taken back, so the next try
     starts clean and joins as the same device (the token it offered is kept for this visit) */
  function unsave() {
    try { ls('ror-vault', null); ls('ror-account', null); ls('ror-recover', null); ls(STORE, null); } catch (e) { /* storage is refusing writes: the state in memory is still cleared */ }
    state.vault = null; state.key = null; state.locked = false;
  }
  function restore(id, pass) {
    if (state.vault || account()) return Promise.reject({ words: T.here });
    var name = normId(id), token = offered[name] || (offered[name] = newToken());
    var proof = null, copy = null, answer = null, data = null;
    return proofOf(id, pass)
      .then(function (made) { proof = made; return ask({ id: id, proof: proof }); })
      .then(function (r) {
        if (!r || r.error || !r.blob) throw { words: openRefusal(r) };
        copy = r.blob;
        return I.deriveKey(pass, I.unb64(copy.salt))
          .then(function (key) { return crypto.subtle.decrypt({ name: 'AES-GCM', iv: I.unb64(copy.iv) }, key, I.unb64(copy.ct)); })
          .then(function (plain) { data = JSON.parse(dec.decode(plain)); if (!data || !data.vault || !data.vault.ct || !data.vault.salt) throw new Error('shape'); })
          .then(null, function () { throw { words: T.broken }; });
      })
      .then(function () { return ask({ id: id, proof: proof, token: token, kind: kind(), join: true }); })
      .then(function (r) {
        if (!r || r.error) throw { words: openRefusal(r) };
        answer = r;
        try {
          I.adoptBackup(data);
          var now = Date.now();
          ls('ror-account', { id: id, token: token, at: now, registered: true, tos: now, mk: answer.marketing === true, sealSent: !!answer.rec });
          if (answer.rec) ls('ror-recover', answer.rec);
          ls(STORE, { on: true, at: copy.at || now, salt: data.vault.salt, dirty: false });
        } catch (e) { unsave(); throw { words: T.saveFail }; }
        return I.vaultOpen(pass).then(null, function () { unsave(); throw { words: T.saveFail }; });
      })
      .then(function () {
        delete offered[name];
        I.updateLockBadge(); I.applyToPage(I.cur());
        if (window.RORAccount) { window.RORAccount.renderCard(); if (window.RORAccount.checkConsent) window.RORAccount.checkConsent(); }
        if (window.ROROffers) window.ROROffers.refresh();
        return true;
      });
  }

  /* ---- screens ---- */
  function mk(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function heading(icon, text) { var h = mk('div', 'ob-eb'); var i = mk('i', 'ph ' + icon); i.setAttribute('aria-hidden', 'true'); h.appendChild(i); h.appendChild(document.createTextNode(' ' + text)); return h; }
  function button(cls, text, onTap) { var b = mk('button', cls, text); b.type = 'button'; b.addEventListener('click', onTap); return b; }
  function note() { var n = mk('div', 'ob-note warn', ''); n.hidden = true; n.setAttribute('role', 'alert'); return n; }
  function say(n, text) { n.textContent = text; n.hidden = false; }
  function field(placeholder) { var i = mk('input', 'ob-num'); i.type = 'text'; i.style.fontSize = '16px'; i.placeholder = placeholder; i.autocomplete = 'username'; i.autocapitalize = 'off'; i.spellcheck = false; i.setAttribute('aria-label', placeholder); return i; }
  function wordsOf(e) { return e && e.words ? e.words : T.netErr; }

  function panel(cb) {
    I.open(function (m) {
      var body = mk('div', 'ob-body');
      body.appendChild(heading('ph-cloud-check', T.title));
      body.appendChild(mk('p', 'ob-h', T.lead));
      body.appendChild(mk('p', 'ob-h ob-pwh', T.what));
      body.appendChild(mk('p', 'ob-h ob-pwh', T.one));
      var err = note(), k = saved(), needsPass = !k || stale();
      if (k) {
        var status = mk('div', 'ob-note ok', T.onNow + (k.at ? ' ' + T.lastKept.replace('{day}', dayWords(k.at)) : '') + (k.dirty && !stale() ? ' ' + T.notSent : ''));
        body.appendChild(status);
        if (stale()) body.appendChild(mk('div', 'ob-note warn', k.moved === true ? T.moved : T.stale));
      }
      var pass = I.passField(T.pass, 'eye'); pass.autocomplete = 'current-password';
      var ft = mk('div', 'ob-ft'); ft.style.justifyContent = 'flex-end';
      var go = button('ob-b pri', k ? T.renew : T.turnOn, function () {
        if (go.disabled) return;
        if (!pass.value) return say(err, T.passNeed);
        go.disabled = true; err.hidden = true;
        turnOn(pass.value).then(function () { I.toast(T.turnedOn); I.close(); if (window.RORAccount) window.RORAccount.renderCard(); if (cb) cb(); },
          function (e) { go.disabled = false; say(err, wordsOf(e)); });
      });
      if (needsPass) { body.appendChild(pass.box); pass.addEventListener('keydown', function (e) { if (e.key === 'Enter') go.click(); }); }
      body.appendChild(err);
      if (k) {
        var sure = false;
        var off = button('ob-b gh sm', T.turnOff, function () {
          if (!sure) { sure = true; off.textContent = T.offSure; return; }
          off.disabled = true; err.hidden = true;
          turnOff().then(function () { I.toast(T.turnedOff); I.close(); if (window.RORAccount) window.RORAccount.renderCard(); if (cb) cb(); },
            function (e) { off.disabled = false; sure = false; off.textContent = T.turnOff; say(err, wordsOf(e)); });
        });
        ft.appendChild(off);
      }
      if (needsPass) ft.appendChild(go);
      body.appendChild(ft);
      m.appendChild(body);
    });
  }
  function openRestore(cb, opts) {
    I.open(function (m) {
      var body = mk('div', 'ob-body');
      body.appendChild(heading('ph-cloud-arrow-down', T.getTitle));
      body.appendChild(mk('p', 'ob-h', T.getLead));
      var idI = field(T.id), pass = I.passField(T.pass, 'eye'); pass.autocomplete = 'current-password';
      var fields = mk('div', 'lk-fields'); fields.appendChild(idI); fields.appendChild(pass.box); body.appendChild(fields);
      var err = note(); body.appendChild(err);
      var go = button('ob-b pri', T.get, submit);
      function submit() {
        if (go.disabled) return;
        var idv = idI.value.trim(), typed = pass.value;
        if (!ID_RE.test(idv)) return say(err, T.idBad);
        if (!typed) return say(err, T.passNeed);
        go.disabled = true; err.hidden = true;
        restore(idv, typed).then(function () { I.toast(T.got); I.close(); if (cb) cb(); }, function (e) { go.disabled = false; say(err, wordsOf(e)); });
      }
      pass.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
      var ft = mk('div', 'ob-ft'); ft.style.justifyContent = 'flex-end'; ft.appendChild(go); body.appendChild(ft);
      m.appendChild(body);
      var pre = opts && opts.pre;
      if (pre) { idI.value = pre.id || ''; pass.value = pre.pass || ''; if (pre.id && pre.pass) submit(); }
    });
  }

  window.RORKeep = { isOn: isOn, stale: stale, saved: saved, turnOn: turnOn, turnOff: turnOff, changed: changed, opened: opened, send: send, restore: restore, proofOf: proofOf, panel: panel, MIN_PASS: MIN_PASS, openRestore: openRestore, forget: forget, wordsFor: wordsFor, words: T };
  /* a copy that could not be sent on an earlier visit goes once the answers are open again */
  if (state.key) opened();
})();
