'use strict';
/* Records with less work (2026-12-09), the page side: where the folder check hangs, what it may and may not do,
   and how the weekly summary gets its "getting old" card. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const site = path.join(__dirname, '..', '..', 'site');
const read = (...p) => fs.readFileSync(path.join(site, ...p), 'utf8').replace(/\r\n/g, '\n');
const onboard = read('assets', 'ror-onboard.js');
const files = read('assets', 'ror-files.js');
const auto = read('assets', 'ror-auto.js');
const week = read('assets', 'ror-week.js');
const index = read('index.html');
const fnBody = (src, start, end) => { const a = src.indexOf(start); assert.ok(a > -1, 'found: ' + start); const b = src.indexOf(end, a + start.length); assert.ok(b > a, 'found end: ' + end); return src.slice(a, b); };

test('the folder check hangs on the two places where the vault key appears, next to what was there', () => {
  const open = fnBody(onboard, 'function vaultOpen(pass){', '\n');
  assert.ok(open.includes('if(window.RORKeep)window.RORKeep.opened();if(window.RORAuto)window.RORAuto.unlocked();'));
  const write = fnBody(onboard, 'function vaultWrite(', '\n  }');
  assert.ok(write.includes('if(window.RORKeep)window.RORKeep.changed();if(window.RORAuto)window.RORAuto.unlocked();'));
});

test('the vault offers a quiet scan: it never asks for permission and finds nothing without a folder or a key', () => {
  assert.ok(files.includes('scanNew:scanNew,newCount:function(){return newFound.filter(function(f){return !isKnown(f.name,f.size);}).length;}'), 'a file read since the scan no longer counts');
  const scan = fnBody(files, 'function scanNew(){', '\n');
  assert.ok(scan.includes('folderInit()'), 'the folder is looked up first');
  assert.ok(!/requestPermission|showDirectoryPicker/.test(scan), 'no prompt');
  assert.ok(scan.includes('!state.key'), 'a locked list would make every file look new');
  assert.match(files, /reset:function\(\)\{manifest=null;skipped=\[\];newFound=\[\];\}/, 'a lock forgets what was found');
});

test('the page part writes names and counts as text, sends nothing and stores nothing (what it does is in auto-behaviour.test.js)', () => {
  assert.ok(!/innerHTML/.test(auto));
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon/.test(auto));
  assert.ok(!/localStorage|\bls\(/.test(auto));
});

test('the weekly summary reads the record list before it builds its cards: the list is not in memory until something asks for it', () => {
  assert.ok(files.includes('records:function(){return loadManifest();},'));
  const sum = fnBody(week, 'function openSummary(){', '\n    }');
  assert.ok(sum.includes('win.RORFiles&&win.RORFiles.records?win.RORFiles.records().catch(function(){return null;}):null'));
});

test('the vault button in Stage 2 shows how many new files wait, without changing its words', () => {
  assert.ok(onboard.includes("var fv=el('button','ob-b nv wrap',T.s2Files+(window.RORFiles&&window.RORFiles.newCount&&window.RORFiles.newCount()>0?' ('+window.RORFiles.newCount()+')':''));"));
});

test('the script is loaded after the vault and before the weekly summary', () => {
  const load = index.match(/data-load="([^"]+)"/g).join(' ');
  const a = load.indexOf('/assets/ror-files.js'), b = load.indexOf('/assets/ror-auto.js'), c = load.indexOf('/assets/ror-week.js');
  assert.ok(a > -1 && b > a && c > b, 'files → auto → week');
  const v = load.match(/ror-files\.js\?v=([0-9a-z]+)/)[1];
  assert.ok(load.includes('/assets/ror-auto.js?v=' + v), 'same version mark as its neighbours');
});

test('the weekly summary asks the record list which values are old, and its button opens the guide', () => {
  const cards = fnBody(week, 'function cards(alerts){', '\n    }');
  assert.ok(cards.includes('fresh:fresh()'));
  const fresh = fnBody(week, 'function fresh(){', '\n');
  assert.ok(fresh.includes('A.staleItems(A.lastConfirmed(F.manifest()||[]),Date.now())'));
  const deco = fnBody(week, 'function decorate(s,bd,next){', '\n    }');
  assert.match(deco, /if\(c\.fresh&&win\.RORFiles&&win\.RORFiles\.guide\)\{hold=true;row\.appendChild\(button\(P\.freshGo,function\(\)\{win\.RORFiles\.guide\(\);\}\)\);\}/);
});
