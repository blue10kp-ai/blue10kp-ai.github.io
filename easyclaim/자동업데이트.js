/* 자동업데이트.js — 모든 앱 공통: 새 버전이 배포되면 앱이 알아서 새로 불러옴 (신한FC v790·v794·v813 방식)
   2026-12-07 사용자 지시(프팀장 창): "모든 앱이 신한FC처럼 업데이트 내용이 있으면 자동으로 업데이트 되게 하고, 새로 만들어지는 앱도 모두 그렇게 기본으로 만들어"

   준비(앱마다):
     1. index.html <head>에 <meta name="app-version" content="N"> — 배포할 때마다 N을 하나 올린다(js·css의 ?v=N도 같이).
     2. <script src="자동업데이트.js?v=1"></script> 를 앱 스크립트보다 먼저.
     3. 앱 시작 뒤 한 번:
          AutoUpdate.start({
            isBusy: () => 수정 중이거나 저장 중이면 true,   // 없으면 입력칸에 쓰는 중만 봄
            save: () => 지금 보던 화면·스크롤을 sessionStorage에 적기, // 새로 열린 뒤 그 자리로(앱이 읽어 복원)
            toast: (msg) => 앱의 안내 띠,                 // 없으면 조용히
          });
   동작:
     - 앱이 다시 보일 때(최소 1분 간격)와 보이는 동안 10분마다 서버 index.html의 app-version을 확인.
     - 다시 보일 때 새 버전이면: 안내("새 버전으로 바꿉니다") 후 1.2초 뒤 새로 불러옴. 로그인은 그대로(공통 출입증).
     - 쓰는 도중(10분 확인)에 찾으면: 바로 바꾸지 않고 1분 동안 손대지 않을 때나 앱을 다시 열 때 바꿈.
     - 입력칸에 쓰는 중이거나 isBusy()가 true면 끝날 때까지 5초마다 미룸. 말만해요 안(?embed=1)에서는 말만해요가 맡으므로 끔.
   서비스워커: 화면 파일(html)은 네트워크 먼저, js·css는 ?v=N 주소로 저장본(신한FC sw.js와 같게). 그래야 새 버전이 바로 보인다. */
(function (g) {
  function verOf(doc) {
    var m = doc.querySelector('meta[name="app-version"]');
    return m ? String(m.getAttribute("content") || "").trim() : "";
  }
  function start(opt) {
    opt = opt || {};
    var CUR = verOf(document);
    if (!CUR || /[?&]embed=1/.test(location.search) || g.__autoUpdateOn) return;
    g.__autoUpdateOn = true;
    var last = 0, pending = false, soft = false, lastTouch = Date.now();
    var busy = function () {
      try {
        if (opt.isBusy && opt.isBusy()) return true;
        var a = document.activeElement;
        return !!(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "button") || !!(a && a.isContentEditable);
      } catch (e) { return false; }
    };
    var go = function () {
      if (busy()) { setTimeout(go, 5000); return; }
      try { opt.save && opt.save(); } catch (e) {}
      try { opt.toast && opt.toast("새 버전으로 바꿉니다"); } catch (e) {}
      setTimeout(function () { location.reload(); }, 1200);
    };
    ["pointerdown", "keydown", "scroll", "touchstart"].forEach(function (t) {
      addEventListener(t, function () { lastTouch = Date.now(); }, { passive: true, capture: true });
    });
    var idleGo = function () { if (Date.now() - lastTouch >= 60000) go(); else setTimeout(idleGo, 15000); };
    var check = async function (force, quiet) {
      if (soft && !quiet) { soft = false; go(); return; }
      if (pending || document.hidden || !navigator.onLine) return;
      if (!force && Date.now() - last < 60000) return;
      last = Date.now();
      try {
        var r = await fetch("index.html?vc=" + Date.now(), { cache: "no-store" });
        if (!r.ok) return;
        var html = await r.text();
        var m = html.match(/<meta\s+name=["']app-version["']\s+content=["']([^"']+)["']/i);
        if (!m || m[1] === CUR || !(+m[1] > +CUR || isNaN(+m[1]))) return;
        pending = true;
        if (quiet) { soft = true; idleGo(); } else go();
      } catch (e) { /* 다음에 다시 */ }
    };
    document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });
    addEventListener("focus", function () { check(); });
    setInterval(function () { check(true, true); }, 600000);
  }
  g.AutoUpdate = { start: start, version: function () { return verOf(document); } };
})(window);
