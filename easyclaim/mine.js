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
  // 받아 둔 기록(C)은 화면이 열려 있는 동안 메모리에만 둠(고객 이름이 있어 PC에 남기지 않음). "이번 달"은 "3개월"에서 골라 보임
  // ver: 청구서를 만들 때마다 올라감. 그 전에 물은 답은 방금 만든 것이 빠졌을 수 있어 다시 받음. fix: 늦게 온 옛 답이 방금 고친 매칭을 되돌리지 않게 함
  let canDel = false, per = "3개월", find = "", so = [0, -1], err = "", ver = 0, seq = 0; const C = {}, run = {}, fix = new Map();
  const key = () => (per === "전체" ? per : "3개월"), idOf = (r) => (r[6] ? `${r[6]}|${r[7]}` : `${r[0]}|${r[4]}`), on = () => !M.hidden, rows = () => { const c = C[key()], f = FROM[per](); return c ? c.log.filter((r) => r[0] >= f) : null; }, find1 = (id) => (rows() || []).find((r) => idOf(r) === id);
  const wipe = () => { for (const k in C) delete C[k]; fix.clear(); };
  function load(k, force) { // 받는 중이면 새로 묻지 않고 그 답을 함께 씀(그 뒤에 청구서를 만들었거나 새로고침을 누르면 새로 물음)
    if (run[k] && run[k].ver === ver && !force) return run[k].p; const me = { ver, at: ++seq }; run[k] = me;
    me.p = Usage.ask({ a: "mine", from: FROM[k]() }).then((r) => {
      canDel = !!r.del; if (C[k] && C[k].at > me.at) return; for (const x of r.log) { const f = fix.get(idOf(x)); if (f && f.at > me.at && !f.gone) { x[8] = f.link; x[9] = f.in; } } r.log = r.log.filter((x) => !(fix.get(idOf(x)) || {}).gone);
      const old = C[k]; C[k] = { log: r.log, at: me.at, ver: me.ver }; if (on() && key() === k) { const same = old && old.ver === ver && JSON.stringify(old.log) === JSON.stringify(r.log) && !err; err = ""; say(); if (!same) list(); }
    }, (e) => { if (e.why === "block" || e.why === "wait") wipe(); throw e; }).finally(() => { if (run[k] === me) delete run[k]; if (on() && key() === k) say(); });
    return me.p;
  }
  const fail = (k) => (e) => { console.warn("내 기록", e); if (on() && key() === k) { err = e.message; say(); list(); } };
  function get(force) { err = ""; const k = key(), p = load(k, force === true); force === true ? say() : draw(); p.catch(fail(k)); }
  window.Mine = {
    pre() { if (!C["3개월"] && !run["3개월"]) load("3개월").catch((e) => console.warn("내 기록 미리 받기", e)); }, // 실패하면 조용히 두고 누를 때 다시 받음
    stale() { ver++; if (on()) say(); }, // 청구서를 만들어 기록을 보내는 중
    fresh() { ver++; const k = on() ? key() : "3개월"; if (C[k] || run[k]) load(k).catch(on() ? fail(k) : (e) => console.warn("내 기록", e)); } // 기록이 서버에 저장됨
  };
  function say() { // 건수와 알림만 고침(찾기 칸은 건드리지 않음)
    const c = C[key()], b = (!c || c.ver !== ver || (run[key()] && run[key()].show)) && !err; if (!$("mC")) return; $("mC").textContent = b ? "불러오는 중" : cnt; $("mE").innerHTML = err ? `<div class="er">${esc(err)}</div>` : "";
  }
  let cnt = "";
  function draw() {
    M.innerHTML = `<section><div class="at">${Object.keys(FROM).map((k) => `<button type="button" class="b${k === per ? " on" : ""}" data-per="${k}">${k}</button>`).join("")}<input class="inp" id="mF" style="width:220px" placeholder="고객 이름, 보험사, 치료" value="${esc(find)}" autocomplete="off" aria-label="찾기"><span class="sp"></span><span class="note" style="margin:0" id="mC"></span><button type="button" class="b ic" data-re aria-label="목록 새로고침" title="목록 새로고침">${$("reB").innerHTML}</button></div><div id="mE"></div><div id="mT" style="margin-top:12px"></div></section>`; list();
  }
  function list() { const L = rows(), at = document.activeElement, fo = at && $("mT").contains(at) ? ["o", "m", "d", "so"].map((k) => [k, at.dataset[k]]).find((x) => x[1] != null) : null;
    const f = find.replace(/\s/g, ""), l = (L || []).filter((r) => !f || (r[1] + r[2] + r[4] + (r[5] || "") + (r[8] ? r[8][1] + r[8][2] : "")).replace(/\s/g, "").includes(f)).sort((a, b) => (typeof a[so[0]] === "number" ? a[so[0]] - b[so[0]] : String(a[so[0]]).localeCompare(String(b[so[0]]), "ko")) * so[1] || b[0].localeCompare(a[0])), s = l.slice(0, 300);
    cnt = L ? `${l.length}건${l.length > 300 ? " 중 300건 보임" : ""}` : ""; say();
    const th = (i, t, c) => `<th class="${c || ""}${so[0] === i ? " s" : ""}"><button type="button" data-so="${i}">${t}${so[0] === i ? (so[1] > 0 ? " ↑" : " ↓") : ""}</button></th>`;
    $("mT").innerHTML = s.length ? `<table><thead><tr>${th(0, "만든 때")}${th(1, "고객")}${th(2, "보험사")}${th(3, "쪽", "n")}${th(5, "치료 내용", "trt")}<th style="padding-left:24px">파일</th><th></th></tr></thead><tbody>${s.map((r) => `<tr><td class="nw">${esc(r[0].slice(0, 16))}</td><td class="nw">${CustMatch.cell(r[1] || "청구서만", r[8])}</td><td>${esc(r[2] || "서류만")}</td><td class="n">${r[3]}</td><td class="trt">${esc(r[5] || "")}</td><td style="padding-left:24px">${esc(r[4])}${r[9] === "고객" ? '<small style="display:block">고객 폴더에도 있음</small>' : ""}</td><td class="nw n">${CustMatch.can() && r[6] ? `<button type="button" class="b" data-m="${esc(idOf(r))}">${r[8] ? "매칭 바꾸기" : "고객 매칭"}</button> ` : ""}<button type="button" class="b" data-o="${esc(idOf(r))}">열기</button>${canDel && r[6] ? ` <button type="button" class="b dng" data-d="${esc(idOf(r))}">삭제</button>` : ""}</td></tr>`).join("")}</tbody></table>` : !L ? "" : `<p class="note">${L && L.length ? "맞는 기록이 없습니다" : "이 기간에 만든 청구서가 없습니다"}</p>`; if (fo) { const b = [...$("mT").querySelectorAll("button")].find((x) => x.dataset[fo[0]] === fo[1]); if (b) b.focus({ preventScroll: true }); }
  }
  async function open1(r) {
    try { const h = await Folder.need(); if (!h) return; let f; try { f = await (await h.getFileHandle(r[4])).getFile(); } catch (e) { if (e.name === "NotFoundError" || e.name === "TypeError") return alert(`파일이 없습니다\n\n${r[4]}\n'${h.name}' 폴더에서 지웠거나 이름을 바꿨거나, 다른 PC나 다른 폴더에 저장한 파일입니다`); throw e; }
      if (!window.open(URL.createObjectURL(f), "_blank")) window.__toast("새 탭이 막혔습니다. 팝업을 허용해 주세요");
    } catch (e) { window.__toast(e.message || "파일을 열지 못했습니다"); }
  }
  async function del1(b, r) {
    const id = idOf(r), n = r[8] ? r[8][1] : r[1]; if (!confirm(`${r[0].slice(0, 10)} ${n ? n + " " : ""}청구기록을 지울까요?\n\n드라이브에 보관한 PDF${r[9] === "고객" ? "와 고객 폴더의 청구기록" : ""}도 함께 지워집니다.\n이 PC에 저장한 파일은 그대로 있습니다.`)) return; b.disabled = true;
    try { const x = await Usage.ask({ a: "minedel", job: r[6], i: r[7], at: r[0] }); window.__toast(x.left ? "청구기록을 지웠습니다. PDF는 다른 폴더로 옮겨져 있어 지우지 않았습니다" : "청구기록을 지웠습니다"); } catch (e) { if (e.why !== "gone") { b.disabled = false; return window.__toast(e.message); } window.__toast("이미 지워진 기록입니다"); }
    fix.set(id, { gone: 1, at: ++seq }); for (const c of Object.values(C)) c.log = c.log.filter((x) => idOf(x) !== id); if (on()) list();
  }
  M.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const d = b.dataset; if (d.per) { per = d.per; if (key() === "3개월" && C["3개월"] && C["3개월"].ver === ver) { err = ""; draw(); } else get(); } else if (d.re != null) { get(true); run[key()].show = 1; say(); } else if (d.so) { const i = +d.so; so = so[0] === i ? [i, -so[1]] : [i, i === 0 || i === 3 ? -1 : 1]; list(); } else if (d.o) { const r = find1(d.o); if (r) open1(r); } else if (d.d) { const r = find1(d.d); if (r) del1(b, r); } else if (d.m) { const r = find1(d.m); if (r) CustMatch.open({ job: r[6], i: r[7], at: r[0], name: r[1], link: r[8] }, (k, at) => { const p = at ? at.in : r[9]; fix.set(d.m, { link: k, in: p, at: ++seq }); for (const c of Object.values(C)) for (const x of c.log) if (idOf(x) === d.m) { x[8] = k; x[9] = p; } if (on()) list(); }); } });
  M.addEventListener("input", (e) => { if (e.target.id === "mF") { find = e.target.value; list(); } });
  View.add("mine", "mnBtn", "청구기록", () => get());
})();
