// Кэш: оболочка приложения — сеть сначала; картинки — кэш сначала (работает без сети для уже виденного).
const SHELL = 'holst-shell-v13', IMG = 'holst-img-v2', MAX = 600;
const FILES = ['./', 'index.html', 'app.js', 'works.js', 'auto.js', 'images.js', 'gallery.js', 'viewer.js', 'photos.js', 'hires.js', 'plots.json', 'manifest.webmanifest', 'icon.svg', 'icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES))); self.skipWaiting(); });
// Старые кэши удаляем: в holst-img-v1 могли застрять неудачные ответы («слишком много запросов»)
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(ks => Promise.all(ks.filter(k => k !== SHELL && k !== IMG).map(k => caches.delete(k))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.hostname.endsWith('wikimedia.org')) {
    e.respondWith(caches.open(IMG).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      // Просим с CORS, чтобы видеть код ответа: кэшируем только настоящие картинки (200),
      // а не ошибки — иначе одна неудача («429, слишком много запросов») оставалась бы навсегда
      let r;
      try { r = await fetch(u.href, { mode: 'cors', credentials: 'omit' }); }
      catch (_) { return fetch(e.request); }
      // Крупные версии для зума не храним; остальное — не больше MAX последних картинок
      if (r.ok && !/\/(1920|3840)px-/.test(u.pathname)) {
        await c.put(e.request, r.clone());
        c.keys().then(ks => { for (const k of ks.slice(0, Math.max(0, ks.length - MAX))) c.delete(k); });
      }
      return r;
    }));
  } else if (u.origin === location.origin) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const cl = r.clone(); caches.open(SHELL).then(c => c.put(e.request, cl)); return r; })
      .catch(() => caches.match(e.request)));
  }
});
