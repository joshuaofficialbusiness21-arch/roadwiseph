/* RoadWise PH: real map, live GPS navigation, hazard-aware routing and warnings. */
(() => {
'use strict';
const CAP = window.Capacitor, P = (CAP && CAP.Plugins) || {}, NATIVE = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MIN = 6e4, HR = 36e5, DAY = 864e5, now = () => Date.now();
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch (e) { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

/* ---------- settings ---------- */
const S = Object.assign({ voice: true, lang: 'tl', look: 'sat', auto: true, samples: !!(window.RW_CONFIG || {}).testData, react: 2.5, decel: 3.4, margin: 150, minWarn: 200, adv: 1500, orsKey: '', veh: 'car' }, load('rw2-settings', {}));
if (!S.satSeen) { S.satSeen = true; S.look = 'sat'; }   // satellite photos arrived after some phones had saved the 3D look
const saveS = () => store('rw2-settings', S);

/* ---------- rules (same as the prototype) ---------- */
const VEH = { moto: 'Motorcycle', car: 'Car', suv: 'SUV / pickup', truck: 'Truck', bus: 'Bus' };
const CLEAR = { moto: 15, car: 20, suv: 35, truck: 48, bus: 48 };
const LABEL = { official: 'Officially confirmed', community: 'Community confirmed', single: 'Single-user report', conflict: 'Conflicting reports', expired: 'Expired', scheduled: 'Scheduled', queued: 'Queued, not yet sent', review: 'Under review' };
const ACTIVE = new Set(['official', 'community', 'single', 'conflict']);
const RULE = { incident: [2 * HR, 'Expires 2 h after the last confirmation, or when reported cleared'], flood: [90 * MIN, 'Must be reconfirmed every 90 min'], obstruction: [4 * HR, 'Expires 4 h after the last confirmation, or when cleared'], warning: [3 * DAY, 'Expires 3 days after the last confirmation'], closure: [6 * HR, 'Must be reconfirmed every 6 h until officially confirmed'], construction: [3 * DAY, 'Expires 3 days after the last confirmation unless verified'] };
const KIND = { closure: 'Road closure', construction: 'Construction', flood: 'Flooding', incident: 'Accident', obstruction: 'Obstruction', warning: 'Road warning', passable: 'Verified passable', correction: 'Data correction' };
const HEX = { red: '#d42020', orange: '#e0620b', blue: '#1d5ad1', purple: '#7537d6', yellow: '#e2b100', green: '#12843c' };

const T = now();
const SAMPLES = [
  { id: 's1', kind: 'construction', sub: 'Lane closure for road repair', road: 'EDSA near Cubao', ll: [121.0527, 14.6185], r: 90, src: 'Test data', official: true, start: T - 10 * DAY, end: T + 9 * DAY, created: T - 3 * DAY },
  { id: 's2', kind: 'flood', sub: 'Flooded road, impassable to light vehicles', road: 'España Blvd near UST', ll: [120.9893, 14.6098], r: 150, src: 'Test data', official: true, created: T - 50 * MIN, lastConf: T - 20 * MIN, reconfirm: 2 * HR, water: 45, measured: true },
  { id: 's3', kind: 'closure', sub: 'Closure for a public event', road: 'Aurora Blvd', ll: [121.0605, 14.6235], r: 100, src: 'Test data', official: true, created: T - 5 * DAY, start: T - 2 * HR, end: T + 5 * HR },
  { id: 's4', kind: 'incident', sub: 'Vehicle accident, right lane blocked', road: 'Shaw Blvd', ll: [121.0405, 14.5813], r: 60, src: 'community', created: T - 25 * MIN, lastConf: T - 25 * MIN, reporter: 'anon-4QZ8' },
  { id: 's5', kind: 'closure', sub: 'Emergency closure, fallen electrical wires', road: 'Gil Puyat Ave', ll: [121.0165, 14.5548], r: 80, src: 'Test data', official: true, created: T - 35 * MIN },
  { id: 's6', kind: 'warning', sub: 'Potholes, inner lane', road: 'C-5 Road', ll: [121.0753, 14.5875], r: 100, src: 'community', created: T - 6 * HR, lastConf: T - 50 * MIN, confirms: 5, reporter: 'anon-2LMW' },
  { id: 's7', kind: 'passable', sub: 'Verified passable, flood receded', road: 'Roxas Blvd', ll: [120.9888, 14.5620], r: 150, src: 'Test data', official: true, created: T - 40 * MIN, lastConf: T - 40 * MIN, reconfirm: 3 * HR },
  { id: 's8', kind: 'obstruction', sub: 'Fallen tree, one lane open', road: 'Marcos Hwy', ll: [121.1050, 14.6230], r: 80, src: 'community', created: T - 70 * MIN, lastConf: T - 15 * MIN, confirms: 4, reporter: 'anon-9K2D' },
  { id: 's9', kind: 'closure', sub: 'Bridge repair, closed to trucks and buses', road: 'Lambingan Bridge', ll: [121.0175, 14.5880], r: 80, src: 'Test data', official: true, veh: ['truck', 'bus'], created: T - 20 * DAY, start: T - 14 * DAY, end: T + 30 * DAY }
].map(h => Object.assign({ sample: true, confirms: 0, denies: 0 }, h));
let mine = load('rw2-reports', []).filter(h => h && h.id && Array.isArray(h.ll));
const saveMine = () => store('rw2-reports', mine);
// Shared reports from the community database, cached for offline use, plus reports waiting to be sent.
const cache = load('rw2-cache', { at: 0, items: [] });
const remote = new Map((cache.items || []).map(h => [h.id, h]));
let queue = load('rw2-queue', []).filter(q => q && q.cid);
const saveQueue = () => store('rw2-queue', queue);
const saveCache = () => store('rw2-cache', { at: cache.at, items: [...remote.values()] });
const allH = () => (S.samples ? SAMPLES : []).concat([...remote.values()], queue, mine);
if (!S.anonLabel) { S.anonLabel = 'anon-' + Math.random().toString(36).slice(2, 6).toUpperCase(); store('rw2-settings', S); }

function status(h) {
  if (h.kind === 'correction') return h.queued ? 'queued' : 'review';
  if (h.queued) return 'queued';
  const t = now(), last = h.lastConf ?? h.created;
  if (h.start && t < h.start) return 'scheduled';
  if (h.end && t > h.end) return 'expired';
  if (h.official) return h.reconfirm && t - last > h.reconfirm ? 'expired' : 'official';
  const v = RULE[h.kind] && RULE[h.kind][0]; if (v && t - last > v) return 'expired';
  if (h.denies >= 2 && h.denies > h.confirms) return 'expired';
  if (h.confirms > 0 && h.denies > 0) return 'conflict';
  return h.confirms >= 2 ? 'community' : 'single';
}
function expiryText(h) { if (h.lifted) return 'Lifted by the agency ' + dt(h.lifted); if (h.official) { if (h.end) return 'Follows the official schedule, until ' + dt(h.end); if (h.reconfirm) return 'Official reading must be renewed every ' + Math.round(h.reconfirm / MIN) + ' min'; return 'Stays until officially updated'; } return (RULE[h.kind] && RULE[h.kind][1]) || 'Reviewed by moderators'; }
function conf(h) { if (status(h) === 'expired') return 0; if (h.official) return 95; const age = (now() - (h.lastConf ?? h.created)) / HR; return Math.max(5, Math.min(90, Math.round(35 + 15 * h.confirms - 18 * h.denies - 10 * age))); }
const affects = (h, v) => !h.veh || h.veh.includes(v);
const col = h => h.kind === 'closure' ? (h.partial ? 'orange' : 'red') : ({ construction: 'orange', obstruction: 'orange', incident: 'blue', flood: 'purple', warning: 'yellow', passable: 'green', correction: 'yellow' }[h.kind]);
const isActive = h => ACTIVE.has(status(h));
/* tier 0 avoids everything doubtful, tier 1 allows unverified closures, tier 2 allows unmeasured floods (flagged) */
function blocks(h, veh, tier) {
  const st = status(h); if (!ACTIVE.has(st) || !affects(h, veh)) return false;
  if (h.kind === 'closure' && !h.partial) return st === 'official' || st === 'community' || tier === 0;
  if (h.kind === 'flood') return h.measured ? h.water >= CLEAR[veh] : tier <= 1;
  return false;
}

/* ---------- format and geometry ---------- */
const km = m => m < 1000 ? Math.round(m / 10) * 10 + ' m' : (m / 1000).toFixed(1) + ' km';
const spokenDist = m => m < 1000 ? Math.round(m / 50) * 50 + ' meters' : (m / 1000).toFixed(1) + ' kilometers';
const mins = s => { const m = s / 60; return m < 60 ? Math.max(1, Math.round(m)) + ' min' : Math.floor(m / 60) + ' h ' + Math.round(m % 60) + ' min'; };
const hm = t => new Date(t).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });
const dt = t => new Date(t).toLocaleString('en-PH', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
function ago(t) { const d = (now() - t) / MIN; if (d < 0) return 'in ' + mins(-d * 60); if (d < 1) return 'just now'; if (d < 60) return Math.round(d) + ' min ago'; if (d < 1440) return Math.round(d / 60) + ' h ago'; return Math.round(d / 1440) + ' days ago'; }
const fmtLL = ll => ll[1].toFixed(5) + '° N, ' + ll[0].toFixed(5) + '° E';
const R = 6371000, rad = Math.PI / 180;
function hav(a, b) { const dLa = (b[1] - a[1]) * rad, dLo = (b[0] - a[0]) * rad, x = Math.sin(dLa / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
const projXY = (p, lat0) => [p[0] * rad * R * Math.cos(lat0 * rad), p[1] * rad * R];
function nearest(coords, p, from = 0, to = coords.length - 1) {
  const P0 = projXY(p, p[1]); let best = { d: Infinity, i: 0, t: 0 };
  for (let i = Math.max(0, from); i < Math.min(to, coords.length - 1); i++) {
    const A = projXY(coords[i], p[1]), B = projXY(coords[i + 1], p[1]), dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy;
    let t = L ? ((P0[0] - A[0]) * dx + (P0[1] - A[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
    const d = Math.hypot(A[0] + dx * t - P0[0], A[1] + dy * t - P0[1]); if (d < best.d) best = { d, i, t };
  }
  return best;
}
// A spot report is one point; an official advisory covers a road segment, sampled at most its width apart.
const PTS = new WeakMap();
function hzPts(h) {
  if (!h.path || h.path.length < 2) return [h.ll];
  if (PTS.has(h)) return PTS.get(h);
  const out = [h.path[0]], step = Math.max(20, h.r || 60);
  for (let i = 1; i < h.path.length; i++) { const a = h.path[i - 1], b = h.path[i], n = Math.max(1, Math.ceil(hav(a, b) / step)); for (let k = 1; k <= n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]); }
  PTS.set(h, out); return out;
}
function hzNear(coords, h) { let best = null; for (const p of hzPts(h)) { const n = nearest(coords, p); if (!best || n.d < best.d) best = Object.assign(n, { p }); } return best; }
function circle(ll, r, n = 24) { const out = []; for (let k = 0; k <= n; k++) { const a = k / n * 2 * Math.PI; out.push([ll[0] + r * Math.cos(a) / (R * Math.cos(ll[1] * rad)) / rad, ll[1] + r * Math.sin(a) / R / rad]); } return out; }
function cumDist(c) { const out = [0]; for (let i = 1; i < c.length; i++) out.push(out[i - 1] + hav(c[i - 1], c[i])); return out; }
function alongOf(r, n) { return r.cum[n.i] + n.t * (r.cum[n.i + 1] - r.cum[n.i]); }
function pointAt(r, d) { let i = 0; while (i < r.cum.length - 2 && r.cum[i + 1] < d) i++; const seg = r.cum[i + 1] - r.cum[i] || 1, f = Math.max(0, Math.min(1, (d - r.cum[i]) / seg)), a = r.coords[i], b = r.coords[i + 1]; return { ll: [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f], bearing: Math.atan2((b[0] - a[0]) * Math.cos(a[1] * rad), b[1] - a[1]) / rad }; }
function alertDist(kmh, hwy) { const v = kmh / 3.6; return Math.max(S.minWarn, (v * S.react + v * v / (2 * S.decel)) * (hwy ? 1.5 : 1.25) + S.margin); }
const icon = (c, cls = 'ico') => {
  const shapes = {
    red: '<circle cx="12" cy="12" r="11" fill="#d42020" stroke="#fff" stroke-width="1.6"/><rect x="5" y="10" width="14" height="4" rx="1" fill="#fff"/>',
    orange: '<path d="M12 1 23 12 12 23 1 12Z" fill="#e0620b" stroke="#fff" stroke-width="1.4"/><path d="M7 14h10M8.5 14l1-5h5l1 5M9 11.5h6" stroke="#fff" stroke-width="1.6" fill="none"/>',
    blue: '<rect x="1" y="1" width="22" height="22" rx="5" fill="#1d5ad1" stroke="#fff" stroke-width="1.4"/><path d="M5 15.5l1.6-4.5h10.8l1.6 4.5v2.5H5z" fill="#fff"/><path d="M12 4v4M9 5.5l1.2 2M15 5.5l-1.2 2" stroke="#fff" stroke-width="1.5"/>',
    purple: '<path d="M12 1.5S4 10.5 4 15.2A8 8 0 0 0 20 15.2C20 10.5 12 1.5 12 1.5Z" fill="#7537d6" stroke="#fff" stroke-width="1.4"/><path d="M7 15.5q1.25-1.5 2.5 0t2.5 0 2.5 0 2.5 0" stroke="#fff" stroke-width="1.6" fill="none"/>',
    yellow: '<path d="M12 1.8 23 21.5H1Z" fill="#e2b100" stroke="#1a1a1a" stroke-width="1.3"/><path d="M12 8v6.5" stroke="#1a1a1a" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="18" r="1.4" fill="#1a1a1a"/>',
    green: '<circle cx="12" cy="12" r="11" fill="#12843c" stroke="#fff" stroke-width="1.6"/><path d="M6.5 12.5l3.5 3.5 7.5-8" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round"/>'
  };
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${shapes[col(c)] || shapes.yellow}</svg>`;
};

/* ---------- voice ---------- */
const TL = window.RW_VOICE;   // Tagalog wording, voice.js
let nativeTl = null;          // Android app: whether the phone has a Filipino voice
const webVoices = () => { try { return speechSynthesis.getVoices() || []; } catch (e) { return []; } };
// Tagalog needs a Filipino voice on the phone. Without one, English is clearer than an English voice reading Tagalog.
const tagalog = () => S.lang === 'tl' && (NATIVE ? nativeTl !== false : !webVoices().length || !!TL.pick(webVoices(), 'tl'));
function say(en, tl) {
  const fil = !!tl && tagalog(), t = fil ? tl : en;
  $('#live').lang = fil ? 'fil' : 'en'; $('#live').textContent = t; if (!S.voice) return;
  if (NATIVE && P.TextToSpeech) { P.TextToSpeech.stop().catch(() => {}).finally(() => P.TextToSpeech.speak({ text: t, lang: fil ? 'fil-PH' : 'en-US', rate: 1, volume: 1, category: 'playback' }).catch(() => {})); return; }
  try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); const v = TL.pick(webVoices(), fil ? 'tl' : 'en'); u.lang = fil ? 'fil-PH' : 'en-PH'; if (v) { u.voice = v; u.lang = v.lang.replace('_', '-'); } speechSynthesis.speak(u); } catch (e) {}
}
function phrase(h, mode) {
  if (h.kind === 'closure' && !h.partial) return 'Warning. Road closure ahead.' + (mode === 'alt' ? ' Alternative route available.' : mode === 'none' ? ' No alternative route found. Follow on-site directions.' : '');
  if (h.kind === 'closure') return 'Attention. Lane closure ahead. Expect possible delays.';
  if (h.kind === 'construction') return 'Attention. Road construction ahead. Expect possible delays.';
  if (h.kind === 'obstruction') return 'Caution. Road obstruction ahead. Expect possible delays.';
  if (h.kind === 'flood') return 'Warning. Flooded road reported ahead. Consider an alternative route.';
  if (h.kind === 'incident') return mode === 'reroute' ? 'Road accident reported ahead. Recalculating your route.' : 'Road accident reported ahead. Drive with caution.';
  return 'Caution. ' + h.sub.split(',')[0] + ' ahead.';
}
function showAlert(h, title, sub, actions = '') {
  const a = $('#alert'); a.hidden = false;
  a.innerHTML = `${icon(h)}<div><b>${esc(title)}</b><p>${esc(sub)}</p>${actions ? `<div class="btns">${actions}</div>` : ''}</div><button class="x" aria-label="Dismiss alert">×</button>`;
  clearTimeout(showAlert.t); if (!actions) showAlert.t = setTimeout(() => { a.hidden = true; }, 12000);
}

/* ---------- network ---------- */
let online = navigator.onLine !== false;
function setOnline(v) {
  const was = online; online = v; const n = $('#net');
  n.hidden = online;
  const last = cache.at || load('rw2-sync', 0), stale = last && now() - last > 30 * MIN;
  n.innerHTML = 'You are offline. Showing road conditions saved on this phone' + (last ? ' (last updated ' + hm(last) + ', ' + ago(last) + ')' : '') + '.' + (stale ? ' <b>This information may be out of date.</b>' : '') + ' Live closures, traffic, community updates, new routes and map tiles need an internet connection.' + (queue.length ? ` ${queue.length} report${queue.length > 1 ? 's' : ''} will be sent when you reconnect.` : '');
  if (online && !was) { store('rw2-sync', now()); flushQueue().then(pullNow); refresh(); }
  renderCloud();
}
if (P.Network) { P.Network.getStatus().then(s => setOnline(s.connected)).catch(() => {}); P.Network.addListener('networkStatusChange', s => setOnline(s.connected)); }
else { addEventListener('online', () => setOnline(true)); addEventListener('offline', () => setOnline(false)); }
if (online) store('rw2-sync', now());

/* ---------- map ---------- */
const CFG0 = window.RW_CONFIG || {};
const map = new maplibregl.Map({ container: 'map', style: 'https://tiles.openfreemap.org/styles/liberty', center: [121.03, 14.59], zoom: 11.6, attributionControl: { compact: true } });
let mapReady = false, markers = [], meMarker = null;
const EMPTY = { type: 'FeatureCollection', features: [] };
addEventListener('resize', () => setTimeout(() => map.resize(), 150));   // turning the phone
map.once('style.load', () => {   // not 'load': that waits for every tile, so on a slow signal the route would stay hidden
  initLook();
  map.addSource('hz', { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'hz-fill', type: 'fill', source: 'hz', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.22 } });
  map.addLayer({ id: 'hz-firm', type: 'line', source: 'hz', filter: ['==', ['get', 'firm'], true], paint: { 'line-color': ['get', 'color'], 'line-width': 3 } });
  map.addLayer({ id: 'hz-unv', type: 'line', source: 'hz', filter: ['==', ['get', 'firm'], false], paint: { 'line-color': ['get', 'color'], 'line-width': 3, 'line-dasharray': [2, 1.5] } });
  map.addSource('hzseg', { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'hz-seg-case', type: 'line', source: 'hzseg', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 12, 'line-opacity': .9 } });
  map.addLayer({ id: 'hz-seg', type: 'line', source: 'hzseg', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 8, 'line-opacity': ['case', ['get', 'firm'], 1, .55] } });
  const under = map.getLayer('building-3d') ? 'building-3d' : undefined;   // the route lies on the road, with the see-through buildings and road names over it
  map.addSource('alt', { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'alt', type: 'line', source: 'alt', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#555b66', 'line-width': 5, 'line-dasharray': [1.5, 1.5], 'line-opacity': .7 } }, under);
  map.addSource('route', { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'route-case', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#0b2a66', 'line-width': 11 } }, under);
  map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2f6fe4', 'line-width': 6 } }, under);
  mapReady = true; drawHazards(); drawRoute();
});

/* ---------- map look: real (3D, natural colours), simple, or satellite photo ---------- */
const SAT = !!CFG0.satelliteKey, base = new Map(); let satOff = false, satErr = 0;     // base: the style's own colours, to go back to "simple"
const REAL = [   // [layer id, paint property, value]: asphalt roads, trees and grass, concrete, water
  [/^background$/, 'background-color', '#d8d3c6'], [/^landuse_residential$/, 'fill-color', '#d3cdbf'], [/^(park|landcover_grass|landuse_cemetery)$/, 'fill-color', '#8fb56a'], [/^landcover_wood$/, 'fill-color', '#5f8f4a'],
  [/^landcover_wood$/, 'fill-opacity', .85], [/^(park|landcover_grass)$/, 'fill-opacity', .9], [/^landcover_wetland$/, 'fill-opacity', .5], [/^landuse_(pitch|track)$/, 'fill-color', '#79a85a'], [/^landcover_sand$/, 'fill-color', '#e3d3a4'],
  [/^water$/, 'fill-color', '#4f8fae'], [/^waterway_(river|other|tunnel)$/, 'line-color', '#4f8fae'], [/^aeroway_fill$/, 'fill-color', '#b9b9b4'],
  [/^(road|bridge|tunnel)_.*_casing$/, 'line-color', '#efece2'], [/^(road|bridge|tunnel)_motorway(_link)?$/, 'line-color', '#53575e'], [/^(road|bridge|tunnel)_(trunk_primary|link)$/, 'line-color', '#5f636a'],
  [/^(road|bridge|tunnel)_secondary_tertiary$/, 'line-color', '#6b6f76'], [/^(road|bridge|tunnel)_(minor|street|service_track)$/, 'line-color', '#82868c'],
  [/^building$/, 'fill-color', '#c9b9a3'], [/^building-3d$/, 'fill-extrusion-opacity', .9], [/^building-3d$/, 'fill-extrusion-vertical-gradient', true],
  // Walls and roofs vary from house to house, as they do on a real street; towers are glass and pale concrete.
  [/^building-3d$/, 'fill-extrusion-color', ['case', ['>', ['coalesce', ['get', 'render_height'], 0], 45], ['match', ['%', ['to-number', ['id'], 0], 3], 0, '#9db4c4', 1, '#c4ccd1', '#d9d6cd'],
    ['match', ['%', ['to-number', ['id'], 0], 7], 1, '#b4674a', 2, '#c9cdd0', 3, '#e4dccb', 4, '#9aa5ab', 5, '#c79a72', 6, '#d8c7a8', ['step', ['coalesce', ['get', 'render_height'], 0], '#d9cfbd', 7, '#cfc8ba', 12, '#c3c5c3']]]]
];
let drawn = [];   // the style's own drawn shapes (roads, houses, land), hidden under satellite photos; labels stay
const names = new Map(), ONPHOTO = { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,.85)', 'text-halo-width': 1.6, 'text-halo-blur': 0 };   // place and street names: white with a dark edge on photos
function initLook() {
  drawn = map.getStyle().layers.filter(l => l.type !== 'symbol' && l.id !== 'building-3d' && l.id !== 'background' && (l.layout || {}).visibility !== 'none').map(l => l.id);
  for (const l of map.getStyle().layers) if (l.type === 'symbol' && (l.layout || {})['text-field'] && !/shield/.test(l.id)) names.set(l.id, Object.keys(ONPHOTO).map(p => [p, map.getPaintProperty(l.id, p)]));
  for (const l of map.getStyle().layers) for (const [re, prop] of REAL) if (re.test(l.id)) { const v = map.getPaintProperty(l.id, prop); base.set(l.id + '|' + prop, v); }
  if (SAT) {
    map.addSource('sat', { type: 'raster', tileSize: 256, maxzoom: 19, tiles: ['https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=' + encodeURIComponent(CFG0.satelliteKey)], attribution: 'Powered by <a href="https://www.esri.com" target="_blank" rel="noopener">Esri</a> | Esri, Vantor, GeoEye, Earthstar Geographics, CNES/Airbus DS, USDA, USGS, AeroGRID, IGN, and the GIS User Community' });
    map.addLayer({ id: 'sat', type: 'raster', source: 'sat', layout: { visibility: 'none' } }, map.getLayer('road_one_way_arrow') ? 'road_one_way_arrow' : undefined);
  }
  applyLook();
}
const lookNow = () => S.look === 'sat' && (!SAT || satOff) ? 'real' : S.look;
function applyLook() {
  const k = lookNow(), real = k === 'real';
  for (const l of map.getStyle().layers) for (const [re, prop, val] of REAL) if (re.test(l.id)) { try { map.setPaintProperty(l.id, prop, real ? val : base.get(l.id + '|' + prop)); } catch (e) {} }
  if (map.getLayer('building-3d')) map.setLayoutProperty('building-3d', 'visibility', real ? 'visible' : 'none');
  if (map.getLayer('building')) map.setLayerZoomRange('building', 13, real ? 14 : 24);
  for (const [id, was] of names) for (const [p, v] of was) map.setPaintProperty(id, p, k === 'sat' ? ONPHOTO[p] : v);
  for (const id of drawn) map.setLayoutProperty(id, 'visibility', k === 'sat' ? 'none' : 'visible');
  if (map.getLayer('sat')) map.setLayoutProperty('sat', 'visibility', k === 'sat' ? 'visible' : 'none');
  map.setLight(real ? { anchor: 'map', position: [1.3, 215, 35], color: '#fff4dc', intensity: .45 } : { anchor: 'viewport', position: [1.15, 210, 30], color: '#ffffff', intensity: .5 });
  map.setSky(k === 'flat' ? undefined : { 'sky-color': '#79b4e6', 'horizon-color': '#e3eef5', 'fog-color': '#dfe6e4', 'sky-horizon-blend': .7, 'horizon-fog-blend': .6, 'fog-ground-blend': .75 });
}
map.on('error', e => {
  if (e && e.sourceId === 'sat') {   // free limit reached or key expired: the 3D map takes over until the app is opened again
    if (online && ++satErr >= 6 && !satOff) { satOff = true; applyLook(); lookBtn(); const n = $('#net'); n.hidden = false; n.textContent = 'Satellite photos are not available right now. Showing the 3D map.'; setTimeout(() => { if (online) n.hidden = true; }, 8000); }
    return;
  }
  if (!online || (e && e.error && /fetch|network|load/i.test(String(e.error.message)))) { const n = $('#net'); n.hidden = false; if (online) n.textContent = 'Map tiles could not load. Check your connection.'; } });
map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

function drawHazards() {
  markers.forEach(m => m.remove()); markers = [];
  const feats = [], segs = [];
  for (const h of allH()) {
    const st = status(h); if (!(ACTIVE.has(st) || st === 'scheduled' || st === 'queued') || h.kind === 'correction') continue;
    const props = { color: HEX[col(h)], firm: st === 'official' || st === 'community' };
    if (h.path && h.path.length > 1) segs.push({ type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: h.path } });
    else feats.push({ type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [circle(h.ll, h.r || 60)] } });
    const el = document.createElement('button'); el.className = 'hzm' + (st === 'single' || st === 'conflict' ? ' unver' : '') + (st === 'scheduled' ? ' sched' : '');
    el.style.cssText = 'border:0;background:none;padding:0'; el.innerHTML = icon(h, 'hzm');
    el.setAttribute('aria-label', `${KIND[h.kind]}: ${h.sub}${h.road ? ', ' + h.road : ''}. ${LABEL[st]}${h.sample ? '. Test data' : ''}`);
    el.addEventListener('click', ev => { ev.stopPropagation(); openHazard(h.id); });
    markers.push(new maplibregl.Marker({ element: el }).setLngLat(h.ll).addTo(map));
  }
  if (mapReady) { map.getSource('hz').setData({ type: 'FeatureCollection', features: feats }); map.getSource('hzseg').setData({ type: 'FeatureCollection', features: segs }); }
}
function drawRoute() {
  if (!mapReady) return;
  map.getSource('route').setData(nav.r ? { type: 'Feature', geometry: { type: 'LineString', coordinates: nav.r.coords } } : EMPTY);
  map.getSource('alt').setData(nav.pending ? { type: 'Feature', geometry: { type: 'LineString', coordinates: nav.pending.coords } } : EMPTY);
}
function setMe(ll) {
  if (!meMarker) { const el = document.createElement('div'); el.className = 'mewrap'; el.setAttribute('role', 'img'); el.innerHTML = '<i class="me"></i><span class="veh"></span>'; meMarker = new maplibregl.Marker({ element: el }).setLngLat(ll).addTo(map); meLL = ll; drawMe(); return; }
  glide(ll);
}
// While navigating, the dot becomes the chosen vehicle seen from behind; the map turns so that "up" is always ahead.
let meLL = null, gl = 0, lastB = null;
function drawMe() {
  if (!meMarker) return;
  const el = meMarker.getElement(), on = nav.active, key = on ? S.veh : '';
  el.setAttribute('aria-label', on ? 'You, driving: ' + VEH[S.veh] : 'Your position'); el.classList.toggle('driving', on);
  if (el.dataset.v !== key) { el.dataset.v = key; el.lastChild.innerHTML = on ? window.RW_VEHICLE[S.veh] : ''; el.lastChild.className = 'veh v-' + S.veh; lastB = null; }
}
function leanMe(b) {   // a motorcycle leans into a turn
  if (!meMarker || b == null || isNaN(b)) return;
  const d = lastB == null ? 0 : ((b - lastB + 540) % 360) - 180; lastB = b;
  if (S.veh === 'moto') meMarker.getElement().lastChild.style.setProperty('--lean', Math.max(-16, Math.min(16, d * (nav.sim ? 1.2 : .5))).toFixed(1) + 'deg');
}
// GPS arrives about once a second: slide between fixes instead of jumping.
function glide(to) {
  cancelAnimationFrame(gl); const a = meLL || to, ms = nav.active && !nav.sim && hav(a, to) < 200 ? 900 : 0, t0 = performance.now();
  if (!ms) { meLL = to; meMarker.setLngLat(to); return; }
  const f = t => { const k = Math.min(1, Math.max(0, (t - t0) / ms)); meLL = [a[0] + (to[0] - a[0]) * k, a[1] + (to[1] - a[1]) * k]; meMarker.setLngLat(meLL); if (k < 1) gl = requestAnimationFrame(f); };
  gl = requestAnimationFrame(f);
}

/* ---------- location ---------- */
let watchId = null, lastFix = null;
async function ensureWatch() {
  if (watchId !== null) return;
  try {
    if (P.Geolocation) {
      const perm = await P.Geolocation.requestPermissions().catch(() => null);
      if (perm && perm.location === 'denied') throw new Error('Location permission is off. Turn it on in your phone settings.');
      watchId = await P.Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 3000 }, (pos, err) => { if (pos) onFix(pos); });
    } else if (navigator.geolocation) watchId = navigator.geolocation.watchPosition(onFix, () => {}, { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 });
    else throw new Error('Location is not available on this device.');
  } catch (e) { watchId = null; throw e; }
}
function currentLL(timeout = 15000) {
  if (lastFix && now() - lastFix.t < 30000) return Promise.resolve(lastFix.ll);
  return new Promise((ok, no) => {
    ensureWatch().catch(no);
    const t0 = now(), iv = setInterval(() => { if (lastFix && lastFix.t >= t0 - 30000) { clearInterval(iv); ok(lastFix.ll); } else if (now() - t0 > timeout) { clearInterval(iv); no(new Error('Could not get your location.')); } }, 300);
  });
}
function onFix(pos) {
  const ll = [pos.coords.longitude, pos.coords.latitude];
  let sp = pos.coords.speed;
  if ((sp == null || isNaN(sp)) && lastFix) { const dts = (now() - lastFix.t) / 1000; if (dts > 0.5) sp = hav(lastFix.ll, ll) / dts; }
  lastFix = { ll, t: now(), acc: pos.coords.accuracy, speed: sp, heading: pos.coords.heading };
  if (nav.sim) return;
  setMe(ll);
  if (nav.active) progress(ll, sp || 0, pos.coords.heading);
}

/* ---------- routing ---------- */
const nav = { from: null, fromName: 'My location', to: null, toName: '', r: null, active: false, sim: false, prog: 0, idx: 0, off: 0, said: new Set(), speed: 0, log: null, pending: null, busy: false, simT: null };
// The shared OpenRouteService key lives on the server ("route" Edge Function), never in the app.
// It is used when the database is connected and config.js sets routeServer: true; a key typed in Settings takes priority.
let serverRoute = true;
const useOrs = () => !!S.orsKey || (serverRoute && !!CFG.routeServer && !!sb && !!uid && online);
async function viaServer(payload) {
  const { data: { session } } = await sb.auth.getSession();
  return fetch(`${CFG.supabaseUrl}/functions/v1/route`, { method: 'POST', headers: { Authorization: 'Bearer ' + (session ? session.access_token : CFG.supabaseAnonKey), apikey: CFG.supabaseAnonKey, 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
}
// Motorcycles below 400cc are banned from expressways. Both features are needed: "highways" alone still let routes onto the Skyway and SLEX.
const noXway = () => S.veh === 'moto' && !S.bigBike;
async function orsRoute(from, to, avoid) {
  const hgv = S.veh === 'truck' || S.veh === 'bus', profile = hgv ? 'driving-hgv' : 'driving-car';
  const body = { coordinates: [from, to], instructions: true, language: 'en', units: 'm', options: {} };
  if (avoid.length) body.options.avoid_polygons = { type: 'MultiPolygon', coordinates: avoid.flatMap(h => hzPts(h).map(p => [circle(p, (h.r || 60) + 20, 12)])) };
  if (hgv) body.options.vehicle_type = S.veh === 'bus' ? 'bus' : 'hgv';
  if (noXway()) { body.options.avoid_features = ['highways', 'tollways']; body.extra_info = ['waycategory']; }
  if (!Object.keys(body.options).length) delete body.options;
  const res = S.orsKey
    ? await fetch(`https://api.heigit.org/openrouteservice/v2/directions/${profile}/geojson`, { method: 'POST', headers: { Authorization: S.orsKey, 'Content-Type': 'application/json', Accept: 'application/json, application/geo+json' }, body: JSON.stringify(body) })
    : await viaServer({ op: 'directions', profile, body });
  if (res.status === 401 || res.status === 403) throw new Error('The OpenRouteService key was refused. Check it in Settings.');
  if (res.status === 503) { serverRoute = false; keyNote(); throw new Error('The routing server is not set up yet. Using the test router.'); }
  if (res.status === 429) throw new Error('The routing service daily limit was reached. Try again later.');
  if (!res.ok) { if (res.status >= 500) throw new Error('The routing service is not responding.'); return null; }
  const j = await res.json(), f = j.features && j.features[0]; if (!f) return null;
  if (body.extra_info) {   // check the answer too: bit 1 is expressway, bit 2 is toll road
    const wc = f.properties.extras && f.properties.extras.waycategory;
    if (!wc) throw new Error('This route could not be checked for expressways. Try again.');
    if (wc.values.some(v => v[2] & 3)) return null;
  }
  const coords = f.geometry.coordinates, seg = (f.properties.segments || [])[0] || { steps: [] };
  const steps = seg.steps.map(s => ({ text: s.instruction, tl: TL.ors(s), wp: s.way_points[0], type: s.type }));
  return finish({ coords, dist: f.properties.summary.distance, dur: f.properties.summary.duration, steps, src: 'ors' }, avoid);
}
function osrmText(s) {
  const m = s.maneuver, mod = m.modifier || '', name = s.name || 'the road';
  if (mod === 'uturn') return 'Make a U-turn' + (s.name ? ' onto ' + s.name : '');
  switch (m.type) {
    case 'depart': return 'Head out on ' + name;
    case 'arrive': return 'Arrive at your destination';
    case 'roundabout': case 'rotary': return `At the roundabout, take exit ${m.exit || 1} onto ${name}`;
    case 'merge': return 'Merge onto ' + name;
    case 'on ramp': return 'Take the ramp onto ' + name;
    case 'off ramp': return 'Take the exit toward ' + name;
    case 'fork': return `Keep ${mod} onto ${name}`;
    case 'continue': case 'new name': return !mod || mod === 'straight' ? 'Continue on ' + name : `Keep ${mod} on ${name}`;
    default: return mod === 'straight' ? 'Continue on ' + name : `Turn ${mod} onto ${name}`;
  }
}
async function osrmFetch(pts, alts) {
  const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${pts.map(p => p[0].toFixed(6) + ',' + p[1].toFixed(6)).join(';')}?overview=full&geometries=geojson&steps=true${alts ? '&alternatives=3' : ''}`);
  if (!res.ok) throw new Error('The test routing service is not responding.');
  const j = await res.json(); return j.routes || [];
}
function osrmNorm(rt) {
  const coords = rt.geometry.coordinates, steps = [];
  let i0 = 0; rt.legs.forEach((leg, li) => leg.steps.forEach(s => {
    if (li < rt.legs.length - 1 && s.maneuver.type === 'arrive') return;          // via points are not announced
    if (li > 0 && s.maneuver.type === 'depart') return;
    const n = nearest(coords, s.maneuver.location, i0, Math.min(coords.length - 1, i0 + 3000)); steps.push({ text: osrmText(s), tl: TL.osrm(s), wp: n.i, type: s.maneuver.type }); i0 = n.i;
  }));
  return { coords, dist: rt.distance, dur: rt.duration, steps, src: 'osrm' };
}
async function osrmRoute(from, to, avoid) {
  const routes = await osrmFetch([from, to], true); if (!routes.length) return null;
  for (const rt of routes) { const r = finish(osrmNorm(rt), avoid); if (r) return r; }
  // No alternative clears the hazards: try detours through points beside the first blocking hazard.
  const base = osrmNorm(routes[0]); base.cum = cumDist(base.coords);
  const hit = avoid.map(h => ({ h, n: hzNear(base.coords, h) })).filter(x => x.n.d <= (x.h.r || 60) + 10).sort((a, b) => a.n.i - b.n.i)[0];
  if (!hit) return null;
  // Direction of the blocked road: along an official segment, or along the route at a spot hazard.
  const seg = hit.h.path && hit.h.path.length > 1, a = seg ? hit.h.path[0] : base.coords[hit.n.i], b = seg ? hit.h.path[hit.h.path.length - 1] : base.coords[Math.min(hit.n.i + 1, base.coords.length - 1)];
  const dx = (b[0] - a[0]) * Math.cos(a[1] * rad), dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;   // along and across the road
  const move = (c, along, across) => [c[0] + (ux * along + nx * across) / (R * Math.cos(c[1] * rad)) / rad, c[1] + (uy * along + ny * across) / R / rad];
  const tries = [];
  for (const off of seg ? [400, 900, 1600, 2500] : [700, 1500, 2500]) for (const side of [1, -1]) {
    // A segment is passed on a parallel road: one detour point beside each end. A spot hazard needs one point beside it.
    tries.push({ off, vias: seg ? [move(a, -150, off * side), move(b, 150, off * side)] : [move(hit.n.p, 0, off * side)] });
  }
  let best = null, bestOff = 0;
  for (const t of tries) {
    if (best && t.off > bestOff) break;   // stop after the nearest pair of detours that works
    const vias = t.vias.length > 1 && hav(from, t.vias[1]) < hav(from, t.vias[0]) ? t.vias.slice().reverse() : t.vias;   // pass the nearer end first
    const rs = await osrmFetch([from, ...vias, to], false).catch(() => []);
    if (!rs.length) continue; const r = finish(osrmNorm(rs[0]), avoid);
    if (r && (!best || r.dur < best.dur)) { best = r; bestOff = t.off; }
  }
  return best;
}
function finish(r, avoid) {
  r.cum = cumDist(r.coords);
  for (const h of avoid) { const n = hzNear(r.coords, h); if (n.d <= (h.r || 60) + 10) return null; }   // never accept a route through an avoided area
  r.steps.forEach(s => { s.at = r.cum[Math.min(s.wp, r.cum.length - 1)]; });
  return r;
}
const NO_BIKE = 'The motorcycle route service is not responding, so a route without expressways cannot be made right now. Try again in a moment.';
async function getRoute(from, to, extra = []) {
  if (!online) throw new Error('New routes need an internet connection.');
  const bike = noXway();
  if (bike) {   // the test router cannot avoid expressways, so it is never used for these motorcycles
    serverRoute = true;
    for (let i = 0; i < 32 && !useOrs() && CFG.routeServer; i++) await new Promise(r => setTimeout(r, 250));   // still signing in
    if (!useOrs()) throw new Error(NO_BIKE);
  }
  for (const tier of [0, 1, 2]) {
    const avoid = allH().filter(h => blocks(h, S.veh, tier) || extra.includes(h.id));
    let r;
    if (S.orsKey) r = await orsRoute(from, to, avoid);
    else if (bike) { try { r = await orsRoute(from, to, avoid); } catch (e) { throw new Error(/limit|checked/.test(e.message) ? e.message : NO_BIKE); } }
    else if (useOrs()) { try { r = await orsRoute(from, to, avoid); } catch (e) { r = await osrmRoute(from, to, avoid); } }   // server down or not set up: fall back to the test router
    else r = await osrmRoute(from, to, avoid);
    if (r) { r.tier = tier; r.avoided = avoid; r.uncFlood = tier === 2 ? hazardsOn(r).filter(x => x.h.kind === 'flood' && !x.h.measured).map(x => x.h) : []; r.unvClosure = tier >= 1 ? hazardsOn(r).filter(x => x.h.kind === 'closure' && !x.h.partial).map(x => x.h) : []; return r; }
  }
  return null;
}
function hazardsOn(r, prog = 0) {
  const out = [];
  for (const h of allH()) {
    if (['passable', 'correction'].includes(h.kind) || !isActive(h) || !affects(h, S.veh)) continue;
    // The first point of the hazard the route reaches; a segment along the route counts from where it begins.
    let first = Infinity; for (const p of hzPts(h)) { const n = nearest(r.coords, p); if (n.d <= (h.r || 60) + 25) first = Math.min(first, alongOf(r, n)); }
    if (first === Infinity) continue;
    const d = first - prog; if (d > -30) out.push({ h, d });
  }
  return out.sort((a, b) => a.d - b.d);
}
function setRoute(r) { nav.r = r; nav.prog = 0; nav.idx = 0; nav.off = 0; nav.said.clear(); drawRoute(); renderRoute(); }

let planNo = 0;   // only the newest request may change the route; a slow older answer is ignored
async function planRoute() {
  const no = ++planNo, driving = nav.active;
  $('#goBtn').disabled = true;
  if (!nav.to) return renderRoute();
  $('#rsum').innerHTML = '<p class="muted">Finding a route that avoids closures…</p>';
  try {
    const from = driving && nav.r ? (nav.sim ? pointAt(nav.r, nav.prog).ll : lastFix ? lastFix.ll : nav.start) : nav.from || await currentLL();
    if (no !== planNo) return;
    nav.start = from;
    const r = await getRoute(from, nav.to);
    if (no !== planNo) return;
    if (!r && nav.active) stopNav();
    nav.err = r ? null : 'none';
    setRoute(r);
    if (r && !nav.active) { const b = r.coords.reduce((bb, c) => bb.extend(c), new maplibregl.LngLatBounds(r.coords[0], r.coords[0])); map.fitBounds(b, { padding: fitPad() }); }
  } catch (e) { if (no !== planNo) return; if (nav.active) stopNav(); nav.err = e.message; setRoute(null); }
}
const fitPad = () => innerWidth >= 900 ? { top: 90, bottom: 40, left: 440, right: 80 } : { top: 90, bottom: innerHeight * 0.48, left: 40, right: 70 };

/* ---------- navigation loop ---------- */
async function startNav() {
  if (!nav.r) return;
  planNo++;
  nav.sim = $('#simChk').checked; nav.active = true; nav.said.clear();
  if (!nav.sim) { try { await ensureWatch(); } catch (e) { showAlert({ kind: 'warning' }, 'Location unavailable', e.message + ' You can tick "Simulate drive" to test.'); nav.active = false; return; } }
  const hz = hazardsOn(nav.r);
  say(hz.length ? `Route started. ${hz.length} road condition${hz.length > 1 ? 's' : ''} reported on your route. You will be warned before each one.` : 'Route started. No road problems reported on your route.',
    hz.length ? `Simula na ng biyahe. May ${hz.length} naiulat na kondisyon ng kalsada sa ruta mo. Babalaan ka bago ang bawat isa.` : 'Simula na ng biyahe. Walang naiulat na problema sa ruta mo. Ingat sa pagmamaneho.');
  $('#goBtn').hidden = true; $('#stopBtn').hidden = false; $('#sheet').classList.add('min'); $('#grab').setAttribute('aria-expanded', 'false');
  keepAwake(true); drawMe();
  if (nav.sim) { let t = performance.now(); nav.simT = setInterval(() => { const n2 = performance.now(), dts = (n2 - t) / 1000; t = n2; const sp = 50 / 3.6, d = Math.min(nav.r.dist, nav.prog + sp * dts * 6); const p = pointAt(nav.r, d); setMe(p.ll); progress(p.ll, sp, p.bearing); }, 100); }
}
// Keep the screen on while navigating: the phone stops sending GPS to a locked screen.
let wake = null;
async function keepAwake(on) {
  if (NATIVE && P.KeepAwake) { P.KeepAwake.set({ on }).catch(() => {}); return; }   // Android app: MainActivity/KeepAwakePlugin
  try {
    if (!on) { if (wake) await wake.release(); wake = null; return; }
    if (navigator.wakeLock && !wake && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); }
  } catch (e) { wake = null; }
}
document.addEventListener('visibilitychange', () => { if (nav.active && document.visibilityState === 'visible') keepAwake(true); });
function stopNav(msg, tl) {
  nav.active = false; clearInterval(nav.simT); nav.simT = null; keepAwake(false); drawMe(); map.easeTo({ pitch: 0, bearing: 0, duration: 800 });
  $('#goBtn').hidden = false; $('#stopBtn').hidden = true; $('#turn').hidden = true; $('#sheet').classList.remove('min'); $('#grab').setAttribute('aria-expanded', 'true');
  if (msg) say(msg, tl); renderRoute();
}
function progress(ll, speedMs, heading) {
  const r = nav.r; if (!r || nav.busy) return;
  const n = nearest(r.coords, ll, Math.max(0, nav.idx - 5), nav.idx + 600);
  if (n.d > 50) { if (++nav.off >= 3) { nav.off = 0; offRoute(ll); } return; }
  nav.off = 0; nav.idx = n.i; nav.prog = Math.max(nav.prog - 20, alongOf(r, n)); nav.speed = speedMs * 3.6;
  if (r.dist - nav.prog < 30) { stopNav('You have arrived.', 'Nakarating ka na sa destinasyon mo.'); showAlert({ kind: 'passable' }, 'You have arrived', nav.toName); return; }
  // turn instructions
  const step = r.steps.find(s => s.at > nav.prog + 8);
  if (step) {
    const d = step.at - nav.prog;
    if (d <= 70 && !nav.said.has(step.at + 'n')) { nav.said.add(step.at + 'n'); nav.said.add(step.at + 'f'); say(step.text, step.tl); }
    else if (d <= 450 && d > 150 && !nav.said.has(step.at + 'f')) { nav.said.add(step.at + 'f'); say('In ' + spokenDist(d) + ', ' + step.text.charAt(0).toLowerCase() + step.text.slice(1), `Pagkalipas ng ${TL.dist(d)}, ${step.tl.charAt(0).toLowerCase() + step.tl.slice(1)}`); }
    $('#turn').hidden = false;
    $('#turn').innerHTML = `<b>${km(d)}</b><span>${esc(step.text)}</span><small>${Math.round(nav.speed)} km/h · ${km(r.dist - nav.prog)} left · arrive ${hm(now() + r.dur * (1 - nav.prog / r.dist) * 1000)}</small>`;
  }
  // hazard warnings
  const kmh = Math.max(nav.speed, 20);
  for (const x of hazardsOn(r, nav.prog)) {
    if (x.d < 0) continue;
    const fin = alertDist(kmh, kmh > 60), adv = Math.max(S.adv, fin * 2), st = status(x.h);
    if (x.d <= fin && !nav.said.has(x.h.id + 'F')) { nav.said.add(x.h.id + 'F'); nav.said.add(x.h.id + 'A'); const m = phrase(x.h); say(m, TL.phrase(x.h)); showAlert(x.h, m, `${x.h.road || x.h.sub}, ${km(x.d)} ahead. ${LABEL[st]}.`); break; }
    if (x.d <= adv && !nav.said.has(x.h.id + 'A')) { nav.said.add(x.h.id + 'A'); say('Advance notice. ' + phrase(x.h) + ' In about ' + spokenDist(x.d) + '.', `${TL.phrase(x.h)} Mga ${TL.dist(x.d)} pa mula rito.`); showAlert(x.h, 'Ahead in ' + km(x.d) + ': ' + KIND[x.h.kind], `${x.h.sub}${x.h.road ? ', ' + x.h.road : ''}. ${LABEL[st]}.`); break; }
  }
  const b = heading != null && !isNaN(heading) ? heading : null, flat = lookNow() === 'flat'; leanMe(b);
  // Look ahead from behind the vehicle: it sits low on the screen, with the road in front of it.
  const off = [innerWidth >= 900 ? 200 : 0, innerHeight * (flat ? .1 : .16)], z = Math.max(map.getZoom(), flat ? 15.5 : 17), pitch = flat ? 45 : 60;
  if (nav.sim) {   // ten small steps a second: an animation restarted that often would never finish on a slow phone
    const k = .25, b0 = map.getBearing(), turn = b == null ? 0 : ((b - b0 + 540) % 360) - 180;
    map.easeTo({ center: ll, offset: off, bearing: b0 + turn * k, zoom: map.getZoom() + (z - map.getZoom()) * k, pitch: map.getPitch() + (pitch - map.getPitch()) * k, duration: 0 });
  } else map.easeTo({ center: ll, offset: off, bearing: b ?? map.getBearing(), zoom: z, pitch, duration: 900, easing: t => t });
}
async function offRoute(ll) {
  if (!online) return;
  nav.busy = true; say('Recalculating route.', 'Naghahanap ng bagong ruta.');
  try { const r = await getRoute(ll, nav.to); if (r) { setRoute(r); nav.active = true; } } catch (e) { showAlert({ kind: 'warning' }, 'Could not recalculate', e.message); }
  nav.busy = false;
}

/* ---------- automatic recalculation when conditions change ---------- */
async function checkRoute(trigger) {
  if (!nav.r || !nav.active || nav.busy) return;
  const ahead = hazardsOn(nav.r, nav.prog).filter(x => x.d > 0);
  const block = ahead.find(x => blocks(x.h, S.veh, 1));
  if (block) return recalc('block', block);
  if (trigger && trigger.kind === 'incident') { const x = ahead.find(a => a.h.id === trigger.id); if (x) return recalc('faster', x); }
}
async function recalc(reason, x) {
  const h = x.h, steps = []; nav.busy = true;
  steps.push(['Identify affected segment', `${h.sub}${h.road ? ', ' + h.road : ''}, ${km(x.d)} ahead`]);
  steps.push(['Check vehicle', h.veh ? `Restriction covers ${h.veh.map(v => VEH[v]).join(' and ')}; your ${VEH[S.veh]} is affected.` : `Applies to all vehicles, including your ${VEH[S.veh]}.`]);
  const from = nav.sim ? pointAt(nav.r, nav.prog).ll : (lastFix ? lastFix.ll : pointAt(nav.r, nav.prog).ll);
  const nAvoid = allH().filter(a => blocks(a, S.veh, 1)).length + (reason === 'faster' ? 1 : 0);
  steps.push(['Find accessible roads', `Asking the routing service for roads that avoid ${nAvoid} hazard area${nAvoid === 1 ? '' : 's'}.`]);
  let alt = null, err = null; try { alt = await getRoute(from, nav.to, reason === 'faster' ? [h.id] : []); } catch (e) { err = e.message; }
  const curD = nav.r.dist - nav.prog, curT = nav.r.dur * (1 - nav.prog / nav.r.dist);
  if (!alt) {
    steps.push(['Calculate alternative', err || 'No accessible route found.']);
    if (reason === 'block') { steps.push(['Notify driver', '“' + phrase(h, 'none') + '”']); say(phrase(h, 'none'), TL.phrase(h, 'none')); showAlert(h, 'Road closure ahead. No alternative route.', 'Stop safely and follow on-site directions or traffic enforcers.'); if (nav.sim) stopNav(); }
    else steps.push(['Recalculate', 'Keeping the current route.']);
    nav.log = { steps, at: now() }; nav.busy = false; renderRoute(); return;
  }
  steps.push(['Calculate alternative', `${km(alt.dist)}, ${mins(alt.dur)}`]);
  steps.push(['Compare', `Current: ${km(curD)}, ${mins(curT)}${reason === 'block' ? ' (blocked, not allowed)' : ''}. Alternative: ${km(alt.dist)}, ${mins(alt.dur)}.`]);
  if (reason === 'faster' && alt.dur > curT - 120) { steps.push(['Recalculate', 'The alternative is not faster, so the current route is kept.']); say(phrase(h), TL.phrase(h)); nav.log = { steps, at: now() }; nav.busy = false; renderRoute(); return; }
  const msg = reason === 'block' ? phrase(h, 'alt') : phrase(h, 'reroute');
  steps.push(['Notify driver', '“' + msg + '”']); say(msg, TL.phrase(h, reason === 'block' ? 'alt' : 'reroute'));
  if (S.auto) { steps.push(['Recalculate', 'Applied automatically.']); setRoute(alt); nav.active = true; showAlert(h, msg.replace(/^(Warning|Attention)\. /, ''), `New route: ${km(alt.dist)}, ${mins(alt.dur)}.`); }
  else { steps.push(['Recalculate', 'Waiting for your choice.']); nav.pending = alt; drawRoute(); showAlert(h, msg, `Alternative: ${km(alt.dist)}, ${mins(alt.dur)}.`, `<button class="btn pri" data-a="use">Use alternative</button>${reason === 'block' ? '' : '<button class="btn" data-a="keep">Keep route</button>'}`); }
  nav.log = { steps, at: now() }; nav.busy = false; renderRoute();
}

/* ---------- panels ---------- */
function renderRoute() {
  $('#fromTxt').textContent = 'Start: ' + nav.fromName;
  $('#toTxt').textContent = nav.to ? 'Destination: ' + nav.toName : 'Destination: search or tap the map';
  const el = $('#rsum'), r = nav.r;
  $('#goBtn').disabled = !r || nav.active;
  if (!r) {
    el.innerHTML = !nav.to ? '' : nav.err === 'none' ? `<div class="box bad"><b>No accessible route for a ${esc(VEH[S.veh])}.</b> ${noXway() ? 'Every way there uses an expressway or toll road, or crosses a confirmed closure or an impassable flood. If you are on an expressway now, leave at the next exit and try again.' : 'Every way there crosses a confirmed closure or an impassable flood. Try again later or another vehicle type.'}</div>` : nav.err ? `<div class="box bad">${esc(nav.err)}</div>` : '';
    $('#rlog').innerHTML = ''; return;
  }
  const remD = r.dist - nav.prog, remT = r.dur * (1 - nav.prog / r.dist);
  let h = `<div class="kpi"><div><b>${mins(remT)}</b><small>travel time</small></div><div><b>${km(remD)}</b><small>distance</small></div><div><b>${hm(now() + remT * 1000)}</b><small>arrival</small></div></div>`;
  if (r.uncFlood.length) h += `<div class="box warn"><b>Flood not verified on this route.</b> No route avoids ${esc(r.uncFlood.map(x => x.road || x.sub).join(', '))}. Its depth is unknown, so it is not confirmed passable. Do not enter flood water you cannot see the bottom of.</div>`;
  if (r.unvClosure.length) h += `<div class="box info">This route passes an unverified closure report (${esc(r.unvClosure.map(x => x.road || x.sub).join(', '))}). Be ready for a detour.</div>`;
  if (noXway()) h += '<p class="sm muted">Expressways and toll roads are avoided for motorcycles below 400cc. Follow road signs: some other roads also ban motorcycles.</p>';
  if (r.src === 'osrm') h += `<p class="sm muted">Test router in use. It cannot apply truck or bus rules. Add an OpenRouteService key in Settings for full avoidance.</p>`;
  const avoided = r.avoided.filter(a => blocks(a, S.veh, 1));
  if (avoided.length) h += `<h3>Never routed through (closed or impassable for your ${esc(VEH[S.veh])})</h3><ul class="hz">${avoided.map(a => `<li>${icon(a)}<span><b>${esc(a.road || KIND[a.kind])}</b><br><span class="sm muted">${esc(a.sub)}</span></span><span class="bd st-${status(a)}">${LABEL[status(a)]}</span></li>`).join('')}</ul>`;
  const hz = hazardsOn(r, nav.prog);
  h += `<h3>On your route (${hz.length})</h3>` + (hz.length ? `<ul class="hz">${hz.map(x => `<li>${icon(x.h)}<span><b>${esc(KIND[x.h.kind])}</b>${x.h.road ? ', ' + esc(x.h.road) : ''}<br><span class="sm muted">${esc(x.h.sub)} · ${LABEL[status(x.h)]}${x.h.sample ? ' · test data' : ''}</span></span><span class="d">${km(Math.max(0, x.d))}</span></li>`).join('')}</ul>` : '<p class="muted">No active road problems reported on this route.</p>');
  el.innerHTML = h;
  $('#rlog').innerHTML = nav.log ? `<h3>Last recalculation · ${hm(nav.log.at)}</h3><ol class="steps">${nav.log.steps.map(([a, b]) => `<li><b>${esc(a)}</b>${esc(b)}</li>`).join('')}</ol>` : '';
}
const FILTERS = [['active', 'Active'], ['red', 'Closures'], ['orange', 'Construction'], ['purple', 'Flooding'], ['blue', 'Incidents'], ['yellow', 'Warnings'], ['green', 'Verified'], ['scheduled', 'Scheduled'], ['expired', 'Expired'], ['mine', 'My reports']];
let filter = 'active', selId = null;
function renderList() {
  const list = allH();
  $('#cnt').textContent = list.filter(h => isActive(h) && h.kind !== 'passable').length;
  $('#chips').innerHTML = FILTERS.map(([k, l]) => `<button data-f="${k}" aria-pressed="${filter === k}">${l}</button>`).join('');
  const rank = { official: 0, community: 1, conflict: 2, single: 3, queued: 4, review: 5, scheduled: 6, expired: 7 };
  const f = list.filter(h => { const st = status(h); if (filter === 'active') return ACTIVE.has(st) || st === 'queued' || st === 'review'; if (filter === 'expired') return st === 'expired'; if (filter === 'scheduled') return st === 'scheduled'; if (filter === 'mine') return h.isMine || h.queued || (!h.sample && !h.remote); return col(h) === filter && st !== 'expired' && h.kind !== 'correction'; })
    .sort((a, b) => rank[status(a)] - rank[status(b)] || b.created - a.created);
  $('#clist').innerHTML = f.length ? f.map(h => { const st = status(h), cf = conf(h); return `<li class="cc" id="cc-${esc(h.id)}"${selId === h.id ? ' style="outline:3px solid var(--focus)"' : ''}><div class="hd">${icon(h)}<div><b>${esc(h.sub)}</b><div class="sm muted">${esc(h.road || fmtLL(h.ll))}</div>
    <span class="bd st-${st}">${h.lifted && st === 'expired' ? 'Lifted' : LABEL[st]}</span>${h.sample ? '<span class="bd test">Test data</span>' : ''}${h.isMine || h.queued ? '<span class="bd">Your report</span>' : ''}${!h.sample && !h.remote && !h.queued ? '<span class="bd">This phone only</span>' : ''}${h.failed ? `<span class="bd st-conflict">${esc(h.failed)}</span>` : ''}${h.veh ? `<span class="bd">${esc(h.veh.map(v => VEH[v]).join(', '))} only</span>` : ''}</div></div>
    ${h.desc ? `<p class="sm">${esc(h.desc)}</p>` : ''}
    <dl><dt>Source</dt><dd>${h.official ? esc(h.src) + (h.url ? ` · <a href="${esc(h.url)}" target="_blank" rel="noopener">official post</a>` : '') : 'Community · ' + esc(h.reporter || '')}</dd><dt>${h.adv ? 'Issued' : 'Reported'}</dt><dd>${dt(h.created)} (${ago(h.created)})</dd>
    ${h.adv ? `<dt>Last checked</dt><dd>${ago(h.lastConf)} by a RoadWise moderator</dd>` : ''}
    ${h.official ? '' :`<dt>Last confirmed</dt><dd>${ago(h.lastConf ?? h.created)} · ${h.confirms} yes, ${h.denies} no</dd>`}
    ${h.start ? `<dt>Period</dt><dd>${dt(h.start)} – ${h.end ? dt(h.end) : 'until updated'}</dd>` : ''}
    ${h.measured ? `<dt>Water level</dt><dd>${h.water} cm, gauge reading</dd>` : h.est ? `<dt>Water level</dt><dd>${esc(h.est)}, reporter's estimate</dd>` : ''}
    <dt>Validity</dt><dd>${esc(expiryText(h))}</dd><dt>GPS</dt><dd>${fmtLL(h.ll)}</dd>
    <dt>Confidence</dt><dd>${cf}%<div class="conf" role="img" aria-label="Confidence ${cf} percent"><i style="width:${cf}%"></i></div></dd></dl>
    ${h.photos && h.photos.length ? `<div class="photos">${h.photos.map(u => `<img src="${esc(u)}" alt="Photo of the reported condition">`).join('')}</div>` : ''}
    <div class="btns"><button class="btn" data-show="${esc(h.id)}">Show on map</button>${!h.official && h.kind !== 'correction' && !h.isMine && !h.queued && st !== 'expired' ? `<button class="btn" data-yes="${esc(h.id)}"${h.myVote === true ? ' aria-pressed="true"' : ''}>Still there${h.myVote === true ? ' ✓' : ''}</button><button class="btn" data-no="${esc(h.id)}"${h.myVote === false ? ' aria-pressed="true"' : ''}>No longer there${h.myVote === false ? ' ✓' : ''}</button>` : ''}${h.isMine || h.queued || (!h.sample && !h.remote) ? `<button class="btn" data-del="${esc(h.id)}">Delete</button>` : ''}</div></li>`; }).join('') : '<p class="muted">Nothing in this view.</p>';
}
function openHazard(id) { selId = id; switchTab('t-cond'); filter = status(allH().find(h => h.id === id) || {}) === 'expired' ? 'expired' : 'active'; renderList(); const li = document.getElementById('cc-' + id); if (li) li.scrollIntoView({ block: 'nearest' }); $('#sheet').classList.remove('min'); }
function refresh(trigger) { drawHazards(); renderList(); if (!nav.active) renderRoute(); checkRoute(trigger); }

/* ---------- community database (Supabase) ---------- */
const CFG = window.RW_CONFIG || {}, CLOUD = !!(CFG.supabaseUrl && CFG.supabaseAnonKey && window.supabase);
let sb = null, uid = null, cloudState = CLOUD ? 'connecting' : 'off', cloudErr = '', flushing = false, pullT = null;
const ERR = { too_far: 'You need to be within 2 km of the report to confirm it.', own_report: 'You cannot confirm your own report.', report_expired: 'This report has expired.', rate_limit: 'You have sent 10 reports in the last hour. Please wait before sending more.', report_too_old: 'This report is more than a day old and was not sent.', sign_in_required: 'Could not sign in to the community database.', not_found: 'This report was removed.' };
const errText = m => { for (const k in ERR) if (String(m).includes(k)) return ERR[k]; return String(m || 'Something went wrong.'); };
function fromRow(r, prev) {
  return { id: r.id, remote: true, kind: r.kind, sub: r.sub, desc: r.description, ll: [r.lng, r.lat], r: r.radius_m, partial: r.partial, veh: r.vehicles || undefined, est: r.water_estimate || undefined,
    photos: r.photos || [], reporter: r.reporter_label, src: 'community', created: Date.parse(r.observed_at), lastConf: Date.parse(r.last_confirmed_at), confirms: r.confirms, denies: r.denies,
    isMine: r.is_mine ?? (prev && prev.isMine) ?? false, myVote: r.my_vote !== undefined ? r.my_vote : prev ? prev.myVote : null };
}
// Official advisories, entered by moderators from an agency's published post (see admin/). No agency feed is connected.
function fromAdv(a) {
  const p = a.path || [], ends = [a.ends_at, a.lifted_at].filter(Boolean).map(Date.parse), water = a.water_level_cm;
  return { id: 'adv-' + a.id, adv: true, remote: true, official: true, kind: a.kind, sub: a.sub, desc: a.description, road: a.road, path: p, ll: p[Math.floor(p.length / 2)] || p[0],
    r: a.radius_m, partial: a.partial, veh: a.vehicles || undefined, water: water ?? undefined, measured: water != null, reconfirm: a.reconfirm_minutes ? a.reconfirm_minutes * MIN : undefined,
    created: Date.parse(a.issued_at), lastConf: Date.parse(a.last_verified_at), start: a.starts_at ? Date.parse(a.starts_at) : undefined, end: ends.length ? Math.min(...ends) : undefined,
    lifted: a.lifted_at ? Date.parse(a.lifted_at) : undefined, src: a.source + (a.source_detail ? ' · ' + a.source_detail : ''), url: a.source_url, confirms: 0, denies: 0,
    box: p.reduce((b, c) => [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[0]), Math.max(b[3], c[1])], [180, 90, -180, -90]) };
}
async function cloudInit() {
  if (!CLOUD) return renderCloud();
  try {
    sb = window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    let { data: { session } } = await sb.auth.getSession();
    if (!session) { const { data, error } = await sb.auth.signInAnonymously(); if (error) throw error; session = data.session; }
    setTimeout(() => { keyNote(); if (CFG.routeServer && nav.to && !nav.active) planRoute(); }, 0);   // switch to the routing server once signed in
    uid = session.user.id;
    sb.channel('reports-live').on('postgres_changes', { event: '*', schema: 'public', table: 'reports' }, p => {
      if (p.eventType === 'DELETE') { remote.delete(p.old.id); }
      else if (p.new.hidden) remote.delete(p.new.id);
      else remote.set(p.new.id, fromRow(p.new, remote.get(p.new.id)));
      saveCache(); refresh(p.new && p.new.id ? remote.get(p.new.id) : undefined);
    }).on('postgres_changes', { event: '*', schema: 'public', table: 'advisories' }, p => {
      if (p.eventType === 'DELETE') remote.delete('adv-' + p.old.id);
      else { const h = fromAdv(p.new); remote.set(h.id, h); }
      saveCache(); refresh(p.new && p.new.id ? remote.get('adv-' + p.new.id) : undefined);
    }).subscribe(st => { if (st === 'SUBSCRIBED') { cloudState = 'live'; renderCloud(); } else if (st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') { cloudState = 'error'; cloudErr = 'Live updates paused; reports still refresh when the map moves.'; renderCloud(); } });
    cloudState = 'live'; renderCloud();
    await flushQueue(); await pullNow();
  } catch (e) { cloudState = 'error'; cloudErr = errText(e.message); renderCloud(); }
}
function bbox() {
  const b = map.getBounds(); let [w, s, e, n] = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()];
  const px = (e - w) * 0.5, py = (n - s) * 0.5; w -= px; e += px; s -= py; n += py;
  if (nav.r) for (const c of nav.r.coords) { if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; }
  return { min_lat: s - 0.01, min_lng: w - 0.01, max_lat: n + 0.01, max_lng: e + 0.01 };
}
async function pullNow() {
  if (!sb || !uid || !online) return;
  const bb = bbox(), [rep, adv] = await Promise.all([sb.rpc('reports_in_bbox', bb), sb.rpc('advisories_in_bbox', bb)]);
  const error = rep.error || adv.error;
  if (error) { cloudState = 'error'; cloudErr = errText(error.message); renderCloud(); return; }
  const seen = new Set(rep.data.map(r => r.id).concat(adv.data.map(a => 'adv-' + a.id)));
  for (const [id, h] of remote) {
    if (seen.has(id)) continue;
    const inBox = h.adv ? h.box[2] >= bb.min_lng && h.box[0] <= bb.max_lng && h.box[3] >= bb.min_lat && h.box[1] <= bb.max_lat
      : h.ll[1] >= bb.min_lat && h.ll[1] <= bb.max_lat && h.ll[0] >= bb.min_lng && h.ll[0] <= bb.max_lng;
    if (inBox) remote.delete(id);
  }
  for (const r of rep.data) remote.set(r.id, fromRow(r, remote.get(r.id)));
  for (const a of adv.data) { const h = fromAdv(a); remote.set(h.id, h); }
  cache.at = now(); saveCache(); if (cloudState === 'error' && !cloudErr.startsWith('Live')) cloudState = 'live'; renderCloud(); refresh();
}
map.on('moveend', () => { clearTimeout(pullT); pullT = setTimeout(pullNow, 800); });
async function flushQueue() {
  if (!sb || !uid || !online || flushing) return; flushing = true;
  try {
    for (const q of queue.slice()) {
      try { await sendReport(q); q.queued = false; queue = queue.filter(x => x.cid !== q.cid); }
      catch (e) {
        const m = e.message || '';
        if (m.includes('duplicate_report')) queue = queue.filter(x => x.cid !== q.cid);            // it already arrived earlier
        else if (/rate_limit|report_too_old|check constraint|bad_photo|violates/.test(m)) q.failed = errText(m);
        else { q.failed = 'Not sent yet: ' + errText(m); break; }                                   // network trouble: try again later
      }
      saveQueue();
    }
  } finally { flushing = false; refresh(); }
}
async function sendReport(q) {
  const urls = [];
  for (let i = 0; i < (q.photos || []).length; i++) {
    let p = q.photos[i];
    if (!p.startsWith('http')) {
      const blob = await (await fetch(p)).blob(), path = `${uid}/${q.cid}-${i}.jpg`;
      const { error } = await sb.storage.from('report-photos').upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (error && !/exist/i.test(error.message)) throw new Error(error.message);
      p = sb.storage.from('report-photos').getPublicUrl(path).data.publicUrl; q.photos[i] = p; saveQueue();
    }
    urls.push(p);
  }
  const { data, error } = await sb.from('reports').insert({ client_id: q.cid, kind: q.kind, category: q.category, sub: q.sub, description: q.desc || '', lat: q.ll[1], lng: q.ll[0], radius_m: q.r, partial: !!q.partial, vehicles: q.veh || null, water_estimate: q.est || null, photos: urls, reporter_label: q.reporter, observed_at: new Date(q.created).toISOString() }).select('*').single();
  if (error) throw new Error(error.message);
  remote.set(data.id, fromRow(Object.assign({ is_mine: true, my_vote: null }, data))); saveCache();
}
async function vote(h, yes) {
  if (!h.remote) { if (yes) { h.confirms++; h.lastConf = now(); } else h.denies++; if (!h.sample) saveMine(); refresh(h); $('#live').textContent = 'Thanks. Recorded: ' + LABEL[status(h)] + '.'; return; }
  if (!online) return showAlert(h, 'Confirming needs a connection', 'Try again when you are back online.');
  const pos = nav.sim && nav.r ? pointAt(nav.r, nav.prog).ll : lastFix && now() - lastFix.t < 120000 ? lastFix.ll : null;
  if (!pos) return showAlert(h, 'Your location is needed', 'Only drivers near a report can confirm it. Turn on location and try again.');
  const { data, error } = await sb.rpc('vote_report', { p_report: h.id, p_still_there: yes, p_lat: pos[1], p_lng: pos[0] });
  if (error) return showAlert(h, 'Not recorded', errText(error.message));
  h.myVote = yes; $('#live').textContent = 'Thanks. Recorded: ' + (LABEL[data] || data) + '.'; await pullNow();
}
async function removeReport(h) {
  if (h.queued) { queue = queue.filter(x => x.cid !== h.cid); saveQueue(); return refresh(); }
  if (!h.remote) { mine = mine.filter(x => x.id !== h.id); saveMine(); return refresh(); }
  if (!online) return showAlert(h, 'Deleting needs a connection', 'Try again when you are back online.');
  const { error } = await sb.from('reports').delete().eq('id', h.id);
  if (error) return showAlert(h, 'Not deleted', errText(error.message));
  const paths = (h.photos || []).map(u => u.split('/report-photos/')[1]).filter(Boolean);
  if (paths.length) await sb.storage.from('report-photos').remove(paths).catch(() => {});
  remote.delete(h.id); saveCache(); refresh();
}
function renderCloud() {
  const t = !CLOUD ? 'Not set up. Reports stay on this phone. Add the database address and key in www/config.js to share them with other drivers.'
    : !online ? 'Offline. ' + (queue.length ? queue.length + ' report(s) waiting to be sent.' : 'Showing saved reports.')
    : cloudState === 'live' ? 'Connected. Reports are shared with other drivers and update live.' + (queue.length ? ' ' + queue.length + ' report(s) waiting to be sent.' : '')
    : cloudState === 'connecting' ? 'Connecting…' : 'Problem: ' + cloudErr;
  $('#cloudTxt').textContent = t;
  $('#repNote').textContent = CLOUD ? 'Reports are shared with other drivers. Nearby drivers can confirm or dispute them.' : 'Community database not set up yet: reports are saved on this phone only.';
  $('#anonTxt').textContent = 'Anonymous reports show only your report ID, ' + S.anonLabel + '. Your account details are never shown to other drivers.';
}

/* ---------- privacy, data deletion, first-run notice ---------- */
const PRIVACY = CFG.privacyUrl || 'privacy.html';
$('#privLink').href = PRIVACY; $('#wPriv').href = PRIVACY;
if (!CFG.privacyUrl) { $('#privLink').removeAttribute('target'); $('#wPriv').removeAttribute('target'); }   // the built-in copy opens inside the app, with a link back
$('#verTxt').textContent = 'RoadWise PH ' + (CFG.version || '');
if (!S.welcomed) { $('#welcome').hidden = false; setTimeout(() => $('#wOk').focus(), 50); }
$('#wOk').onclick = () => { S.welcomed = true; store('rw2-settings', S); $('#welcome').hidden = true; };
let delArmed = 0;
$('#delBtn').onclick = async () => {
  const note = $('#delNote'), btn = $('#delBtn');
  if (now() - delArmed > 6000) {
    delArmed = now(); btn.textContent = 'Tap again to delete everything';
    note.textContent = CLOUD ? 'This deletes your reports, your confirmations and your anonymous account from the community database, and everything saved on this phone. It cannot be undone.' : 'This deletes your reports and settings saved on this phone. It cannot be undone.';
    setTimeout(() => { if (now() - delArmed >= 6000) btn.textContent = 'Delete my data'; }, 6100); return;
  }
  delArmed = 0; btn.disabled = true; btn.textContent = 'Deleting…';
  try {
    if (CLOUD) {
      if (!online) throw new Error('Deleting your data needs a connection. Try again when you are back online.');
      if (!sb || !uid) throw new Error('Could not reach the community database. Try again in a moment.');
      const { data: files } = await sb.storage.from('report-photos').list(uid, { limit: 1000 });
      if (files && files.length) { const { error } = await sb.storage.from('report-photos').remove(files.map(f => uid + '/' + f.name)); if (error) throw error; }
      const { error } = await sb.rpc('delete_my_data'); if (error) throw new Error(error.message.includes('moderator_account') ? 'This account is a moderator. Ask an admin to remove it first.' : errText(error.message));
      await sb.auth.signOut().catch(() => {});
    }
    for (const k of ['rw2-reports', 'rw2-queue', 'rw2-cache', 'rw2-settings', 'rw2-sync', 'rw2-places']) { try { localStorage.removeItem(k); } catch (e) {} }
    note.textContent = 'Your data was deleted. The app will restart.';
    setTimeout(() => location.reload(), 1500);
  } catch (e) { note.textContent = 'Not deleted: ' + (e.message || e); btn.disabled = false; btn.textContent = 'Delete my data'; }
};

/* ---------- search and map taps ---------- */
async function geocode(q) {
  const c = map.getCenter();
  if (useOrs()) {
    try {
      const r = S.orsKey
        ? await fetch(`https://api.heigit.org/pelias/v1/search?text=${encodeURIComponent(q)}&boundary.country=PH&size=6&focus.point.lat=${c.lat}&focus.point.lon=${c.lng}`, { headers: { Authorization: S.orsKey } })
        : await viaServer({ op: 'geocode', text: q, lat: c.lat, lng: c.lng });
      if (r.ok) { const out = (await r.json()).features.map(f => ({ name: f.properties.name, sub: f.properties.label, ll: f.geometry.coordinates })); if (out.length) return out; }
      else if (r.status === 503) { serverRoute = false; keyNote(); }
    } catch (e) {}   // fall through to the free search services
  }
  try {   // Photon (OpenStreetMap data) handles shop and landmark names well; Nominatim is the fallback
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8&lat=${c.lat}&lon=${c.lng}&bbox=116.9,4.5,126.7,21.2`);
    if (r.ok) { const out = (await r.json()).features.filter(f => f.properties.countrycode === 'PH').slice(0, 6).map(f => { const p = f.properties; return { name: p.name || p.street || q, sub: [p.street, p.district || p.locality, p.city, p.state].filter(Boolean).join(', '), ll: f.geometry.coordinates }; }); if (out.length) return out; }
  } catch (e) {}
  const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ph&limit=6&q=${encodeURIComponent(q)}`);
  if (!r.ok) throw new Error('Search failed.');
  return (await r.json()).map(x => ({ name: x.name || x.display_name.split(',')[0], sub: x.display_name, ll: [+x.lon, +x.lat] }));
}
$('#searchForm').addEventListener('submit', async ev => {
  ev.preventDefault(); const q = $('#q').value.trim(), ul = $('#results'); if (!q) return;
  if (!online) { ul.hidden = false; ul.innerHTML = '<li><button disabled>Search needs an internet connection.</button></li>'; return; }
  ul.hidden = false; ul.innerHTML = '<li><button disabled>Searching…</button></li>';
  try { const rs = await geocode(q); ul.innerHTML = rs.length ? rs.map((x, i) => `<li><button data-i="${i}">${esc(x.name)}<small>${esc(x.sub)}</small></button></li>`).join('') : '<li><button disabled>No places found in the Philippines.</button></li>'; ul._rs = rs; }
  catch (e) { ul.innerHTML = `<li><button disabled>${esc(e.message)}</button></li>`; }
});
$('#results').addEventListener('click', ev => { const b = ev.target.closest('button[data-i]'); if (!b) return; const x = $('#results')._rs[+b.dataset.i]; $('#results').hidden = true; if (placing) { $('#q').value = ''; savePlace(x.ll, x.name); return; } $('#q').value = x.name; setDest(x.ll, x.name); });
function setDest(ll, name) { nav.to = ll; nav.toName = name; nav.log = null; nav.pending = null; switchTab('t-route'); $('#sheet').classList.remove('min'); planRoute(); }

/* ---------- saved places: Home, Work and others, kept on this phone only ---------- */
let places = load('rw2-places', []).filter(p => p && p.id && p.name && Array.isArray(p.ll));
let placing = null, editing = false;   // placing: { id, name } while the driver is choosing where a place is
const PI = { home: '<path d="M3 11 12 4l9 7M6 9.5V20h12V9.5"/>', work: '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>', place: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z"/><circle cx="12" cy="9.5" r="2.3"/>', add: '<path d="M12 5v14M5 12h14"/>' };
const pIcon = id => `<svg viewBox="0 0 24 24" aria-hidden="true">${PI[id] || PI.place}</svg>`;
const placeOf = id => places.find(p => p.id === id), placeLabel = p => p.name || 'new place';
const others = () => places.filter(p => p.id !== 'home' && p.id !== 'work');
function renderPlaces() {
  const fixed = [['home', 'Home'], ['work', 'Work']];
  $('#places').innerHTML = fixed.map(([id, n]) => `<button type="button" data-id="${id}"${placeOf(id) ? '' : ' class="unset"'}>${pIcon(id)}<span>${placeOf(id) ? n : 'Set ' + n.toLowerCase()}</span></button>`).join('')
    + others().map(p => `<button type="button" data-id="${esc(p.id)}">${pIcon('')}<span>${esc(p.name)}</span></button>`).join('')
    + `<button type="button" data-id="+" class="unset">${pIcon('add')}<span>Add place</span></button>` + (places.length ? `<button type="button" data-id="edit" class="unset" aria-expanded="${editing}"><span>${editing ? 'Done' : 'Edit'}</span></button>` : '');
  const box = $('#placeBox'); box.hidden = !placing && !(editing && places.length);
  if (placing) {
    const custom = placing.id !== 'home' && placing.id !== 'work';
    box.innerHTML = `<b>${custom ? (placeOf(placing.id) ? 'Change place' : 'Add a place') : 'Where is ' + (placing.id === 'home' ? 'home' : 'work') + '?'}</b>`
      + (custom ? '<label for="pName">Name</label><input type="text" id="pName" maxlength="24" autocomplete="off" placeholder="Example: School, Gym, Lola">' : '')
      + '<p class="sm">Search for it at the top, or tap it on the map. You can also use:</p><div class="btns"><button class="btn" type="button" data-b="here">Where I am now</button>'
      + (nav.to ? '<button class="btn" type="button" data-b="dest">My destination</button>' : '') + '<button class="btn" type="button" data-b="cancel">Cancel</button></div><p class="err" id="pErr" role="alert"></p>';
    if (custom) { $('#pName').value = placing.name; $('#pName').oninput = e => { placing.name = e.target.value.trim(); }; }
  } else if (!box.hidden) {
    box.innerHTML = '<b>Saved places</b><ul class="plist">' + places.map(p => `<li><span>${esc(p.name)}<small>${esc(p.sub || '')}</small></span><button class="btn" type="button" data-b="change" data-id="${esc(p.id)}" aria-label="Change ${esc(p.name)}">Change</button><button class="btn" type="button" data-b="remove" data-id="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button></li>`).join('') + '</ul>';
  }
}
function startPlacing(id) {
  const p = placeOf(id); editing = false;
  placing = { id, name: p ? p.name : id === 'home' ? 'Home' : id === 'work' ? 'Work' : '' };
  $('#q').placeholder = id === 'home' ? 'Search for your home' : id === 'work' ? 'Search for your work' : 'Search for the place'; renderPlaces();
}
function endPlacing() { placing = null; $('#q').placeholder = 'Where to?'; $('#results').hidden = true; renderPlaces(); }
function savePlace(ll, sub) {
  const p = { id: placing.id, name: (placing.name || sub.split(',')[0]).slice(0, 24), ll, sub }, i = places.findIndex(x => x.id === p.id);
  if (i < 0) places.push(p); else places[i] = p;
  places.sort((a, b) => ['work', 'home'].indexOf(b.id) - ['work', 'home'].indexOf(a.id));
  store('rw2-places', places); endPlacing(); switchTab('t-route'); $('#sheet').classList.remove('min');
  $('#live').lang = 'en'; $('#live').textContent = p.name + ' saved.'; map.easeTo({ center: ll, zoom: 15 });
}
$('#places').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return; const id = b.dataset.id;
  if (id === 'edit') { placing = null; editing = !editing; endPlacing(); return; }
  if (id === '+') { startPlacing('p' + now()); return; }
  const p = placeOf(id); if (!p) { startPlacing(id); return; }
  editing = false; endPlacing(); $('#q').value = ''; setDest(p.ll, p.name);
});
$('#placeBox').addEventListener('click', async ev => {
  const b = ev.target.closest('button'); if (!b) return;
  if (b.dataset.b === 'cancel') endPlacing();
  if (b.dataset.b === 'dest') savePlace(nav.to, nav.toName);
  if (b.dataset.b === 'change') startPlacing(b.dataset.id);
  if (b.dataset.b === 'remove') { places = places.filter(p => p.id !== b.dataset.id); if (!places.length) editing = false; store('rw2-places', places); renderPlaces(); }
  if (b.dataset.b === 'here') {
    const want = placing; b.disabled = true; $('#pErr').textContent = 'Getting your location…';
    try { const ll = await currentLL(); if (placing === want) savePlace(ll, fmtLL(ll)); }
    catch (e) { if (placing === want) { b.disabled = false; $('#pErr').textContent = 'Could not get your location. ' + e.message; } }
  }
});
renderPlaces();

let repLL = null;
map.on('click', e => {
  const ll = [e.lngLat.lng, e.lngLat.lat], div = document.createElement('div');
  div.innerHTML = `<div class="sm">${fmtLL(ll)}</div>${placing ? `<button class="btn pri" data-p="place">Save as ${esc(placeLabel(placing))}</button>` : ''}<button class="btn${placing ? '' : ' pri'}" data-p="to">Go here</button><button class="btn" data-p="from">Start here</button><button class="btn" data-p="rep">Report here</button>`;
  const pop = new maplibregl.Popup({ closeButton: true, maxWidth: '240px' }).setLngLat(ll).setDOMContent(div).addTo(map);
  div.addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; pop.remove();
    if (b.dataset.p === 'place') savePlace(ll, 'Pinned place (' + fmtLL(ll) + ')');
    if (b.dataset.p === 'to') setDest(ll, 'Pinned place (' + fmtLL(ll) + ')');
    if (b.dataset.p === 'from') { nav.from = ll; nav.fromName = 'Pinned place'; planRoute(); renderRoute(); }
    if (b.dataset.p === 'rep') setRepLoc(ll, 'Pinned on the map');
  });
});
$('#locBtn').onclick = async () => { try { const ll = await currentLL(); setMe(ll); map.easeTo({ center: ll, zoom: 15 }); if (nav.from) { nav.from = null; nav.fromName = 'My location'; renderRoute(); } } catch (e) { showAlert({ kind: 'warning' }, 'Location unavailable', e.message); } };
$('#legendBtn').onclick = () => { const l = $('#legend'); l.hidden = !l.hidden; $('#legendBtn').setAttribute('aria-expanded', String(!l.hidden)); };
$('#repBtn').onclick = async () => { switchTab('t-rep'); $('#sheet').classList.remove('min'); try { setRepLoc(await currentLL(8000), 'Your GPS location'); } catch (e) { $('#locTxt').textContent = 'Location: GPS unavailable. Tap the map and choose "Report here".'; } };
$('#goBtn').onclick = () => {
  if (!NATIVE && S.voice) try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {}   // iPhone only allows speech that begins with a tap
  startNav();
};
$('#stopBtn').onclick = () => stopNav();
$('#alert').addEventListener('click', ev => { const b = ev.target.closest('button'); if (!b) return; if (b.dataset.a === 'use' && nav.pending) { setRoute(nav.pending); nav.pending = null; nav.active = true; drawRoute(); } if (b.dataset.a === 'keep') { nav.pending = null; drawRoute(); } $('#alert').hidden = true; });
$('#grab').onclick = () => { const m = $('#sheet').classList.toggle('min'); $('#grab').setAttribute('aria-expanded', String(!m)); };

/* ---------- tabs ---------- */
function switchTab(id) { $$('[role=tab]').forEach(t => { const on = t.id === id; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; $('#' + t.getAttribute('aria-controls')).hidden = !on; }); }
$('.tabs').addEventListener('click', ev => { const t = ev.target.closest('[role=tab]'); if (t) { switchTab(t.id); $('#sheet').classList.remove('min'); } });
$('.tabs').addEventListener('keydown', ev => { const ts = $$('[role=tab]'), i = ts.indexOf(document.activeElement); if (i < 0) return; let n = null; if (ev.key === 'ArrowRight') n = (i + 1) % ts.length; if (ev.key === 'ArrowLeft') n = (i - 1 + ts.length) % ts.length; if (n !== null) { ts[n].focus(); switchTab(ts[n].id); } });

/* ---------- conditions list actions ---------- */
$('#chips').addEventListener('click', ev => { const b = ev.target.closest('button'); if (b) { filter = b.dataset.f; renderList(); } });
$('#clist').addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return;
  const id = b.dataset.show || b.dataset.yes || b.dataset.no || b.dataset.del, h = allH().find(x => x.id === id); if (!h) return;
  if (b.dataset.show) { map.flyTo({ center: h.ll, zoom: 15.5 }); if (innerWidth < 900) $('#sheet').classList.add('min'); return; }
  if (b.dataset.del) { removeReport(h); return; }
  b.disabled = true; vote(h, !!b.dataset.yes).finally(() => { b.disabled = false; });
});

