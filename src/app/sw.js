const VERSION = '__VERSION__';
const CACHE = `deckel-${VERSION}`;
const FILES = ['__FILES__'];

self.addEventListener('install', (event) => event.waitUntil(fill()));

async function fill() {
  const fresh = (file) => new Request(file, { cache: 'reload' });
  const page = await fetch(fresh('/'));
  if (!page.ok || !(await page.clone().text()).includes(VERSION)) throw new Error('This version has not reached every location yet.');
  const cache = await caches.open(CACHE);
  await cache.put('/', page);
  await cache.addAll(FILES.map(fresh));
}

self.addEventListener('message', (event) => { if (event.data === 'activate') void self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('deckel-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  const wanted = event.request.mode === 'navigate' ? '/' : event.request;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(wanted)).then((hit) => hit || fetch(event.request)));
});
