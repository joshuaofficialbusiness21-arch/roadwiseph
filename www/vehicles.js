/* The driver's vehicle, seen from behind, as shown on the map while navigating. Loaded before app.js. */
(() => {
'use strict';
const V = '#5b3df5', GLASS = '#22384f', TYRE = '#15171b';
const svg = (w, h, inner) => `<svg viewBox="0 0 ${w} ${h}" aria-hidden="true">${inner}</svg>`;
const shadow = (cx, cy, rx) => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="6" fill="#000" opacity=".28"/>`;
const lamps = (x1, x2, y, w, h) => [x1, x2].map(x => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2.5" fill="#e5232b"/><rect x="${x + 1.5}" y="${y + 1.5}" width="${w - 3}" height="${h / 3}" rx="1.5" fill="#ff8a8a"/>`).join('');
const plate = (cx, y) => `<rect x="${cx - 12}" y="${y}" width="24" height="9" rx="1.5" fill="#fff" stroke="#8a9099" stroke-width="1"/><path d="M${cx - 8} ${y + 4.5}h16" stroke="#3d7a4b" stroke-width="2.5" stroke-dasharray="3 1.5"/>`;

const moto = svg(120, 148, shadow(60, 140, 30)
  // handlebar and mirrors
  + '<path d="M20 70 Q60 58 100 70" fill="none" stroke="#2b2f36" stroke-width="5" stroke-linecap="round"/><path d="M24 68 17 50M96 68l7-18" stroke="#2b2f36" stroke-width="3" stroke-linecap="round"/><ellipse cx="16" cy="46" rx="9" ry="6" fill="#2b2f36"/><ellipse cx="104" cy="46" rx="9" ry="6" fill="#2b2f36"/><ellipse cx="16" cy="46" rx="6.5" ry="3.8" fill="#a9c7df"/><ellipse cx="104" cy="46" rx="6.5" ry="3.8" fill="#a9c7df"/>'
  // wheel, exhaust, mudguard
  + `<rect x="51" y="92" width="18" height="48" rx="8.5" fill="${TYRE}"/><path d="M56 112v22M60 112v24M64 112v22" stroke="#3a3e45" stroke-width="1.8" stroke-linecap="round"/><rect x="74" y="104" width="10" height="24" rx="4" fill="#8e959f" transform="rotate(-6 79 116)"/><circle cx="78" cy="126" r="3" fill="#15171b"/>`
  + '<path d="M48 98h24l-2 14H50z" fill="#23262c"/>' + plate(60, 102)
  // tail of the motorcycle
  + '<path d="M38 88 Q60 76 82 88 L77 101 Q60 107 43 101Z" fill="#c8202a"/><path d="M42 88 Q60 79 78 88" fill="none" stroke="#ef6a6f" stroke-width="2"/><rect x="48" y="90" width="24" height="7" rx="3.5" fill="#ff4b4b"/><rect x="51" y="91.5" width="18" height="2.2" rx="1" fill="#ffc9c9"/><circle cx="36" cy="95" r="3.5" fill="#ffa51f"/><circle cx="84" cy="95" r="3.5" fill="#ffa51f"/>'
  // legs and shoes
  + '<path d="M48 82 Q28 88 30 102 L35 120M72 82 Q92 88 90 102 L85 120" fill="none" stroke="#2c3a57" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/><path d="M29 124h13M78 124h13" stroke="#f3f4f6" stroke-width="3"/><rect x="27" y="117" width="16" height="8" rx="4" fill="#1b1d22"/><rect x="77" y="117" width="16" height="8" rx="4" fill="#1b1d22"/>'
  // arms, jacket, helmet
  + `<path d="M39 48 Q24 56 25 69M81 48 Q96 56 95 69" fill="none" stroke="#4a2fd0" stroke-width="12" stroke-linecap="round"/><circle cx="25" cy="70" r="6" fill="#1b1d22"/><circle cx="95" cy="70" r="6" fill="#1b1d22"/><path d="M36 50 Q38 36 60 36 Q82 36 84 50 L79 86 Q60 92 41 86Z" fill="${V}"/><path d="M60 40v46" stroke="#4a2fd0" stroke-width="2"/><path d="M39 64 Q60 70 81 64" fill="none" stroke="#e9f36b" stroke-width="5"/><path d="M42 82 Q60 87 78 82" fill="none" stroke="#3a24ad" stroke-width="3"/>`
  + `<rect x="53" y="30" width="14" height="9" fill="#2b2f36"/><path d="M42 22a18 18 0 0 1 36 0v5q0 8-8 8H50q-8 0-8-8z" fill="#fff" stroke="#c9ced6" stroke-width="1.5"/><path d="M56 4.500h8V35h-8z" fill="${V}"/><path d="M44 27h32" stroke="#22252b" stroke-width="3"/>`);

const car = (suv) => {
  const t = suv ? 14 : 24, k = suv ? 8 : 0,   // k: wider cabin
     paint = suv ? '#2f6b4f' : '#d7dbe0', dark = suv ? '#1f4a37' : '#a9b0b9', hi = suv ? '#4b9472' : '#f5f7f9';
  return svg(140, 128, shadow(70, 121, 56)
    + `<rect x="19" y="94" width="20" height="28" rx="6" fill="${TYRE}"/><rect x="101" y="94" width="20" height="28" rx="6" fill="${TYRE}"/>`
    + `<path d="M${36 - k} 60 L${44 - k} ${t + 5} Q${46 - k} ${t} ${53 - k} ${t}H${87 + k}Q${94 + k} ${t} ${96 + k} ${t + 5}L${104 + k} 60Z" fill="${dark}"/><path d="M${43 - k} 57 L${49 - k} ${t + 9} Q${50 - k} ${t + 6} ${54 - k} ${t + 6}H${86 + k}Q${90 + k} ${t + 6} ${91 + k} ${t + 9}L${97 + k} 57Z" fill="${GLASS}"/><path d="M52 55 L60 ${t + 8}H70L60 55Z" fill="#7fa2c0" opacity=".45"/><rect x="58" y="${t + 8}" width="24" height="3" rx="1.5" fill="#e5232b"/>`
    + (suv ? `<path d="M42 ${t - 2}h10M88 ${t - 2}h10" stroke="#23262c" stroke-width="4" stroke-linecap="round"/>` : '')
    + `<ellipse cx="22" cy="59" rx="8" ry="5" fill="${dark}"/><ellipse cx="118" cy="59" rx="8" ry="5" fill="${dark}"/>`
    + `<path d="M18 74 Q19 58 36 57H104Q121 58 122 74V100Q122 107 115 107H25Q18 107 18 100Z" fill="${paint}"/><path d="M24 66 Q27 61 38 61H102Q113 61 116 66" fill="none" stroke="${hi}" stroke-width="2.5"/><path d="M44 72h52v20H44z" fill="none" stroke="${dark}" stroke-width="1.5"/>`
    + lamps(21, 99, 70, 20, 11) + plate(70, 78) + `<path d="M18 96h104v6q0 7-7 7H25q-7 0-7-7z" fill="#2a2d33"/><rect x="88" y="104" width="12" height="5" rx="2.5" fill="#9aa1ab"/>`);
};

const truck = svg(140, 156, shadow(70, 149, 56)
  + `<rect x="20" y="118" width="26" height="32" rx="6" fill="${TYRE}"/><rect x="94" y="118" width="26" height="32" rx="6" fill="${TYRE}"/>`
  + '<path d="M10 40h10v18H10zM120 40h10v18h-10z" fill="#23262c"/><rect x="18" y="8" width="104" height="108" rx="4" fill="#e9ebee"/><rect x="18" y="8" width="104" height="7" rx="3" fill="#b9bfc7"/><path d="M70 15v101M22 19h44v92H22zM74 19h44v92H74z" fill="none" stroke="#aab1ba" stroke-width="2"/><path d="M58 22v86M82 22v86" stroke="#7c838d" stroke-width="3"/><path d="M54 66h8M78 66h8" stroke="#4d535c" stroke-width="4" stroke-linecap="round"/>'
  + '<path d="M22 100h96" stroke="#e5232b" stroke-width="5" stroke-dasharray="12 12"/><path d="M34 100h84" stroke="#fff" stroke-width="5" stroke-dasharray="12 12"/><circle cx="26" cy="12" r="2.5" fill="#e5232b"/><circle cx="114" cy="12" r="2.5" fill="#e5232b"/><rect x="16" y="116" width="108" height="14" rx="2" fill="#2a2d33"/>'
  + lamps(20, 102, 118, 18, 9) + plate(70, 118) + '<path d="M30 138h80" stroke="#3a3e45" stroke-width="4"/>');

const bus = svg(140, 156, shadow(70, 149, 56)
  + `<rect x="22" y="122" width="24" height="28" rx="6" fill="${TYRE}"/><rect x="94" y="122" width="24" height="28" rx="6" fill="${TYRE}"/>`
  + `<path d="M8 34q0-6 8-6v22q-8 0-8-6zM132 34q0-6-8-6v22q8 0 8-6z" fill="#23262c"/><path d="M16 22 Q16 8 32 8H108Q124 8 124 22V128Q124 134 118 134H22Q16 134 16 128Z" fill="#f4b41a"/><path d="M26 12h88" stroke="#ffe08a" stroke-width="3" stroke-linecap="round"/>`
  + `<rect x="40" y="14" width="60" height="11" rx="3" fill="#15171b"/><path d="M47 20h46" stroke="#ffb84d" stroke-width="3.5" stroke-dasharray="6 2"/><rect x="25" y="30" width="90" height="36" rx="5" fill="${GLASS}"/><path d="M38 64 52 32h14L52 64z" fill="#7fa2c0" opacity=".45"/>`
  + '<path d="M16 76h108v9H16z" fill="#c8202a"/><rect x="44" y="90" width="52" height="24" rx="2" fill="#d99a08"/><path d="M48 95h44M48 100h44M48 105h44M48 110h44" stroke="#8f6503" stroke-width="2"/>'
  + lamps(20, 106, 92, 14, 18) + '<rect x="14" y="120" width="112" height="13" rx="4" fill="#2a2d33"/>' + plate(70, 121));

window.RW_VEHICLE = { moto, car: car(false), suv: car(true), truck, bus };
})();
