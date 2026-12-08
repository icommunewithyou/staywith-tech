/* ROR Labs — title-cases U.S. road and county names written in capitals ("SEA RANCH DR" → "Sea Ranch Dr"). */
'use strict';
const KEEP_UPPER = /^(US|SR|CR|FM|RM|IH|I|N|S|E|W|NE|NW|SE|SW|NB|SB|EB|WB|[A-Z]{1,3}-\d+[A-Z]?)$/;

function titleCase(text) {
  return String(text == null ? '' : text).trim().replace(/\s+/g, ' ').split(' ').map(word => {
    const up = word.toUpperCase();
    if (word !== up) return word;                       /* already mixed case: leave it */
    if (KEEP_UPPER.test(up)) return up;
    const route = /^([A-Z]{1,3})-(.+)$/.exec(up);              /* CR-RIVERDALE → CR-Riverdale */
    if (route) return route[1] + '-' + titleCase(route[2]);
    const ordinal = /^0+(\d+(?:ST|ND|RD|TH))$/.exec(up);        /* 03RD → 3rd */
    if (ordinal) return ordinal[1].toLowerCase();
    return up.toLowerCase().replace(/(^|[-'(\/])([a-z])/g, (m, pre, ch) => pre + ch.toUpperCase());
  }).join(' ');
}
module.exports = { titleCase };
