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
  async function call(o) { const r = await fetch(API, { method: "POST", body: JSON.stringify(o), headers: { "Content-Type": "text/plain;charset=utf-8" } }); if (!r.ok) throw new Error("NET"); return r.json(); }
  const WHY = { wait: "허용을 기다리는 계정입니다. 관리자가 허용하면 열립니다", block: "사용이 막힌 계정입니다", token: "로그인이 끝났습니다. 다시 로그인해 주세요", login: "로그인이 끝났습니다. 다시 로그인해 주세요", gone: "보관된 파일이 없습니다", addr: "이메일 주소를 확인해 주세요", quota: "오늘 보낼 수 있는 이메일을 다 썼습니다. 내일 다시 보내 주세요", big: "파일이 커서(18MB 넘음) 이메일로 보낼 수 없습니다", aioff: "관리자가 AI 읽기를 꺼 두었습니다", error: "확인하지 못했습니다. 잠시 뒤 다시 눌러 주세요" };
  const load = (s) => new Promise((ok, no) => { const e = document.createElement("script"); e.src = s; e.onload = ok; e.onerror = no; document.body.append(e); });
  async function open(o) {
    window.__set = o.set; window.__ai = !!o.ai; window.__email = o.email; session = { email: o.email, key: o.key, exp: o.exp }; const email = o.email; put(ME, session); $("gate").hidden = true; $("app").hidden = false; $("who").textContent = "로그아웃"; $("who").title = email; $("adBtn").hidden = !o.admin;
    if (!opened) { opened = true; const v = document.querySelector('meta[name="app-version"]').content; try { for (const f of ["datepick.js", "클로드AI.js", "scan.js", "mine.js", "app.js"].concat(o.admin ? "admin.js" : [])) await load(f + "?v=" + v); } catch (e) { $("app").hidden = true; $("gate").hidden = false; msg("화면을 불러오지 못했습니다. 새로고침해 주세요", true); } }
  }
  function shut(t, bad) { session = null; put(ME, null); if (opened) { location.reload(); return; } $("app").hidden = true; $("gate").hidden = false; msg(t || "", bad); btns(true, bad); }
  async function enter(token) { // 구글 출입증 → 시트에서 허용 확인 → 열쇠
    msg("확인 중"); btns(false); let r; try { r = await call({ a: "login", token }); } catch (e) { msg("인터넷 연결을 확인하고 다시 눌러 주세요", true); return btns(true); }
    if (r.ok) return open({ email: r.email, key: r.key, exp: r.exp, admin: r.admin, ai: r.ai, set: r.set }); put(ME, null); msg((r.email ? r.email + "\n" : "") + (WHY[r.why] || WHY.error), true); btns(true, true); return r;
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
  // 사용 기록: 시작은 바로 적혀야 진행하고, 결과는 못 보내면 이 PC에 잠깐 두었다가 다시 보냄
  const Q = "easyclaim.queue"; let sending = false;
  let run = null; const flush = () => run || (run = flush1().finally(() => { run = null; }));
  async function flush1() { if (sending || !session) return; sending = true; try { let q = get(Q) || []; while (q.length) { const r = await call({ ...q[0], key: session.key }); if (!r.ok && r.why !== "error") { stop(r.why); break; } q = (get(Q) || []).slice(1); put(Q, q.length ? q : null); } } catch (e) { /* 다음에 다시 */ } sending = false; }
  function stop(why) { put(ME, null); if (why === "login") put(G, null); session = null; window.__leave = true; alert(WHY[why] || WHY.error); location.reload(); }
  window.Usage = {
    async ask(o) { if (!session) throw new Error(WHY.login); let r; try { r = await call({ ...o, key: session.key }); } catch (e) { throw new Error("인터넷 연결을 확인해 주세요"); } if (!r.ok) throw new Error(WHY[r.why] || WHY.error); return r; },
    async start(o) { if (!session) throw new Error(WHY.login); let r; try { r = await call({ a: "log", ev: "start", ...o, key: session.key }); } catch (e) { throw new Error("인터넷에 연결되어야 시작할 수 있습니다"); } if (!r.ok) { if (r.why !== "error") stop(r.why); throw new Error(WHY[r.why] || WHY.error); } },
    // 만든 PDF를 관리자 드라이브로. 4MB씩, 끊기면 처음부터 두 번 더
    async upload(job, i, blob) {
      const post = async (o) => { if (!session) throw new Error(WHY.login); const r = await call({ a: "up", job, i, ...o, key: session.key }); if (!r.ok) throw new Error(r.why); return r; }, P = 4 * 1024 * 1024;
      for (let n = 0; ; n++) try {
        await flush(); if ((await post({ step: "start", size: blob.size })).done) return;
        for (let at = 0; at < blob.size; at += P) { const data = await new Promise((ok, no) => { const f = new FileReader(); f.onload = () => ok(f.result.slice(f.result.indexOf(",") + 1)); f.onerror = no; f.readAsDataURL(blob.slice(at, at + P)); }); await post({ step: "part", at, data }); } return;
      } catch (e) { if (n >= 2) throw e; await new Promise((r) => setTimeout(r, 1500 * (n + 1))); }
    },
    send(ev, o) { const q = get(Q) || []; q.push({ a: "log", ev, ...o }); put(Q, q.slice(-100)); flush(); }
  };
  async function check() { // 6시가 지났거나 허용이 풀렸으면 닫음(작업 중에는 끝날 때까지 기다림)
    if (!session || (window.__busy && window.__busy())) return; if (session.exp <= Date.now()) { am6(); return shut(); }
    try { const r = await call({ a: "check", key: session.key }); if (!r.ok && r.why !== "error") return shut(WHY[r.why], true); if (r.ok) window.__ai = !!r.ai; flush(); } catch (e) { /* 연결이 끊긴 것은 그대로 둠 */ }
  }
  let ck = Date.now(); setInterval(() => { if (session && (session.exp <= Date.now() || Date.now() - ck > 600000)) { ck = Date.now(); check(); } }, 60000); document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - ck > 60000) { ck = Date.now(); check(); } });
  (async () => {
    if (!/^(https:|\/)/.test(API)) { btns(false); return msg("준비 중입니다. 곧 로그인할 수 있습니다"); } // 서버 주소를 넣기 전
    am6(); btns(false); const s = get(ME), g = get(G);
    if (s && s.key && s.exp > Date.now()) { try { const r = await call({ a: "check", key: s.key }); if (r.ok) { await open({ ...s, admin: r.admin, ai: r.ai, set: r.set }); return flush(); } put(ME, null); if (r.why === "wait" || r.why === "block") { msg(s.email + "\n" + WHY[r.why], true); return btns(true, true); } } catch (e) { msg("인터넷 연결을 확인하고 새로고침해 주세요", true); return btns(true); } }
    if (g && g.token && g.exp > Date.now() + 120000) { await enter(g.token); return flush(); }
    msg(""); btns(true);
  })();
  if (window.AutoUpdate) AutoUpdate.start({ isBusy: () => !!(window.__busy && window.__busy()), toast: (m) => window.__toast && window.__toast(m) });
})();
