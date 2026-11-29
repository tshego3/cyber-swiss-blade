/// <reference lib="webworker" />

interface PrecacheManifest {
  readonly version: string;
  readonly files: readonly string[];
  readonly lazy: readonly string[];
}

declare const self: ServiceWorkerGlobalScope;
declare const CSB_MANIFEST: PrecacheManifest;

const CACHE_PREFIX = 'csb-';
const CACHE_NAME = `${CACHE_PREFIX}${CSB_MANIFEST.version}`;
const SHELL_URL = new URL('./index.html', self.registration.scope).href;
const MATCH_OPTIONS: CacheQueryOptions = { ignoreVary: true };
// Large runtimes are cached on first use. Their names carry a content hash, so this cache outlives app versions.
const LAZY_CACHE_NAME = `${CACHE_PREFIX}lazy`;
const LAZY_URLS = new Set(CSB_MANIFEST.lazy.map(scopedUrl));

function scopedUrl(file: string): string {
  return new URL(file, self.registration.scope).href;
}

self.addEventListener('install', (event) => {
  const urls = CSB_MANIFEST.files.map(scopedUrl);
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(urls)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME && key !== LAZY_CACHE_NAME).map((key) => caches.delete(key))))
      .then(pruneLazyCache)
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') return event.respondWith(serveShell(request));
  event.respondWith(LAZY_URLS.has(request.url) ? cacheOnFirstUse(event) : cacheFirst(request));
});

async function pruneLazyCache(): Promise<void> {
  const cache = await caches.open(LAZY_CACHE_NAME);
  const stale = (await cache.keys()).filter((request) => !LAZY_URLS.has(request.url));
  await Promise.all(stale.map((request) => cache.delete(request)));
}

async function cacheOnFirstUse(event: FetchEvent): Promise<Response> {
  const cache = await caches.open(LAZY_CACHE_NAME);
  const cached = await cache.match(event.request.url, MATCH_OPTIONS);
  if (cached) return cached;
  const response = await fetch(event.request);
  if (response.status === 200) event.waitUntil(cache.put(event.request.url, response.clone()));
  return response;
}

async function serveShell(request: Request): Promise<Response> {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(SHELL_URL, MATCH_OPTIONS)) ?? fetch(request);
}

async function cacheFirst(request: Request): Promise<Response> {
  const cache = await caches.open(CACHE_NAME);
  return (await cache.match(request.url, MATCH_OPTIONS)) ?? fetch(request);
}
