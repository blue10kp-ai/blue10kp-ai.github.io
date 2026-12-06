// 써줘 서비스워커 (설치용). 기준: app\_공통\설치준비.md
// - 화면 파일(html)은 네트워크 먼저, 못 받을 때만 저장본. embed(?embed=1)도 같은 규칙.
// - 구글 로그인·Drive·Gemini 등 다른 주소 요청은 가로채지 않음. 글·설정 데이터는 저장하지 않음(화면 코드만).
// - 새 버전이 오면 skipWaiting + clients.claim.
const CACHE = "sseojwo-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
const keyOf = (url) => { const u = new URL(url); return u.origin + u.pathname; };
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  if (new URL(req.url).origin !== self.location.origin) return;
  if (req.mode !== "navigate") return;
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(keyOf(req.url), copy)); }
      return res;
    }).catch(() => caches.match(keyOf(req.url)).then((r) => r || Response.error()))
  );
});
