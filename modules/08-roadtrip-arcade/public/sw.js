// Gets the newest game when there is signal. With none, or a slow one, opens the saved copy.
const CACHE = 'roadtrip-arcade', FILES = ['./', './manifest.webmanifest', './icon-192.png', './icon-512.png'], WAIT = 2500;
let updating = false;
self.addEventListener('install', e => { updating = !!self.registration.active; self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); });
// Replacing an older worker reloads open pages once, because that worker showed them its old copy. Runs are saved first.
self.addEventListener('activate', e => e.waitUntil(self.clients.claim().then(async () => {
  if (updating) for (const page of await self.clients.matchAll({ type: 'window' })) page.navigate(page.url).catch(() => {});
})));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  const answer = caches.open(CACHE).then(async c => {
    const saved = await c.match(key);
    const fresh = fetch(e.request).then(async r => { if (r.ok) await c.put(key, r.clone()); return r; });
    if (!saved) return { fresh, reply: fresh };
    const late = new Promise(done => setTimeout(done, WAIT, saved));
    return { fresh, reply: Promise.race([fresh.then(r => r.ok ? r : saved, () => saved), late]) };
  });
  e.waitUntil(answer.then(a => a.fresh).catch(() => {}));
  e.respondWith(answer.then(a => a.reply));
});
