/* 簿記1級 逆算表 — Service Worker
 * 変更を反映させたいときは CACHE の数字を上げる。それが唯一の更新スイッチ。 */
const CACHE = "boki1-v1";
const FONTS = "boki1-fonts-v1";

// アプリ本体。相対パスなので GitHub Pages のサブディレクトリでもそのまま動く。
const SHELL = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-512.png",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // 1つ失敗しても install 全体を落とさない
      .then((c) => Promise.allSettled(SHELL.map((u) => c.add(u))))
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== CACHE && k !== FONTS).map((k) => caches.delete(k)));
    if (self.registration.navigationPreload) {
      try { await self.registration.navigationPreload.enable(); } catch (_) {}
    }
    await self.clients.claim();
  })());
});

// ページから「今すぐ新しい版に入れ替えて」と言われたときだけ待機を解除する。
self.addEventListener("message", (e) => {
  if (e.data && e.data.type === "SKIP_WAITING") self.skipWaiting();
});

const isFont = (url) =>
  url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // GitHub API（同期）は絶対にキャッシュしない
  if (url.hostname === "api.github.com") return;

  // ページ遷移：ネット優先→失敗したらキャッシュ。更新がすぐ届き、圏外でも開ける。
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      try {
        const pre = await e.preloadResponse;
        if (pre) { (await caches.open(CACHE)).put("./index.html", pre.clone()); return pre; }
        const net = await fetch(req);
        (await caches.open(CACHE)).put("./index.html", net.clone());
        return net;
      } catch (_) {
        const c = await caches.open(CACHE);
        return (await c.match("./index.html")) || (await c.match("./")) || Response.error();
      }
    })());
    return;
  }

  // Google Fonts：キャッシュ優先＋裏で更新（初回オンライン後はオフラインでも本来の書体が出る）
  if (isFont(url)) {
    e.respondWith((async () => {
      const c = await caches.open(FONTS);
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
      return hit || (await net) || Response.error();
    })());
    return;
  }

  // 自分のところの静的ファイル：キャッシュ優先＋裏で更新
  if (url.origin === self.location.origin) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = await c.match(req);
      const net = fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => null);
      return hit || (await net) || Response.error();
    })());
  }
});
