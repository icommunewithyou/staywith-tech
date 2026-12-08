/* ROR Labs — the engine as the browser gets it on staywith.tech: api/engine.js without the Korean region list.
   staywith.tech sends no Korean address (2026-12-08), so the 시·도 → 시·군·구 table between the KR-REGIONS marks is
   left empty in the on-device build; the server keeps the full engine. U.S. scoring never reads that table. */
'use strict';

const OPEN = '/*@KR-REGIONS@*/', CLOSE = '/*@/KR-REGIONS@*/';

function browserEngine(engine) {
  const a = engine.indexOf(OPEN), b = engine.indexOf(CLOSE);
  if (a < 0 || b < a || engine.indexOf(OPEN, a + 1) > -1) throw new Error('api/engine.js has no single KR-REGIONS block');
  return engine.slice(0, a) + engine.slice(b + CLOSE.length);
}

module.exports = { browserEngine };
