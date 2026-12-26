// Gera sw.js com a lista de arquivos do jogo e uma versão tirada do conteúdo deles.
// Rode antes de publicar (npm run publicar já faz isso): sem versão nova, os celulares não atualizam.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const files = ['index.html', 'manifest.webmanifest'];
for (const dir of ['css', 'icons', 'js', 'vendor']) {
  for (const e of readdirSync(ROOT + dir, { recursive: true, withFileTypes: true })) {
    if (e.isFile() && /\.(css|js|bin|png)$/.test(e.name)) files.push(`${e.parentPath}/${e.name}`.slice(ROOT.length));
  }
}
files.sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(ROOT + f));
const version = hash.digest('hex').slice(0, 12);

writeFileSync(ROOT + 'sw.js', `// Gerado por tools/build-pwa.mjs. Não edite à mão.
const PREFIX = 'dinocaca-', CACHE = PREFIX + '${version}';
const FILES = ${JSON.stringify(files, null, 2)};

// A versão nova só entra em uso depois de baixada por inteiro.
self.addEventListener('install', (e) => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })));
  await self.skipWaiting();
})()));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX) && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = e.request.mode === 'navigate' ? 'index.html' : e.request;
    return (await cache.match(key, { ignoreSearch: true })) ?? fetch(e.request);
  })());
});
`);
console.log(`sw.js: ${files.length} arquivos, versão ${version}`);