/* ---------- report form ---------- */
function setRepLoc(ll, how) { repLL = ll; $('#locTxt').textContent = `Location: ${fmtLL(ll)} · ${how}`; switchTab('t-rep'); $('#sheet').classList.remove('min'); }
$('#gpsBtn').onclick = async () => { $('#locTxt').textContent = 'Getting your location…'; try { const ll = await currentLL(); setRepLoc(ll, 'GPS' + (lastFix && lastFix.acc ? ` ±${Math.round(lastFix.acc)} m` : '')); } catch (e) { $('#locTxt').textContent = 'Could not get your location. ' + e.message; } };
$('#vehChecks').innerHTML = Object.entries(VEH).map(([k, v]) => `<label class="toggle" style="font-weight:400"><input type="checkbox" value="${k}" ${k === 'truck' ? 'checked' : ''}> ${v}</label>`).join('');
$('#cat').onchange = () => { $('#depthWrap').hidden = $('#cat').value !== 'flood'; $('#vehWrap').hidden = $('#cat').value !== 'restriction'; };
let photos = [];
function shrink(f) { return new Promise(res => { const u = URL.createObjectURL(f), im = new Image(); im.onload = () => { const k = Math.min(1, 800 / Math.max(im.width, im.height)), cv = document.createElement('canvas'); cv.width = im.width * k; cv.height = im.height * k; cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); res(cv.toDataURL('image/jpeg', .7)); }; im.onerror = () => { URL.revokeObjectURL(u); res(null); }; im.src = u; }); }
$('#photo').onchange = async ev => { photos = (await Promise.all([...ev.target.files].slice(0, 4).map(shrink))).filter(Boolean); $('#photoPrev').innerHTML = photos.map(u => `<img src="${esc(u)}" alt="Selected photo">`).join(''); };
const CATMAP = { closed: ['closure', 'Road closed'], construction: ['construction', 'Construction reported'], flood: ['flood', 'Flooding reported'], accident: ['incident', 'Accident reported'], obstruction: ['obstruction', 'Road obstruction'], lane: ['closure', 'Lane closure'], restriction: ['closure', 'Temporary restriction'], correction: ['correction', 'Incorrect road information'] };
const RADIUS = { closure: 80, construction: 80, flood: 150, incident: 60, obstruction: 60, correction: 40 };
$('#anon').onchange = () => { $('#nameWrap').hidden = $('#anon').checked; };
$('#uname').value = S.name || '';
$('#rform').addEventListener('submit', async ev => {
  ev.preventDefault(); const cat = $('#cat').value, err = [], name = $('#uname').value.trim();
  if (!repLL) err.push('Set a location.'); if (!cat) err.push('Choose a category.');
  const vehs = $$('#vehChecks input:checked').map(i => i.value); if (cat === 'restriction' && !vehs.length) err.push('Pick at least one restricted vehicle.');
  if (!$('#anon').checked && name.length < 2) err.push('Enter a name of at least 2 letters, or report anonymously.');
  if (err.length) { $('#formErr').textContent = err.join(' '); return; } $('#formErr').textContent = '';
  if (!$('#anon').checked) { S.name = name; saveS(); }
  const [kind, sub] = CATMAP[cat], cid = now().toString(36) + Math.random().toString(36).slice(2, 6);
  const h = { id: (CLOUD ? 'q-' : 'u') + cid, cid, kind, category: cat, sub: sub + (cat === 'flood' && $('#depth').value ? ', ' + $('#depth').value : ''), ll: repLL, r: RADIUS[kind], src: 'community', created: now(), lastConf: now(), confirms: 0, denies: 0,
    reporter: $('#anon').checked ? S.anonLabel : name, photos: photos.slice(), desc: $('#desc').value.trim(), partial: cat === 'lane', veh: cat === 'restriction' ? vehs : undefined, est: cat === 'flood' ? ($('#depth').value || 'Unknown depth') : undefined };
  if (CLOUD) { h.queued = true; queue.push(h); saveQueue(); $('#repSubmit').disabled = true; $('#repSubmit').textContent = 'Sending…'; await flushQueue(); $('#repSubmit').disabled = false; $('#repSubmit').textContent = 'Submit report'; }
  else { mine.push(h); saveMine(); }
  const sent = CLOUD && !queue.some(q => q.cid === h.cid), q = queue.find(x => x.cid === h.cid);
  const headline = !CLOUD ? 'Report saved on this phone' : sent ? 'Report sent. Other drivers can see it now.' : q && q.failed && !q.failed.startsWith('Not sent yet') ? 'Report not accepted: ' + q.failed : 'Saved. It will be sent when you are connected.';
  $('#receipt').innerHTML = `<div class="receipt" tabindex="-1" id="rc"><b>${esc(headline)}</b><dl class="sm" style="display:grid;grid-template-columns:auto 1fr;gap:2px 10px"><dt>Report ID</dt><dd>${esc(h.cid.toUpperCase())}</dd><dt>Reporter</dt><dd>${esc(h.reporter)}</dd><dt>Category</dt><dd>${esc(sub)}</dd><dt>GPS</dt><dd>${fmtLL(h.ll)}</dd><dt>Date and time</dt><dd>${dt(h.created)}</dd><dt>Photos</dt><dd>${h.photos.length}</dd><dt>Verification</dt><dd>${LABEL[status(h)]}</dd><dt>Confidence</dt><dd>${conf(h)}%</dd></dl></div>`;
  $('#rc').focus(); $('#rform').reset(); photos = []; $('#photoPrev').innerHTML = ''; repLL = null; $('#locTxt').textContent = 'Location: tap the map and choose "Report here", or use your GPS.'; $('#depthWrap').hidden = $('#vehWrap').hidden = true;
  refresh(h);
});

