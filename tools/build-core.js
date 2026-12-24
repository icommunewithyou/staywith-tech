/* ROR Labs — builds the on-device core: web-src/ror-core.js + api/us/law-calc.js and api/engine.js (inlined at @ENGINE@) → site/assets/ror-core.js.
   Same options as the original build (RORLabs_ai/배포/tools/build-public.js).
   Run:  node tools/build-core.js            obfuscated, for deployment
         TEST=1 node tools/build-core.js     readable, local debugging only (never deploy it)
   The obfuscator is not installed in this folder: point OBFUSCATOR_DIR at a node_modules that has javascript-obfuscator. */
'use strict';
const fs = require('fs');
const path = require('path');

const { browserEngine } = require('./core-engine.js');
const ROOT = path.join(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const core = read('web-src/ror-core.js');
/* without the Korean region list: staywith.tech sends no Korean address (tools/core-engine.js) */
const engine = browserEngine(read('api/engine.js'));
if (!core.includes('/*@ENGINE@*/')) throw new Error('ror-core.js has no @ENGINE@ mark');
const src = core.replace('/*@ENGINE@*/', () => read('api/us/law-calc.js') + '\n' + engine);   /* the law calculation first: the engine asks for it by name */

const OPTIONS = {
  target: 'browser', compact: true, simplify: true,
  identifierNamesGenerator: 'hexadecimal', renameGlobals: false,
  stringArray: true, stringArrayThreshold: 1, stringArrayEncoding: ['rc4'], stringArrayRotate: true, stringArrayShuffle: true,
  stringArrayIndexShift: true, stringArrayWrappersCount: 1, stringArrayWrappersType: 'function', stringArrayCallsTransform: true,
  splitStrings: true, splitStringsChunkLength: 10,
  controlFlowFlattening: true, controlFlowFlatteningThreshold: 0.4,
  deadCodeInjection: true, deadCodeInjectionThreshold: 0.1,
  numbersToExpressions: true, transformObjectKeys: true,
  selfDefending: true,
  /* off since 2026-12-06: it works by building code from text every 2 seconds, which the site's Content-Security-Policy
     (tools/csp.js, no 'unsafe-eval') refuses. Allowing it again would mean weakening that policy for every script on the page. */
  debugProtection: false,
  disableConsoleOutput: false,
  domainLock: ['rorlabs.ai', '.rorlabs.ai', 'staywith.tech', '.staywith.tech', 'localhost', '127.0.0.1'],
  sourceMap: false,
  ...(process.env.SEED ? { seed: Number(process.env.SEED) } : {}),
};

function obfuscate(code) {
  const dir = process.env.OBFUSCATOR_DIR;
  if (!dir) throw new Error('set OBFUSCATOR_DIR to a node_modules folder that contains javascript-obfuscator');
  return require(path.join(dir, 'javascript-obfuscator')).obfuscate(code, OPTIONS).getObfuscatedCode();
}

const out = process.env.TEST ? src : obfuscate(src);
fs.writeFileSync(path.join(ROOT, 'site/assets/ror-core.js'), out + '\n');
process.stdout.write('site/assets/ror-core.js ' + src.length + ' → ' + out.length + ' bytes ' + (process.env.TEST ? '(TEST: not obfuscated)' : '(obfuscated)') + '\n');
