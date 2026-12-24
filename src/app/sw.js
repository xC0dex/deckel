// Jede Version bekommt einen eigenen Speicher, der nur vollständig gefüllt aktiv wird.
// So laufen nie alte und neue Dateien gemischt. Version und Liste setzt der Build ein.
const VERSION = '__VERSION__';
const CACHE = `deckel-${VERSION}`;
const FILES = ['__FILES__'];

self.addEventListener('install', (event) => event.waitUntil(fill()));

async function fill() {
  const fresh = (file) => new Request(file, { cache: 'reload' });
  // Kurz nach dem Veröffentlichen liefern manche Standorte noch die alte Seite. Dann lieber später noch einmal.
  const page = await fetch(fresh('/'));
  if (!page.ok || !(await page.clone().text()).includes(VERSION)) throw new Error('Diese Version ist noch nicht überall angekommen.');
  const cache = await caches.open(CACHE);
  await cache.put('/', page);
  await cache.addAll(FILES.map(fresh));
}

// Ohne das wartet eine neue Version, bis jeder Tab geschlossen ist. Neuladen reicht dafür nicht.
self.addEventListener('message', (event) => { if (event.data === 'activate') void self.skipWaiting(); });

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((key) => key.startsWith('deckel-') && key !== CACHE).map((key) => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Jede Seite der App ist dieselbe Datei. Der Link zur Gruppe steckt im Teil hinter #.
  const wanted = event.request.mode === 'navigate' ? '/' : event.request;
  event.respondWith(caches.open(CACHE).then((cache) => cache.match(wanted)).then((hit) => hit || fetch(event.request)));
});
