/* sw.js — 玄机 PWA Service Worker
 * ------------------------------------------------------------------
 * 缓存策略：
 *  1) 核心资源（HTML/CSS/JS + 基础库 data-core.js 171KB）安装期预缓存
 *     → 首次访问后即可离线打开首页与基础功能
 *  2) 大分片（data-dream.js 4MB / data-cases.js 4.4MB）不预缓存
 *     → 用户进入解梦/案例时按需下载，用过一次后自动进缓存，之后离线可用
 *     → 避免首次安装就吃掉 8.5MB 流量
 *  3) 静态资源：stale-while-revalidate（先给缓存秒开，后台静默更新）
 *  4) /api/*：网络优先，离线时回退上次缓存（有后端也能离线看旧数据）
 *  5) 导航请求：网络优先，断网兜底回 index.html
 * 升级：修改 VERSION 即触发旧缓存清理与重新预缓存
 * ------------------------------------------------------------------ */
const VERSION = 'v10';
const CACHE = 'xuanxue-' + VERSION;

// 安装期预缓存（离线首屏必需；不含 4MB 级大分片）
const CORE = [
  './', './index.html', './css/style.css',
  './js/bazi.js', './js/reasoning.js', './js/najia.js', './js/mbti.js', './js/wuge.js', './js/app.js',
  './js/install.js',
  './js/data-core.js',
  './manifest.json', './icon.svg', './icon-192.png', './icon-512.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE))
      .catch((err) => console.warn('[SW] 预缓存部分失败：', err && err.message))
      .then(() => self.skipWaiting())   // 单个资源失败也不阻塞安装
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// 先返回缓存（快），同时后台静默更新；无缓存则等网络
async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  const network = fetch(req)
    .then((resp) => {
      if (resp && resp.ok) cache.put(req, resp.clone()).catch(() => {});
      return resp;
    })
    .catch(() => null);
  if (hit) return hit;                       // 后台更新不阻塞
  const resp = await network;
  return resp || new Response('', { status: 504, statusText: 'Offline' });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   // CDN / 外部资源不拦截

  // 导航：网络优先，断网回首页
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).catch(() =>
        caches.match('./index.html').then((r) => r || caches.match('./'))
      )
    );
    return;
  }

  // 接口：网络优先，离线回退缓存（无缓存时返回空对象，前端不崩溃）
  if (url.pathname.startsWith('/api/')) {
    e.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return resp;
        })
        .catch(() => caches.match(req).then((r) => r ||
          new Response('{}', { status: 503, headers: { 'Content-Type': 'application/json' } })
        ))
    );
    return;
  }

  // 静态资源（含按需的分片数据）：stale-while-revalidate
  e.respondWith(staleWhileRevalidate(req));
});

// 支持页面主动跳过等待（配合安装引导的"有新版本"提示）
self.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'SKIP_WAITING') self.skipWaiting();
});
