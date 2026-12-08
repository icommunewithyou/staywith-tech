/* ROR Labs — U.S. air-quality alerts.
   Every 30 minutes: National Weather Service active alerts (api.weather.gov, no key) → keep "Air Quality Alert" →
   the counties each alert names (SAME codes) → subscribers whose registered U.S. county is one of them (topic 'risk') → push.
   Nothing is fetched while no subscriber (or family member's home) has a U.S. county. Nothing about a subscriber is sent to the weather service:
   the request is the same nationwide list for everyone.
   Limits: one alert per county per UTC day for each person; at most 2 alerts per person per UTC day.
   Families (family.js, opts.family): an alert at the home county of a member who turned family alerts on also goes to
   the other such members' family alert devices, at most 3 a day per device, counted apart from the device's own alerts.
   State (api_data/us-alerts-state.json): per subscription id → {day, n, sent:{eventKey: ts}}, and 'fam:' + id for
   family alerts; nothing else.
   Weekly summary (opts.week, week.js): each alert actually sent, own or family, is recorded for that subscription as
   {k: event, a: 'County, ST', fam, t: title as sent}; a failed, duplicate or capped one is not. */
'use strict';
const fs = require('fs');
const crypto = require('crypto');
const path = require('path');

const ALERTS_URL = 'https://api.weather.gov/alerts/active?status=actual&event=';
const EVENTS = ['Air Quality Alert'];
const EVERY_MS = 30 * 60 * 1000, FIRST_POLL_MS = 45 * 1000, TIMEOUT_MS = 20000;
const MAX_PER_DAY = 2, FAMILY_MAX_PER_DAY = 3, FAMILY_PREFIX = 'fam:', FORGET_MS = 3 * 864e5, PUSH_TTL_S = 6 * 3600;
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

/* "County, ST" when the county is known, otherwise what the caller says */
const countyOf = (place, names, otherwise) => { const row = names && names[place.us]; return row ? row[0] + ', ' + row[1] : otherwise; };

function message(item, names) {
  const where = countyOf(item.place, names, item.place.st || 'your county');
  const role = { home: 'home', work: 'work' }[item.place.role] || 'saved place';
  return { t: item.alert.event + ' · ' + where, b: 'An air quality alert is in effect where your ' + role + ' is. ' + TIP };
}

/* the notification tag: a later push with the same tag replaces the earlier one on the device, so a family push carries
   its sender (a short hash, not the account key) and never replaces the receiver's own 'us-air' or another member's */
const OWN_TAG = 'us-air';
const shortHash = (text) => crypto.createHash('sha256').update(String(text)).digest('hex').slice(0, 8);
const familyTag = (item) => OWN_TAG + '-fam-' + item.src;

/** the home places (U.S. county) of a family member's family alert devices */
function familyHomes(src, byId) {
  const homes = [];
  for (const id of src.pushIds) { const s = byId.get(id); if (s) for (const pl of usPlaces(s)) if (pl.role === 'home') homes.push(pl); }
  return homes;
}

/** An alert at a family member's home county → the other members' family alert devices (family: alertSources/alertTargets
    from family.js). Whether the sender gets their own alerts does not matter; the receiver needs only to be subscribed. */
function planFamily(alerts, subs, family, now) {
  const day = utcDay(now || Date.now()), out = [], byId = new Map(subs.map(s => [s.id, s]));
  for (const src of family.alertSources()) {
    const targets = family.alertTargets(src.key).filter(id => byId.has(id));
    if (!targets.length) continue;
    const srcTag = shortHash(src.key);
    for (const place of familyHomes(src, byId)) {
      const alert = alerts.find(a => a.counties.includes(place.us));
      if (!alert) continue;
      const key = 'fam|' + alert.event + '|' + place.us + '|' + day + '|' + src.key;
      for (const id of targets) if (!out.some(o => o.id === id && o.key === key)) out.push({ id, key, alert, place, from: src.name, src: srcTag, fam: true });
    }
  }
  return out;
}

function familyMessage(item, names) {
  const where = countyOf(item.place, names, item.place.st || item.place.us);
  return { t: item.alert.event + ' · family ' + item.from, b: 'An air quality alert is in effect at your family member ' + item.from + "'s home (" + where + '). ' + TIP };
}

