// Keeps the app's own files on the phone so RoadWise PH opens without a connection (web version only).
// Map tiles, routing, search and the database are never cached here: those always need the network.
const CACHE = 'roadwise-v8';
const SHELL = ['./', 'index.html', 'app.css', 'app.js', 'voice.js', 'vehicles.js', 'config.js', 'privacy.html', 'terms.html', 'manifest.webmanifest',
  'vendor/maplibre-gl.css', 'vendor/maplibre-gl.js', 'vendor/supabase.js', 'icons/icon-192.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Same-site files: answer from the phone at once, and fetch a fresh copy for next time.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || fresh;
  }));
});
