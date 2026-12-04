/* ROR Labs — "Pass it on": leave one thing that made you safer; read what others left.
   Everything a visitor wrote is put on the page with textContent, never as HTML. */
(function () {
  'use strict';
  var root = document.getElementById('ideas');
  if (!root) return;
  var AREAS = { M1: 'Health', M2: 'Accidents', M3: 'Driving', M4: 'Money', M5: 'Home', M6: 'Crime', M7: 'Disaster', M8: 'Mind', M9: 'Legal' };
  var KINDS = {
    risk: { tag: '', label: 'What you did', hint: 'e.g., I moved my commute 30 minutes earlier and miss the worst hour.' },
    site: { tag: 'About the site', label: 'What you noticed', hint: 'e.g., The range on the result page was hard to read on my phone.' },
    other: { tag: 'Other', label: 'What’s on your mind', hint: 'e.g., A Spanish version would help my parents use this.' }
  };
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var MIN_LEN = 10, MAX_LEN = 280;
  var SAID = {
    sent: 'Thank you. If it helps someone else, that’s the whole point.',
    length: 'A sentence or two is plenty: between 10 and 280 characters.',
    contact: 'Please leave out links, e-mail addresses, phone numbers and angle brackets.',
    area: 'Pick the area this belongs to.',
    kind: 'Pick what this is about.',
    rate: 'That’s enough for today. Come back tomorrow.',
    full: 'We’re still reading the ones already here. Please try again in a few days.',
    offline: 'That didn’t go through. Please try again in a moment.',
    empty: 'Nothing here yet. Yours could be the first.',
    unread: 'The list isn’t available right now.',
    account: 'We couldn’t check your ID just now, so this wasn’t sent. Untick the box or try again.',
    back: 'Let ROR Labs write back to me here, as ',
    inbox: 'Replies to what you left',
    us: 'ROR Labs',
    you: 'You',
    answer: 'Write an answer',
    send: 'Send',
    threadFull: 'This conversation is full. Leave a new note above.'
  };
  var form = root.querySelector('form'), kind = root.querySelector('#ideaKind'), area = root.querySelector('#ideaArea'), text = root.querySelector('textarea');
  var areaBox = root.querySelector('[data-area-box]'), textLabel = root.querySelector('[data-text-label]');
  var left = root.querySelector('[data-left]'), note = root.querySelector('[data-note]'), list = root.querySelector('[data-list]');
  var button = form.querySelector('button[type=submit]');
  var backBox = root.querySelector('[data-back]'), back = root.querySelector('#ideaBack'), inbox = root.querySelector('[data-inbox]');

  /* the ID this browser signed up with, and where its alerts go; both are optional */
  function stored(key) { try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch (e) { return null; } }
  function account() { var a = stored('ror-account'); return a && a.registered && typeof a.id === 'string' && typeof a.token === 'string' ? { id: a.id, token: a.token } : null; }
  function withAlerts(body) { var p = stored('ror-push'); if (p && typeof p.endpoint === 'string') body.endpoint = p.endpoint; return body; }
  function post(path, body) { return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d || {} }; }); }); }

  Object.keys(AREAS).forEach(function (k) { var o = document.createElement('option'); o.value = k; o.textContent = AREAS[k]; area.appendChild(o); });

  function el(tag, cls, words) { var e = document.createElement(tag); if (cls) e.className = cls; if (words != null) e.textContent = words; return e; }
  function say(words, good) { note.textContent = words; note.className = 'idea-note' + (good ? ' ok' : ''); }
  function when(month) { var p = String(month || '').split('-'); var m = MONTHS[+p[1] - 1]; return m ? m + ' ' + p[0] : ''; }
  function about(it) { var k = KINDS[it.kind] ? it.kind : 'risk'; return k === 'risk' ? (AREAS[it.area] || '') : KINDS[k].tag; }
  function pick() { var k = KINDS[kind.value] || KINDS.risk; areaBox.hidden = kind.value !== 'risk'; textLabel.textContent = k.label; text.placeholder = k.hint; }
  function count() { left.textContent = String(MAX_LEN - text.value.length); }

  function show(items) {
    list.textContent = '';
    if (!items.length) { list.appendChild(el('p', 'idea-empty', SAID.empty)); return; }
    items.forEach(function (it) {
      var row = el('article', 'idea');
      row.appendChild(el('div', 'idea-k', [about(it), when(it.month)].filter(Boolean).join(' · ')));
      row.appendChild(el('p', 'idea-t', String(it.text || '')));
      list.appendChild(row);
    });
  }
  function thread(t) {
    var box = el('div', 'idea-thread');
    box.appendChild(el('div', 'idea-k', SAID.inbox));
    box.appendChild(el('p', 'idea-t', String(t.text || '')));
    (t.msgs || []).forEach(function (m) { var p = el('p', 'idea-msg'); p.appendChild(el('b', '', m.from === 'us' ? SAID.us : SAID.you)); p.appendChild(document.createTextNode(String(m.text || ''))); box.appendChild(p); });
    var line = el('form', 'idea-answer'), input = el('input'), go = el('button', '', SAID.send);
    input.type = 'text'; input.maxLength = 500; input.placeholder = SAID.answer; input.setAttribute('aria-label', SAID.answer); go.type = 'submit';
    line.appendChild(input); line.appendChild(go);
    line.addEventListener('submit', function (e) {
      e.preventDefault();
      var words = input.value.replace(/\s+/g, ' ').trim(), me = account();
      if (!words || !me) return;
      go.disabled = true;
      post('/api/suggest/answer', { account: me, ref: t.ref, text: words })
        .then(function (r) { if (r.ok) return replies(); say(r.d.error === 'thread full' ? SAID.threadFull : SAID[r.d.error] || SAID.offline); })
        .catch(function () { say(SAID.offline); })
        .then(function () { go.disabled = false; });
    });
    box.appendChild(line);
    return box;
  }
  /* signed-in visitors: show the tick box, and any conversation we started about something they left */
  function replies() {
    var me = account();
    backBox.hidden = !me;
    if (!me) { inbox.hidden = true; return Promise.resolve(); }
    root.querySelector('[data-back-words]').textContent = SAID.back + me.id;
    return post('/api/suggest/inbox', withAlerts({ account: me }))
      .then(function (r) {
        var threads = r.ok && Array.isArray(r.d.threads) ? r.d.threads : [];
        inbox.textContent = '';
        threads.forEach(function (t) { inbox.appendChild(thread(t)); });
        inbox.hidden = !threads.length;
      })
      .catch(function () { inbox.hidden = true; });
  }
  function load() {
    fetch('/api/suggest', { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('status ' + r.status); return r.json(); })
      .then(function (d) { show(Array.isArray(d && d.items) ? d.items : []); })
      .catch(function () { list.textContent = ''; list.appendChild(el('p', 'idea-empty', SAID.unread)); });
  }

  kind.addEventListener('change', pick);
  text.addEventListener('input', count);
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var words = text.value.replace(/\s+/g, ' ').trim();
    if (kind.value === 'risk' && !area.value) return say(SAID.area);
    if (words.length < MIN_LEN || words.length > MAX_LEN) return say(SAID.length);
    button.disabled = true;
    var note = kind.value === 'risk' ? { kind: 'risk', area: area.value, text: words } : { kind: kind.value, text: words };
    var me = back.checked ? account() : null;
    if (me) { note.account = me; withAlerts(note); }
    post('/api/suggest', note)
      .then(function (r) {
        if (r.ok && r.d.ok) { text.value = ''; count(); return say(SAID.sent, true); }
        say(SAID[r.d.error] || SAID.offline);
      })
      .catch(function () { say(SAID.offline); })
      .then(function () { button.disabled = false; });
  });
  pick();
  count();
  load();
  replies();
})();
