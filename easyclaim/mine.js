/* mine.js — 화면 바꾸기(View)와 내 기록: 내가 만든 청구서 목록, 이 PC의 저장 폴더에 있는 PDF 열기 */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id), esc = (t) => String(t == null ? "" : t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const vs = []; let now = "";
  window.View = {
    add(id, btn, title, on) { vs.push({ id, btn, title, on }); $(btn).addEventListener("click", () => View.show(now === id ? "" : id)); },
    show(id) { now = id; for (const v of vs) { $(v.id).hidden = v.id !== id; $(v.btn).textContent = v.id === id ? "뒤로" : v.title; } $("work").hidden = $("foot").hidden = !!id; const v = vs.find((x) => x.id === id); $("ttl").textContent = v ? v.title : "쉽다보험금청구"; scrollTo(0, 0); if (v) v.on(); }
  };
  // 저장 폴더: 다운로드 안의 폴더를 한 번 연결해 두고 거기에 저장하고 거기서 연다(크롬·엣지). 어느 폴더인지는 이 PC에만 적어 둠
  const db = (m, fn) => new Promise((ok, no) => { const q = indexedDB.open("easyclaim", 1); q.onupgradeneeded = () => q.result.createObjectStore("kv"); q.onerror = () => no(q.error); q.onsuccess = () => { const t = q.result.transaction("kv", m), r = fn(t.objectStore("kv")); t.oncomplete = () => { ok(r.result); q.result.close(); }; t.onerror = () => no(t.error); }; });
  let H = null; const can = () => !!window.showDirectoryPicker, me = () => window.__email;
  const paint = () => { $("fdN").textContent = H ? H.name : "다운로드"; $("fdN").title = H ? "직접 고른 폴더. 브라우저가 전체 경로는 알려 주지 않습니다" : "내 PC > 다운로드"; $("fdB").hidden = !can(); $("fdR").hidden = !H; };
  window.Folder = {
    kv: (k, v) => (v === undefined ? db("readonly", (s) => s.get(k)) : db("readwrite", (s) => s.put(v, k))),
    async pick() {
      if (!can()) { alert("이 브라우저에서는 저장 폴더를 연결할 수 없습니다. 크롬이나 엣지에서 열어 주세요"); return null; }
      if (!H && !confirm("다음 창에서 PDF를 저장할 폴더를 골라 주세요. 예: 다운로드 안에 '보험금청구서' 폴더를 새로 만들어 고르기\n(다운로드 폴더 자체는 브라우저가 막아서 고를 수 없습니다)\n\n앞으로 만든 PDF가 이 폴더에 저장됩니다.")) return null;
      try { H = await showDirectoryPicker({ id: "claim", mode: "readwrite", startIn: "downloads" }); } catch (e) { return null; }
      try { await db("readwrite", (s) => s.put(H, "folder:" + me())); } catch (e) { /* 이번 창에서만 씀 */ } paint(); window.__toast(`저장 위치를 ${H.name} 폴더로 바꿨습니다`); return H;
    },
    async allowed() { if (!H) return null; const o = { mode: "readwrite" }; return (await H.queryPermission(o)) === "granted" || (await H.requestPermission(o)) === "granted" ? H : null; },
    async need() { if (!H) return Folder.pick(); const h = await Folder.allowed(); if (!h) window.__toast("저장 폴더를 쓰도록 허용해야 열 수 있습니다"); return h; },
    async freeName(h, name, used) { for (let i = 1; ; i++) { const n = i === 1 ? name : name.replace(/\.pdf$/, ` (${i}).pdf`); if (used.includes(n)) continue; try { await h.getFileHandle(n); } catch (e) { if (e.name === "NotFoundError") return n; throw e; } } },
    async write(h, name, blob) { const w = await (await h.getFileHandle(name, { create: true })).createWritable(); await w.write(blob); await w.close(); },
    async same(h, name, blob) { try { const f = await (await h.getFileHandle(name)).getFile(); if (f.size !== blob.size) return false; const [a, b] = (await Promise.all([f.arrayBuffer(), blob.arrayBuffer()])).map((x) => new Uint8Array(x)); return a.every((v, i) => v === b[i]); } catch (e) { return false; } } // 저장된 파일이 만든 것과 똑같은지
  };
  $("fdB").addEventListener("click", () => Folder.pick()); $("fdR").addEventListener("click", async () => { H = null; paint(); try { await db("readwrite", (s) => s.delete("folder:" + me())); } catch (e) { /* 이번 창에서만 */ } window.__toast("저장 위치를 다운로드로 되돌렸습니다"); }); paint(); db("readonly", (s) => s.get("folder:" + me())).then((h) => { if (h) { H = h; paint(); } }).catch(() => {});
  const M = $("mine"), ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const FROM = { "이번 달": () => ymd(new Date()).slice(0, 8) + "01", "3개월": () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 2); return ymd(d); }, 전체: () => "" };
  let per = "3개월", find = "", so = [0, -1], L = null, err = "", no = 0;
  async function get() { const my = ++no; err = ""; draw(true); try { const r = await Usage.ask({ a: "mine", from: FROM[per]() }); if (my === no) L = r.log; } catch (e) { err = e.message; } if (my === no) draw(); }
  function draw(busy) {
    M.innerHTML = `<section><div class="at">${Object.keys(FROM).map((k) => `<button type="button" class="b${k === per ? " on" : ""}" data-per="${k}">${k}</button>`).join("")}<input class="inp" id="mF" style="width:220px" placeholder="고객 이름, 보험사, 치료" value="${esc(find)}" autocomplete="off" aria-label="찾기"><span class="sp"></span><span class="note" style="margin:0" id="mC"></span><button type="button" class="b ic" data-re aria-label="목록 새로고침" title="목록 새로고침">${$("reB").innerHTML}</button></div>${err ? `<div class="er">${esc(err)}</div>` : ""}<div id="mT" style="margin-top:12px"></div></section>`; list(busy);
  }
  function list(busy) {
    const f = find.replace(/\s/g, ""), l = (L || []).filter((r) => !f || (r[1] + r[2] + r[4] + (r[5] || "") + (r[8] ? r[8][1] + r[8][2] : "")).replace(/\s/g, "").includes(f)).sort((a, b) => (typeof a[so[0]] === "number" ? a[so[0]] - b[so[0]] : String(a[so[0]]).localeCompare(String(b[so[0]]), "ko")) * so[1] || b[0].localeCompare(a[0])), s = l.slice(0, 300);
    $("mC").textContent = busy ? "불러오는 중" : `${l.length}건${l.length > 300 ? " 중 300건 보임" : ""}`;
    const th = (i, t, c) => `<th class="${c || ""}${so[0] === i ? " s" : ""}"><button type="button" data-so="${i}">${t}${so[0] === i ? (so[1] > 0 ? " ↑" : " ↓") : ""}</button></th>`;
    $("mT").innerHTML = s.length ? `<table><thead><tr>${th(0, "만든 때")}${th(1, "고객")}${th(2, "보험사")}${th(3, "쪽", "n")}${th(5, "치료 내용", "trt")}<th style="padding-left:24px">파일</th><th></th></tr></thead><tbody>${s.map((r) => `<tr><td class="nw">${esc(r[0].slice(0, 16))}</td><td class="nw">${CustMatch.cell(r[1] || "청구서만", r[8])}</td><td>${esc(r[2] || "서류만")}</td><td class="n">${r[3]}</td><td class="trt">${esc(r[5] || "")}</td><td style="padding-left:24px">${esc(r[4])}</td><td class="nw n">${CustMatch.can() && r[6] ? `<button type="button" class="b" data-m="${L.indexOf(r)}">${r[8] ? "매칭 바꾸기" : "고객 매칭"}</button> ` : ""}<button type="button" class="b" data-o="${L.indexOf(r)}">열기</button></td></tr>`).join("")}</tbody></table>` : busy ? "" : `<p class="note">${L && L.length ? "맞는 기록이 없습니다" : "이 기간에 만든 청구서가 없습니다"}</p>`;
  }
  async function open1(r) {
    try { const h = await Folder.need(); if (!h) return; let f; try { f = await (await h.getFileHandle(r[4])).getFile(); } catch (e) { if (e.name === "NotFoundError" || e.name === "TypeError") return alert(`파일이 없습니다\n\n${r[4]}\n'${h.name}' 폴더에서 지웠거나 이름을 바꿨거나, 다른 PC나 다른 폴더에 저장한 파일입니다`); throw e; }
      if (!window.open(URL.createObjectURL(f), "_blank")) window.__toast("새 탭이 막혔습니다. 팝업을 허용해 주세요");
    } catch (e) { window.__toast(e.message || "파일을 열지 못했습니다"); }
  }
  M.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset; if (d.per) { per = d.per; get(); } else if (d.re != null) get(); else if (d.so) { const i = +d.so; so = so[0] === i ? [i, -so[1]] : [i, i === 0 || i === 3 ? -1 : 1]; list(); } else if (d.o) open1(L[+d.o]); else if (d.m) { const r = L[+d.m]; CustMatch.open({ job: r[6], i: r[7], at: r[0], name: r[1], link: r[8] }, (k) => { r[8] = k; list(); }); } });
  M.addEventListener("input", (e) => { if (e.target.id === "mF") { find = e.target.value; list(); } });
  View.add("mine", "mnBtn", "내 기록", get);
})();
