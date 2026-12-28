// 차차차 서비스워커: 홈 화면 앱 설치용 + 자동 업데이트(2026-12-07).
// 화면 파일(html)은 항상 네트워크 먼저(브라우저 캐시 건너뜀) → 새 버전이 바로 보임. 오프라인이면 마지막 저장본.
// 나머지(js·이미지)는 브라우저 기본 처리(?v=N 주소로 새 버전을 받음). 기록(Drive)은 저장하지 않음.
const C = 'chachacha-html-v1';
const MINE = 'chachacha-'; // 이 앱 저장본의 앞이름. 주소가 같은 다른 앱의 저장본은 지우지 않음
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
