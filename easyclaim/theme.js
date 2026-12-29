/* theme.js — 다크·라이트. 화면을 그리기 전에 정하려고 head에서 바로 부름(defer 아님). 기본은 다크, 고른 값은 이 PC에만 둠 */
(function () {
  "use strict";
  const K = "easyclaim.theme", R = document.documentElement;
  const read = () => { try { return localStorage.getItem(K) === "light" ? "light" : "dark"; } catch (e) { return "dark"; } };
  function paint(t) {
    R.dataset.theme = t; document.querySelector('meta[name="theme-color"]').content = t === "light" ? "#F3F4F7" : "#0F1217";
    const b = document.getElementById("thB"); if (b) { b.title = t === "light" ? "다크로 보기" : "라이트로 보기"; b.setAttribute("aria-label", b.title); }
  }
  paint(read());
  document.addEventListener("DOMContentLoaded", () => {
    paint(R.dataset.theme);
    document.getElementById("thB").addEventListener("click", () => { const t = R.dataset.theme === "light" ? "dark" : "light"; try { localStorage.setItem(K, t); } catch (e) { /* 이번 창에서만 */ } paint(t); });
  });
})();
