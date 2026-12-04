/* Preloaded into the simulated server (node --require): any connection that is not to this machine is refused and
   noted on stdout, so a simulation can never reach a real service by accident. */
'use strict';
const https = require('https');
const http = require('http');
const LOCAL = new Set(['127.0.0.1', 'localhost', '::1']);
function hostOf(args) { const a = args[0]; if (typeof a === 'string') return new URL(a).hostname; if (a instanceof URL) return a.hostname; return (a && (a.hostname || a.host)) || ''; }
function guard(mod, name) {
  const real = mod[name];
  mod[name] = function (...args) {
    const host = hostOf(args);
    if (LOCAL.has(host)) return real.apply(mod, args);
    console.log('SIM-BLOCKED-OUTBOUND ' + host);
    /* a closed port on this machine: fails the way an unreachable host would */
    return realHttp({ hostname: '127.0.0.1', port: 9, method: 'GET', path: '/' });
  };
}
const realHttp = http.request.bind(http);
guard(https, 'request'); guard(https, 'get'); guard(http, 'request'); guard(http, 'get');
