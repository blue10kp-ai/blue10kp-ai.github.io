/* auth.js — 구글 로그인(공통 출입증 blue10kp.gauth) + 허용된 이메일만 화면 열기 + 사용 기록 보내기
   허용 목록·기록·만든 PDF는 관리자의 구글 드라이브(서버\Code.gs). 앱은 로그인 때 받은 열쇠(오전 6시까지)로 확인받는다.
   보내는 것: 고객 이름·보험사·쪽수·파일 이름과 만든 PDF(이 사실을 화면에 적어 둔다). 구글 권한은 이메일 확인만 */
(function () {
  "use strict";
  const API = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "/api" : "https://script.google.com/macros/s/AKfycbwmXUz47SI9qODJ_tFvgp8TxDnhj1V_Gbej94E5_RlIk0opTCLN4WddfvzN-Jkptq3b/exec"; // Apps Script 웹앱 주소
  const CLIENT = "482206908404-5sdbvetcrc8j7ctrhe6aa23ccmd3d05d.apps.googleusercontent.com", SCOPE = "openid email", G = "blue10kp.gauth", AM = "blue10kp.gauth.am6", ME = "easyclaim.auth";
  const $ = (id) => document.getElementById(id), get = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }, put = (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, typeof v === "string" ? v : JSON.stringify(v)); } catch (e) { /* 저장이 막혀도 이번 창에서는 씀 */ } };
  const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const six = () => { const d = new Date(); if (d.getHours() < 6) d.setDate(d.getDate() - 1); return d.setHours(6, 0, 0, 0); };
  const msg = (t, bad) => { $("gMsg").textContent = t; $("gMsg").classList.toggle("err", !!bad); }, btns = (on, other) => { $("gBtn").hidden = !on; $("gOther").hidden = !(on && other); };
  let opened = false, session = null;
  // 다른 팀원으로 바꿔 쓰기: 이 창에만 기억(새 창과 다시 로그인한 뒤에는 내 계정). 될지는 서버가 부를 때마다 확인함. as를 따로 적어 부르면(기록 줄) 그대로 보냄
  const ASK = "easyclaim.as"; let AS = null; const asOf = (me) => { try { const a = JSON.parse(sessionStorage.getItem(ASK) || "null"); return a && a.me === me && a.email && a.email !== me ? a : null; } catch (e) { return null; } }, asPut = (a) => { try { a ? sessionStorage.setItem(ASK, JSON.stringify(a)) : sessionStorage.removeItem(ASK); } catch (e) { /* 저장이 막힌 PC에서는 바꿔 쓸 수 없음 */ } };
  async function call(o) { if (AS && o.key && !("as" in o)) o = { ...o, as: AS.email }; const r = await fetch(API, { method: "POST", body: JSON.stringify(o), headers: { "Content-Type": "text/plain;charset=utf-8" } }); if (!r.ok) throw new Error("NET"); return r.json(); }
  const WHY = { wait: "허용을 기다리는 계정입니다. 관리자가 허용하면 열립니다", block: "사용이 막힌 계정입니다", token: "로그인이 끝났습니다. 다시 로그인해 주세요", login: "로그인이 끝났습니다. 다시 로그인해 주세요", gone: "보관된 파일이 없습니다", addr: "이메일 주소를 확인해 주세요", quota: "오늘 보낼 수 있는 이메일을 다 썼습니다. 내일 다시 보내 주세요", big: "파일이 커서(18MB 넘음) 이메일로 보낼 수 없습니다", aioff: "관리자가 AI 읽기를 꺼 두었습니다", nofolder: "이 고객의 폴더를 찾지 못했습니다. 신한FC에서 고객 폴더를 확인해 주세요", many: "이 고객의 폴더가 둘 이상입니다. 관리자에게 알려 주세요", as: "이 팀원으로 바꿔 쓸 수 없습니다. 맨 위에서 내 이름을 골라 주세요", ro: "이 고객은 보기만 할 수 있습니다", size: "파일이 너무 큽니다. 20MB까지 됩니다", error: "확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요" };
  let boot = null; const pre = (o) => call(o).then((r) => (r && r.ok ? r : null), () => null), preBoot = (key, email) => { if (!boot || boot.key !== key) { const t = AS ? null : get("easyclaim.team:" + email); boot = { key, team: pre({ a: "team", key }), view: t && t.team === false ? null : pre({ a: "view", key }) }; } }; // 팀원 정보와 고객 목록을 계정 확인과 나란히 미리 받음. 고객 목록이 늦어도 팀원 정보는 먼저 씀. 받은 열쇠가 지금 열쇠와 같을 때만 씀
  const load = (s) => new Promise((ok, no) => { const e = document.createElement("script"); e.src = s; e.async = false; e.onload = ok; e.onerror = no; document.body.append(e); });
  const JS = ["datepick.js", "클로드AI.js", "scan.js", "mine.js", "app.js"]; for (const f of JS) { const l = document.createElement("link"); l.rel = "preload"; l.as = "script"; l.href = f + "?v=" + document.querySelector('meta[name="app-version"]').content; document.head.append(l); } // 계정을 확인하는 동안 화면 파일을 미리 받아 둠(실행은 확인한 뒤 순서대로)
  async function open(o) {
    window.__set = o.set; window.__ai = !!o.ai; window.__email = o.email; window.__as = AS; session = { email: o.email, key: o.key, exp: o.exp }; const email = o.email; put(ME, session); preBoot(o.key, email); $("gate").hidden = true; $("app").hidden = false; $("who").title = `로그아웃 (${email})`; $("who").setAttribute("aria-label", $("who").title); $("adBtn").hidden = !o.admin || !!AS; if (o.can) people();
    if (!opened) { opened = true; const v = document.querySelector('meta[name="app-version"]').content; try { await Promise.all(JS.concat(o.admin && !AS ? "admin.js" : []).map((f) => load(f + "?v=" + v))); } catch (e) { $("app").hidden = true; $("gate").hidden = false; msg("화면을 불러오지 못했습니다. 새로고침해 주세요", true); } }
  }
  // 맨 위의 이름 고르기(신한FC와 같은 방식, 사번순). 바꾸면 화면을 새로 열어 앞 사람의 고객과 서류가 섞이지 않게 함
  async function people() {
    const s = $("asS"), me = session.email, now = AS ? AS.email : me, opt = (e, n) => { const x = document.createElement("option"); x.value = e; x.textContent = n; x.selected = e === now; return x; }, draw = (l) => { const own = l.find((x) => x[0] === me); if (!own) l = [[me, "내 계정"], ...l]; s.replaceChildren(...l.map(([e, n]) => opt(e, e === me && own ? n + " (나)" : l.some((y) => y[1] === n && y[0] !== e) ? `${n} (${e})` : n))); };
    draw(AS ? [[AS.email, AS.name]] : []); s.hidden = false; s.classList.toggle("on", !!AS); $("asM").hidden = !AS; $("asM").textContent = AS ? `${AS.name} FC로 쓰는 중` : ""; let L = [];
    s.onchange = () => {
      const to = s.value, x = L.find((v) => v[0] === to); if (to === now) return; const back = to === me;
      if (window.__busy && window.__busy() && !confirm(`넣은 서류와 고른 것이 사라집니다. 저장하는 중인 것도 멈춥니다. ${back ? "내 계정으로 돌아갈까요?" : `${x[1]} FC로 바꿀까요?`}`)) { s.value = now; return; }
      asPut(back ? null : { me, email: to, name: x[1] }); window.__leave = true; location.reload();
    };
    try { const r = await call({ a: "people", key: session.key }); if (r.ok) { L = r.list; draw(L.some((v) => v[0] === now) || now === me ? L : [[AS.email, AS.name], ...L]); } } catch (e) { console.warn("팀원 목록", e); }
  }
  function shut(t, bad) { session = null; put(ME, null); if (opened) { location.reload(); return; } $("app").hidden = true; $("gate").hidden = false; msg(t || "", bad); btns(true, bad); }
  async function enter(token) { // 구글 출입증 → 시트에서 허용 확인 → 열쇠
    msg("확인 중"); btns(false); let r; try { r = await call({ a: "login", token }); } catch (e) { msg("인터넷 연결을 확인하고 다시 눌러 주세요", true); return btns(true); }
    if (r.ok) { AS = null; asPut(null); return open({ email: r.email, key: r.key, exp: r.exp, admin: r.admin, ai: r.ai, set: r.set, can: r.can }); } put(ME, null); msg((r.email ? r.email + "\n" : "") + (WHY[r.why] || WHY.error), true); btns(true, true); return r;
  }
  function am6() { const g = get(G); if (g && (g.login || g.exp - 3600000) < six()) { put(G, null); put(AM, day()); } }
  function login(pick) {
    if (!(window.google && google.accounts && google.accounts.oauth2)) return msg("구글 로그인을 불러오는 중입니다. 잠시 뒤 다시 눌러 주세요", true);
    const old = get(G); let again = ""; try { again = localStorage.getItem(AM); } catch (e) { /* 없음 */ }
    google.accounts.oauth2.initTokenClient({
      client_id: CLIENT, scope: SCOPE, include_granted_scopes: true, hint: pick ? undefined : (old && old.email) || undefined, prompt: pick || again === day() ? "select_account" : "",
      error_callback: (e) => msg(e && e.type === "popup_failed_to_open" ? "로그인 창이 막혔습니다. 팝업을 허용해 주세요" : "로그인을 마치지 못했습니다. 다시 눌러 주세요", true),
      callback: async (r) => {
        if (!r || r.error || !r.access_token) return msg("로그인하지 못했습니다. 다시 눌러 주세요", true);
        const now = Date.now(), x = await enter(r.access_token), e = (session && session.email) || (x && x.email); if (!e) return;
        put(G, { v: 1, token: r.access_token, exp: now + (Number(r.expires_in) || 3600) * 1000, scopes: String(r.scope || "").split(" ").filter(Boolean), email: e, login: now }); put(AM, null);
      }
    }).requestAccessToken();
  }
  // AI 서버에 보낼 구글 토큰(한 시간짜리). 남아 있으면 그대로, 끝났으면 로그인한 계정으로 다시 받음(누른 자리에서 불러야 창이 안 막힘)
  let tk = null;
  window.googleToken = (quiet) => new Promise((ok, no) => {
    const g = get(G), me = session && session.email, live = [tk, g].find((x) => x && x.token && x.email === me && x.exp > Date.now() + 120000); if (live) return ok(live.token); if (quiet) return no(new Error("TAP"));
    if (!(window.google && google.accounts && google.accounts.oauth2)) return no(new Error("구글 로그인을 불러오지 못했습니다. 새로고침해 주세요"));
    google.accounts.oauth2.initTokenClient({ client_id: CLIENT, scope: SCOPE, include_granted_scopes: true, hint: me, prompt: "",
      error_callback: (e) => no(new Error(e && e.type === "popup_failed_to_open" ? "구글 확인 창이 막혔습니다. 팝업을 허용해 주세요" : "구글 확인을 마치지 못했습니다")),
      callback: (r) => { if (!r || r.error || !r.access_token) return no(new Error("구글 확인을 마치지 못했습니다")); tk = { token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000, email: me }; ok(tk.token); } }).requestAccessToken();
  });
  $("gBtn").addEventListener("click", () => login(false)); $("gOther").addEventListener("click", () => login(true));
  $("who").addEventListener("click", () => { if (window.__busy && window.__busy()) { if (!confirm("넣은 서류와 고른 보험사가 사라집니다. 모든 앱에서 로그아웃할까요?")) return; } else if (!confirm("모든 앱에서 로그아웃됩니다")) return; window.__leave = true; put(G, null); shut(); });
  // 새로고침: 화면을 다시 엶. 넣은 것이 있으면 한 번만 물어봄(__leave로 창 닫기 경고가 또 뜨지 않게)
  // 앱 설치: 브라우저가 주는 설치 창을 잡아 두었다가 누르면 엶. 설치된 앱 창에서는 숨김. 설치 창을 안 주면(이미 설치했거나 다른 브라우저) 방법을 알림
  let inst = null; $("inB").hidden = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); inst = e; }); addEventListener("appinstalled", () => { inst = null; $("inB").hidden = true; });
  $("inB").addEventListener("click", () => { if (!inst) return window.__toast && window.__toast("이미 설치했으면 바탕 화면이나 시작 메뉴에서 열어 주세요. 아니면 크롬이나 엣지의 주소창 오른쪽 설치 아이콘을 눌러 주세요"); const e = inst; inst = null; e.prompt(); });
  $("reB").addEventListener("click", () => { if (window.__busy && window.__busy()) { if (!confirm("넣은 서류와 고른 것이 사라집니다. 저장하는 중인 것도 멈춥니다. 새로고침할까요?")) return; window.__leave = true; } location.reload(); });
  // 사용 기록: 시작은 바로 적혀야 진행하고, 결과는 못 보내면 이 PC에 잠깐 두었다가 다시 보냄
  const Q = "easyclaim.queue"; let sending = false;
  let run = null; const flush = () => (run = (run || Promise.resolve()).then(() => (navigator.locks ? navigator.locks.request(Q, flush1) : flush1())).catch((e) => console.warn("기록 보내기", e))); // 두 탭이 같은 줄을 함께 보내지 않게 한 번에 한 탭만
  // 줄마다 만든 사람(who)을 적어 그 사람이 로그인했을 때만 보냄. 서버가 잠깐 오류면 버리지 않고 남겨 둠. 30일 넘은 것은 지움
  const same = (a, b) => a.k === b.k, keepQ = (l) => put(Q, l.length ? l.slice(-100) : null), newK = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  { const old = get(ME), l = get(Q) || []; if (l.length) keepQ(l.map((x) => (x.k ? x : { ...x, k: newK(), t: Date.now(), who: (old && old.email) || "" })).filter((x) => x.t > Date.now() - 30 * 864e5)); }
  async function flush1() {
    if (sending || !session) return; sending = true;
    try {
      for (const x of (get(Q) || []).filter((v) => session && v.who === session.email)) {
        const { t, who, ...o } = x, r = await call({ ...o, as: o.as || "", key: session.key }); if (!r.ok && r.why === "as") continue; /* 바꿔 쓰기가 꺼졌으면 남겨 둠 */ if (!r.ok && r.why === "login" && window.__busy && window.__busy()) break; /* 일하는 중이면 남겨 두고, 다시 로그인한 뒤에 보냄 */ if (!r.ok && r.why !== "error") { stop(r.why); break; }
        if (r.ok) { keepQ((get(Q) || []).filter((v) => !same(v, x))); if (x.ev === "done" && window.Mine) Mine.fresh(); }
      }
    } catch (e) { /* 다음에 다시 */ } sending = false;
  }
  // 서버 부르기. 일하는 중에 로그인이 끝났으면 화면을 그대로 두고 다시 로그인한 뒤 한 번 더 부름
  async function send(o) {
    const me = session; if (!me) throw new Error(WHY.login); let r = await call({ ...o, key: me.key });
    if (!r.ok && r.why === "login" && window.__busy && window.__busy()) { if (session && session.key === me.key) await relogin(); if (!session) throw new Error(WHY.login); r = await call({ ...o, key: session.key }); }
    return r;
  }
  let re = null;
  function relogin() {
    return re || (re = new Promise((ok, no) => {
      const D = document.createElement("dialog"), me = session.email; D.innerHTML = '<div class="dh"><h2>다시 로그인해 주세요</h2></div><p>로그인이 끝났습니다. 넣은 서류는 그대로 있습니다. 같은 계정으로 로그인하면 이어서 합니다</p><p class="note" role="status"></p><div class="cf" style="gap:8px"><button type="button" class="b dng" data-other>서류를 지우고 다른 계정으로</button> <button type="button" class="b" data-x>나중에</button> <button type="button" class="b p" data-ok>Google 계정으로 로그인</button></div>';
      const say = (t) => { D.querySelector(".note").textContent = t; }, end = (e) => { D.close(); D.remove(); re = null; e ? no(e) : ok(); }; say(me); document.body.append(D); D.showModal();
      D.addEventListener("cancel", (e) => { e.preventDefault(); end(new Error(WHY.login)); }); D.querySelector("[data-x]").onclick = () => end(new Error(WHY.login));
      D.querySelector("[data-other]").onclick = () => { if (!confirm("넣은 서류가 이 화면에서 모두 사라집니다. 원래 파일은 그대로 있습니다.\n\n다른 계정으로 로그인할까요?")) return; put(ME, null); put(G, null); session = null; window.__leave = true; location.reload(); };
      D.querySelector("[data-ok]").onclick = () => {
        if (!(window.google && google.accounts && google.accounts.oauth2)) return say("구글 로그인을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요");
        google.accounts.oauth2.initTokenClient({ client_id: CLIENT, scope: SCOPE, include_granted_scopes: true, hint: me, prompt: "",
          error_callback: () => say("로그인을 마치지 못했습니다. 팝업을 허용하고 다시 눌러 주세요"),
          callback: async (g) => {
            if (!g || g.error || !g.access_token) return say("로그인하지 못했습니다. 다시 눌러 주세요"); say("확인 중"); let r; try { r = await call({ a: "login", token: g.access_token }); } catch (e) { return say("인터넷 연결을 확인하고 다시 눌러 주세요"); }
            if (!D.open) return; if (r.email && r.email !== me) return say(`${me} 계정으로 로그인해 주세요. 지금 화면의 서류는 그 계정의 것입니다`); if (!r.ok) return say(WHY[r.why] || WHY.error);
            const now = Date.now(); session = { email: me, key: r.key, exp: r.exp }; put(ME, session); put(G, { v: 1, token: g.access_token, exp: now + (Number(g.expires_in) || 3600) * 1000, scopes: String(g.scope || "").split(" ").filter(Boolean), email: me, login: now }); put(AM, null); window.__ai = !!r.ai; end();
          } }).requestAccessToken();
      };
    }));
  }
  function stop(why) { put(ME, null); if (why === "login") put(G, null); session = null; window.__leave = true; alert(WHY[why] || WHY.error); location.reload(); }
  window.Usage = {
    why: (w) => WHY[w] || WHY.error,
    boot() { const b = boot; boot = null; return b && session && b.key === session.key ? { team: b.team, view: b.view } : {}; },
    async ask(o) { if (!session) throw new Error(WHY.login); let r; try { r = await send(o); } catch (e) { throw new Error(e.message === WHY.login ? WHY.login : "인터넷 연결을 확인해 주세요"); } if (!r.ok) throw Object.assign(new Error(WHY[r.why] || WHY.error), { why: r.why }); return r; },
    async start(o) { if (!session) throw new Error(WHY.login); let r; try { r = await send({ a: "log", ev: "start", ...o }); } catch (e) { throw new Error(e.message === WHY.login ? WHY.login : "인터넷에 연결되어야 시작할 수 있습니다"); } if (!r.ok) { if (r.why !== "error" && r.why !== "as") stop(r.why); throw new Error(WHY[r.why] || WHY.error); } },
    // 만든 PDF를 관리자 드라이브로. 4MB씩, 끊기면 처음부터 두 번 더
    async upload(job, i, blob) {
      const post = async (o) => { if (!session) throw new Error(WHY.login); const r = await send({ a: "up", job, i, ...o }); if (!r.ok) throw new Error(r.why); return r; }, P = 4 * 1024 * 1024;
      for (let n = 0; ; n++) try {
        await flush(); const s = await post({ step: "start", size: blob.size }); if (s.done) return s.at; let z = null;
        for (let at = 0; at < blob.size; at += P) { const data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(",") + 1)); f.onerror = no; f.readAsDataURL(blob.slice(at, at + P)); }); z = await post({ step: "part", at, data }); } return z && z.at; // 보관한 곳 { in, why }. 예전 서버는 알려 주지 않음
      } catch (e) { if (n >= 2 || e.message === WHY.login) throw e; await new Promise((r) => setTimeout(r, 1500 * (n + 1))); }
    },
    async sample(o, blob) { // 고객용 샘플 청구서 저장: 4MB씩. 끊기면 처음부터 다시 누름(반쯤 올라간 것은 파일로 남지 않음)
      const P = 4 * 1024 * 1024, up = (await Usage.ask({ a: "smpup", step: "start", size: blob.size, ...o })).up; let r = null;
      for (let at = 0; at < blob.size; at += P) { const data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(",") + 1)); f.onerror = no; f.readAsDataURL(blob.slice(at, at + P)); }); r = await Usage.ask({ a: "smpup", step: "part", up, at, data }); } if (!r || !r.done) throw new Error(WHY.error); return r;
    },
    send(ev, o) { const q = get(Q) || []; if (session) q.push({ a: "log", ev, ...o, k: newK(), t: Date.now(), who: session.email, as: AS ? AS.email : "" }); keepQ(q); if (ev === "done" && window.Mine) Mine.stale(); flush(); }
  };
  async function check() { // 6시가 지났거나 허용이 풀렸으면 닫음(작업 중에는 끝날 때까지 기다림)
    if (!session || (window.__busy && window.__busy())) return; if (session.exp <= Date.now()) { am6(); return shut(); }
    try { const r = await call({ a: "check", key: session.key }); if (!r.ok && r.why !== "error") return shut(WHY[r.why], true); if (r.ok && AS && r.as !== AS.email) return location.reload(); if (r.ok) window.__ai = !!r.ai; flush(); } catch (e) { /* 연결이 끊긴 것은 그대로 둠 */ }
  }
  let ck = Date.now(); setInterval(() => { if (session && (session.exp <= Date.now() || Date.now() - ck > 600000)) { ck = Date.now(); check(); } }, 60000); document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - ck > 60000) { ck = Date.now(); check(); } });
  (async () => {
    if (!/^(https:|\/)/.test(API)) { btns(false); return msg("준비 중입니다. 곧 로그인할 수 있습니다"); } // 서버 주소를 넣기 전
    am6(); btns(false); const s = get(ME), g = get(G);
    if (s && s.key && s.exp > Date.now()) { AS = asOf(s.email); preBoot(s.key, s.email); try { let r = await call({ a: "check", key: s.key }); if (r.ok) { if (AS && r.as !== AS.email) { AS = null; asPut(null); boot = null; r = await call({ a: "check", key: s.key }); if (!r.ok) return shut(WHY[r.why], true); alert("다른 팀원으로 바꿔 쓸 수 없어 내 계정으로 엽니다"); } await open({ ...s, admin: r.admin, ai: r.ai, set: r.set, can: r.can }); return flush(); } put(ME, null); if (r.why === "wait" || r.why === "block") { msg(s.email + "\n" + WHY[r.why], true); return btns(true, true); } } catch (e) { msg("인터넷 연결을 확인하고 새로고침해 주세요", true); return btns(true); } }
    if (g && g.token && g.exp > Date.now() + 120000) { await enter(g.token); return flush(); }
    msg(""); btns(true);
  })();
  if (window.AutoUpdate) AutoUpdate.start({ isBusy: () => !!(window.__busy && window.__busy()), toast: (m) => window.__toast && window.__toast(m) });
})();
