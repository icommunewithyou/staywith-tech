/* A small made-up U.S. law table in place of api/us/law-data.js, so tests of the engine and the pages keep their numbers when
   the real one is updated. install() before the engine is required. */
'use strict';
const path = require('path');
const FILE = path.join(__dirname, '../../../api/us/law-data.js');
const tax = (std) => ({ std: { s: std, j: std * 2, h: std * 1.5 }, br: { s: [[0, .1], [50000, .2]], j: [[0, .1], [100000, .2]], h: [[0, .1], [75000, .2]] }, add65: { s: 2000, j: 1600, h: 2000 } });
const TABLE = {
  read: '2026-12-24',
  series: { ssBase: [{ from: '2025-01', v: 170000 }, { from: '2026-01', v: 180000 }, { from: '2027-01', v: 190000 }],
    fedTax: [{ from: '2025-01', v: tax(15000) }, { from: '2026-01', v: tax(16000) }, { from: '2027-01', v: tax(16500) }],
    partB: [{ from: '2025-01', v: { s: [[0, 185]], j: [[0, 185]] } }, { from: '2026-01', v: { s: [[0, 200]], j: [[0, 200]] } }, { from: '2027-01', v: { s: [[0, 220]], j: [[0, 220]] } }],
    aca: [{ from: '2025-01', v: { pct: [[1, 4, 2, 8]], fpl: { base: 15000, add: 5000 } } }, { from: '2026-01', v: { pct: [[1, 4, 2, 9]], fpl: { base: 15000, add: 5000 } } }, { from: '2027-01', v: { pct: [[1, 4, 3, 10]], fpl: { base: 15000, add: 5000 } } }] },
  states: { CO: { pay: [{ k: 'fl', name: 'Family leave', self: false, steps: [{ from: '2025-01', v: .004 }, { from: '2027-01', v: .014 }] }], gas: [{ from: '2025-01', v: .28 }, { from: '2027-01', v: .3 }] } },
  gaps: { UT: ['gas'] },
  items: ['fedtax', 'ssbase', 'partb', 'statepay', 'statetax', 'gas', 'aca'].map((id) => ({ id, name: 'Name of ' + id, law: 'Law of ' + id })),
  soon: [{ name: 'A bill', state: 'Passed the House', when: '2027-06' }], maybe: [{ name: 'A rule', who: 'If you have a loan' }],
};
function install() { require.cache[FILE] = { id: FILE, filename: FILE, loaded: true, exports: TABLE, children: [], paths: [] }; }
module.exports = { TABLE, install };
