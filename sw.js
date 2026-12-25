// Offline support: keep a full copy of the game. Change V whenever any file changes.
const V = 'tc-13';
const FILES = ['./', 'index.html', 'style.css', 'manifest.webmanifest', 'fonts/PressStart2P.ttf', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', ...['main', 'ui', 'game', 'view', 'match', 'fight', 'skills', 'skillview', 'league', 'data', 'art', 'audio', 'input', 'util'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('tc-') && x !== V).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => { if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; e.respondWith(caches.open(V).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request))); });
