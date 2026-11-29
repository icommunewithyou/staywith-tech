/* ROR Labs — outbound mail for account recovery. Uses the Resend HTTPS API when RESEND_API_KEY is set;
   otherwise reports "not configured" so the client can tell the user to use on-device recovery. */
'use strict';
const https = require('https');

function init() {
  const KEY = process.env.RESEND_API_KEY || '';
  const FROM = process.env.MAIL_FROM || 'ROR Labs <no-reply@staywith.tech>';
  const configured = !!KEY;
  function send(to, subject, text) {
    if (!configured) return Promise.resolve({ sent: false, configured: false });
    return new Promise(resolve => {
      const body = JSON.stringify({ from: FROM, to: [to], subject, text });
      const req = https.request({ method: 'POST', hostname: 'api.resend.com', path: '/emails', headers: { 'Authorization': 'Bearer ' + KEY, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } },
        r => { r.resume(); r.on('end', () => resolve({ sent: r.statusCode >= 200 && r.statusCode < 300, configured: true, code: r.statusCode })); });
      req.on('error', () => resolve({ sent: false, configured: true }));
      req.setTimeout(10000, () => { req.destroy(); resolve({ sent: false, configured: true }); });
      req.end(body);
    });
  }
  return { send, configured };
}
module.exports = { init };