/* ---------- settings ---------- */
$('#veh').innerHTML = Object.entries(VEH).map(([k, v]) => `<option value="${k}">${v}</option>`).join(''); $('#veh').value = S.veh;
const vehPic = () => { $('#vehPic').innerHTML = window.RW_VEHICLE[S.veh]; }; vehPic();
const bigRow = () => { $('#bigRow').hidden = S.veh !== 'moto'; $('#bigBike').checked = !!S.bigBike; }; bigRow();
$('#veh').onchange = () => { S.veh = $('#veh').value; saveS(); vehPic(); bigRow(); drawMe(); planRoute(); };
$('#bigBike').onchange = () => { S.bigBike = $('#bigBike').checked; saveS(); planRoute(); };
if (!SAT) $('#sLook option[value=sat]').remove();
$('#sLook').value = lookNow(); $('#sLook').onchange = () => { setLook($('#sLook').value); };
function setLook(k) { S.look = k; saveS(); if (k === 'sat') { satOff = false; satErr = 0; } $('#sLook').value = lookNow(); if (mapReady) applyLook(); lookBtn(); }
function lookBtn() { const s = lookNow() === 'sat'; $('#lookBtn').hidden = !SAT; $('#lookBtn').setAttribute('aria-label', s ? 'Switch to the 3D map' : 'Switch to satellite photos'); $('#lookBtn span').textContent = s ? '3D' : 'Photo'; }
$('#lookBtn').onclick = () => setLook(lookNow() === 'sat' ? 'real' : 'sat'); lookBtn();
const bind = [['sVoice', 'voice', 1], ['sAuto', 'auto', 1], ['sSamples', 'samples', 1], ['sKey', 'orsKey', 2], ['sReact', 'react'], ['sDecel', 'decel'], ['sMargin', 'margin'], ['sMin', 'minWarn'], ['sAdv', 'adv']];
for (const [id, k, t] of bind) {
  const el = $('#' + id); if (t === 1) el.checked = S[k]; else el.value = S[k];
  el.addEventListener('change', () => { if (t === 1) S[k] = el.checked; else if (t === 2) S[k] = el.value.trim(); else { const v = parseFloat(el.value); if (isFinite(v)) S[k] = Math.min(+el.max, Math.max(+el.min, v)); el.value = S[k]; } saveS(); renderAD(); keyNote(); if (k === 'samples') { $('#sampleNote').hidden = !S.samples; refresh(); planRoute(); } if (k === 'orsKey') planRoute(); });
}
function renderAD() { $('#adTable').innerHTML = [30, 40, 60, 80, 100].map(s => `<tr><td>${s} km/h</td><td>${Math.round(alertDist(s, true))} m</td><td>${Math.round(alertDist(s, false))} m</td></tr>`).join(''); }
function keyNote() { $('#keyNote').innerHTML = !S.orsKey && useOrs() ? 'Using the RoadWise routing server (OpenRouteService). Closures and floods are sent as areas to avoid, and truck and bus rules apply. You only need your own key if the shared one runs out.' : S.orsKey ?'Using OpenRouteService. Closures and floods are sent as areas to avoid, and truck and bus rules apply.' : 'No key yet: a public test router is used. It can only choose among a few alternatives, ignores truck and bus rules, and must not be used for a public release. Get a free key at <a href="https://account.heigit.org/signup" target="_blank" rel="noopener">account.heigit.org</a>.'; }
$('#testVoice').onclick = () => { const v = S.voice; S.voice = true; say('Warning. Road closure ahead. Alternative route available.', TL.phrase({ kind: 'closure' }, 'alt')); S.voice = v; };
$('#sLang').value = S.lang; $('#sLang').onchange = () => { S.lang = $('#sLang').value; saveS(); langNote(); $('#testVoice').click(); };
function langNote() {
  const miss = S.lang === 'tl' && !tagalog(), ios = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
  $('#langNote').hidden = S.lang !== 'tl';
  $('#langNote').textContent = !miss ? 'Uses the Filipino voice on your phone, usually a woman. The screen stays in English.'
    : 'This phone has no Filipino voice yet, so alerts are spoken in English. ' + (ios ? 'Look for a Filipino voice in Settings, Accessibility, Spoken Content (or Read & Speak), Voices.' : 'To add one, open your phone settings, search for Text-to-speech, choose Google, then Install voice data, Filipino. Then reopen this app.');
}
if (NATIVE && P.TextToSpeech) P.TextToSpeech.isLanguageSupported({ lang: 'fil-PH' }).then(r => { nativeTl = !!r.supported; langNote(); }).catch(() => {});
try { speechSynthesis.addEventListener('voiceschanged', langNote); } catch (e) {}
langNote();
$('#sampleNote').hidden = !S.samples;

