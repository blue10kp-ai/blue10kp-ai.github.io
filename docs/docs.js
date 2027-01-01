// 제한 문서: 본문은 이 저장소에 없고 구글 드라이브 폴더에 있다. 읽을 수 있는 사람은 그 폴더의 공유가 정하고, 구글이 막는다.
// 여기서 로그인을 묻는 것은 그 사람의 권한으로 드라이브를 읽기 위해서일 뿐이다. 이 파일에 문서 제목, 내용, 허용한 이메일을 적지 않는다.
"use strict";
(() => {
  const SPACES = [ // 폴더 번호는 공개되어도 된다. 공유받지 않은 사람에게는 구글이 "없음"으로 답한다
    { name: "팀 문서", folder: "1rN8BBAaZuCkz-qD5rhtmXosjsZhZOlP0" },
    { name: "관리자 문서", folder: "1HyTyWYksYKLsR-4zDrUJaOv-TB3d3H1N" },
  ];
  const CLIENT = "482206908404-5sdbvetcrc8j7ctrhe6aa23ccmd3d05d.apps.googleusercontent.com";
  const READ = "https://www.googleapis.com/auth/drive.readonly", DRIVE = "https://www.googleapis.com/auth/drive";
  const AUTH = "blue10kp.gauth", API = "https://www.googleapis.com/drive/v3/files"; // AUTH: 앱들이 함께 쓰는 로그인(app-common/docs/공통로그인.md)
  const GDOC = "application/vnd.google-apps.document";
  const $ = (id) => document.getElementById(id);
  let mem = null, docs = new Map(), turn = 0;

  const saved = () => { try { const a = JSON.parse(localStorage.getItem(AUTH) || "null"); return a && a.token ? a : mem; } catch (e) { return mem; } };
  const usable = (a) => a && a.exp > Date.now() + 120000 && (a.scopes || []).some((s) => s === READ || s === DRIVE);
  const keep = (a) => { mem = a; try { a ? localStorage.setItem(AUTH, JSON.stringify(a)) : localStorage.removeItem(AUTH); } catch (e) { /* 저장이 막혀도 이 창에서는 읽는다 */ } };
  const gate = (text, button) => { $("gate").hidden = false; $("why").textContent = text; $("login").hidden = !button; if (button) $("login").textContent = button; };

  async function get(url, type) {
    const a = saved();
    if (!usable(a)) throw new Error("LOGIN");
    const r = await fetch(url, { headers: { Authorization: "Bearer " + a.token } });
    if (r.status === 401) { const now = saved(); if (now && now.token === a.token) keep(null); throw new Error("LOGIN"); }
    if (!r.ok) throw Object.assign(new Error("HTTP"), { status: r.status });
    return type === "text" ? r.text() : r.json();
  }
  async function filesOf(folder) {
    const out = []; let page = "";
    do {
      const q = new URLSearchParams({ q: `'${folder}' in parents and trashed = false`, orderBy: "name_natural", pageSize: "200", fields: "nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink)" });
      if (page) q.set("pageToken", page);
      const r = await get(API + "?" + q); out.push(...(r.files || [])); page = r.nextPageToken || "";
    } while (page);
    return out;
  }
  async function open(folder) { // 공유받지 않았으면 null
    try { await get(`${API}/${folder}?fields=id`); } catch (e) { if (e.status === 404 || e.status === 403) return null; throw e; }
    return filesOf(folder);
  }

  const inPage = (f) => f.mimeType === GDOC || /^text\/(html|plain|markdown)$/.test(f.mimeType);
  const title = (f) => f.name.replace(/\.(html?|txt|md|pdf|docx|xlsx|pptx)$/i, "");
  const arrow = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
  function row(f) {
    const here = inPage(f), el = document.createElement("a"), span = document.createElement("span"), b = document.createElement("b"), small = document.createElement("small");
    el.className = "doc"; el.href = here ? "#doc=" + encodeURIComponent(f.id) : "https://drive.google.com/open?id=" + encodeURIComponent(f.id);
    if (!here) { el.target = "_blank"; el.rel = "noopener"; }
    b.textContent = title(f);
    small.textContent = new Date(f.modifiedTime).toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric" }) + " 고침" + (here ? "" : ", 드라이브에서 열림");
    span.append(b, small); el.append(span); el.insertAdjacentHTML("beforeend", arrow);
    return el;
  }
  async function load() {
    const my = ++turn;
    $("logout").hidden = !usable(saved());
    if (!usable(saved())) { docs = new Map(); $("spaces").replaceChildren(); gate("허용된 구글 계정으로 로그인하면 목록이 나옵니다.", "Google 계정으로 로그인"); return show(); }
    gate("불러오는 중", "");
    try {
      const lists = await Promise.all(SPACES.map((s) => open(s.folder)));
      if (my !== turn) return;
      docs = new Map(lists.flatMap((l) => l || []).map((f) => [f.id, f]));
      $("spaces").replaceChildren(...SPACES.flatMap((s, i) => {
        if (!lists[i]) return [];
        const box = document.createElement("div"), h = document.createElement("h3"), card = document.createElement("div");
        box.className = "space"; card.className = "card"; h.textContent = s.name;
        if (lists[i].length) card.append(...lists[i].map(row)); else { const p = document.createElement("p"); p.className = "msg"; p.textContent = "아직 문서가 없습니다."; card.append(p); }
        box.append(h, card); return [box];
      }));
      if (lists.some(Boolean)) $("gate").hidden = true;
      else gate(`${(saved() || {}).email || "이 계정"}은 아직 허용되지 않았습니다. 관리자에게 이 계정의 지메일 주소를 알려 주세요.`, "다른 계정으로 로그인");
    } catch (e) {
      if (my !== turn) return;
      if (e.message === "LOGIN") return load();
      gate("목록을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.", "다시 불러오기");
    }
    show();
  }

  // 문서 본문은 스크립트를 막은 틀 안에서만 그린다
  const LOCK = '<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data: https:; style-src \'unsafe-inline\' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>html{background:#fff}body{max-width:760px!important;margin:0 auto!important;padding:16px!important;font-family:Pretendard,"Apple SD Gothic Neo","Noto Sans KR","Malgun Gothic",sans-serif;line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}img,table{max-width:100%!important}pre{white-space:pre-wrap;font:inherit}</style>';
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
  async function show() {
    const id = decodeURIComponent((location.hash.match(/^#doc=(.+)$/) || [])[1] || ""), f = docs.get(id), old = document.querySelector(".paper");
    if (old && f && old.dataset.id === id) return;
    if (old) old.remove();
    document.body.classList.toggle("reading", !!f); $("list").hidden = !!f; $("close").hidden = $("openDrive").hidden = !f; $("logout").hidden = !!f || !usable(saved());
    $("title").textContent = f ? title(f) : "문서"; document.title = $("title").textContent;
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

  $("login").addEventListener("click", () => {
    const again = $("login").textContent === "다시 불러오기", other = $("login").textContent.startsWith("다른"), old = saved();
    if (again) return load();
    if (!(window.google && google.accounts && google.accounts.oauth2)) return gate("구글 로그인을 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요.", "Google 계정으로 로그인");
    google.accounts.oauth2.initTokenClient({
      client_id: CLIENT, scope: "openid email " + READ, include_granted_scopes: true, hint: other ? undefined : (old && old.email) || undefined, prompt: other ? "select_account" : "",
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
  });
  $("logout").addEventListener("click", () => { if (confirm("같은 로그인을 쓰는 앱도 모두 로그아웃됩니다. 로그아웃할까요?")) { keep(null); load(); } });
  $("close").addEventListener("click", () => { history.replaceState(null, "", location.pathname); show(); });
  addEventListener("hashchange", show);
  addEventListener("storage", (e) => { if (e.key === AUTH || e.key === null) { mem = null; load(); } });
  load();
})();
