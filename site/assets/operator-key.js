/* ROR Labs — the operator key: set it once with the setup code kept on the server, or change it with the current key.
   Nothing typed here is kept: not in storage, not in the address, and the boxes are emptied once the server accepts. */
(function (root) {
  'use strict';
  var KEY_MIN = 12, KEY_MAX = 128, VISIBLE_ASCII = /^[\x21-\x7e]+$/;
  var TEXT = {
    leadSetup: 'No key is set yet. Type the setup code from the server and choose a key.',
    leadChange: 'A key is set. To change it, type the current key and the new one.',
    setButton: 'Set key', changeButton: 'Change key',
    needCode: 'Type the setup code first.', needCurrent: 'Type the current key first.',
    key: 'The new key must be 12 to 128 characters with no spaces: letters, digits and symbols only.',
    mismatch: 'The two copies of the new key are not the same.',
    code: 'That setup code was not accepted.',
    forbidden: 'The current key was not accepted.',
    same: 'The new key is the same as the current one.',
    configured: 'A key was set in the meantime. To change it, type that key as the current one.',
    nocode: 'The server could not write its setup code, so no key can be set here. Its log says why.',
    locked: 'The key file on the server cannot be read, so the operator pages are locked. It has to be fixed on the server.',
    save: 'The server could not save the key. Nothing was changed.',
    rate: 'Too many wrong tries from this connection. Wait an hour and try again.',
    origin: 'This page must be opened on the site itself.',
    offline: 'The server could not be reached. Nothing was changed.',
    other: 'The server answered in a way this page does not know. Nothing was changed.',
    setDone: 'The key is set. Keep it somewhere safe: it is not shown again.',
    changeDone: 'The key is changed. The old key no longer works.'
  };
  /* null when the new key can be sent, else the name of what is wrong with it */
  function problem(key, again) {
    if (typeof key !== 'string' || key.length < KEY_MIN || key.length > KEY_MAX || !VISIBLE_ASCII.test(key)) return 'key';
    return key === again ? null : 'mismatch';
  }
  var api = { TEXT: TEXT, problem: problem };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!root || !root.document) return;

  var doc = root.document, hasKey = false, busy = false;
  var $ = function (id) { return doc.getElementById(id); };
  function say(text) { $('msg').textContent = text || ''; }
  function show(configured) {
    hasKey = configured;
    $('lead').textContent = configured ? TEXT.leadChange : TEXT.leadSetup;
    $('codeRow').hidden = configured; $('curRow').hidden = !configured;
    $('go').textContent = configured ? TEXT.changeButton : TEXT.setButton;
    $('keyForm').hidden = false;
  }
  /* the server's answer as { status, data }; a lost connection or an answer that is not JSON has status 0 */
  function ask(method, path, body, key) {
    var headers = {};
    if (body) headers['Content-Type'] = 'application/json';
    if (key) headers['X-Admin-Key'] = key;
    return root.fetch(path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined, cache: 'no-store' })
      .then(function (r) { return r.json().then(function (d) { return { status: r.status, data: d }; }, function () { return { status: 0, data: null }; }); },
            function () { return { status: 0, data: null }; });
  }
  function wordsFor(answer) {
    if (answer.status === 0) return TEXT.offline;
    var name = answer.data && answer.data.error;
    return (typeof name === 'string' && Object.prototype.hasOwnProperty.call(TEXT, name)) ? TEXT[name] : TEXT.other;
  }
  /* nothing is sent: say what is wrong and put the cursor in the box at fault */
  function stop(id, text) { say(text); $(id).focus(); }
  function empty() { ['code', 'cur', 'k1', 'k2'].forEach(function (id) { $(id).value = ''; }); }
  function submit(e) {
    e.preventDefault();
    if (busy) return;
    var code = $('code').value.trim(), current = $('cur').value, key = $('k1').value, wrong = problem(key, $('k2').value);
    if (!hasKey && !code) return stop('code', TEXT.needCode);
    if (hasKey && !current) return stop('cur', TEXT.needCurrent);
    if (wrong) return stop(wrong === 'mismatch' ? 'k2' : 'k1', TEXT[wrong]);
    /* a key the server could never hold; sent as a header it would not even leave the browser */
    if (hasKey && !VISIBLE_ASCII.test(current)) return stop('cur', TEXT.forbidden);
    busy = true; $('go').setAttribute('aria-disabled', 'true'); say('');
    var sent = hasKey ? ask('POST', '/api/operator/change', { key: key }, current) : ask('POST', '/api/operator/setup', { code: code, key: key });
    sent.then(function (answer) {
      busy = false; $('go').removeAttribute('aria-disabled');
      if (answer.status !== 200 || !answer.data || answer.data.ok !== true) {
        if (answer.data && answer.data.error === 'configured') show(true);
        say(wordsFor(answer)); $('msg').focus();
        return;
      }
      var wasSet = hasKey;
      empty(); show(true); $('done').hidden = false;
      say(wasSet ? TEXT.changeDone : TEXT.setDone); $('msg').focus();
    });
  }
  $('keyForm').addEventListener('submit', submit);
  ask('GET', '/api/operator/state').then(function (answer) {
    if (answer.status !== 200 || !answer.data || typeof answer.data.configured !== 'boolean') { $('lead').textContent = wordsFor(answer); return; }
    if (answer.data.locked === true) { $('lead').textContent = TEXT.locked; return; }
    show(answer.data.configured);
  });
})(typeof window !== 'undefined' ? window : null);
