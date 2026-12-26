// Gerado por tools/build-pwa.mjs. Não edite à mão.
const PREFIX = 'dinocaca-', CACHE = PREFIX + '84a546b7a9b4';
const FILES = [
  "css/style.css",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "index.html",
  "js/ai.js",
  "js/audio.js",
  "js/config.js",
  "js/darts.js",
  "js/dinos.js",
  "js/dinos/alossauro.bin",
  "js/dinos/barionix.bin",
  "js/dinos/brontossauro.bin",
  "js/dinos/carnotauro.bin",
  "js/dinos/compsognato.bin",
  "js/dinos/espinossauro.bin",
  "js/dinos/estegossauro.bin",
  "js/dinos/giganotossauro.bin",
  "js/dinos/parasauro.bin",
  "js/dinos/trex.bin",
  "js/dinos/triceratopes.bin",
  "js/dinos/velociraptor.bin",
  "js/effects.js",
  "js/entities.js",
  "js/input.js",
  "js/lens.js",
  "js/lightning.js",
  "js/lights.js",
  "js/main.js",
  "js/models.js",
  "js/modes/dino.js",
  "js/modes/human.js",
  "js/modes/match.js",
  "js/quake.js",
  "js/rain.js",
  "js/rig.js",
  "js/rules.js",
  "js/save.js",
  "js/sky.js",
  "js/terrain.js",
  "js/textures.js",
  "js/ui.js",
  "js/weather.js",
  "js/world.js",
  "manifest.webmanifest",
  "vendor/three.core.js",
  "vendor/three.module.js"
];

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
