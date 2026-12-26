/* How many new accounts one sender may make (2026-12-26). Many people share one internet address (a mobile carrier, an
   office, a school), so the address alone is a loose limit and the browser has a tighter one of its own.
     device   3 a day from one browser. The browser makes a random mark and sends it only with a sign-up; it says nothing
              about the person or the machine, is not kept with the account, and is forgotten here after a day
     burst    10 in ten minutes from one address: made-up accounts come in a rush, people do not
     rate     30 a day from one address, of which 5 without a mark (an older app)
   Clearing the browser gives a new mark and a script can make up its own, so against someone determined only the two
   address limits hold: this slows them down and does not stop them.
   Memory only: nothing here is written to disk. */
'use strict';
const { counter } = require('./suggest.js');
const DAY_MS = 86400000, BURST_MS = 10 * 60000;
const LIMITS = Object.freeze({ device: 3, burst: 10, day: 30, unmarked: 5 });
const MARK = /^[0-9a-f]{32}$/;

function create(now) {
  const byDevice = counter(DAY_MS, now), byDay = counter(DAY_MS, now), inBurst = counter(BURST_MS, now), unmarked = counter(DAY_MS, now);
  const markOf = (dev) => (typeof dev === 'string' && MARK.test(dev) ? dev : null);
  /* why this sign-up has to wait, or null */
  function refusal(ip, dev) {
    const mark = markOf(dev);
    if (mark && byDevice.count(mark) >= LIMITS.device) return 'device';
    if (inBurst.count(ip) >= LIMITS.burst) return 'burst';
    if (byDay.count(ip) >= LIMITS.day || (!mark && unmarked.count(ip) >= LIMITS.unmarked)) return 'rate';
    return null;
  }
  function add(ip, dev) {
    const mark = markOf(dev);
    byDay.add(ip); inBurst.add(ip);
    if (mark) byDevice.add(mark); else unmarked.add(ip);
  }
  return { refusal, add };
}
module.exports = { create, LIMITS };
