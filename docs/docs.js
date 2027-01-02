// 자료사이트. 보는 사람에게는 문서와 자료실만 있고, 공개와 비공개는 나누어 보이지 않는다. 로그인하면 그 계정에 허용된 것이 같은 목록에 더해진다.
// 로그인 전 화면에는 비공개 것이 있다는 말도 적지 않는다. 누가 보는지는 올릴 수 있는 사람(주인)에게만 작은 글자로 보인다.
// 비공개 문서와 두 자료실의 파일은 이 저장소에 없고 구글 드라이브 폴더에 있다. 읽고 올릴 수 있는 사람은 그 폴더의 공유가 정하고, 구글이 막는다.
// 여기서 로그인을 묻는 것은 그 사람의 권한으로 드라이브를 읽기 위해서일 뿐이다. 이 파일에 문서 제목, 내용, 허용한 이메일을 적지 않는다.
"use strict";
(() => {
  const SPACES = [ // 폴더 번호는 공개되어도 된다. 공유받지 않은 사람에게는 구글이 "없음"으로 답한다
    { mark: "팀만", folder: "1rN8BBAaZuCkz-qD5rhtmXosjsZhZOlP0" },
    { mark: "관리자만", folder: "1HyTyWYksYKLsR-4zDrUJaOv-TB3d3H1N" },
  ];
  const LIB = { open: "11McrXX5wbSJGF-y4DHMF1Fg9oSu_0Hzj", closed: "1hnwsK3C1XweVRY1U9rPlwxMokg3AG_aZ" }; // 자료실 폴더. open만 "링크가 있는 모든 사용자"에게 보기로 공유한다
  const KEY = "AIzaSyDzjRI4fiOUpaQyV-InNz7GKKBcpazfdkI"; // 로그인하지 않은 사람이 공개 자료실 목록을 읽을 때 쓰는 브라우저용 열쇠. 이 사이트 주소와 Drive API로만 제한한 것을 넣는다
  const CLIENT = "482206908404-5sdbvetcrc8j7ctrhe6aa23ccmd3d05d.apps.googleusercontent.com";
  const READ = "https://www.googleapis.com/auth/drive.readonly", DRIVE = "https://www.googleapis.com/auth/drive";
  const AUTH = "blue10kp.gauth", API = "https://www.googleapis.com/drive/v3/files"; // AUTH: 앱들이 함께 쓰는 로그인(app-common/docs/공통로그인.md)
  const GDOC = "application/vnd.google-apps.document", FOLDER = "application/vnd.google-apps.folder";
  const $ = (id) => document.getElementById(id);
  let mem = null, docs = new Map(), turn = 0, busy = false, asked = false; // asked: 방금 로그인을 눌렀다
  const libs = { open: null, closed: null }; // { files, dirs, add } 또는 null(못 봄). dirs가 본인이 만든 목록이다

  const saved = () => { try { const a = JSON.parse(localStorage.getItem(AUTH) || "null"); return a && a.token ? a : mem; } catch (e) { return mem; } };
  const usable = (a) => a && a.exp > Date.now() + 120000 && (a.scopes || []).some((s) => s === READ || s === DRIVE);
  const canWrite = () => usable(saved()) && saved().scopes.includes(DRIVE);
  const keep = (a) => { mem = a; try { a ? localStorage.setItem(AUTH, JSON.stringify(a)) : localStorage.removeItem(AUTH); } catch (e) { /* 저장이 막혀도 이 창에서는 읽는다 */ } };
  const note = (text, again) => { $("notice").hidden = !text; $("notice").firstElementChild.textContent = text; $("notice").lastElementChild.hidden = !again; };

  async function get(url, type, byKey) {
    if (byKey) { const r = await fetch(url + (url.includes("?") ? "&" : "?") + "key=" + KEY); if (!r.ok) throw Object.assign(new Error("HTTP"), { status: r.status }); return r.json(); }
    const a = saved();
    if (!usable(a)) throw new Error("LOGIN");
    const r = await fetch(url, { headers: { Authorization: "Bearer " + a.token } });
    if (r.status === 401) { const now = saved(); if (now && now.token === a.token) keep(null); throw new Error("LOGIN"); }
    if (!r.ok) throw Object.assign(new Error("HTTP"), { status: r.status });
    return type === "text" ? r.text() : r.json();
  }
  async function filesOf(folder, order, byKey, dirs) { // dirs면 폴더도 함께
    const out = []; let page = "";
    do {
      const q = new URLSearchParams({ q: `'${folder}' in parents and trashed = false${dirs ? "" : ` and mimeType != '${FOLDER}'`}`, orderBy: order || "name_natural", pageSize: "200", fields: "nextPageToken,files(id,name,mimeType,modifiedTime,createdTime,size,fileExtension,capabilities(canEdit,canTrash))" });
      if (page) q.set("pageToken", page);
      const r = await get(API + "?" + q, "", byKey); out.push(...(r.files || [])); page = r.nextPageToken || "";
    } while (page);
    return out;
  }
  async function open(folder) { // 공유받지 않았으면 null
    try { await get(`${API}/${folder}?fields=id`); } catch (e) { if (e.status === 404 || e.status === 403) return null; throw e; }
    return filesOf(folder);
  }

  // 목록 하나는 두 자료실 안의 같은 이름 폴더다. 팀 쪽 폴더가 늘 있고, 누구나 쪽 폴더는 누구나 보는 파일이 있을 때만 둔다(그래야 이름이 새지 않는다)
  async function shelves(folder, byKey) {
    const all = await filesOf(folder, "createdTime desc", byKey, true), dirs = all.filter((f) => f.mimeType === FOLDER);
    const inner = await Promise.all(dirs.map((d) => filesOf(d.id, "createdTime desc", byKey)));
    return { dirs: dirs.map((d) => ({ id: d.id, name: d.name })), files: all.filter((f) => f.mimeType !== FOLDER).map((f) => ({ ...f, folder, list: "" })).concat(...inner.map((l, i) => l.map((f) => ({ ...f, folder: dirs[i].id, list: dirs[i].name })))) };
  }
  async function library(where) { // 자료실 하나. 못 보면 null. 공개는 로그인하지 않아도 열쇠로 읽는다
    const folder = LIB[where];
    if (usable(saved())) {
      try {
        const f = await get(`${API}/${folder}?fields=id,capabilities(canAddChildren)`);
        return { ...(await shelves(folder)), add: !!(f.capabilities && f.capabilities.canAddChildren) };
      } catch (e) { if (where === "closed" && (e.status === 404 || e.status === 403)) return null; if (where === "closed" || (!KEY && e.status !== 404 && e.status !== 403)) throw e; }
    }
    if (where === "open" && KEY) { try { return { ...(await shelves(folder, true)), add: false }; } catch (e) { if (e.status === 404 || e.status === 403) return null; throw e; } }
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
  const ICON = { down: "M12 4v11m-5-5 5 5 5-5M5 20h14", pen: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4" };
  const icon = (k) => `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="${ICON[k]}"/></svg>`;
  const at = (url, where) => { const a = saved(); return where === "closed" && a && a.email ? url + "&authuser=" + encodeURIComponent(a.email) : url; }; // 브라우저에 구글 계정이 여럿이어도 로그인한 계정으로 연다

  const MARK = { open: "누구나", closed: "팀만" };
  const isOwner = () => !!(libs.open && libs.open.add) || !!(libs.closed && libs.closed.add);
  function row(f, where, mark) { // where가 있으면 자료실 파일, 없으면 드라이브 문서
    const here = !where && inPage(f), box = el("div", "row"), a = el("a"), span = el("span"), small = el("small"), [k, label] = kind(f), id = encodeURIComponent(f.id);
    a.href = here ? "#doc=" + id : at("https://drive.google.com/open?id=" + id, where || "closed");
    if (!here) { a.target = "_blank"; a.rel = "noopener"; }
    small.textContent = where ? day(f.createdTime) + (f.size ? ", " + size(+f.size) : "") : day(f.modifiedTime) + " 고침";
    if (isOwner()) small.append(el("i", "mark", mark));
    span.append(el("b", "", where ? f.name : title(f)), small); a.append(el("em", "kind k-" + k, label), span); box.append(a);
    if (isOwner() && f.capabilities && f.capabilities.canEdit) { const b = el("button", "row-btn"); b.type = "button"; b.innerHTML = icon("pen"); b.setAttribute("aria-label", f.name + " 수정"); b.addEventListener("click", () => edit(f, where)); box.append(b); } // 주인은 내려받기도 수정 창에서 한다
    else if (where && f.size) { const d = el("a", "row-btn"); d.href = at("https://drive.google.com/uc?export=download&id=" + id, where); d.target = "_blank"; d.rel = "noopener"; d.innerHTML = icon("down"); d.setAttribute("aria-label", f.name + " 내려받기"); box.append(d); }
    return box;
  }
  let lists = [];
  const flat = (s) => s.normalize("NFC").toLowerCase().replace(/\s/g, "");
  const filesIn = (key) => ["open", "closed"].flatMap((w) => (libs[w] ? libs[w].files.filter((f) => flat(f.list) === key).map((f) => [f, w]) : [])).sort((a, b) => b[0].createdTime.localeCompare(a[0].createdTime));
  const dirsOf = (key) => ["closed", "open"].flatMap((w) => (libs[w] ? libs[w].dirs.filter((d) => flat(d.name) === key).map((d) => ({ ...d, where: w })) : []));
  function shelfNames() { // 만든 목록의 이름. 볼 것이 없는 목록은 주인에게만 보인다
    const m = new Map(); for (const w of ["closed", "open"]) if (libs[w]) for (const d of libs[w].dirs) if (!m.has(flat(d.name))) m.set(flat(d.name), d.name);
    return [...m].filter(([k]) => isOwner() || filesIn(k).length).map(([, n]) => n).sort((a, b) => a.localeCompare(b, "ko", { numeric: true }));
  }
  const rowsOf = (key, empty) => { const l = filesIn(key); return l.length ? l.map(([f, w]) => row(f, w, MARK[w])) : [el("p", "msg", empty)]; };
  function paneOf(name) {
    const box = el("section", "pane"), head = el("div", "box-head"), card = el("div", "card"), none = el("p", "msg none", "맞는 자료가 없습니다.");
    box.dataset.list = "l:" + flat(name); head.append(el("h2", "", name)); none.hidden = true;
    if (isOwner()) { const b = el("button", "text-btn", "목록 수정"); b.type = "button"; b.setAttribute("aria-label", name + " 목록 수정"); b.addEventListener("click", () => shelf(name)); head.append(b); head.classList.add("own"); }
    card.append(...rowsOf(flat(name), "아직 자료가 없습니다. 자료를 넣기 전에는 이 사이트에서 다른 사람에게 나오지 않습니다."));
    box.append(head, card, none); return box;
  }
  let view = location.hash === "#files" ? "files" : "docs";
  const paneId = (p) => p.dataset.list || p.id;
  function tab(name) { // 폰에서는 고른 목록 하나만, 넓은 화면에서는 모두 보인다
    const panes = [...document.querySelectorAll(".pane")]; view = panes.some((p) => paneId(p) === name) ? name : "files";
    for (const p of panes) p.classList.toggle("on", paneId(p) === view);
    for (const b of $("tabs").querySelectorAll("[data-tab]")) b.setAttribute("aria-pressed", b.dataset.tab === view);
  }
  function draw() {
    const made = shelfNames();
    $("myDocs").replaceChildren(...SPACES.flatMap((s, i) => (lists[i] || []).map((f) => row(f, "", s.mark))));
    document.querySelector("#docs .card > .row .mark")?.remove(); if (isOwner()) document.querySelector("#docs .card > .row small").append(el("i", "mark", MARK.open)); // 저장소에 있는 설명서
    $("fileList").replaceChildren(...rowsOf("", isOwner() ? "아직 자료가 없습니다. [올리기]를 눌러 파일을 넣어 주세요." : "아직 자료가 없습니다."));
    $("more").replaceChildren(...made.map(paneOf));
    $("tabs").replaceChildren(...[["docs", "문서"], ["files", "자료실"], ...made.map((n) => ["l:" + flat(n), n])].map(([id, n]) => { const b = el("button"); b.type = "button"; b.dataset.tab = id; b.append(el("span", "", n), el("i")); b.addEventListener("click", () => { tab(id); hush(); }); return b; }));
    if (isOwner()) { const b = el("button", "add", "+ 목록 만들기"); b.type = "button"; b.disabled = busy; b.addEventListener("click", () => shelf("")); $("tabs").append(b); }
    tab(view); buttons(); $("up").disabled = busy;
    filter();
  }
  async function load() {
    const my = ++turn, signed = usable(saved()), want = /^#doc=/.test(location.hash), first = asked;
    asked = false; buttons(); note("");
    if (!signed) { docs = new Map(); lists = []; libs.closed = null; }
    const got = await Promise.allSettled([library("open"), ...(signed ? [library("closed"), ...SPACES.map((s) => open(s.folder))] : [])]);
    if (my !== turn) return;
    if (signed && !usable(saved())) return load(); // 로그인이 끊겼으면 누구나 보는 것만 다시 그린다
    const [o, c, ...l] = got.map((x) => (x.status === "fulfilled" ? x.value : null));
    libs.open = o; libs.closed = c || null; lists = l; docs = new Map(l.flatMap((x) => x || []).map((f) => [f.id, f])); draw();
    if (got.some((x) => x.status === "rejected")) note("목록을 모두 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.", true);
    else if (want && !docs.has(docId())) note(signed ? "이 계정으로는 이 문서를 열 수 없습니다. 다른 계정이면 로그아웃한 뒤 다시 로그인해 주세요." : "이 문서는 로그인해야 열립니다. 오른쪽 위 [로그인]을 눌러 주세요.");
    else if (first && !c && !l.some(Boolean)) note(`${saved().email} 계정에 더 보이는 것이 없습니다. 더 봐야 하면 관리자에게 이 지메일 주소를 알려 주세요.`);
    show();
  }
  const docId = () => decodeURIComponent((location.hash.match(/^#doc=(.+)$/) || [])[1] || "");
  function buttons() { const reading = document.body.classList.contains("reading"), signed = usable(saved()); $("up").hidden = reading || !isOwner(); $("login").hidden = reading || signed; $("logout").hidden = reading || !signed; }

  // 찾기. 목록마다 맞는 수가 단추에 나온다
  function filter() {
    const words = $("find").value.trim().split(/\s+/).map(flat).filter(Boolean);
    for (const pane of document.querySelectorAll(".pane")) {
      const rows = [...pane.querySelectorAll(".row")]; let n = 0;
      for (const r of rows) { const t = flat(r.textContent); r.hidden = !words.every((w) => t.includes(w)); if (!r.hidden) n++; }
      const none = words.length > 0 && !n;
      pane.querySelector(".card").hidden = none; pane.querySelector(".none").hidden = !none;
      const i = [...$("tabs").children].find((b) => b.dataset.tab === paneId(pane))?.querySelector("i"); if (i) i.textContent = words.length ? n : "";
    }
  }
  $("find").addEventListener("input", filter);
  $("tabs").querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => tab(b.dataset.tab))); tab(view); // 목록을 받기 전에도 눌린다
  $("notice").lastElementChild.addEventListener("click", load);
  $("up").addEventListener("click", () => { if (!canWrite()) return permit(); $("pick").value = ""; $("pick").click(); });

  // 묻는 창과 알림
  function ask(head, text, names, ok, bad, choose) {
    const d = $("ask"), yes = d.querySelector(".main-btn"); hush();
    d.querySelector("h2").textContent = head; d.querySelector("fieldset").hidden = !choose; $("upListBox").hidden = !choose || !shelfNames().length; d.querySelector(".warn").hidden = true; d.querySelector("p").hidden = !text; d.querySelector("p").textContent = text; d.querySelector("ul").replaceChildren(...names.map((n) => el("li", "", n)));
    yes.textContent = ok; yes.classList.toggle("bad", !!bad); d.returnValue = ""; d.showModal();
    yes.disabled = !!bad; if (bad) setTimeout(() => { yes.disabled = false; }, 500); // 앞 단추를 두 번 눌러도 확인 없이 지워지지 않게
    return new Promise((done) => d.addEventListener("close", () => done(d.returnValue === "ok"), { once: true }));
  }
  $("ask").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => $("ask").close(b.value)));
  const picked = () => $("ask").querySelector("input:checked").value;
  function choose() { const open = picked() === "open", yes = $("ask").querySelector(".main-btn"); $("ask").querySelector(".foot .warn").hidden = !open; yes.textContent = open ? "공개로 올리기" : "올리기"; yes.classList.toggle("bad", open); }
  $("ask").querySelectorAll("input").forEach((i) => i.addEventListener("change", choose));
  let timer = 0;
  const hush = () => { if (!busy) $("toast").hidden = true; }; // 탭을 바꾸거나 다음 일을 시작하면 앞의 안내를 닫는다
  const say = (text, stay) => { clearTimeout(timer); $("toast").textContent = text; $("toast").hidden = false; if (!stay) timer = setTimeout(() => { $("toast").hidden = true; }, 5000); };

  // 올리기와 지우기. 폴더를 고칠 수 있는 사람(주인)에게만 단추가 보이고, 실제로는 구글이 막는다
  async function permit() { if (await ask("쓰기 허용이 필요합니다", "올리고 고치고 지우려면 구글 창에서 드라이브 쓰기를 한 번 허용해 주세요. 허용한 뒤 단추를 다시 눌러 주세요.", [], "허용하러 가기")) signIn(DRIVE); }
  const head = () => ({ Authorization: "Bearer " + saved().token, "Content-Type": "application/json; charset=UTF-8" });
  function send(file, meta, id, tell) { // id가 있으면 그 파일의 내용을 바꾼다(주소는 그대로)
    return new Promise(async (done, fail) => {
      try {
        const r = await fetch(`https://www.googleapis.com/upload/drive/v3/files${id ? "/" + encodeURIComponent(id) : ""}?uploadType=resumable&fields=id`, { method: id ? "PATCH" : "POST", headers: head(), body: JSON.stringify(meta) });
        const to = r.headers.get("Location"); if (!r.ok || !to) throw new Error("START");
        const x = new XMLHttpRequest(); x.open("PUT", to); if (file.type) x.setRequestHeader("Content-Type", file.type);
        x.upload.onprogress = (e) => { if (e.lengthComputable) tell(Math.floor((e.loaded / e.total) * 100)); };
        x.onload = () => (x.status >= 200 && x.status < 300 ? done() : fail(new Error("PUT"))); x.onerror = () => fail(new Error("NET")); x.send(file);
      } catch (e) { fail(e); }
    });
  }
  async function patch(id, query, body) { const r = await fetch(`${API}/${encodeURIComponent(id)}?${query}`, { method: "PATCH", headers: head(), body: JSON.stringify(body) }); if (!r.ok) throw new Error("HTTP"); return r.json(); }

  // 목록: 만들기, 이름 바꾸기, 지우기. 파일은 지우지 않고 자료실로 옮긴다
  function fill(sel, key) { sel.replaceChildren(...["", ...shelfNames()].map((n) => { const o = el("option", "", n || "자료실"); o.value = n; o.selected = flat(n) === key; return o; })); }
  async function room(name, where) { // 그 목록의 폴더. 없으면 만든다. 팀 쪽을 먼저 만들어 목록이 늘 남게 한다
    if (!name) return LIB[where];
    if (where === "open" && !dirsOf(flat(name)).some((d) => d.where === "closed")) await room(name, "closed");
    const have = dirsOf(flat(name)).find((d) => d.where === where); if (have) return have.id;
    const r = await fetch(API + "?fields=id", { method: "POST", headers: head(), body: JSON.stringify({ name, mimeType: FOLDER, parents: [LIB[where]] }) }); if (!r.ok) throw new Error("HTTP");
    const { id } = await r.json(); libs[where].dirs.push({ id, name }); return id;
  }
  const drop = async (id) => { if ((await filesOf(id, "", false, true)).length) return false; await patch(id, "fields=id", { trashed: true }); return true; }; // 빈 폴더만 휴지통으로
  async function clean(name) { // 누구나 쪽 폴더가 비었으면 치워 이름이 남지 않게. 올리기나 옮기기가 실패한 뒤에도 부른다
    if (!name) return; try { await room(name, "closed"); for (const d of dirsOf(flat(name))) if (d.where === "open") await drop(d.id); } catch (e) { /* 빈 폴더가 남을 뿐이다 */ }
  }
  async function rename(dirs, name) { // 하나라도 못 바꾸면 모두 앞 이름으로 되돌려 목록이 둘로 갈라지지 않게 한다
    const did = [];
    try { for (const d of dirs) { await patch(d.id, "fields=id", { name }); did.push(d); } }
    catch (e) { for (const d of did) await patch(d.id, "fields=id", { name: d.name }).catch(() => patch(d.id, "fields=id", { name: d.name })); throw e; }
  }
  let shelfOld = "";
  function shelf(name) {
    if (busy) return; if (!canWrite()) return permit();
    hush(); shelfOld = name; $("shelf").querySelector("h2").textContent = name ? "목록 수정" : "새 목록"; $("shelfName").value = name; $("shelfTrash").parentNode.hidden = !name; $("shelfYes").textContent = name ? "저장" : "만들기";
    checkShelf(); $("shelf").showModal(); if (!name) $("shelfName").focus();
  }
  function checkShelf() {
    const key = flat($("shelfName").value), same = key && key !== flat(shelfOld) && ["문서", "자료실", ...shelfNames()].some((n) => flat(n) === key);
    $("shelfNote").textContent = same ? "이미 있는 이름입니다. 다른 이름을 적어 주세요." : "안에 볼 수 있는 자료가 있는 사람에게만 나옵니다. 목록 이름에 고객 이름을 적지 마세요."; $("shelfNote").classList.toggle("warn", !!same);
    $("shelfYes").disabled = !key || same;
  }
  $("shelfName").addEventListener("input", checkShelf);
  $("shelfName").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); if (!$("shelfYes").disabled) $("shelfYes").click(); } });
  $("shelfNo").addEventListener("click", () => $("shelf").close());
  async function work(text, job, done, fail) { // 목록 일 하나. 끝나면 드라이브에서 새로 읽는다
    if (!canWrite()) return permit();
    busy = true; draw(); say(text, true); let bad = false; try { await job(); } catch (e) { bad = true; }
    busy = false; await load(); say(bad ? fail : done);
  }
  $("shelfYes").addEventListener("click", () => {
    const old = shelfOld, name = $("shelfName").value.trim().normalize("NFC"); $("shelf").close(); if (name === old) return;
    if (view === "l:" + flat(old) || !old) view = "l:" + flat(name); const go = view;
    work("저장하는 중", async () => { if (!old) await room(name, "closed"); else await rename(dirsOf(flat(old)), name); view = go; }, old ? "목록 이름을 바꿨습니다." : "목록을 만들었습니다.", "저장하지 못했습니다. 잠시 뒤 다시 해 주세요.");
  });
  $("shelfTrash").addEventListener("click", async () => {
    const old = shelfOld, key = flat(old), n = filesIn(key).length; $("shelf").close();
    if (!await ask(`"${old}" 목록을 지울까요?`, n ? `안에 있는 자료 ${n}개는 지우지 않고 [자료실]로 옮깁니다. 누가 보는지도 그대로입니다.` : "안에 자료가 없습니다.", [], "목록 지우기", true)) return;
    work("목록을 지우는 중", async () => {
      for (const d of dirsOf(key)) { for (const f of await filesOf(d.id, "", false, true)) await patch(f.id, `fields=id&addParents=${LIB[d.where]}&removeParents=${d.id}`, {}); if (!await drop(d.id)) throw new Error("LEFT"); }
    }, n ? "목록을 지우고 자료를 자료실로 옮겼습니다." : "목록을 지웠습니다.", "목록을 다 지우지 못했습니다. 자료는 그대로 있으니 다시 해 주세요.");
  });

  $("pick").addEventListener("change", async () => {
    const files = [...$("pick").files]; if (!files.length || busy) return;
    $("ask").querySelector('input[value="closed"]').checked = true; // 늘 "팀만"에서 시작한다. "누구나"는 직접 골라야 한다
    const wait = ask(`${files.length}개를 올릴까요?`, "", files.map((f) => `${f.name} (${size(f.size)})`), "올리기", false, true); choose(); fill($("upList"), view.startsWith("l:") ? view.slice(2) : "");
    if (!await wait) return;
    const where = picked(), list = $("upList").value;
    if (!canWrite()) return permit();
    busy = true; draw(); tab(list ? "l:" + flat(list) : "files"); const failed = []; let to = ""; try { to = await room(list, where); } catch (e) { /* 아래에서 모두 못 올린 것으로 알린다 */ }
    for (const [i, f] of files.entries()) { const tell = (p) => say(`올리는 중 ${i + 1}/${files.length}, ${p}%`, true); tell(0); try { if (!to) throw new Error("ROOM"); await send(f, { name: f.name.normalize("NFC"), parents: [to] }, "", tell); } catch (e) { failed.push(f.name); } }
    if (failed.length && where === "open") await clean(list);
    busy = false; await load();
    if (failed.length) ask(`${failed.length}개를 올리지 못했습니다`, "인터넷 연결과 드라이브 남은 용량을 확인하고 다시 올려 주세요.", failed, "확인"); else say(`${files.length}개를 올렸습니다. ${where === "open" ? "누구나 봅니다." : "팀만 봅니다."}`);
  });
  // 수정: 이름, 누가 보는지, 새 파일로 바꾸기, 지우기. [저장]을 눌러야 바뀐다
  let now = null; // { f, where, ext, file }
  const nameOf = (n) => { const m = n.match(/^(.+)(\.[a-z0-9]{1,5})$/i); return m ? [m[1], m[2]] : [n, ""]; };
  const who = () => (now.where ? $("edit").querySelector("fieldset input:checked").value : "");
  function edit(f, where) {
    if (busy) return; if (!canWrite()) return permit();
    hush(); const g = f.mimeType.startsWith("application/vnd.google-apps."), [base, ext] = g ? [f.name, ""] : nameOf(f.name), id = encodeURIComponent(f.id);
    now = { f, where, ext, base, file: null };
    $("editName").value = base; $("editSwap").hidden = g; $("editTrash").hidden = !f.capabilities.canTrash;
    $("edit").querySelector("fieldset").hidden = !where; if (where) $("edit").querySelector(`fieldset input[value="${where}"]`).checked = true;
    $("editOpen").textContent = g ? "내용 고치기" : "내려받기"; $("editOpen").href = at(g ? "https://drive.google.com/open?id=" + id : "https://drive.google.com/uc?export=download&id=" + id, "closed");
    $("editListBox").hidden = !where || !shelfNames().length; if (where) fill($("editList"), flat(f.list));
    look(); $("edit").showModal();
  }
  function look() { // 고른 것에 맞춰 창을 다시 보인다. 새로 공개되는 것이 있을 때만 빨간 단추
    const risky = who() === "open" && (now.where !== "open" || !!now.file), yes = $("editYes");
    $("editExt").textContent = now.file ? nameOf(now.file.name)[1] : now.ext;
    $("editFile").hidden = !now.file; if (now.file) $("editFile").textContent = `바꿀 파일: ${now.file.name} (${size(now.file.size)}). 앞 파일은 30일 동안 드라이브의 버전 관리에 남습니다.`;
    $("edit").querySelector(".warn").hidden = !risky; yes.textContent = risky ? "공개로 저장" : "저장"; yes.classList.toggle("bad", risky); yes.disabled = !$("editName").value.trim();
  }
  $("editName").addEventListener("input", look); $("edit").querySelectorAll("fieldset input").forEach((i) => i.addEventListener("change", look));
  $("editName").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.isComposing) e.preventDefault(); });
  $("editNo").addEventListener("click", () => $("edit").close());
  $("edit").addEventListener("cancel", async (e) => { // Esc나 폰의 뒤로 가기. 고친 것이 있으면 묻는다
    if (e.target !== $("edit") || ($("editName").value === now.base && who() === (now.where || "") && !now.file && (!now.where || flat($("editList").value) === flat(now.f.list)))) return;
    e.preventDefault(); if (await ask("저장하지 않고 닫을까요?", "고친 내용이 사라집니다.", [], "닫기")) $("edit").close();
  });
  $("editSwap").addEventListener("click", () => { $("pickOne").value = ""; $("pickOne").click(); });
  $("pickOne").addEventListener("change", () => { if ($("pickOne").files[0]) { now.file = $("pickOne").files[0]; look(); } });
  $("editTrash").addEventListener("click", () => { const { f } = now; $("edit").close(); remove(f, now.where); });
  $("editYes").addEventListener("click", async () => {
    const { f, where, file } = now, to = who(), name = ($("editName").value.trim() + $("editExt").textContent).normalize("NFC"), moved = to !== (where || ""), list = where ? $("editList").value : "", shift = !!where && (moved || flat(list) !== flat(f.list));
    $("edit").close(); if (name === f.name && !shift && !file) return;
    if (!canWrite()) return permit();
    const meta = async () => patch(f.id, "fields=id,permissions(type)" + (shift ? `&addParents=${await room(list, to)}&removeParents=${f.folder}` : ""), { name });
    const body = () => file && send(file, { mimeType: file.type || "application/octet-stream" }, f.id, (p) => say(`바꾸는 중 ${p}%`, true));
    busy = true; draw(); say("저장하는 중", true); let left = false, bad = false;
    try { // 새 내용이 잠깐이라도 잘못 공개되지 않게, 팀만으로 바꿀 때는 먼저 옮기고 누구나로 바꿀 때는 나중에 옮긴다
      if (to === "open") { await body(); await meta(); } else { const r = await meta(); left = moved && (r.permissions || []).some((x) => x.type === "anyone"); await body(); }
    } catch (e) { bad = true; }
    if (shift && (where === "open" || to === "open")) for (const n of new Set([f.list, list])) await clean(n);
    busy = false; await load();
    if (bad) { say("저장하지 못했습니다."); ask("저장하지 못한 것이 있습니다", "인터넷 연결을 확인하고, 목록에서 지금 상태를 본 뒤 다시 해 주세요.", [f.name], "확인"); }
    else if (left) ask("아직 링크로 볼 수 있습니다", "이 파일은 드라이브에서 따로 링크 공유가 되어 있습니다. 드라이브에서 파일의 공유를 \"제한됨\"으로 바꿔 주세요.", [name], "확인");
    else say("저장했습니다." + (moved ? (to === "open" ? " 이제 누구나 봅니다." : " 이제 팀만 봅니다.") : shift ? ` ${list || "자료실"} 목록으로 옮겼습니다.` : ""));
  });
  async function remove(f, where) {
    if (!await ask("지울까요?", "목록에서 사라지고 드라이브 휴지통으로 갑니다. 30일 안에는 휴지통에서 되살릴 수 있습니다.", [f.name], "지우기", true)) return;
    if (!canWrite()) return permit();
    let bad = false; try { await patch(f.id, "fields=id", { trashed: true }); if (where === "open") await clean(f.list); } catch (e) { bad = true; }
    await load(); say(bad ? "지우지 못했습니다. 잠시 뒤 다시 해 주세요." : "지웠습니다.");
  }
  addEventListener("beforeunload", (e) => { if (busy) e.preventDefault(); });

  // 문서 본문은 스크립트를 막은 틀 안에서만 그린다
  const LOCK = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: https:; style-src \'unsafe-inline\' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>html{background:#fff}body{max-width:760px!important;margin:0 auto!important;padding:16px!important;font-family:Pretendard,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}img,table{max-width:100%!important}pre{white-space:pre-wrap;font:inherit}</style>';
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  async function show() {
    const id = docId(), f = docs.get(id), old = document.querySelector(".paper");
    if (old && f && old.dataset.id === id) return;
    if (old) old.remove();
    document.body.classList.toggle("reading", !!f); $("list").hidden = $("tools").hidden = !!f; $("close").hidden = $("openDrive").hidden = !f; buttons();
    $("title").textContent = f ? title(f) : "자료사이트"; document.title = $("title").textContent;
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

  $("login").addEventListener("click", () => signIn(READ));
  function signIn(scope) {
    const old = saved();
    if (!(window.google && google.accounts && google.accounts.oauth2)) return say("구글 로그인을 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요.");
    google.accounts.oauth2.initTokenClient({
      client_id: CLIENT, scope: "openid email " + scope, include_granted_scopes: true, hint: (old && old.email) || undefined, prompt: old ? "" : "select_account",
      error_callback: (e) => say(e && e.type === "popup_failed_to_open" ? "로그인 창이 막혔습니다. 팝업을 허용하고 다시 눌러 주세요." : "로그인을 마치지 못했습니다. 다시 눌러 주세요."),
      callback: async (r) => {
        if (!r || r.error || !r.access_token) return say("로그인하지 못했습니다. 다시 눌러 주세요.");
        const now = Date.now(), a = { v: 1, token: r.access_token, exp: now + (Number(r.expires_in) || 3600) * 1000, scopes: String(r.scope || "").split(" ").filter(Boolean), email: "", login: now };
        if (!usable(a)) return say("드라이브 읽기를 허용해야 더 볼 수 있습니다. 다시 누르고 체크해 주세요.");
        try { const w = await fetch("https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)", { headers: { Authorization: "Bearer " + a.token } }); a.email = (await w.json()).user.emailAddress.toLowerCase(); } catch (e) { /* 아래에서 알린다 */ }
        if (!a.email) return say("계정을 확인하지 못했습니다. 다시 눌러 주세요.");
        const before = saved() || old; // 같은 계정이면 다른 앱이 적어 둔 칸을 남긴다
        keep(before && before.email === a.email ? { ...before, ...a } : a); asked = true; load();
      },
    }).requestAccessToken();
  }
  $("logout").addEventListener("click", async () => { if (await ask("로그아웃할까요?", "같은 로그인을 쓰는 앱도 모두 로그아웃됩니다.", [], "로그아웃")) { keep(null); load(); } });
  $("close").addEventListener("click", () => { history.replaceState(null, "", location.pathname); show(); });
  addEventListener("hashchange", show);
  addEventListener("storage", (e) => { if (e.key === AUTH || e.key === null) { mem = null; load(); } });
  load();
})();
