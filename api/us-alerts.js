/* ROR Labs — U.S. air-quality alerts.
   Every 30 minutes: National Weather Service active alerts (api.weather.gov, no key) → keep "Air Quality Alert" →
   the counties each alert names (SAME codes) → subscribers whose registered U.S. county is one of them (topic 'risk') → push.
   Nothing is fetched while no subscriber has a U.S. county. Nothing about a subscriber is sent to the weather service:
   the request is the same nationwide list for everyone.
   Limits: one alert per county per UTC day for each person; at most 2 alerts per person per UTC day.
   State (api_data/us-alerts-state.json): per subscription id → {day, n, sent:{eventKey: ts}}; nothing else. */
'use strict';
const fs = require('fs');
const path = require('path');

const ALERTS_URL = 'https://api.weather.gov/alerts/active?status=actual&event=';
const EVENTS = ['Air Quality Alert'];
const EVERY_MS = 30 * 60 * 1000, FIRST_POLL_MS = 45 * 1000, TIMEOUT_MS = 20000;
const MAX_PER_DAY = 2, FORGET_MS = 3 * 864e5, PUSH_TTL_S = 6 * 3600;
const MAX_ALERTS = 500, MAX_COUNTIES_PER_ALERT = 400;
const DEFAULT_USER_AGENT = 'air-quality-alerts/1.0';   /* the weather service asks clients to identify themselves; set NWS_USER_AGENT to add a contact */
const TIP = 'Limit time and effort outdoors, especially if you have asthma, heart or lung disease, or are older or with children.';

/** NWS GeoJSON → [{event, counties: ['06037', …], ends: ISO string|null}] for alerts that are real and still in effect. */
function parse(body, now) {
  const features = body && Array.isArray(body.features) ? body.features.slice(0, MAX_ALERTS) : [];
  const at = now || Date.now(), out = [];
  for (const f of features) {
    const p = f && f.properties;
    if (!p || p.status !== 'Actual' || p.messageType === 'Cancel' || !EVENTS.includes(p.event)) continue;
    const ends = typeof (p.ends || p.expires) === 'string' ? (p.ends || p.expires) : null, endsAt = ends ? Date.parse(ends) : NaN;
    if (Number.isFinite(endsAt) && endsAt <= at) continue;
    const same = p.geocode && Array.isArray(p.geocode.SAME) ? p.geocode.SAME : [];
    const counties = [...new Set(same.filter(c => typeof c === 'string' && /^\d{6}$/.test(c)).map(c => c.slice(1)))].slice(0, MAX_COUNTIES_PER_ALERT);
    if (counties.length) out.push({ event: p.event, counties, ends: Number.isFinite(endsAt) ? new Date(endsAt).toISOString() : null });
  }
  return out;
}

const usPlaces = (sub) => (sub.places || []).filter(pl => pl && typeof pl.us === 'string');
const utcDay = (t) => new Date(t).toISOString().slice(0, 10);

/** Who would get what, without sending: one item per subscriber, event and county. */
function plan(alerts, subs, now) {
  const day = utcDay(now || Date.now()), out = [];
  for (const sub of subs) {
    if (!sub.topics || !sub.topics.risk) continue;
    for (const place of usPlaces(sub)) {
      const alert = alerts.find(a => a.counties.includes(place.us));
      if (!alert) continue;
      const key = alert.event + '|' + place.us + '|' + day;
      if (!out.some(o => o.id === sub.id && o.key === key)) out.push({ id: sub.id, key, alert, place });
    }
  }
  return out;
}

function message(item, names) {
  const row = names && names[item.place.us], where = row ? row[0] + ', ' + row[1] : (item.place.st || 'your county');
  const role = { home: 'home', work: 'work' }[item.place.role] || 'saved place';
  return { t: item.alert.event + ' · ' + where, b: 'An air quality alert is in effect where your ' + role + ' is. ' + TIP };
}

