/**
 * System Intelligence service worker: caching only. `vite.config.ts` fills in the placeholders and writes it to `dist/sw.js`,
 * or serves it as `/sw.js` under `pnpm dev`, where nothing is cached and an edited worker takes over at once.
 *
 * A new release installs in the background and takes over once every tab / app window is closed
 * (no `skipWaiting`), so an open page never has its files swapped underneath it.
 * Anything not handled below (API calls, other origins, non-GET requests) goes to the network untouched.
 */
const DEV = __DEV__;
const VERSION = '__VERSION__';
const PRECACHE_URLS = __PRECACHE__;

const SHELL_CACHE = `si-shell-${VERSION}`; // the page and the build output, replaced on every release
const IMAGE_CACHE = 'si-images-v1'; // icons and logo, stale while revalidate

/** The static host answers unknown paths with index.html and status 200, so HTML never counts as an asset. */
const isAsset = (response) => response.ok && !(response.headers.get('content-type') ?? '').includes('text/html');

async function precache() {
  const cache = await caches.open(SHELL_CACHE);
  await Promise.all(PRECACHE_URLS.map(async (url) => {
    const response = await fetch(url, { cache: 'reload' });
    if (url === '/' ? !response.ok : !isAsset(response)) throw new Error(`Could not precache ${url}`);
    await cache.put(url, response);
  }));
}

async function removeOldCaches() {
  const current = [SHELL_CACHE, IMAGE_CACHE];
  const names = await caches.keys();
  await Promise.all(names.filter((n) => n.startsWith('si-') && !current.includes(n)).map((n) => caches.delete(n)));
}

/** Pages: network first; every route is the same single page, so offline they all get the cached one. */
async function page(request) {
  try {
    return await fetch(request);
  } catch (error) {
    const cached = await (await caches.open(SHELL_CACHE)).match('/', { ignoreVary: true });
    if (cached) return cached;
    throw error;
  }
}

async function fetchAndStore(request, cache) {
  const response = await fetch(request);
  // a failed write (e.g. storage quota) must not fail the request
  if (isAsset(response)) await cache.put(request, response.clone()).catch(() => {});
  return response;
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  return (await cache.match(request, { ignoreVary: true })) ?? fetchAndStore(request, cache);
}

async function staleWhileRevalidate(event, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(event.request, { ignoreVary: true });
  const fresh = fetchAndStore(event.request, cache);
  if (!cached) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return cached;
}

self.addEventListener('install', (event) => event.waitUntil(DEV ? self.skipWaiting() : precache()));
self.addEventListener('activate', (event) => event.waitUntil(removeOldCaches()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (DEV || request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') event.respondWith(page(request));
  else if (url.pathname.startsWith('/assets/')) event.respondWith(cacheFirst(request, SHELL_CACHE));
  else if (url.pathname.startsWith('/icons/') || url.pathname === '/logo.png') {
    event.respondWith(staleWhileRevalidate(event, IMAGE_CACHE));
  }
});
