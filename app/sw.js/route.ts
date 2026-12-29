import { BASE_PATH } from "@/lib/base-path";

export const dynamic = "force-dynamic";

/** Service Worker：仅处理离线兜底与轻量静态资源缓存，不拦截答题/提交接口 */
export function GET() {
  const body = `const BASE = ${JSON.stringify(BASE_PATH)};
const CACHE = "kids-coding-shell-v1";
const OFFLINE_URL = BASE + "/offline.html";
const PRECACHE = [
  OFFLINE_URL,
  BASE + "/manifest.webmanifest",
  BASE + "/icons/icon-192.png",
  BASE + "/icons/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.all(
          PRECACHE.map(async (url) => {
            try {
              const res = await fetch(url, { cache: "reload" });
              if (res.ok) await cache.put(url, res);
            } catch {
              // 单个资源失败不阻断安装
            }
          }),
        ),
      )
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith(BASE + "/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE);
        const offline = await cache.match(OFFLINE_URL);
        if (offline) return offline;
        return new Response(
          '<!doctype html><meta charset="utf-8"><title>离线中</title><p style="font-family:system-ui;padding:24px">当前处于离线状态，请联网后重试。</p>',
          { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
        );
      }),
    );
    return;
  }

  if (
    url.pathname === OFFLINE_URL ||
    url.pathname === BASE + "/manifest.webmanifest" ||
    url.pathname.startsWith(BASE + "/icons/")
  ) {
    event.respondWith(
      caches.match(req).then((hit) => {
        if (hit) return hit;
        return fetch(req).then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then((cache) => cache.put(req, clone));
          }
          return res;
        });
      }),
    );
  }
});
`;
  return new Response(body, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache",
      "Service-Worker-Allowed": BASE_PATH || "/",
    },
  });
}
