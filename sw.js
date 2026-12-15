// Service Worker: офлайн-кэш приложения. Версия меняется при каждом релизе.
const CACHE = 'fitness-v10';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/app.css',
  './js/app.js', './js/db.js', './js/util.js', './js/excel.js', './js/icons.js',
  './js/views/dashboard.js', './js/views/nutrition.js', './js/views/workout.js',
  './js/views/workouts-list.js', './js/views/progress.js', './js/views/daylog.js',
  './js/views/goals.js', './js/views/exercises.js', './js/views/export.js', './js/views/settings.js',
  './vendor/dexie.min.js', './vendor/chart.umd.js', './vendor/exceljs.min.js',
  './fonts/golos-400-la.woff2', './fonts/golos-400-cy.woff2',
  './fonts/golos-500-la.woff2', './fonts/golos-500-cy.woff2',
  './fonts/golos-600-la.woff2', './fonts/golos-600-cy.woff2',
  './fonts/jbmono-400-la.woff2', './fonts/jbmono-400-cy.woff2',
  './fonts/jbmono-500-la.woff2', './fonts/jbmono-500-cy.woff2',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

const isStaticAsset = url =>
  url.pathname.startsWith(new URL('.', self.registration.scope).pathname) &&
  /\.(png|ico|svg|woff2?|js|css|webmanifest)$/.test(url.pathname);

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin) return;

  // Код приложения (html/js/css): сеть в приоритете — обновления подхватываются сразу,
  // офлайн — отдаётся кэш. Тяжёлые библиотеки и иконки: кэш в приоритете.
  const cacheFirst = url.pathname.includes('/vendor/') || /\.(png|ico|svg|woff2?)$/.test(url.pathname);

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (cacheFirst) {
      const cached = await cache.match(e.request);
      if (cached) return cached;
      const net = await fetch(e.request).catch(() => null);
      if (net && net.ok) cache.put(e.request, net.clone());
      return net || cache.match(e.request) || new Response('', { status: 504 });
    }
    // network-first
    try {
      const net = await fetch(e.request);
      if (net && net.ok) cache.put(e.request, net.clone());
      return net;
    } catch {
      const cached = await cache.match(e.request, { ignoreSearch: url.pathname.endsWith('/') || e.request.mode === 'navigate' });
      if (cached) return cached;
      if (e.request.mode === 'navigate') {
        return (await cache.match('./index.html')) || (await cache.match('./')) ||
          new Response('Офлайн и нет кэша', { status: 503 });
      }
      return new Response('Офлайн и нет в кэше', { status: 503 });
    }
  })());
});
