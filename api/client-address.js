/* ROR Labs — whose request this is (2026-12-07), for every per-address limit (sign-in tries, visits, suggestions).
   Both sites sit behind one proxy (rorlabs.ai: Traefik; staywith.tech: Caddy) that does not trust an X-Forwarded-For
   sent by the visitor and writes the address it saw instead. Should a proxy ever add to the header rather than replace
   it, the visitor's own values come first and the proxy's last, so the last one is taken: a visitor cannot choose it.
   A request without the header (a direct call inside the server) is the connection's own address. */
'use strict';

function clientAddress(forwardedFor, remote) {
  const raw = Array.isArray(forwardedFor) ? forwardedFor.join(',') : String(forwardedFor || '');
  const hops = raw.split(',').map(s => s.trim()).filter(Boolean);
  return hops.length ? hops[hops.length - 1] : String(remote || '');
}

module.exports = { clientAddress };
