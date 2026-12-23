// 앱 화면 파일을 저장해 두고, 인터넷이 끊겨도 화면이 열리게 한다.
// 같은 사이트 파일은 항상 새 버전을 먼저 받고(network-first), 실패하면 저장본을 쓴다.
// 장소 검색(Photon)과 지도 이미지(OpenStreetMap)는 저장하지 않는다.
const CACHE = 'dongseon-shell-v2';
const SHELL = [
  './', 'index.html', 'style.css', 'app.js', 'route-engine.js', 'place-provider.js', 'map-view.js', 'config.js', 'kakao-loader.js',
  'manifest.webmanifest', 'vendor/leaflet/leaflet-src.esm.js', 'vendor/leaflet/leaflet.css',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('dongseon-') && key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then(cache => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, {ignoreSearch: true})
        .then(hit => hit || (request.mode === 'navigate' ? caches.match('index.html') : Response.error())))
  );
});
