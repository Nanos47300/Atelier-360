import { createHash } from 'node:crypto';
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url);
const assets = (await readdir(new URL('assets/', dist))).sort();
const files = [
  'index.html', 'manifest.webmanifest', 'atelier-192.png', 'atelier-512.png',
  ...assets.map(name => join('assets', name).replaceAll('\\', '/')),
];

const hash = createHash('sha256');
for (const file of files) {
  hash.update(file);
  hash.update(await readFile(new URL(file, dist)));
}

const worker = `
const cachePrefix = 'atelier360:' + self.registration.scope + ':';
const cacheName = cachePrefix + '${hash.digest('hex').slice(0, 16)}';
const indexUrl = new URL('index.html', self.registration.scope).href;
const files = new Set(${JSON.stringify(files)}.map(file =>
  new URL(file, self.registration.scope).href
));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll([...files].map(url => new Request(url, { cache: 'reload' })))
  ));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith(cachePrefix) && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin) return;

  const appPage = event.request.mode === 'navigate' &&
    (url.pathname === scope.pathname || url.pathname === new URL(indexUrl).pathname);
  const key = appPage ? indexUrl : url.href;
  if (!files.has(key)) return;

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(key)) || fetch(event.request);
  })());
});
`;
await writeFile(new URL('sw.js', dist), worker);