/* ---------- start ---------- */
renderAD(); keyNote(); renderList(); renderRoute(); drawHazards(); renderCloud(); cloudInit();
// Web version: keep the app's files on the phone so it opens offline. The installed app already has them.
/* ---------- install from the browser ---------- */
if (!NATIVE) {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
  const inApp = /FBAN|FBAV|FB_IAB|Messenger|Instagram|Line\/|TikTok|musical_ly|Viber/i.test(ua) || (android && /; wv\)/.test(ua));   // links opened inside Messenger, Facebook and similar cannot install
  const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let ask = null;   // Chrome's own install question, when it offers one
  const draw = force => {
    const go = $('#instGo'), can = !installed() && (ios || android || !!ask);
    $('#instSet').hidden = !can; $('#inst').hidden = !can || (S.noInst && !force); if (!can) return;
    go.hidden = !(ask || (inApp && android)); go.textContent = ask ? 'Install app' : 'Open in Chrome'; go.href = '#';
    if (inApp && android) go.href = `intent://${location.host}${location.pathname}#Intent;scheme=https;package=com.android.chrome;end`;
    $('#instP').innerHTML = ask ? 'Free, small, and no app store needed. It opens from your home screen.'
      : inApp ? (android ? 'You opened this inside another app, which cannot install it. Open it in Chrome first.' : 'You opened this inside another app, which cannot install it. Tap the menu there and choose <b>Open in Safari</b> or <b>Open in browser</b>.')
      : ios ? 'In Safari, tap the <b>Share</b> button (a square with an up arrow), then <b>Add to Home Screen</b>, then <b>Add</b>.'
      : 'Tap the browser menu <b>⋮</b>, then <b>Add to Home screen</b> or <b>Install app</b>.';
  };
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); ask = e; draw(); });
  addEventListener('appinstalled', () => { ask = null; $('#inst').hidden = $('#instSet').hidden = true; });
  $('#instGo').onclick = async e => { if (!ask) return; e.preventDefault(); const a = ask; ask = null; a.prompt(); await a.userChoice.catch(() => {}); draw(); };
  $('#instNo').onclick = () => { S.noInst = true; saveS(); draw(); };
  $('#instOpen').onclick = () => { draw(true); $('#t-route').click(); };
  draw();
}

if (!NATIVE && 'serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
setInterval(() => { refresh(); if (queue.length) flushQueue(); }, 30000);   // expiry rules and schedules re-checked every 30 s
if (NATIVE) { if (P.SplashScreen) P.SplashScreen.hide().catch(() => {}); if (P.StatusBar && P.StatusBar.setBackgroundColor) P.StatusBar.setBackgroundColor({ color: '#1c2026' }).catch(() => {}); }
ensureWatch().catch(() => {});
})();