function init(dataDir, push, opts) {
  const o = opts || {}, log = o.log || console.log, fetchImpl = o.fetch || fetch;
  const userAgent = typeof o.userAgent === 'string' && o.userAgent.trim() ? o.userAgent.trim().slice(0, 120) : DEFAULT_USER_AGENT;
  const names = o.names || {};
  const SFILE = path.join(dataDir, 'us-alerts-state.json');
  let state = {};
  try { state = JSON.parse(fs.readFileSync(SFILE, 'utf8')); } catch (e) { state = {}; }
  const status = { lastPoll: null, lastError: null, skippedNoSubscribers: 0, active: [], sent: 0, skippedCap: 0 };
  function save() { fs.writeFile(SFILE + '.tmp', JSON.stringify(state), (err) => { if (err) return log('us-alerts: state not saved: ' + err.message); fs.rename(SFILE + '.tmp', SFILE, (e2) => { if (e2) log('us-alerts: state not saved: ' + e2.message); }); }); }

  /* drop the state of people who have unsubscribed */
  function forget(subs) {
    const live = new Set(subs.map(s => s.id)), kept = Object.fromEntries(Object.entries(state).filter(([id]) => live.has(id)));
    if (Object.keys(kept).length !== Object.keys(state).length) { state = kept; save(); }
  }

  async function deliverPlan(items, dry) {
    const now = Date.now(), day = utcDay(now), res = { matched: items.length, sent: 0, dup: 0, cap: 0, failed: 0 };
    for (const item of items) {
      const prev = state[item.id] || {}, kept = Object.fromEntries(Object.entries(prev.sent || {}).filter(([, ts]) => now - ts <= FORGET_MS));
      const st = { day, n: prev.day === day ? prev.n || 0 : 0, sent: kept };
      if (st.sent[item.key]) { res.dup++; continue; }
      if (st.n >= MAX_PER_DAY) { res.cap++; if (!dry) status.skippedCap++; continue; }
      if (dry) { res.sent++; continue; }
      const m = message(item, names), r = await push.deliver(item.id, { t: m.t, b: m.b, u: '/', tag: 'us-air', topic: 'risk' }, PUSH_TTL_S);
      /* saved after every send, so a crash or a later failure in this run cannot cause the same alert to go out twice */
      if (r === 'sent') { state = { ...state, [item.id]: { day, n: st.n + 1, sent: { ...st.sent, [item.key]: now } } }; save(); res.sent++; status.sent++; } else res.failed++;
    }
    return res;
  }

  async function fetchAlerts() {
    const lists = [];
    for (const event of EVENTS) {
      const res = await fetchImpl(ALERTS_URL + encodeURIComponent(event), { headers: { 'User-Agent': userAgent, Accept: 'application/geo+json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error('NWS HTTP ' + res.status);
      lists.push(parse(await res.json()));
    }
    return lists.flat();
  }

  async function poll() {
    const subs = push.list().filter(s => s.topics && s.topics.risk && usPlaces(s).length);
    forget(push.list());
    if (!subs.length) { status.skippedNoSubscribers++; return null; }
    try {
      const alerts = await fetchAlerts();
      status.lastPoll = new Date().toISOString(); status.lastError = null;
      status.active = alerts.map(a => ({ event: a.event, counties: a.counties.length, ends: a.ends }));
      if (!alerts.length) return { matched: 0, sent: 0, dup: 0, cap: 0, failed: 0 };
      const res = await deliverPlan(plan(alerts, subs), false);
      if (res.matched) log('us-alerts: ' + JSON.stringify(res));
      return res;
    } catch (e) { status.lastError = String(e && e.message || e); log('us-alerts poll failed: ' + status.lastError); return null; }
  }

  /* admin dry run: a sample NWS response → who would be alerted. Nothing is sent and no state is written. */
  async function dryRun(body) {
    const alerts = parse(body), items = plan(alerts, push.list());
    return { alerts: alerts.map(a => ({ event: a.event, counties: a.counties.length, ends: a.ends })), wouldSend: await deliverPlan(items, true), sample: items.slice(0, 5).map(i => ({ place: i.place, ...message(i, names) })) };
  }

  if (o.timers !== false) { setTimeout(poll, FIRST_POLL_MS).unref(); setInterval(poll, EVERY_MS).unref(); }
  return { status: () => status, poll, dryRun };
}

module.exports = { init, parse, plan, message };
