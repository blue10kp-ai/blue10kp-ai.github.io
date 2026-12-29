// 쉽다보험금청구 서비스워커: 앱 설치용 + 자동 업데이트.
// 화면 파일(html)은 항상 네트워크 먼저 → 새 버전이 바로 보임. 오프라인이면 마지막 저장본.
// 다른 주소(PDF·글자 읽기 도구)는 가로채지 않음. 고객 서류는 저장하지 않음.
const C = 'easyclaim-html-v23';
const MINE = 'easyclaim-'; // 같은 주소의 다른 앱(신한FC 등) 저장본은 지우지 않음
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(MINE) && k !== C) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  const isHtml = r.mode === 'navigate' || /\/$|\.html$/.test(new URL(r.url).pathname);
  if (!isHtml) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(r, { cache: 'no-store' });
      if (res.ok && r.mode === 'navigate') { const c = await caches.open(C); c.put(r.url.split('?')[0].split('#')[0], res.clone()); }
      return res;
    } catch (x) {
      const hit = await caches.match(r.url.split('?')[0].split('#')[0]);
      return hit || Response.error();
    }
  })());
});
