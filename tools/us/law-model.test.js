/* Run: node --test tools/us — what /api/model sends of the law table, and what it does with a broken one. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const ROOT = path.join(__dirname, '../..');
const MODEL = require('../../api/model.js');

test('the figures behind the Legal baseline stay on the server', () => {
  for (const set of ['us', 'all']) { const c = MODEL._bundle(set).RORUSCalib; assert.equal(c.L.M9.parts, undefined); assert.equal(c.L.M9.usd, undefined); assert.equal(c.meta.legal.source, undefined); assert.ok(c.meta.legal.s > 0 && c.meta.legal.st.NY > 1); }
});
test('a law table that is not complete is left out, and scores work without it', () => {
  for (const broken of ['{}', '{series:{},items:[]}', '{read:"2026-12-24",series:{ssBase:[],fedTax:[],partB:[],aca:[]},states:{},items:[{id:"a",name:"b"}]}']) {
    const code = 'const f=require("path").resolve("api/us/law-data.js");require("module")._extensions[".js"]=(o=>function(m,p){return p===f?m._compile("module.exports=' + broken.replace(/"/g, '\\"') + '",p):o(m,p)})(require("module")._extensions[".js"]);'
      + 'const M=require("./api/model.js");process.stdout.write(JSON.stringify([Object.keys(M._bundle("us")),Object.keys(M._bundle("all")).includes("RORUSLaw")]))';
    const out = spawnSync(process.execPath, ['-e', code], { cwd: ROOT, encoding: 'utf8' }); assert.equal(out.status, 0, out.stderr);
    assert.deepEqual(JSON.parse(out.stdout), [['RORUSCalib'], false]); assert.match(out.stderr, /not complete/);
  }
});