function init(dataDir, push, opts) {
  const o = opts || {}, log = o.log || console.log, fetchImpl = o.fetch || fetch;
  const userAgent = typeof o.userAgent === 'string' && o.userAgent.trim() ? o.userAgent.trim().slice(0, 120) : DEFAULT_USER_AGENT;
  const names = o.names || {}, family = o.family || null, week = o.week || null;
  const SFILE = path.join(dataDir, 'us-alerts-state.json');
  let state = {};
  try { state = JSON.parse(fs.readFileSync(SFILE, 'utf8')); } catch (e) { state = {}; }
  const status = { lastPoll: null, lastError: null, skippedNoSubscribers: 0, active: [], sent: 0, skippedCap: 0 };
  /* one write at a time: two writes into the same .tmp file at once can mix and leave a broken state file;
     a save asked for while one runs writes once more afterwards, with the state as it is then */
  let writing = false, writeAgain = false;
  function save() {
    if (writing) { writeAgain = true; return; }
    writing = true;
    const done = () => { writing = false; if (writeAgain) { writeAgain = false; save(); } };
    fs.writeFile(SFILE + '.tmp', JSON.stringify(state), (err) => {
      if (err) { log('us-alerts: state not saved: ' + err.message); return done(); }
      fs.rename(SFILE + '.tmp', SFILE, (e2) => { if (e2) log('us-alerts: state not saved: ' + e2.message); done(); });
    });
  }

  /* drop the state of people who have unsubscribed (their own and their family counts), and on every device the sent
     marks older than FORGET_MS: a family mark holds the sender's account key and must not outlive that on a device that
     gets nothing more */
  const subIdOf = (key) => (key.startsWith(FAMILY_PREFIX) ? key.slice(FAMILY_PREFIX.length) : key);
  function forget(subs) {
    const live = new Set(subs.map(s => s.id)), now = Date.now(), kept = {};
    let changed = false;
    for (const [key, st] of Object.entries(state)) {
      if (!live.has(subIdOf(key))) { changed = true; continue; }
      const was = (st && st.sent) || {}, sent = Object.fromEntries(Object.entries(was).filter(([, ts]) => now - ts <= FORGET_MS));
      if (Object.keys(sent).length !== Object.keys(was).length) { changed = true; kept[key] = { ...st, sent }; } else kept[key] = st;
    }
    if (changed) { state = kept; save(); }
  }

  /* shared by own and family alerts: one state entry per device (the prefix keeps the two counts apart) */
  async function deliverWith(items, dry, how) {
    const now = Date.now(), day = utcDay(now), res = { matched: items.length, sent: 0, dup: 0, cap: 0, failed: 0 };
    for (const item of items) {
      const sk = how.prefix + item.id;
      const prev = state[sk] || {}, kept = Object.fromEntries(Object.entries(prev.sent || {}).filter(([, ts]) => now - ts <= FORGET_MS));
      const st = { day, n: prev.day === day ? prev.n || 0 : 0, sent: kept };
      if (st.sent[item.key]) { res.dup++; continue; }
      if (st.n >= how.cap) { res.cap++; if (!dry) status.skippedCap++; continue; }
      if (dry) { res.sent++; continue; }
      const m = how.compose(item, names), r = await push.deliver(item.id, { t: m.t, b: m.b, u: '/', tag: how.tag(item), topic: 'risk' }, PUSH_TTL_S);
      /* saved after every send, so a crash or a later failure in this run cannot cause the same alert to go out twice */
      if (r === 'sent') {
        state = { ...state, [sk]: { day, n: st.n + 1, sent: { ...st.sent, [item.key]: now } } }; save(); res.sent++; status.sent++;
        if (week) week.record(item.id, { k: item.alert.event, a: countyOf(item.place, names, item.place.st || ''), fam: !!item.fam, t: m.t });
      } else res.failed++;
    }
    return res;
  }
  const OWN = { prefix: '', cap: MAX_PER_DAY, compose: message, tag: () => OWN_TAG };
  const FAMILY = { prefix: FAMILY_PREFIX, cap: FAMILY_MAX_PER_DAY, compose: familyMessage, tag: familyTag };
  const deliverPlan = (items, dry) => deliverWith(items, dry, OWN);
  const deliverFamily = (items, dry) => deliverWith(items, dry, FAMILY);
  /* a family member's home is in the U.S., so the weather service is worth asking even with no own subscriber */
  function familyWaits(all) {
    if (!family) return false;
    const byId = new Map(all.map(s => [s.id, s]));
    return family.alertSources().some(src => familyHomes(src, byId).length > 0);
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
    const all = push.list(), subs = all.filter(s => s.topics && s.topics.risk && usPlaces(s).length);
    forget(all);
    try {
      if (!subs.length && !familyWaits(all)) { status.skippedNoSubscribers++; return null; }
      const alerts = await fetchAlerts();
      status.lastPoll = new Date().toISOString(); status.lastError = null;
      status.active = alerts.map(a => ({ event: a.event, counties: a.counties.length, ends: a.ends }));
      if (!alerts.length) return { matched: 0, sent: 0, dup: 0, cap: 0, failed: 0 };
      const res = await deliverPlan(plan(alerts, subs), false);
      if (res.matched) log('us-alerts: ' + JSON.stringify(res));
      if (family) {
        try {
          const fr = await deliverFamily(planFamily(alerts, all, family), false);
          if (fr.matched) log('us-alerts family: ' + JSON.stringify(fr));
        } catch (e) { status.lastError = 'family: ' + String(e && e.message || e); log('us-alerts family failed: ' + status.lastError); }
      }
      return res;
    } catch (e) { status.lastError = String(e && e.message || e); log('us-alerts poll failed: ' + status.lastError); return null; }
  }

  /* admin dry run: a sample NWS response → who would be alerted. Nothing is sent and no state is written. */
  async function dryRun(body) {
    const alerts = parse(body), items = plan(alerts, push.list());
    return { alerts: alerts.map(a => ({ event: a.event, counties: a.counties.length, ends: a.ends })), wouldSend: await deliverPlan(items, true), sample: items.slice(0, 5).map(i => ({ place: i.place, ...message(i, names) })) };
  }

  if (o.timers !== false) { setTimeout(poll, FIRST_POLL_MS).unref(); setInterval(poll, EVERY_MS).unref(); }
  return { status: () => status, poll, dryRun, deliverPlan, deliverFamily };
}

module.exports = { init, parse, plan, message, planFamily, familyMessage };
