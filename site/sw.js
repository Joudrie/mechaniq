// Lets Mechaniq open with no signal. When the network answers in time it always wins, so updates show up on the next open.
// Never touches NHTSA or Claude. To retire it, publish a sw.js that deletes the caches and unregisters itself.
const CACHE = 'mechaniq-1', WAIT = 4000;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// A page is only kept once every file it asks for by version is here too, so an old page never meets a new file.
async function savePage(cache, res, key) {
  const copy = res.clone(), need = [...(await res.clone().text()).matchAll(/from '(\.\/[^']+\?v=[^']+)'/g)].map(m => new URL(m[1], key).href);
  for (const url of need) if (!await cache.match(url)) { const r = await fetch(url); if (!r.ok) throw new Error(url); await cache.put(url, r); }
  await cache.put(key, copy);
  for (const r of await cache.keys()) {
    const u = new URL(r.url);
    if (u.searchParams.has('v') && need.some(n => new URL(n).pathname === u.pathname) && !need.includes(r.url)) await cache.delete(r);
  }
}
async function page(e, u) {
  const cache = await caches.open(CACHE), key = u.origin + u.pathname.replace(/index\.html$/, ''), old = await cache.match(key);
  const fresh = fetch(key, { cache: 'no-cache' }).then(async res => {
    if (res.redirected) return Response.redirect(res.url);
    if (res.ok) await savePage(cache, res, key).catch(err => { if (old) throw err; });
    return res;
  });
  e.waitUntil(fresh.catch(() => {}));
  if (!old) return fresh;
  return Promise.race([fresh.then(r => r.ok || r.type === 'opaqueredirect' ? r : old), sleep(WAIT).then(() => old)]).catch(() => old);
}
async function networkFirst(e) {
  const cache = await caches.open(CACHE), old = await cache.match(e.request);
  const fresh = fetch(e.request).then(async r => { if (r.ok) await cache.put(e.request, r.clone()); return r; });
  e.waitUntil(fresh.catch(() => {}));
  return old ? Promise.race([fresh, sleep(WAIT).then(() => old)]).catch(() => old) : fresh;
}
async function cacheFirst(e) {
  const cache = await caches.open(CACHE), old = await cache.match(e.request); if (old) return old;
  const r = await fetch(e.request); if (r.ok || r.type === 'opaque') await cache.put(e.request, r.clone()); return r;
}

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE), home = new URL('./', self.location).href;
    await savePage(cache, await fetch(home, { cache: 'no-cache' }), home);
    await Promise.all(['manifest.webmanifest', 'icon-192.png', 'rates.json'].map(f => cache.add(f).catch(() => {})));
  })());
});
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('mechaniq-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.searchParams.has('ping')) return;
  if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') e.respondWith(cacheFirst(e));
  else if (u.origin !== self.location.origin) return;
  else if (e.request.mode === 'navigate') e.respondWith(page(e, u));
  else e.respondWith(u.searchParams.has('v') ? cacheFirst(e) : networkFirst(e));
});
