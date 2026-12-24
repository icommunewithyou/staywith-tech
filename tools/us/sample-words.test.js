'use strict';
/* Before anyone answers, an area window shows the engine's result for the sample person of ror-onboard.js
   (exampleAnswers). The window has to say that, and name the person the numbers belong to. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const assets = path.join(__dirname, '..', '..', 'site', 'assets');
const read = (f) => fs.readFileSync(path.join(assets, f), 'utf8').replace(/\r\n/g, '\n');   /* a Windows checkout may have CRLF */
const risk = read('ror-risk.js'), onboard = read('ror-onboard.js');

/* the page's own functions, run with stand-ins for what is around them */
function shown(answers) {
  const words = [...risk.matchAll(/^ {4}(who:function[^\n]*)\n {4}(sample:function[^\n]*)$/gm)].map((m) => vm.runInNewContext('({' + m[1] + m[2] + '})'));
  assert.strictEqual(words.length, 2, 'both languages say who the sample person is');
  const from = risk.match(/^ {2}function sampleWho\(\)\{.*\}$/m);
  assert.ok(from, 'sampleWho found');
  const jobs = [['사무·관리'], ['Office / admin', 'Tech / engineering']];
  return words.map((L, i) => {
    const who = vm.runInNewContext(from[0] + ';sampleWho()', { L, _: { exampleAnswers: () => answers }, opt: (q, x) => { assert.strictEqual(q, 2); return jobs[i][x]; } });
    return L.sample('Health', who);
  });
}
const exampleAnswers = () => vm.runInNewContext('(' + onboard.match(/function exampleAnswers\(\)\{[\s\S]*?\n {2}\}/)[0] + ')()');

test('the window names the sample person, with the values the engine was given', () => {
  const [ko, en] = shown(exampleAnswers());
  assert.match(en, /sample person \(age 40, Office \/ admin, \$4,500 a month\)/);
  assert.match(ko, /예시 인물\(40세, 사무·관리, 월 소득 4,500달러\)/);
});

test('the words follow the sample person when that person changes', () => {
  const en = shown(Object.assign(exampleAnswers(), { age: 52 }))[1];
  assert.match(en, /age 52/);
});

test('question 3 is the one about work, whose answer the window names', () => {
  const types = [...onboard.matchAll(/^ {6}\{type:'(\w+)',t:'([^']*)'/gm)].map((m) => m[2]);
  assert.strictEqual(types.length, 16);
  assert.strictEqual(types[8 + 2], 'What do you do for work?');
});

test('nothing says the sample is everyone\'s starting point', () => {
  assert.doesNotMatch(risk, /uses everyone.{1,2}s starting point|모든 사람의 출발점\(지수/);
  assert.match(risk, /L\.sample\(name,sampleWho\(\)\)/);
});
