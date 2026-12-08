/* ROR Labs — crash clustering into hotspots, pure and dependency-free (used for FARS at 150 m and the city datasets at 100 m).
   cluster(crashes, {radiusM, min}) → hotspots, each {lat, lon, crashes, deaths, name}.
   crashes: [{lat, lon, deaths?, name?}]. For every crash the crashes within radiusM are counted (itself included, grid index);
   crashes with at least `min` are taken in descending count order (ties by input order); each takes its not-yet-used
   neighbours and becomes a hotspot when at least `min` remain. lat/lon are the mean of the hotspot's crashes; seed is the seed crash; name is the name of the named member nearest the centre
   (equal distance: the most common name, then alphabetical), '' when no member has one. */
'use strict';

const EARTH_RADIUS_M = 6371008.8;
const M_PER_DEG = EARTH_RADIUS_M * Math.PI / 180;
const RAD = Math.PI / 180;

/** Equirectangular distance in metres (exact enough at a few hundred metres). */
function distanceM(aLat, aLon, bLat, bLon) {
  const dy = (bLat - aLat) * M_PER_DEG;
  const dx = (bLon - aLon) * M_PER_DEG * Math.cos((aLat + bLat) / 2 * RAD);
  return Math.sqrt(dx * dx + dy * dy);
}

/** Grid of crash indexes: rows of height radiusM in latitude, columns sized per row so a cell is at least radiusM wide. */
function buildGrid(crashes, radiusM) {
  const latCell = radiusM / M_PER_DEG;
  const lonCell = (row) => radiusM / (M_PER_DEG * Math.cos(Math.min(89, Math.abs((row + 0.5) * latCell)) * RAD));
  const cells = new Map();
  const keyOf = (row, col) => row + ':' + col;
  crashes.forEach((c, i) => {
    const row = Math.floor(c.lat / latCell), col = Math.floor(c.lon / lonCell(row));
    const k = keyOf(row, col);
    const list = cells.get(k);
    if (list) list.push(i); else cells.set(k, [i]);
  });
  /* indexes of every crash within radiusM of crash i (itself included) */
  function near(i) {
    const c = crashes[i], row0 = Math.floor(c.lat / latCell), out = [];
    for (let row = row0 - 1; row <= row0 + 1; row++) {
      const lc = lonCell(row), col0 = Math.floor(c.lon / lc);
      for (let col = col0 - 1; col <= col0 + 1; col++) {
        const list = cells.get(keyOf(row, col));
        if (!list) continue;
        for (const j of list) if (distanceM(c.lat, c.lon, crashes[j].lat, crashes[j].lon) <= radiusM) out.push(j);
      }
    }
    return out;
  }
  return near;
}

const isNumber = (v) => typeof v === 'number' && Number.isFinite(v);

/** Name of the named crash nearest (lat, lon); ties: most common name, then alphabetical. */
function nearestName(members, lat, lon) {
  const named = members.filter(c => c.name).map(c => ({ name: c.name, d: distanceM(lat, lon, c.lat, c.lon) }));
  if (!named.length) return '';
  const best = Math.min(...named.map(c => c.d));
  const tied = named.filter(c => c.d - best < 1e-6).map(c => c.name);
  const count = {};
  for (const n of named) count[n.name] = (count[n.name] || 0) + 1;
  return tied.sort((a, b) => count[b] - count[a] || (a < b ? -1 : a > b ? 1 : 0))[0];
}

function cluster(crashes, opts) {
  const radiusM = opts && opts.radiusM, min = opts && opts.min;
  if (!isNumber(radiusM) || radiusM <= 0 || !isNumber(min) || min < 1) throw new Error('cluster needs radiusM > 0 and min >= 1');
  const rows = (Array.isArray(crashes) ? crashes : []).filter(c => c && isNumber(c.lat) && isNumber(c.lon));
  const near = buildGrid(rows, radiusM);
  const neighbours = rows.map((_, i) => near(i));
  const seeds = rows.map((_, i) => i).filter(i => neighbours[i].length >= min)
    .sort((a, b) => neighbours[b].length - neighbours[a].length || a - b);
  const used = new Uint8Array(rows.length), out = [];
  for (const s of seeds) {
    if (used[s]) continue;
    const members = neighbours[s].filter(j => !used[j]);
    if (members.length < min) continue;
    let sLat = 0, sLon = 0, deaths = 0;
    for (const j of members) { used[j] = 1; sLat += rows[j].lat; sLon += rows[j].lon; deaths += rows[j].deaths || 0; }
    const lat = sLat / members.length, lon = sLon / members.length;
    out.push({ lat, lon, crashes: members.length, deaths, name: nearestName(members.map(j => rows[j]), lat, lon), seed: rows[s] });
  }
  return out;
}

module.exports = { cluster, distanceM };
