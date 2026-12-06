/* The risk cards turn on phones as visibly as on a PC, and a drag moves them with the finger (2026-12-06). */
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const site = path.join(__dirname, '..', '..', 'site');
const hero = require(path.join(site, 'assets', 'ror-hero.js'));
const src = fs.readFileSync(path.join(site, 'assets', 'ror-hero.js'), 'utf8').replace(/\r\n/g, '\n');

test('a PC keeps its turning speed and drag feel', () => {
  const G = hero.heroFit(1333, 797);
  assert.ok(Math.abs(hero.spinSpeed(G.R) - 2.4) < 1e-9);
  assert.ok(Math.abs(hero.dragRate(G.R) - 0.08) < 0.01);
});

test('on a phone the ring turns faster, so the cards cover about the same ground per second', () => {
  const pc = hero.heroFit(1333, 797), phone = hero.heroFit(375, 812);
  const ground = (G) => G.R * hero.spinSpeed(G.R);   /* ring length passed per second (px x degrees) */
  assert.ok(hero.spinSpeed(phone.R) > 2 * hero.spinSpeed(pc.R));
  assert.ok(Math.abs(ground(phone) / ground(pc) - 1) < 0.05, `${ground(phone)} vs ${ground(pc)}`);
});

test('the speed is capped for very small rings', () => {
  assert.strictEqual(hero.spinSpeed(100), 2.4 * 3);
});

test('a drag moves the cards the way the finger goes, and a swipe leaves them turning that way', () => {
  assert.match(src, /spin=drag\.s-dx\*k;/);                  /* finger right: smaller angle, cards move right */
  assert.match(src, /dir=fling<0\?-1:1/);
});

test('only a real mouse slows the turn on hover (a tap fires mouse events with no leave)', () => {
  assert.ok(!/addEventListener\('mouseenter'/.test(src));
  assert.match(src, /pointerenter',function\(e\)\{if\(e\.pointerType==='mouse'\)hover=true;\}/);
});

test('the turn follows the clock, not the frame rate', () => {
  assert.match(src, /var dt=last\?Math\.min\(0\.05,\(t-last\)\/1000\):0;/);
});
