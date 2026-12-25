/* ROR Labs — records with less work (staywith.tech, 2026-12-09).
   Three small helps, all on this device:
   1. when the vault opens, the linked records folder is checked for files not read yet, and the visitor is told once;
   2. a file or text shared from another app (Android, site installed) is picked up from the service worker and shown on the
      usual confirm screen;
   3. the weekly summary can say which confirmed values are getting old (the rules are here, the card is in ror-week.js).
   Nothing here is stored and nothing is sent: a value still counts only after the visitor confirms it.
   The rules (first part) are exported for node tests. */
(function (root, factory) { if (typeof module === 'object' && module.exports) { module.exports = factory(); } else { root.RORAuto = factory(); } })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var DAY = 86400000;
  /* how long a confirmed value is taken as current, in days: balances and scores move within months, the rest within a year */
  var STALE_DAYS = { credit: 90, deposits: 90, invest: 90, derivCoin: 90, annualIncome: 365, coverage: 365, carCover: 365, accidents: 365, chronic2: 365 };
  var MAX_SHARED = 5, MAX_STALE = 3;

  function fileKey(name, size) { return name + '|' + size; }
  /* tell the visitor only when there is a file they have not been told about in this visit */
  function shouldAnnounce(prevKeys, newKeys) {
    var prev = prevKeys || [];
    return (newKeys || []).some(function (k) { return prev.indexOf(k) < 0; });
  }
  /* {field: when it was last confirmed}, from the record list. A record without a sound date says nothing. */
  function lastConfirmed(records) {
    var out = {};
    (records || []).forEach(function (r) {
      if (!r || typeof r.at !== 'number' || !isFinite(r.at) || r.at <= 0 || !r.values) return;
      Object.keys(r.values).forEach(function (k) { if (Object.prototype.hasOwnProperty.call(STALE_DAYS, k) && !(out[k] >= r.at)) out[k] = r.at; });
    });
    return out;
  }
  /* the values confirmed longer ago than their limit: oldest first, a few at most */
  function staleItems(last, now) {
    var src = last || {};
    return Object.keys(STALE_DAYS).map(function (k) {
      var at = src[k];
      if (typeof at !== 'number' || !isFinite(at) || at <= 0 || at > now) return null;
      var days = Math.floor((now - at) / DAY);
      return days > STALE_DAYS[k] ? { field: k, days: days } : null;
    }).filter(Boolean).sort(function (a, b) { return b.days - a.days; }).slice(0, MAX_STALE);
  }
  /* of the files shared at once: the first few that are within the size limit for their kind */
  function pickShared(files, limitFor) {
    var keep = [], dropped = 0;
    (files || []).forEach(function (f) {
      var ext = String(f.name || '').split('.').pop().toLowerCase();
      if (keep.length < MAX_SHARED && f.size <= limitFor(ext)) keep.push(f); else dropped++;
    });
    return { keep: keep, dropped: dropped };
  }

  var API = { STALE_DAYS: STALE_DAYS, MAX_SHARED: MAX_SHARED, MAX_STALE: MAX_STALE, fileKey: fileKey, shouldAnnounce: shouldAnnounce, lastConfirmed: lastConfirmed, staleItems: staleItems, pickShared: pickShared,
    unlocked: function () { /* set by the page part; nothing to do under node or on a page without the questions */ } };

  /* ================= page part =================
     Runs only in the browser, after ror-onboard.js and ror-files.js. */
  (function page() {
    var win = typeof window !== 'undefined' ? window : null;
    if (!win || !win.document || !win.RORLabs || !win.RORLabs._) return;
    var doc = win.document, I = win.RORLabs._;
    var SHARE = 'ror-share', BAR_MS = 12000, TICK_MS = 500;
    var BAR_CSS = 'position:fixed;left:50%;bottom:76px;transform:translateX(-50%);z-index:70;display:flex;gap:12px;align-items:center;max-width:calc(100vw - 32px);padding:10px 12px 10px 18px;border-radius:14px;background:#141414;color:#fff;font-size:14px;font-weight:600;box-shadow:0 10px 30px rgba(0,0,0,.3)';
    var GO_CSS = 'border:0;border-radius:var(--radius-btn,10px);padding:8px 14px;background:#fff;color:#141414;font:inherit;cursor:pointer;white-space:nowrap';
    var TXT = {
      waiting: 'What you shared is ready to read', review: 'Review',
      found: function (n) { return n === 1 ? '1 new file in your records folder' : n + ' new files in your records folder'; },
      skipped: function (n) { return n === 1 ? '1 file was too large or one too many and was skipped' : n + ' files were too large or too many and were skipped'; }
    };
    function F() { return win.RORFiles; }
    function hasKey() { return !!I.state.key || !(win.crypto && win.crypto.subtle); }
    function windowOpen() { return !!doc.querySelector('.ob-ov'); }

    /* ---- one small bar with one button ----
       What wants saying waits in a short list (a share first, then the folder). The bar never sits on an open window: it waits
       until the window is gone and steps aside when one opens. The folder's bar goes away by itself; a share's bar stays,
       because the share exists nowhere else. */
    var wants = [], shown = null, ticking = false;
    function want(spec) { drop(spec.id); wants.push(spec); wants.sort(function (a, b) { return a.rank - b.rank; }); look(); }
    function drop(id) { wants = wants.filter(function (w) { return w.id !== id; }); if (shown && shown.spec.id === id) hide(); }
    function hide() { if (shown) { shown.box.remove(); shown = null; } }
    function show(spec) {
      var b = doc.createElement('div'), t = doc.createElement('span'), go = doc.createElement('button');
      b.className = 'au-bar'; b.setAttribute('role', 'status'); b.style.cssText = BAR_CSS;
      t.textContent = spec.text; go.type = 'button'; go.textContent = spec.label; go.style.cssText = GO_CSS;
      go.onclick = function () { drop(spec.id); spec.go(); };
      b.appendChild(t); b.appendChild(go); doc.body.appendChild(b);
      shown = { spec: spec, box: b, left: spec.stays ? Infinity : BAR_MS };
    }
    function look() {
      var first = wants[0];
      if (shown && (windowOpen() || shown.spec !== first)) hide();
      if (!shown && first && !windowOpen()) show(first);
      if (wants.length && !ticking) { ticking = true; win.setTimeout(function () { ticking = false; if (shown) { shown.left -= TICK_MS; if (shown.left <= 0) { drop(shown.spec.id); } } look(); }, TICK_MS); }
    }

    /* ---- shared from another app: the service worker kept it (sw.js); it is read once here and removed at once ---- */
    var held = null;
    function takeShared(){
      return win.caches.open(SHARE).then(function(c){return c.keys().then(function(keys){
        var urls=keys.map(function(rq){return rq.url;}).sort();   /* f0, f1, … then text: the order they were shared in */
        return Promise.all(urls.map(function(u){return c.match(u).then(function(res){
          if(!res)return null;
          if(/\/text$/.test(u))return res.text().then(function(t){return {text:t};});
          var name='shared';try{name=decodeURIComponent(res.headers.get('x-name')||'shared');}catch(e){ /* a name that cannot be read: the file is still read */ }
          return res.blob().then(function(b){return {file:new File([b],name,{type:b.type})};});
        });}));
      });}).then(function(parts){return win.caches.delete(SHARE).then(function(){
        win.history.replaceState(null,'',win.location.pathname+win.location.hash);
        var got=parts.filter(Boolean);
        return {files:got.filter(function(p){return p.file;}).map(function(p){return p.file;}),text:got.filter(function(p){return typeof p.text==='string';}).map(function(p){return p.text;}).join('\n')};
      });});
    }
    /* the record list is sealed with the vault key, so a share waits until there is one. Until it is handed over it is
       offered by a bar: closing the passphrase window, or skipping the setup, loses nothing. */
    function askKey(){
      if(hasKey()){handOver();return;}
      offer();
      if(I.state.vault&&I.state.locked)win.RORLabs.openUnlock(handOver);else win.RORLabs.openSetup(handOver,false);
    }
    function offer(){if(held)want({id:'share',rank:0,stays:true,text:TXT.waiting,label:TXT.review,go:askKey});}
    function handOver(){
      if(!held||!F())return;
      if(!hasKey()){offer();return;}
      var h=held;held=null;drop('share');
      if(h.files.length){var picked=pickShared(h.files,F().sizeLimit);if(picked.dropped)I.toast(TXT.skipped(picked.dropped));if(picked.keep.length)F().importFiles(picked.keep);}
      else if(h.text)F().addText(h.text);
    }
    if(win.caches&&/[?&]shared=1(&|$)/.test(win.location.search))takeShared().then(function(h){
      if(!h.files.length&&!h.text.trim())return;
      held=h;askKey();
    },function(){ /* nothing could be read: there is nothing to show */ });

    /* ---- the linked folder: looked at once a visit, when the vault key appears ---- */
    var checked = false, told = [];
    function announce(found){
      var keys = (found || []).map(function (f) { return fileKey(f.name, f.size); });
      if (!shouldAnnounce(told,keys)) return;
      told = told.concat(keys.filter(function (k) { return told.indexOf(k) < 0; }));
      want({ id: 'folder', rank: 1, stays: false, text: TXT.found(found.length), label: TXT.review, go: function () { F().importFiles(found,{fromFolder:true}); } });
    }
    function unlocked(){
      if(checked)return;checked=true;
      if (!F() || typeof F().scanNew !== 'function') return;
      F().scanNew().then(announce, function () { /* a folder that cannot be read is simply not announced */ });
    }
    API.unlocked = unlocked;
  })();
  return API;
});
