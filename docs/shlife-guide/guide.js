// 설명 찾기와, 지금 보는 묶음을 아래 메뉴에 표시하기. 이 파일이 없어도 글은 모두 읽힌다
"use strict";
(() => {
  const groups = [...document.querySelectorAll(".group")], links = [...document.querySelectorAll(".menu a")], find = document.getElementById("find"), none = document.getElementById("none");
  const flat = (s) => s.toLowerCase().replace(/[\s[\]]/g, "");
  const items = [...document.querySelectorAll("details")].map((el) => ({ el, text: flat(el.textContent + (el.dataset.also || "")) }));
  let before = null; // 찾기 전에 펼쳐 둔 것
  find.addEventListener("input", () => {
    const words = find.value.trim().split(/\s+/).map(flat).filter(Boolean), on = words.length > 0;
    if (on && !before) before = new Set(items.filter((i) => i.el.open).map((i) => i.el));
    for (const { el, text } of items) { const hit = words.every((w) => text.includes(w)); el.hidden = !hit; el.open = on ? hit : !!before && before.has(el); }
    if (!on) before = null;
    for (const g of groups) g.hidden = !g.querySelector("details:not([hidden])");
    none.hidden = groups.some((g) => !g.hidden); none.firstElementChild.textContent = `"${find.value.trim()}"에 맞는 설명이 없습니다.`;
    if (on) scrollTo({ top: 0, behavior: "instant" });
    mark();
  });
  const clear = () => { if (find.value) { find.value = ""; find.dispatchEvent(new Event("input")); } };
  links.forEach((a) => a.addEventListener("click", clear)); none.querySelector("button").addEventListener("click", clear);
  function mark() {
    const shown = groups.filter((g) => !g.hidden), end = innerHeight + scrollY >= document.documentElement.scrollHeight - 2 && scrollY > 0;
    const now = end ? shown.at(-1) : shown.filter((g) => g.getBoundingClientRect().top <= 130).at(-1) || shown[0];
    links.forEach((a) => (now && a.hash === "#" + (now.dataset.menu || now.id) ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
  }
  addEventListener("scroll", mark, { passive: true }); addEventListener("resize", mark); mark();
})();
