// 문서 사이트. 비공개 문서와 두 자료실의 파일은 이 저장소에 없고 구글 드라이브 폴더에 있다. 읽고 올릴 수 있는 사람은 그 폴더의 공유가 정하고, 구글이 막는다.
// 여기서 로그인을 묻는 것은 그 사람의 권한으로 드라이브를 읽기 위해서일 뿐이다. 이 파일에 문서 제목, 내용, 허용한 이메일을 적지 않는다.
"use strict";
(() => {
  const SPACES = [ // 폴더 번호는 공개되어도 된다. 공유받지 않은 사람에게는 구글이 "없음"으로 답한다
    { name: "팀 문서", folder: "1rN8BBAaZuCkz-qD5rhtmXosjsZhZOlP0" },
    { name: "관리자 문서", folder: "1HyTyWYksYKLsR-4zDrUJaOv-TB3d3H1N" },
  ];
  const LIB = { open: "PUBLIC_LIBRARY", closed: "TEAM_LIBRARY" }; // 자료실 폴더. open만 "링크가 있는 모든 사용자"에게 보기로 공유한다
  const KEY = ""; // 로그인하지 않은 사람이 공개 자료실 목록을 읽을 때 쓰는 브라우저용 열쇠. 이 사이트 주소와 Drive API로만 제한한 것을 넣는다
  const CLIENT = "482206908404-5sdbvetcrc8j7ctrhe6aa23ccmd3d05d.apps.googleusercontent.com";
  const READ = "https://www.googleapis.com/auth/drive.readonly", DRIVE = "https://www.googleapis.com/auth/drive";
  const AUTH = "blue10kp.gauth", API = "https://www.googleapis.com/drive/v3/files"; // AUTH: 앱들이 함께 쓰는 로그인(app-common/docs/공통로그인.md)
  const GDOC = "application/vnd.google-apps.document", FOLDER = "application/vnd.google-apps.folder";
  const $ = (id) => document.getElementById(id);
  let mem = null, docs = new Map(), turn = 0, target = "", busy = false;
  const tidy = { open: false, closed: false }, libs = { open: null, closed: null }; // libs: { files, add } 또는 null(못 봄)

  const saved = () => { try { const a = JSON.parse(localStorage.getItem(AUTH) || "null"); return a && a.token ? a : mem; } catch (e) { return mem; } };
  const usable = (a) => a && a.exp > Date.now() + 120000 && (a.scopes || []).some((s) => s === READ || s === DRIVE);
  const canWrite = () => usable(saved()) && saved().scopes.includes(DRIVE);
  const keep = (a) => { mem = a; try { a ? localStorage.setItem(AUTH, JSON.stringify(a)) : localStorage.removeItem(AUTH); } catch (e) { /* 저장이 막혀도 이 창에서는 읽는다 */ } };
  const gate = (text, button) => { $("gate").hidden = false; $("why").textContent = text; $("login").hidden = !button; if (button) $("login").textContent = button; };

  async function get(url, type, byKey) {
    if (byKey) { const r = await fetch(url + (url.includes("?") ? "&" : "?") + "key=" + KEY); if (!r.ok) throw Object.assign(new Error("HTTP"), { status: r.status }); return r.json(); }
    const a = saved();
    if (!usable(a)) throw new Error("LOGIN");
    const r = await fetch(url, { headers: { Authorization: "Bearer " + a.token } });
    if (r.status === 401) { const now = saved(); if (now && now.token === a.token) keep(null); throw new Error("LOGIN"); }
    if (!r.ok) throw Object.assign(new Error("HTTP"), { status: r.status });
    return type === "text" ? r.text() : r.json();
  }
  async function filesOf(folder, order, byKey) {
    const out = []; let page = "";
    do {
      const q = new URLSearchParams({ q: `'${folder}' in parents and trashed = false and mimeType != '${FOLDER}'`, orderBy: order || "name_natural", pageSize: "200", fields: "nextPageToken,files(id,name,mimeType,modifiedTime,createdTime,size,fileExtension,capabilities(canTrash))" });
      if (page) q.set("pageToken", page);
      const r = await get(API + "?" + q, "", byKey); out.push(...(r.files || [])); page = r.nextPageToken || "";
    } while (page);
    return out;
  }
  async function open(folder) { // 공유받지 않았으면 null
    try { await get(`${API}/${folder}?fields=id`); } catch (e) { if (e.status === 404 || e.status === 403) return null; throw e; }
    return filesOf(folder);
  }

  async function library(where) { // 자료실 하나. 못 보면 null. 공개는 로그인하지 않아도 열쇠로 읽는다
    const folder = LIB[where];
    if (usable(saved())) {
      try {
        const f = await get(`${API}/${folder}?fields=id,capabilities(canAddChildren)`);
        return { files: await filesOf(folder, "createdTime desc"), add: !!(f.capabilities && f.capabilities.canAddChildren) };
      } catch (e) { if (where === "closed" && (e.status === 404 || e.status === 403)) return null; if (where === "closed") throw e; }
    }
    if (where === "open" && KEY) { try { return { files: await filesOf(folder, "createdTime desc", true), add: false }; } catch (e) { if (e.status === 404 || e.status === 403) return null; throw e; } }
    return null;
  }

  const inPage = (f) => f.mimeType === GDOC || /^text\/(html|plain|markdown)$/.test(f.mimeType);
  const title = (f) => f.name.replace(/\.(html?|txt|md|pdf|docx|xlsx|pptx)$/i, "");
  const KINDS = [["pdf", "PDF", /^pdf$/], ["hwp", "한글", /^hwpx?$/], ["xls", "엑셀", /^(xlsx?|xlsm|csv)$/], ["ppt", "PPT", /^(pptx?|show)$/], ["doc", "워드", /^docx?$/], ["img", "그림", /^(jpe?g|png|gif|webp|heic|svg|bmp)$/], ["mov", "영상", /^(mp4|mov|avi|webm|mkv)$/], ["mov", "소리", /^(mp3|m4a|wav|aac)$/], ["etc", "압축", /^(zip|7z|rar|egg)$/]];
  const GKINDS = { document: ["doc", "문서"], spreadsheet: ["xls", "시트"], presentation: ["ppt", "슬라이드"] };
  function kind(f) {
    const g = GKINDS[(f.mimeType.match(/^application\/vnd\.google-apps\.(.+)$/) || [])[1]]; if (g) return g;
    const ext = (f.fileExtension || (f.name.match(/\.([a-z0-9]+)$/i) || [])[1] || "").toLowerCase(), k = KINDS.find((x) => x[2].test(ext));
    return k ? k : ["etc", /^(html?|txt|md)$/.test(ext) ? "문서" : "파일"];
  }
  const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB");
  const day = (t) => new Date(t).toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
  const ICON = { down: "M12 4v11m-5-5 5 5 5-5M5 20h14", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", up: "M12 20V9m-5 5 5-5 5 5M5 4h14" };
  const icon = (k) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
  const at = (url, where) => { const a = saved(); return where === "closed" && a && a.email ? url + "&authuser=" + encodeURIComponent(a.email) : url; }; // 브라우저에 구글 계정이 여럿이어도 로그인한 계정으로 연다

  function row(f, where) { // where가 있으면 자료실 파일, 없으면 문서
    const here = !where && inPage(f), box = el("div", "row"), a = el("a"), span = el("span"), [k, label] = kind(f), id = encodeURIComponent(f.id);
    a.href = here ? "#doc=" + id : at("https://drive.google.com/open?id=" + id, where || "closed");
    if (!here) { a.target = "_blank"; a.rel = "noopener"; }
    span.append(el("b", "", where ? f.name : title(f)), el("small", "", where ? day(f.createdTime) + (f.size ? ", " + size(+f.size) : "") : day(f.modifiedTime) + " 고침"));
    a.append(el("em", "kind k-" + k, label), span); box.append(a);
    if (where && tidy[where]) {
      if (f.capabilities && f.capabilities.canTrash) { const b = el("button", "row-btn bad"); b.type = "button"; b.innerHTML = icon("trash"); b.setAttribute("aria-label", f.name + " 지우기"); b.addEventListener("click", () => remove(f, where)); box.append(b); }
    } else if (where && f.size) { const d = el("a", "row-btn"); d.href = at("https://drive.google.com/uc?export=download&id=" + id, where); d.target = "_blank"; d.rel = "noopener"; d.innerHTML = icon("down"); d.setAttribute("aria-label", f.name + " 내려받기"); box.append(d); }
    return box;
  }
  function boxOf(name, rows, empty) {
    const box = el("div", "box"), head = el("div", "box-head"), card = el("div", "card");
    head.append(el("h2", "", name)); rows.length ? card.append(...rows) : card.append(el("p", "msg", empty));
    box.append(head, card); return box;
  }
  function libBox(where) {
    const lib = libs[where];
    if (!lib) return where === "open" ? boxOf("자료실", [], "자료실을 준비하고 있습니다.") : null;
    const box = boxOf("자료실", lib.files.map((f) => row(f, where)), lib.add ? "아직 자료가 없습니다. [올리기]를 눌러 파일을 넣어 주세요." : "아직 자료가 없습니다."), head = box.firstChild;
    box.dataset.lib = where;
    if (lib.add) {
      if (lib.files.length) { const t = el("button", "text-btn", tidy[where] ? "정리 끝" : "정리"); t.type = "button"; t.addEventListener("click", () => { if (!tidy[where] && !canWrite()) return permit(); tidy[where] = !tidy[where]; draw(); }); head.append(t); }
      const u = el("button", "up-btn"); u.type = "button"; u.innerHTML = icon("up") + "올리기"; u.disabled = busy; u.addEventListener("click", () => { if (!canWrite()) return permit(); target = where; $("pick").value = ""; $("pick").click(); }); head.append(u);
    }
    return box;
  }
  let lists = [];
  function draw() {
    $("openFiles").replaceChildren(libBox("open"));
    $("spaces").replaceChildren(...SPACES.map((s, i) => lists[i] && boxOf(s.name, lists[i].map((f) => row(f)), "아직 문서가 없습니다.")).concat(libBox("closed")).filter(Boolean));
    filter();
  }
  async function load() {
    const my = ++turn, signed = usable(saved());
    $("logout").hidden = !signed || document.body.classList.contains("reading");
    gate(signed ? "불러오는 중" : "허용된 구글 계정으로 로그인하면 목록이 나옵니다.", signed ? "" : "Google 계정으로 로그인");
    if (!signed) { docs = new Map(); lists = []; libs.closed = null; tidy.open = tidy.closed = false; $("spaces").replaceChildren(); }
    const openLib = library("open").then((l) => { if (my === turn) { libs.open = l; draw(); } }, () => { if (my === turn) { libs.open = null; $("openFiles").replaceChildren(boxOf("자료실", [], "자료실을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요.")); } });
    if (signed) {
      try {
        const [lib, ...got] = await Promise.all([library("closed"), ...SPACES.map((s) => open(s.folder))]);
        if (my !== turn) return;
        lists = got; libs.closed = lib; docs = new Map(got.flatMap((l) => l || []).map((f) => [f.id, f])); draw();
        if (lib || got.some(Boolean)) $("gate").hidden = true;
        else gate(`${(saved() || {}).email || "이 계정"}은 아직 허용되지 않았습니다. 관리자에게 이 계정의 지메일 주소를 알려 주세요.`, "다른 계정으로 로그인");
      } catch (e) {
        if (my !== turn) return;
        if (e.message === "LOGIN") return load();
        gate("목록을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.", "다시 불러오기");
      }
    }
    show(); await openLib;
  }

  // 찾기와 공개/비공개 고르기. 넓은 화면에서는 둘이 나란히 보인다
  const flat = (s) => s.normalize("NFC").toLowerCase().replace(/\s/g, "");
  function filter() {
    const words = $("find").value.trim().split(/\s+/).map(flat).filter(Boolean);
    $("findGate").hidden = !words.length || usable(saved());
    for (const pane of document.querySelectorAll(".pane")) {
      let n = 0;
      for (const r of pane.querySelectorAll(".row")) { const t = flat(r.textContent); r.hidden = !words.every((w) => t.includes(w)); if (!r.hidden) n++; }
      for (const b of pane.querySelectorAll(".box")) b.hidden = words.length > 0 && !b.querySelector(".row:not([hidden])");
      pane.querySelector(".none").hidden = !words.length || n > 0 || (pane.id === "closed" && !$("gate").hidden);
      document.querySelector(`[data-tab="${pane.id}"] i`).textContent = words.length && !(pane.id === "closed" && !$("gate").hidden) ? n : "";
    }
  }
  function tab(name) { for (const b of document.querySelectorAll("[data-tab]")) b.setAttribute("aria-pressed", b.dataset.tab === name); document.body.dataset.tab = name; }
  $("find").addEventListener("input", filter);
  document.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab(b.dataset.tab); hush(); scrollTo(0, 0); }));
  tab(/^#(doc=|private)/.test(location.hash) ? "closed" : "open");

  // 묻는 창과 알림
  function ask(head, text, names, ok, bad) {
    const d = $("ask"), yes = d.querySelector(".main-btn"); hush();
    d.querySelector("h2").textContent = head; d.querySelector("p").textContent = text; d.querySelector("ul").replaceChildren(...names.map((n) => el("li", "", n)));
    yes.textContent = ok; yes.classList.toggle("bad", !!bad); d.returnValue = ""; d.showModal();
    return new Promise((done) => d.addEventListener("close", () => done(d.returnValue === "ok"), { once: true }));
  }
  $("ask").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => $("ask").close(b.value)));
  let timer = 0;
  const hush = () => { if (!busy) $("toast").hidden = true; }; // 탭을 바꾸거나 다음 일을 시작하면 앞의 안내를 닫는다
  const say = (text, stay) => { clearTimeout(timer); $("toast").textContent = text; $("toast").hidden = false; if (!stay) timer = setTimeout(() => { $("toast").hidden = true; }, 5000); };

  // 올리기와 지우기. 폴더를 고칠 수 있는 사람(주인)에게만 단추가 보이고, 실제로는 구글이 막는다
  async function permit() { if (await ask("쓰기 허용이 필요합니다", "파일을 올리고 지우려면 구글 창에서 드라이브 쓰기를 한 번 허용해 주세요. 허용한 뒤 단추를 다시 눌러 주세요.", [], "허용하러 가기")) signIn(false, DRIVE); }
  function send(file, where, tell) {
    return new Promise(async (done, fail) => {
      try {
        const r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", { method: "POST", headers: { Authorization: "Bearer " + saved().token, "Content-Type": "application/json; charset=UTF-8" }, body: JSON.stringify({ name: file.name.normalize("NFC"), parents: [LIB[where]] }) });
        const to = r.headers.get("Location"); if (!r.ok || !to) throw new Error("START");
        const x = new XMLHttpRequest(); x.open("PUT", to); if (file.type) x.setRequestHeader("Content-Type", file.type);
        x.upload.onprogress = (e) => { if (e.lengthComputable) tell(Math.floor((e.loaded / e.total) * 100)); };
        x.onload = () => (x.status >= 200 && x.status < 300 ? done() : fail(new Error("PUT"))); x.onerror = () => fail(new Error("NET")); x.send(file);
      } catch (e) { fail(e); }
    });
  }
  $("pick").addEventListener("change", async () => {
    const files = [...$("pick").files], where = target; if (!files.length || busy) return;
    const names = files.map((f) => `${f.name} (${size(f.size)})`);
    const yes = where === "open"
      ? await ask(`${files.length}개를 누구나 보게 올릴까요?`, "공개 자료실에 올리면 로그인하지 않은 사람도 보고 내려받습니다. 고객 이름, 연락처, 계약 내용이 들어 있지 않은지 확인해 주세요.", names, "공개로 올리기", true)
      : await ask(`${files.length}개를 비공개 자료실에 올릴까요?`, "팀 폴더를 공유받은 사람만 봅니다.", names, "올리기");
    if (!yes) return;
    if (!canWrite()) return permit();
    busy = true; draw(); const failed = [];
    for (const [i, f] of files.entries()) { const tell = (p) => say(`올리는 중 ${i + 1}/${files.length}, ${p}%`, true); tell(0); try { await send(f, where, tell); } catch (e) { failed.push(f.name); } }
    busy = false; await load();
    if (failed.length) ask(`${failed.length}개를 올리지 못했습니다`, "인터넷 연결과 드라이브 남은 용량을 확인하고 다시 올려 주세요.", failed, "확인"); else say(`${files.length}개를 ${where === "open" ? "공개" : "비공개"} 자료실에 올렸습니다.`);
  });
  async function remove(f, where) {
    if (!await ask("이 파일을 지울까요?", "자료실에서 사라지고 드라이브 휴지통으로 갑니다. 30일 안에는 휴지통에서 되살릴 수 있습니다.", [f.name], "지우기", true)) return;
    if (!canWrite()) return permit();
    try {
      const r = await fetch(`${API}/${encodeURIComponent(f.id)}?fields=id`, { method: "PATCH", headers: { Authorization: "Bearer " + saved().token, "Content-Type": "application/json" }, body: '{"trashed":true}' });
      if (!r.ok) throw new Error("HTTP");
      if (libs[where]) { libs[where].files = libs[where].files.filter((x) => x.id !== f.id); if (!libs[where].files.length) tidy[where] = false; }
      draw(); say("지웠습니다.");
    } catch (e) { say("지우지 못했습니다. 잠시 뒤 다시 해 주세요."); }
  }
  addEventListener("beforeunload", (e) => { if (busy) e.preventDefault(); });

  // 문서 본문은 스크립트를 막은 틀 안에서만 그린다
  const LOCK = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: https:; style-src \'unsafe-inline\' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>html{background:#fff}body{max-width:760px!important;margin:0 auto!important;padding:16px!important;font-family:Pretendard,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}img,table{max-width:100%!important}pre{white-space:pre-wrap;font:inherit}</style>';
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  async function show() {
    const id = decodeURIComponent((location.hash.match(/^#doc=(.+)$/) || [])[1] || ""), f = docs.get(id), old = document.querySelector(".paper");
    if (old && f && old.dataset.id === id) return;
    if (old) old.remove();
    document.body.classList.toggle("reading", !!f); $("list").hidden = $("tools").hidden = !!f; $("close").hidden = $("openDrive").hidden = !f; $("logout").hidden = !!f || !usable(saved());
    $("title").textContent = f ? title(f) : "문서 사이트"; document.title = $("title").textContent;
    if (!f) return;
    $("openDrive").href = "https://drive.google.com/open?id=" + encodeURIComponent(id);
    const wait = document.createElement("p");
    wait.className = "paper msg"; wait.dataset.id = id; wait.textContent = "불러오는 중"; document.body.append(wait);
    let html;
    try {
      const url = `${API}/${encodeURIComponent(id)}`, body = await get(f.mimeType === GDOC ? url + "/export?mimeType=text%2Fhtml" : url + "?alt=media", "text");
      html = /^text\/(plain|markdown)$/.test(f.mimeType) ? `<pre>${esc(body)}</pre>` : body;
    } catch (e) {
      if (!wait.isConnected) return;
      if (e.message === "LOGIN") { history.replaceState(null, "", location.pathname); return load(); }
      wait.textContent = "문서를 불러오지 못했습니다. 위의 [드라이브에서 열기]를 눌러 주세요."; return;
    }
    if (!wait.isConnected) return; // 기다리는 동안 닫았다
    const paper = document.createElement("iframe"); // 내용을 넣은 뒤 한 번만 붙인다. 나중에 바꾸면 뒤로 가기가 한 번 헛돈다
    paper.className = "paper"; paper.dataset.id = id; paper.title = title(f); paper.setAttribute("sandbox", "allow-popups allow-popups-to-escape-sandbox"); paper.srcdoc = LOCK + html;
    wait.replaceWith(paper);
  }

  $("login").addEventListener("click", () => { const t = $("login").textContent; if (t === "다시 불러오기") return load(); signIn(t.startsWith("다른"), READ); });
  function signIn(other, scope) {
    const old = saved();
    if (!(window.google && google.accounts && google.accounts.oauth2)) return gate("구글 로그인을 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요.", "Google 계정으로 로그인");
    google.accounts.oauth2.initTokenClient({
      client_id: CLIENT, scope: "openid email " + scope, include_granted_scopes: true, hint: other ? undefined : (old && old.email) || undefined, prompt: other ? "select_account" : "",
      error_callback: (e) => gate(e && e.type === "popup_failed_to_open" ? "로그인 창이 막혔습니다. 팝업을 허용하고 다시 눌러 주세요." : "로그인을 마치지 못했습니다. 다시 눌러 주세요.", "Google 계정으로 로그인"),
      callback: async (r) => {
        if (!r || r.error || !r.access_token) return gate("로그인하지 못했습니다. 다시 눌러 주세요.", "Google 계정으로 로그인");
        const now = Date.now(), a = { v: 1, token: r.access_token, exp: now + (Number(r.expires_in) || 3600) * 1000, scopes: String(r.scope || "").split(" ").filter(Boolean), email: "", login: now };
        if (!usable(a)) return gate("드라이브 읽기를 허용해야 문서가 보입니다. 다시 누르고 체크해 주세요.", "Google 계정으로 로그인");
        try { const w = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", { headers: { Authorization: "Bearer " + a.token } }); a.email = (await w.json()).user.emailAddress.toLowerCase(); } catch (e) { /* 아래에서 알린다 */ }
        if (!a.email) return gate("계정을 확인하지 못했습니다. 다시 눌러 주세요.", "Google 계정으로 로그인");
        keep(a); load();
      },
    }).requestAccessToken();
  }
  $("logout").addEventListener("click", async () => { if (await ask("로그아웃할까요?", "같은 로그인을 쓰는 앱도 모두 로그아웃됩니다.", [], "로그아웃")) { keep(null); load(); } });
  $("close").addEventListener("click", () => { history.replaceState(null, "", location.pathname); show(); });
  addEventListener("hashchange", show);
  addEventListener("storage", (e) => { if (e.key === AUTH || e.key === null) { mem = null; load(); } });
  load();
})();
