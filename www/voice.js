/* Tagalog wording for spoken navigation, and choosing a voice the phone has. Loaded before app.js; checked by tests/voice.mjs. */
(() => {
'use strict';
const road = n => n && n !== '-' ? n.replace(/,\s*[A-Z]{0,2}-?\d+\b.*$/, '') : '';   // "MacArthur Highway, 1" is read without the route number
const on = n => road(n) ? ' sa ' + road(n) : '', to = n => road(n) ? ' papunta sa ' + road(n) : '';
const SIDE = { left: 'kaliwa', right: 'kanan', 'slight left': 'kaliwa', 'slight right': 'kanan', 'sharp left': 'kaliwa', 'sharp right': 'kanan' };
const TURN = { left: 'Kumaliwa', right: 'Kumanan', 'slight left': 'Bahagyang kumaliwa', 'slight right': 'Bahagyang kumanan', 'sharp left': 'Kumaliwa nang matalim', 'sharp right': 'Kumanan nang matalim' };
const roundabout = (exit, n) => `Sa rotonda, lumabas sa ika-${exit || 1} na labasan${to(n)}`;
const straight = n => 'Dumiretso lang' + on(n);
// OpenRouteService step types, 0 to 13
function ors(s) {
  const n = s.name;
  switch (s.type) {
    case 0: return TURN.left + on(n); case 1: return TURN.right + on(n);
    case 2: return TURN['sharp left'] + on(n); case 3: return TURN['sharp right'] + on(n);
    case 4: return TURN['slight left'] + on(n); case 5: return TURN['slight right'] + on(n);
    case 7: case 8: return roundabout(s.exit_number, n);
    case 9: return 'Mag-U-turn' + on(n);
    case 10: return 'Nasa destinasyon ka na';
    case 11: return 'Magsimula' + on(n);
    case 12: return 'Manatili sa kaliwa' + to(n); case 13: return 'Manatili sa kanan' + to(n);
    default: return straight(n);
  }
}
function osrm(s) {
  const m = s.maneuver, mod = m.modifier || '', n = s.name;
  if (mod === 'uturn') return 'Mag-U-turn' + on(n);
  switch (m.type) {
    case 'depart': return 'Magsimula' + on(n);
    case 'arrive': return 'Nasa destinasyon ka na';
    case 'roundabout': case 'rotary': return roundabout(m.exit, n);
    case 'merge': return 'Sumanib' + on(n);
    case 'on ramp': return 'Dumaan sa rampa' + to(n);
    case 'off ramp': return 'Lumabas sa exit' + to(n);
    case 'fork': case 'continue': case 'new name': return SIDE[mod] ? `Manatili sa ${SIDE[mod]}${to(n)}` : straight(n);
    default: return TURN[mod] ? TURN[mod] + on(n) : straight(n);
  }
}
const dist = m => m < 1000 ? Math.round(m / 50) * 50 + ' metro' : (m / 1000).toFixed(1).replace(/\.0$/, '') + ' kilometro';
function phrase(h, mode) {
  if (h.kind === 'closure' && !h.partial) return 'Babala. Sarado ang kalsada sa unahan.' + (mode === 'alt' ? ' May ibang daan na puwedeng gamitin.' : mode === 'none' ? ' Walang nakitang ibang daan. Sundin ang mga karatula at traffic enforcer.' : '');
  if (h.kind === 'closure') return 'Paalala. May saradong lane sa unahan. Posibleng bumagal ang daloy.';
  if (h.kind === 'construction') return 'Paalala. May ginagawang kalsada sa unahan. Posibleng bumagal ang daloy.';
  if (h.kind === 'obstruction') return 'Mag-ingat. May nakaharang sa kalsada sa unahan. Posibleng bumagal ang daloy.';
  if (h.kind === 'flood') return 'Babala. May naiulat na baha sa unahan. Mas mabuting umiba ng daan.';
  if (h.kind === 'incident') return 'May naiulat na aksidente sa unahan. ' + (mode === 'reroute' ? 'Naghahanap ng bagong ruta.' : 'Magmaneho nang maingat.');
  const s = (h.sub || '').toLowerCase();
  return 'Mag-ingat. ' + (/pothole/.test(s) ? 'May mga lubak sa unahan.' : /slippery/.test(s) ? 'Madulas ang kalsada sa unahan.' : /landslide/.test(s) ? 'May pagguho ng lupa sa unahan.' : 'May panganib sa kalsada sa unahan.');
}
// Phones name voices differently, and most never say if a voice is male or female: prefer one known to be female, avoid one known to be male.
const FIL = /^(fil|tl)([-_]|$)/i, FEMALE = /female|woman|blessica|rosa|samantha|zira|aria|jenny|karen|google us english/i, MALE = /\bmale\b|angelo|james|\bguy\b|david|daniel|\bmark\b|\bfred\b/i;
const best = vs => vs.find(v => FEMALE.test(v.name)) || vs.find(v => !MALE.test(v.name)) || vs[0] || null;
function pick(voices, lang) {
  if (lang === 'tl') return best(voices.filter(v => FIL.test(v.lang)));
  const ph = voices.filter(v => /^en[-_]PH/i.test(v.lang)), en = voices.filter(v => /^en([-_]|$)/i.test(v.lang));
  return ph.length ? best(ph) : en.find(v => FEMALE.test(v.name)) || null;   // none known: let the phone use its own default
}
window.RW_VOICE = { ors, osrm, dist, phrase, pick };
})();
