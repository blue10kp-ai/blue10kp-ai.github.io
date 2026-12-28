/* scan.js — 서류 그림 다루기: 파일 → 쪽, 정리(그림자·잡티), 글자 읽기, 이름·날짜·종류 찾기, 신분증 테두리 찾기·펴기
   모든 일은 이 PC의 브라우저 안에서만 한다. 서류를 밖으로 보내는 코드를 넣지 않는다. */
(function (g) {
  "use strict";
  const CDN = "https://cdn.jsdelivr.net/npm/";
  const LIB = {
    pdfjs: ["pdfjs-dist@3.11.174/build/pdf.min.js", "sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e"],
    pdflib: ["pdf-lib@1.17.1/dist/pdf-lib.min.js", "sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI"],
    pako: ["pako@1.0.11/dist/pako.min.js", "sha384-4NCF4sE5VX/W8Juvr+V9At6hCk146OuwgRSD6r857Tlar3RMK6IkyQ7W0xnNCZnG"],
    utif: ["utif@3.1.0/UTIF.js", "sha384-RyBmXHdfZ/Uon+ud+/AqSyWpUWnKYt2tkRG/P4gWoRUGDU+qIAV3tGBPNlYTBZEF"],
    tess: ["tesseract.js@5.1.1/dist/tesseract.min.js", "sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F"]
  };
  const loaded = {};
  function lib(k) {
    return loaded[k] || (loaded[k] = new Promise((ok, no) => {
      const s = document.createElement("script"); s.src = CDN + LIB[k][0]; s.integrity = LIB[k][1]; s.crossOrigin = "anonymous";
      s.onload = ok; s.onerror = () => { loaded[k] = null; s.remove(); no(new Error("필요한 도구를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요")); };
      document.head.appendChild(s);
    }));
  }
  const canvas = (w, h, fill) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); if (fill) { const x = c.getContext("2d"); x.fillStyle = fill; x.fillRect(0, 0, c.width, c.height); } return c; };
  const ctx = (c) => c.getContext("2d", { willReadFrequently: true });
  const toBlob = (c, type, q) => new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("그림을 만들지 못했습니다"))), type || "image/jpeg", q));
  function scaled(src, k) { const c = canvas(src.width * k, src.height * k, "#fff"), x = ctx(c); x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, c.width, c.height); return c; }
  function rotate(src, deg) { // 시계방향 0·90·180·270
    deg = ((deg % 360) + 360) % 360; if (!deg) return src;
    const s = deg % 180, c = canvas(s ? src.height : src.width, s ? src.width : src.height, "#fff"), x = ctx(c);
    x.translate(c.width / 2, c.height / 2); x.rotate((deg * Math.PI) / 180); x.drawImage(src, -src.width / 2, -src.height / 2); return c;
  }
  async function blobCanvas(blob) {
    const b = await createImageBitmap(blob, { imageOrientation: "from-image" }), c = canvas(b.width, b.height, "#fff"); ctx(c).drawImage(b, 0, 0); b.close(); return c;
  }

  // ---- PDF 열기·그리기 (rAF를 쓰지 않는 print 방식: 탭이 가려져도 멈추지 않음) ----
  async function openPdf(buf) {
    await lib("pdfjs");
    if (!pdfjsLib.GlobalWorkerOptions.workerSrc) pdfjsLib.GlobalWorkerOptions.workerSrc = CDN + "pdfjs-dist@3.11.174/build/pdf.worker.min.js";
    return pdfjsLib.getDocument({ data: new Uint8Array(buf.slice(0)), cMapUrl: CDN + "pdfjs-dist@3.11.174/cmaps/", cMapPacked: true, standardFontDataUrl: CDN + "pdfjs-dist@3.11.174/standard_fonts/", isEvalSupported: false }).promise;
  }
  async function pdfPage(page, dpi, maxSide) {
    const v = page.getViewport({ scale: 1 }); let k = dpi / 72; if (maxSide) k = Math.min(k, maxSide / Math.max(v.width, v.height));
    const vp = page.getViewport({ scale: k }), c = canvas(vp.width, vp.height, "#fff");
    await page.render({ canvasContext: ctx(c), viewport: vp, intent: "print" }).promise;
    return { canvas: c, w: v.width, h: v.height, vp };
  }
  async function pdfWords(page, vp) { // 글자가 들어 있는 PDF면 글자 읽기 없이 바로
    const t = await page.getTextContent(), out = [];
    for (const it of t.items) {
      if (!it.str || !it.str.trim()) continue;
      const m = pdfjsLib.Util.transform(vp.transform, it.transform), h = Math.hypot(m[2], m[3]) || 10;
      if (Math.abs(m[1]) > Math.abs(m[0])) return []; // 누운 글자면 그림으로 읽는다
      out.push({ text: it.str, x0: m[4], y0: m[5] - h, x1: m[4] + it.width * vp.scale, y1: m[5] + h * 0.15 });
    }
    return out;
  }
  async function tifPages(buf) { // 가로·세로 해상도가 다른 팩스는 세로 비율을 바로잡는다
    await lib("pako"); await lib("utif");
    const out = [], rv = (t) => (Array.isArray(t) || ArrayBuffer.isView(t) ? (t.length > 1 && t[1] ? t[0] / t[1] : t[0]) : t) || 0;
    for (const d of UTIF.decode(buf).filter((d) => d.t256 && d.t257)) {
      UTIF.decodeImage(buf, d);
      const rgba = UTIF.toRGBA8(d), c = canvas(d.width, d.height);
      ctx(c).putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, d.width * d.height * 4), d.width, d.height), 0, 0);
      const r = rv(d.t282) && rv(d.t283) ? rv(d.t282) / rv(d.t283) : 1;
      if (Math.abs(r - 1) > 0.05) { const c1 = canvas(c.width, c.height * r, "#fff"), x = ctx(c1); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, c1.width, c1.height); out.push(c1); } else out.push(c);
    }
    return out;
  }
  const kindOfFile = (f) => (/\.pdf$/i.test(f.name) || f.type === "application/pdf" ? "pdf" : /\.tiff?$/i.test(f.name) || f.type === "image/tiff" ? "tif" : /\.(jpe?g|png|webp|bmp|gif)$/i.test(f.name) || /^image\/(jpeg|png|webp|bmp|gif)$/.test(f.type) ? "img" : "");
  // 파일 하나를 쪽마다 돌려준다: { canvas, words(있으면), photo }
  async function* filePages(file) {
    const kind = kindOfFile(file); if (!kind) throw new Error(/\.hei[cf]$/i.test(file.name) ? "아이폰 HEIC 사진은 열 수 없습니다. JPG로 바꿔 넣어 주세요" : "PDF, 사진, TIF만 넣을 수 있습니다");
    if (kind === "img") { let c = await blobCanvas(file); const m = Math.max(c.width, c.height); if (m > 3508) c = scaled(c, 3508 / m); yield { canvas: c, photo: true, no: 1, of: 1 }; return; }
    const buf = await file.arrayBuffer();
    if (kind === "tif") { const a = await tifPages(buf); for (let i = 0; i < a.length; i++) yield { canvas: a[i], no: i + 1, of: a.length }; return; }
    let pdf; try { pdf = await openPdf(buf); } catch (e) { throw new Error(e && e.name === "PasswordException" ? "비밀번호가 걸린 PDF입니다. 비밀번호를 푼 파일을 넣어 주세요" : e && /도구/.test(e.message) ? e.message : "PDF를 열지 못했습니다"); }
    try {
      for (let i = 1; i <= pdf.numPages; i++) {
        const p = await pdf.getPage(i), r = await pdfPage(p, 300, 3508); let words = [];
        try { words = await pdfWords(p, r.vp); } catch (e) { /* 그림으로 읽음 */ }
        if (words.reduce((n, w) => n + w.text.replace(/\s/g, "").length, 0) < 40) words = null;
        p.cleanup(); yield { canvas: r.canvas, words, no: i, of: pdf.numPages };
      }
    } finally { pdf.destroy(); }
  }

  // ---- 서류 정리: 주변 바탕 밝기로 나눠 그림자·누런 바탕을 흰색으로, 외톨이 점을 지움. 흐린 글자가 사라지지 않게 회색조로 남긴다 ----
  function grayOf(d, n) { const a = new Uint8ClampedArray(n); for (let i = 0, j = 0; i < n; i++, j += 4) a[i] = (d[j] * 299 + d[j + 1] * 587 + d[j + 2] * 114) / 1000; return a; }
  function boxBlur(a, W, H, R) {
    const S = new Float64Array((W + 1) * (H + 1)), o = new Float32Array(W * H);
    for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += a[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + r; } }
    for (let y = 0; y < H; y++) { const y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1); for (let x = 0; x < W; x++) { const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1); o[y * W + x] = (S[y1 * (W + 1) + x1] - S[y0 * (W + 1) + x1] - S[y1 * (W + 1) + x0] + S[y0 * (W + 1) + x0]) / ((y1 - y0) * (x1 - x0)); } }
    return o;
  }
  function clean(src) {
    const W = src.width, H = src.height, n = W * H, x = ctx(src), im = x.getImageData(0, 0, W, H), a = grayOf(im.data, n);
    // 바탕 밝기 지도: 1/16 칸마다 밝은 쪽 값(상위 15%) → 부드럽게
    const q = Math.max(8, Math.round(Math.max(W, H) / 220)), bw = Math.ceil(W / q), bh = Math.ceil(H / q), bg = new Float32Array(bw * bh), hist = new Uint32Array(256);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      hist.fill(0); let c = 0; const y1 = Math.min(H, (by + 1) * q), x1 = Math.min(W, (bx + 1) * q);
      for (let y = by * q; y < y1; y += 2) for (let xx = bx * q; xx < x1; xx += 2) { hist[a[y * W + xx]]++; c++; }
      let v = 255, s = 0; for (; v > 0; v--) { s += hist[v]; if (s >= c * 0.15) break; } bg[by * bw + bx] = v;
    }
    // 글자·사진으로 꽉 찬 칸은 둘레의 밝은 값으로 메움
    const mx = new Float32Array(bw * bh), r = 4;
    for (let y = 0; y < bh; y++) for (let xx = 0; xx < bw; xx++) { let m = 0; for (let k = -r; k <= r; k++) { const z = xx + k; if (z >= 0 && z < bw) m = Math.max(m, bg[y * bw + z]); } mx[y * bw + xx] = m; }
    const my = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++) for (let xx = 0; xx < bw; xx++) { let m = 0; for (let k = -r; k <= r; k++) { const z = y + k; if (z >= 0 && z < bh) m = Math.max(m, mx[z * bw + xx]); } my[y * bw + xx] = m; }
    const mp = boxBlur(my, bw, bh, 3), LO = 0.3, HI = 0.86, out = new Uint8ClampedArray(n);
    for (let y = 0; y < H; y++) {
      const fy = Math.min(bh - 1.001, Math.max(0, (y + 0.5) / q - 0.5)), iy = Math.floor(fy), ty = fy - iy, iy1 = Math.min(bh - 1, iy + 1);
      for (let xx = 0; xx < W; xx++) {
        const fx = Math.min(bw - 1.001, Math.max(0, (xx + 0.5) / q - 0.5)), ix = Math.floor(fx), tx = fx - ix, ix1 = Math.min(bw - 1, ix + 1);
        const b = Math.max(60, (mp[iy * bw + ix] * (1 - tx) + mp[iy * bw + ix1] * tx) * (1 - ty) + (mp[iy1 * bw + ix] * (1 - tx) + mp[iy1 * bw + ix1] * tx) * ty);
        out[y * W + xx] = ((a[y * W + xx] / b - LO) / (HI - LO)) * 255;
      }
    }
    // 외톨이 점: 아주 작고 둘레에 다른 글자가 없을 때만(마침표·쉼표는 글자 옆이라 남음)
    const seen = new Uint8Array(n), st = new Int32Array(4096), lim = Math.max(6, Math.round((W / 1654) * (W / 1654) * 7));
    for (let i = 0; i < n; i++) {
      if (out[i] > 170 || seen[i]) continue;
      let sp = 0, comp = [], big = false, x0 = W, x1 = 0, y0 = H, y1 = 0; st[sp++] = i; seen[i] = 1; const full = [];
      while (sp) {
        const c = st[--sp], cx = c % W, cy = (c - cx) / W; full.push(c);
        if (full.length > lim) { big = true; }
        if (!big) { comp.push(c); if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy; }
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = cx + dx, ny = cy + dy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const z = ny * W + nx; if (out[z] <= 170 && !seen[z]) { seen[z] = 1; if (sp < 4096) st[sp++] = z; } }
        if (full.length > 100000) full.length = lim + 1;
      }
      if (big) continue;
      const own = new Set(comp), mxx = Math.round(W / 150), myy = Math.round(W / 240); let alone = true;
      for (let y = Math.max(0, y0 - myy); y <= Math.min(H - 1, y1 + myy) && alone; y++) for (let xx = Math.max(0, x0 - mxx); xx <= Math.min(W - 1, x1 + mxx); xx++) { const z = y * W + xx; if (out[z] <= 170 && !own.has(z)) { alone = false; break; } }
      if (alone) comp.forEach((c) => { const cx = c % W, cy = (c - cx) / W; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const nx = cx + dx, ny = cy + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H) out[ny * W + nx] = 255; } });
    }
    const o = canvas(W, H), od = new ImageData(W, H);
    for (let i = 0, j = 0; i < n; i++, j += 4) { od.data[j] = od.data[j + 1] = od.data[j + 2] = out[i]; od.data[j + 3] = 255; }
    ctx(o).putImageData(od, 0, 0); return o;
  }

  // 조금 기울어진 것(±6도)을 글줄에 맞춰 바로 세움: 줄마다 어두운 양의 들쭉날쭉함이 가장 큰 각도
  function tidy(src) {
    const c = clean(src), s = scaled(c, Math.min(1, 900 / Math.max(c.width, c.height))), W = s.width, H = s.height, a = grayOf(ctx(s).getImageData(0, 0, W, H).data, W * H), P = [], mx = W * 0.06, my = H * 0.04;
    for (let y = Math.ceil(my); y < H - my; y++) for (let x = Math.ceil(mx); x < W - mx; x++) if (a[y * W + x] < 150) P.push(x - W / 2, y);
    if (P.length < 600 || P.length > W * H * 0.5) return c;
    const score = (g) => { const t = Math.tan((g * Math.PI) / 180), h = new Float64Array(H * 2); for (let i = 0; i < P.length; i += 2) h[Math.round(P[i + 1] - P[i] * t + H / 2)]++; let v = 0; for (let i = 1; i < h.length; i++) v += (h[i] - h[i - 1]) ** 2; return v; };
    let b = 0, bs = score(0); const s0 = bs; for (let g = -6; g <= 6; g += 0.5) { const v = score(g); if (v > bs) { bs = v; b = g; } } for (let g = b - 0.4; g <= b + 0.4; g += 0.1) { const v = score(g); if (v > bs) { bs = v; b = g; } }
    if (Math.abs(b) < 0.3 || Math.abs(b) > 5.8 || bs < s0 * 1.15) return c;
    const o = canvas(c.width, c.height, "#fff"), x = ctx(o); x.translate(c.width / 2, c.height / 2); x.rotate((-b * Math.PI) / 180); x.drawImage(c, -c.width / 2, -c.height / 2); return o;
  }

  // ---- 네 모서리로 펴기 ----
  function solve8(A, b) { const n = 8; for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; [b[i], b[p]] = [b[p], b[i]]; if (Math.abs(A[i][i]) < 1e-9) return null; for (let r = i + 1; r < n; r++) { const f = A[r][i] / A[i][i]; for (let c = i; c < n; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; } } const x = new Array(n); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; } return x; }
  function warp(src, quad, W, H) { // quad = 왼위·오위·오아래·왼아래 [x,y] (src 픽셀)
    const to = [[0, 0], [W, 0], [W, H], [0, H]], A = [], b = [];
    to.forEach(([u, v], i) => { const [x, y] = quad[i]; A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x); A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y); });
    const h = solve8(A, b); if (!h) return null;
    const sw = src.width, sh = src.height, s = ctx(src).getImageData(0, 0, sw, sh).data, o = canvas(W, H), d = new ImageData(W, H), D = d.data;
    for (let v = 0, j = 0; v < H; v++) for (let u = 0; u < W; u++, j += 4) {
      const w = h[6] * (u + 0.5) + h[7] * (v + 0.5) + 1, x = (h[0] * (u + 0.5) + h[1] * (v + 0.5) + h[2]) / w - 0.5, y = (h[3] * (u + 0.5) + h[4] * (v + 0.5) + h[5]) / w - 0.5;
      const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
      for (let c = 0; c < 3; c++) { const p = (xx, yy) => (xx < 0 || yy < 0 || xx >= sw || yy >= sh ? 255 : s[(yy * sw + xx) * 4 + c]); D[j + c] = (p(x0, y0) * (1 - fx) + p(x0 + 1, y0) * fx) * (1 - fy) + (p(x0, y0 + 1) * (1 - fx) + p(x0 + 1, y0 + 1) * fx) * fy; }
      D[j + 3] = 255;
    }
    ctx(o).putImageData(d, 0, 0); return o;
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  function warpDoc(src, quad) { let w = Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2])), h = Math.max(dist(quad[0], quad[3]), dist(quad[1], quad[2])); const k = Math.min(3, 3508 / Math.max(w, h), Math.max(1, 1654 / Math.min(w, h))); return warp(src, quad, Math.round(w * k), Math.round(h * k)); }

  // ---- 신분증 테두리 찾기 ----
  function hull(p) { p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), half = (q) => { const s = []; for (const v of q) { while (s.length > 1 && cr(s[s.length - 2], s[s.length - 1], v) <= 0) s.pop(); s.push(v); } s.pop(); return s; }; return half(p).concat(half(p.reverse())); }
  const area = (q) => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % q.length]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;
  function order(q) { // 시계방향, 긴 변이 가로, 첫 점이 왼위
    const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
    q = q.slice().sort((a, b) => Math.atan2(a[1] - cy, a[0] - cx) - Math.atan2(b[1] - cy, b[0] - cx));
    let i = 0; q.forEach((p, k) => { if (p[0] + p[1] < q[i][0] + q[i][1]) i = k; }); q = q.slice(i).concat(q.slice(0, i));
    if (dist(q[0], q[1]) + dist(q[2], q[3]) < dist(q[1], q[2]) + dist(q[3], q[0])) q = [q[3], q[0], q[1], q[2]];
    return q;
  }
  function fitQuad(pts) { // 테두리 점 → 가장 작은 네모 → 변마다 직선을 다시 맞춰 교점
    const hl = hull(pts); if (hl.length < 4) return null;
    let best = null;
    for (let i = 0; i < hl.length; i++) { const a = hl[i], b = hl[(i + 1) % hl.length], L = dist(a, b); if (L < 1) continue; const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const p of hl) { const u = p[0] * ux + p[1] * uy, v = -p[0] * uy + p[1] * ux; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); } const s = (u1 - u0) * (v1 - v0); if (!best || s < best.s) best = { s, ux, uy, u0, u1, v0, v1 }; }
    if (!best) return null;
    const { ux, uy, u0, u1, v0, v1 } = best, du = u1 - u0, dv = v1 - v0, P = [];
    for (let i = 0; i < hl.length; i++) { const a = hl[i], b = hl[(i + 1) % hl.length], m = Math.max(1, Math.round(dist(a, b))); for (let k = 0; k < m; k++) P.push([a[0] + ((b[0] - a[0]) * k) / m, a[1] + ((b[1] - a[1]) * k) / m]); }
    const side = [[], [], [], []];
    for (const p of P) { const u = (p[0] * ux + p[1] * uy - u0) / du, v = (-p[0] * uy + p[1] * ux - v0) / dv; if (u > 0.15 && u < 0.85) { if (v < 0.25) side[0].push(p); else if (v > 0.75) side[2].push(p); } if (v > 0.15 && v < 0.85) { if (u > 0.75) side[1].push(p); else if (u < 0.25) side[3].push(p); } }
    const ln = side.map((s) => { if (s.length < 4) return null; const mx = s.reduce((t, p) => t + p[0], 0) / s.length, my = s.reduce((t, p) => t + p[1], 0) / s.length; let xx = 0, yy = 0, xy = 0; s.forEach((p) => { xx += (p[0] - mx) ** 2; yy += (p[1] - my) ** 2; xy += (p[0] - mx) * (p[1] - my); }); const t = 0.5 * Math.atan2(2 * xy, xx - yy); return [mx, my, Math.cos(t), Math.sin(t)]; });
    const R = (u, v) => [u * ux - v * uy, u * uy + v * ux], rect = [R(u0, v0), R(u1, v0), R(u1, v1), R(u0, v1)];
    if (ln.some((l) => !l)) return rect;
    const X = (a, b) => { const d = a[2] * b[3] - a[3] * b[2]; if (Math.abs(d) < 0.2) return null; const t = ((b[0] - a[0]) * b[3] - (b[1] - a[1]) * b[2]) / d; return [a[0] + a[2] * t, a[1] + a[3] * t]; };
    const q = [X(ln[3], ln[0]), X(ln[0], ln[1]), X(ln[1], ln[2]), X(ln[2], ln[3])];
    return q.some((p, i) => !p || dist(p, rect[i]) > Math.max(du, dv) * 0.25) ? rect : q;
  }
  const CARD = 85 / 55;
  function findCard(src) { // → { quad(src 픽셀), score } / null
    const k = Math.min(1, 420 / Math.max(src.width, src.height)), c = scaled(src, k), W = c.width, H = c.height, n = W * H, d = ctx(c).getImageData(0, 0, W, H).data;
    const ch = [0, 1, 2].map((o) => { const a = new Uint8ClampedArray(n); for (let i = 0; i < n; i++) a[i] = d[i * 4 + o]; return boxBlur(a, W, H, 1); });
    const rim = Math.max(2, Math.round(Math.min(W, H) * 0.02)), pal = new Map(); let tot = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < rim || y < rim || x >= W - rim || y >= H - rim) { const i = y * W + x, key = ch.map((a) => a[i] >> 4).join(); const e = pal.get(key) || [0, 0, 0, 0]; e[0]++; ch.forEach((a, o) => (e[o + 1] += a[i])); pal.set(key, e); tot++; }
    const cols = []; let acc = 0; for (const e of [...pal.values()].sort((a, b) => b[0] - a[0])) { if (acc > tot * 0.92 || cols.length >= 40) break; cols.push([e[1] / e[0], e[2] / e[0], e[3] / e[0]]); acc += e[0]; }
    let best = null;
    for (const T of [12, 18, 26, 36, 50]) {
      const near = new Uint8Array(n); for (let i = 0; i < n; i++) for (const p of cols) if (Math.abs(ch[0][i] - p[0]) + Math.abs(ch[1][i] - p[1]) + Math.abs(ch[2][i] - p[2]) < T * 1.6) { near[i] = 1; break; }
      const bg = new Uint8Array(n), st = []; for (let x = 0; x < W; x++) st.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) st.push(y * W, y * W + W - 1);
      while (st.length) { const i = st.pop(); if (bg[i] || !near[i]) continue; bg[i] = 1; const x = i % W; if (x) st.push(i - 1); if (x < W - 1) st.push(i + 1); if (i >= W) st.push(i - W); if (i < n - W) st.push(i + W); }
      const f = new Uint8ClampedArray(n); for (let i = 0; i < n; i++) f[i] = bg[i] ? 0 : 255; // 얇은 것 걷어 내기(열기)
      const er = boxBlur(f, W, H, 2), e1 = new Uint8ClampedArray(n); for (let i = 0; i < n; i++) e1[i] = er[i] > 250 ? 255 : 0; const di = boxBlur(e1, W, H, 2), lab = new Uint8Array(n);
      for (let i0 = 0; i0 < n; i0++) {
        if (lab[i0] || !(di[i0] > 1)) continue; const q = [i0], pts = []; lab[i0] = 1; let m = 0, edge = 0;
        while (q.length) { const i = q.pop(), x = i % W, y = (i - x) / W; m++; if (!x || !y || x === W - 1 || y === H - 1) edge++; let b = 0; for (const [z, ok] of [[i - 1, x > 0], [i + 1, x < W - 1], [i - W, y > 0], [i + W, y < H - 1]]) { if (!ok) { b = 1; continue; } if (di[z] > 1) { if (!lab[z]) { lab[z] = 1; q.push(z); } } else b = 1; } if (b) pts.push([x + 0.5, y + 0.5]); }
        if (m < n * 0.04 || m > n * 0.97 || edge > (W + H) * 0.25) continue;
        let quad = fitQuad(pts); if (!quad) continue; quad = order(quad); const qa = area(quad), fill = m / qa, r = (dist(quad[0], quad[1]) + dist(quad[3], quad[2])) / (dist(quad[1], quad[2]) + dist(quad[0], quad[3]));
        const sc = Math.min(fill, 1 / fill) - Math.abs(Math.log(r / CARD)) * 0.5; if (r > 1.15 && r < 2.1 && fill > 0.86 && fill < 1.12 && (!best || sc > best.score)) best = { quad: quad.map((p) => [p[0] / k, p[1] / k]), score: sc, ratio: r };
      }
    }
    if (best) { const cx = best.quad.reduce((s, p) => s + p[0], 0) / 4, cy = best.quad.reduce((s, p) => s + p[1], 0) / 4; best.quad = best.quad.map((p) => [Math.min(src.width, Math.max(0, cx + (p[0] - cx) * 0.992)), Math.min(src.height, Math.max(0, cy + (p[1] - cy) * 0.992))]); }
    return best;
  }
  function cardImage(src, quad) { // 8.5×5.5cm, 300dpi 회색조. 둥근 모서리 바깥은 흰색
    const W = 1004, H = 650, c = warp(src, quad, W, H); if (!c) return null; const x = ctx(c), im = x.getImageData(0, 0, W, H), a = grayOf(im.data, W * H), h = new Uint32Array(256); a.forEach((v) => h[v]++);
    let lo = 0, hi = 255, s = 0; while (lo < 100 && (s += h[lo]) < a.length * 0.005) lo++; s = 0; while (hi > 150 && (s += h[hi]) < a.length * 0.02) hi--;
    for (let i = 0; i < a.length; i++) im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = ((a[i] - lo) / (hi - lo)) * 250; x.putImageData(im, 0, 0);
    const o = canvas(W, H, "#fff"), g2 = ctx(o); g2.beginPath(); g2.roundRect(0, 0, W, H, 36); g2.clip(); g2.drawImage(c, 0, 0); return o;
  }

  // ---- 글자 읽기(이 PC 안에서) ----
  let osdW = null; const osd = () => osdW || (osdW = lib("tess").then(() => Tesseract.createWorker("osd", 0, { legacyCore: true, legacyLang: true })).catch((e) => { osdW = null; throw e; }));
  // 한글 읽기 일꾼을 3개까지 함께 씀. 코어나 메모리가 적은 PC는 줄임. 첫 일꾼이 준비된 뒤에 더 만들어 글자 자료를 여러 번 받지 않음. 만들다 실패하면 비워 두어 다음에 다시 만듦
  const LANES = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1, (navigator.deviceMemory || 8) <= 2 ? 1 : (navigator.deviceMemory || 8) <= 4 ? 2 : 3)), men = []; let max = LANES, wait = [], rest = 0;
  const wake = () => { const l = wait; wait = []; l.forEach((f) => f()); };
  async function hire() {
    for (;;) {
      const m = men.find((x) => x.w && !x.busy); if (m) { m.busy = true; return m; }
      if (men.length < max && (!men.length || men.some((x) => x.w))) {
        const n = { busy: true, w: null }; men.push(n);
        try { await lib("tess"); n.w = await Tesseract.createWorker("kor", 1); wake(); return n; }
        catch (e) { men.splice(men.indexOf(n), 1); max = men.length || LANES; wake(); if (!men.length) throw e; continue; } // 더 만들지 못하면 있는 일꾼으로 계속
      }
      await new Promise((ok) => wait.push(ok));
    }
  }
  function free(m, bad) { // 읽다가 고장 난 일꾼은 버리고, 1분 동안 쉬면 하나만 남겨 메모리를 돌려줌
    m.busy = false; if (bad) { men.splice(men.indexOf(m), 1); try { m.w.terminate(); } catch (e) { /* 이미 멈춤 */ } } wake(); clearTimeout(rest); rest = setTimeout(() => { if (men.some((x) => x.busy)) return; men.splice(1).forEach((x) => x.w.terminate()); max = LANES; }, 60000);
  }
  const good = (w) => w.reduce((s, v) => s + (/^[가-힣]{2,}/.test(v.text) && v.cf > 60 ? (v.text.length * v.cf) / 100 : 0), 0); // 바로 읽힌 한글의 양
  async function upright(c) { // 바로 세울 시계방향 각도. 판별이 흐리면 네 방향으로 읽어 보고 한글이 가장 잘 읽히는 쪽
    try {
      const s = scaled(c, Math.min(1, 1600 / Math.max(c.width, c.height))); let d = {}; try { d = (await (await osd()).detect(s)).data || {}; } catch (e) { /* 아래로 */ }
      if (d.orientation_confidence >= 4 && d.orientation_degrees === 0) return 0;
      const q = clean(s); let best = [0, 0]; const tall = c.height >= c.width; for (const r of tall ? [0, 180, 90, 270] : [0, 90, 270, 180]) { const v = good(await ocr(rotate(q, r), "6", 1300)); if (v > best[1] * 1.15 + 1) best = [r, v]; if (v > 10) break; }
      return best[0];
    } catch (e) { return 0; }
  }
  function noRules(src) { // 표 선을 지운 사본(선이 있으면 표 안 글자를 건너뛰어서). 읽기에만 씀
    const W = src.width, H = src.height, im = ctx(src).getImageData(0, 0, W, H), n = W * H, a = grayOf(im.data, n), dk = new Uint8Array(n), er = new Uint8Array(n); for (let i = 0; i < n; i++) dk[i] = a[i] < 170 ? 1 : 0;
    const go = (N, M, at, min) => { for (let p = 0; p < M; p++) { let s = -1, gap = 0; for (let k = 0; k <= N; k++) { const on = k < N && (dk[at(k, p)] || (p > 0 && dk[at(k, p - 1)] && p + 1 < M && dk[at(k, p + 1)])); if (on) { if (s < 0) s = k; gap = 0; } else if (s >= 0 && (++gap > 2 || k === N)) { if (k - gap - s >= min) for (let z = s; z <= Math.min(N - 1, k); z++) for (let t = -1; t <= 1; t++) if (p + t >= 0 && p + t < M) er[at(z, p + t)] = 1; s = -1; gap = 0; } } } };
    const m = Math.round(Math.min(W, H) / 14); go(W, H, (k, p) => p * W + k, m); go(H, W, (k, p) => k * W + p, m);
    for (let i = 0; i < n; i++) if (er[i]) im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255; const o = canvas(W, H); ctx(o).putImageData(im, 0, 0); return o;
  }
  async function ocr(c, psm, sz) { // → [{text,x0,y0,x1,y1}] (c 픽셀)
    const k = Math.min(2, (sz || 1900) / Math.min(c.width, c.height)), m = await hire(); let d, q, bad = true; try { const s = noRules(Math.abs(k - 1) < 0.05 ? c : scaled(c, k)); q = c.width / s.width; await m.w.setParameters({ tessedit_pageseg_mode: psm || "6", preserve_interword_spaces: "1" }); d = (await m.w.recognize(s)).data; bad = false; } finally { free(m, bad); }
    return (d.words || []).filter((v) => v.confidence > 20).map((v) => ({ text: v.text, cf: v.confidence, x0: v.bbox.x0 * q, y0: v.bbox.y0 * q, x1: v.bbox.x1 * q, y1: v.bbox.y1 * q }));
  }

  // ---- 읽은 글자에서 종류·이름·날짜 찾기 ----
  const KIND = [["신분증", /주민등록증|운전면허증|자동차운전면허|외국인등록증|국내거소신고증/], ["청구서", /보험금청구서/], ["세부내역", /산정내역|세부내역서|진료비세부|비급여내역/], ["영수증", /계산서.{0,3}영수증|영수증|진료비계산서|납입확인서/], ["입퇴원확인서", /입.{0,2}퇴원.{0,2}확인|입원확인서|퇴원확인서/], ["수술확인서", /수술.{0,3}확인서|수술기록/], ["진단서", /진단서/], ["소견서", /소견서/], ["통원확인서", /통원.{0,3}확인|진료확인서|외래진료확인/], ["처방전", /처방전/], ["검사결과", /검사결과|판독/]];
  const KINDS = ["청구서", "영수증", "세부내역", "진단서", "소견서", "입퇴원확인서", "수술확인서", "통원확인서", "처방전", "검사결과", "기타"];
  const SUR = "김이박최정강조윤장임한오서신권황안송전홍유고문양손배백허남심노하곽성차주우구민류나진지엄채원천방공현함변염여추도소석선설마길연위표명기반라왕금옥육인맹제모탁국어은편용예경봉사부";
  const NOT = /^(성명|환자|병원|의원|의사|주민|번호|등록|생년|월일|진료|기간|과목|병실|구분|남자|여자|나이|연령|전화|주소|보험|건강|급여|본인|부담|공단|금액|합계|일자|입원|외래|퇴원|수납|발행|처방|약국|주치|담당|면허|한의|치과|정형|외과|내과|성별|상병|질병|분류|기호|사업|상호|대표|직인|확인|야간|공휴|비급|선택|요양|기관|환자구|영수|계산|서명|귀하|전액|이하|여백|신청|관계|수신|보호|도수|검사|주사|재진|초진|정보|사항|유형|명세)/;
  const NAME_LB = /환자의?성명|환자명|환자이름|수진자명?|수검자명?|성명|피보험자명?|이름/g;
  function lines(words) { // 같은 높이의 낱말을 한 줄로 → { t: 띄어쓰기 없는 글, ch: [{x0,x1}], y0, y1 }
    const ls = [];
    for (const w of words.slice().sort((a, b) => a.y0 + a.y1 - b.y0 - b.y1)) { const m = (w.y0 + w.y1) / 2, h = w.y1 - w.y0; let l = null; for (let i = ls.length - 1; i >= 0 && i > ls.length - 8; i--) if (Math.abs(ls[i].m - m) < Math.max(h, ls[i].h) * 0.45) { l = ls[i]; break; } if (!l) { l = { w: [], m, h }; ls.push(l); } l.w.push(w); l.m = l.w.reduce((s, v) => s + (v.y0 + v.y1) / 2, 0) / l.w.length; l.h = l.w.map((v) => v.y1 - v.y0).sort((a, b) => a - b)[l.w.length >> 1]; }
    return ls.sort((a, b) => a.m - b.m).map((l) => { let t = ""; const ch = []; l.w.sort((a, b) => a.x0 - b.x0).forEach((w) => { const s = w.text, W = (w.x1 - w.x0) / Math.max(1, s.length); [...s].forEach((c, i) => { if (/\s/.test(c)) return; t += c; ch.push({ x0: w.x0 + W * i, x1: w.x0 + W * (i + 1) }); }); }); return { t, ch, m: l.m, h: l.h }; });
  }
  const okName = (s) => /^[가-힣]{2,4}$/.test(s) && SUR.includes(s[0]) && !NOT.test(s) && !(s.length > 3 && /[년월일원과료비]$/.test(s));
  const fixSur = (s) => s.replace(/^흥/, "홍").replace(/^검/, "김"); // 성씨에 없는 글자로 잘못 읽은 것
  function names(ls) { // 점수순 이름 후보
    const sc = new Map(), add = (s, p) => { s = fixSur(s); if (okName(s)) sc.set(s, (sc.get(s) || 0) + p); };
    ls.forEach((l, i) => {
      for (const m of l.t.matchAll(NAME_LB)) {
        const e = m.index + m[0].length, big = /환자|수진|수검|피보험/.test(m[0]) ? 2 : 1, before = l.t.slice(Math.max(0, m.index - 4), m.index);
        if (/의사|의료인|대표자?|발행인|약사|처방/.test(before)) continue;
        const r = /^[:：;|()\[\]\-.,·'"]*([가-힣]{2,4})/.exec(l.t.slice(e));
        if (r) { const h = r[1], at = e + r[0].length - h.length; let n = 1; while (n < h.length && l.ch[at + n].x0 - l.ch[at + n - 1].x1 < l.h * 2.2) n++; const s = h.slice(0, n); if (n >= 3) { add(s.slice(0, 3), 4 * big); if (n === 4) add(s, 1); } else add(s, 2 * big); }
        const lx = l.ch[m.index].x0, rx = l.ch[e - 1].x1, wd = rx - lx;
        for (let j = i + 1; j < ls.length && ls[j].m - l.m < l.h * 5; j++) { const p = ls[j].ch.map((c, z) => [c, ls[j].t[z]]).filter(([c]) => (c.x0 + c.x1) / 2 > lx - wd * 0.6 && (c.x0 + c.x1) / 2 < rx + wd * 0.6).map((v) => v[1]).join(""), q = /^[^가-힣]*([가-힣]{2,4})[^가-힣]*$/.exec(p); if (q) { add(q[1], 3 * big); break; } if (/[가-힣]{2}/.test(p)) break; }
      }
      const g1 = /([가-힣]{2,4})(?:님|귀하)/.exec(l.t); if (g1) add(g1[1].slice(-3), 1);
    });
    return [...sc].sort((a, b) => b[1] - a[1]);
  }
  function idName(ls) {
    for (let i = 0; i < ls.length; i++) {
      const m = /([가-힣]{2,4})[(（<\[]/.exec(ls[i].t), f = m && fixSur(m[1]); if (f && okName(f)) return f;
      if (/주민등록증|운전면허증/.test(ls[i].t)) for (let j = i + 1; j < Math.min(ls.length, i + 4); j++) { const q = /^[^가-힣]*([가-힣]{2,4})(?![가-힣])/.exec(ls[j].t), g = q && fixSur(q[1]); if (g && okName(g)) return g; }
    }
    return "";
  }
  function dates(ls, now) { // 진료일로 가장 그럴듯한 날짜
    const lim = now || new Date(), old = new Date(lim); old.setFullYear(old.getFullYear() - 6); const c = [];
    ls.forEach((l, i) => { for (const m of l.t.matchAll(/(20\d\d)[.\-\/년,]{1,2}(\d{1,2})[.\-\/월,]{1,2}(\d{1,2})(?!\d)|(20\d\d)([01]\d)([0-3]\d)(?!\d)/g)) { const y = +(m[1] || m[4]), mo = +(m[2] || m[5]), d = +(m[3] || m[6]), D = new Date(y, mo - 1, d); if (D.getMonth() !== mo - 1 || D.getDate() !== d || D > lim || D < old) continue;
      const b = l.t.slice(Math.max(0, m.index - 14), m.index), up = ls.slice(Math.max(0, i - 2), i).map((v) => v.t).join(" "); let p = 1;
      if (/진료기간|진료일|내원일|입원일|입원기간|수술일|통원|초진|치료기간/.test(b)) p = 6; else if (/교부|처방일|조제/.test(b)) p = 4; else if (/발행|작성|발급|출력|인쇄|수납/.test(b)) p = 0.5; else if (/진료기간|진료일|입원기간/.test(up)) p = 5; else if (/생년|출생|주민|면허|개정/.test(b)) continue;
      c.push([`${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`, p, i]); } });
    const sc = new Map(); c.forEach(([d, p, i]) => { const e = sc.get(d) || [0, i]; e[0] = Math.max(e[0], p) + (e[0] ? 0.4 : 0); sc.set(d, e); });
    const r = [...sc].sort((a, b) => b[1][0] - a[1][0] || a[1][1] - b[1][1] || (a[0] < b[0] ? -1 : 1)); return r.length ? r[0][0] : "";
  }
  function understand(words, now) {
    const ls = lines(words || []), all = ls.map((l) => l.t).join("\n"); let kind = "기타", at = 1e9;
    for (const [k, re] of KIND) { const m = re.exec(all); if (m) { const ln = all.slice(0, m.index).split("\n").length; const v = ln + (k === "처방전" || k === "검사결과" || k === "신분증" ? 4 : 0); if (v < at) { at = v; kind = k; } } }
    if (kind === "신분증" && all.length > 400) kind = "기타";
    return { kind, name: kind === "신분증" ? idName(ls) : (names(ls)[0] || [""])[0], date: kind === "신분증" ? "" : dates(ls, now), text: ls.map((l) => l.t).join("\n"), raw: rawOf(words || []), nums: numsOf(words || []), good: good(words || []) };
  }

  // ---- 같은 서류 찾기 ----
  const numsOf = (words) => words.flatMap((w) => (w.text.match(/\d[\d,.\-]*\d/g) || []).map((v) => v.replace(/\D/g, ""))).filter((v) => v.length > 2).sort();
  const SW = 1080, SH = 1527;
  function sig(c) { const o = canvas(SW, SH, "#fff"), x = ctx(o); x.imageSmoothingQuality = "high"; x.drawImage(c, 0, 0, SW, SH); return { r: c.width / c.height, a: grayOf(x.getImageData(0, 0, SW, SH).data, SW * SH) }; }
  // 같은 그림인지: 12픽셀 칸을 반씩 겹쳐 견주어 한 칸이라도 다르면 다른 그림. 잰 값: 다시 저장한 사진 3.6, 숫자 한 자(8→3) 다름 25
  function sameImg(p, q) {
    if (!p || !q || Math.abs(p.r / q.r - 1) > 0.01) return false; const N = 12; let ink = 0;
    for (let y = 0; y + N <= SH; y += N / 2) for (let x = 0; x + N <= SW; x += N / 2) { let d = 0, k = 0; for (let v = y; v < y + N; v++) for (let u = x; u < x + N; u++) { const i = v * SW + u; d += Math.abs(p.a[i] - q.a[i]); if (p.a[i] < 170) k++; } if (d > N * N * 7) return false; if (k) ink++; }
    return ink > 20;
  }
  const grams = (t) => { const m = new Map(), s = t.replace(/\s/g, ""); for (let i = 0; i + 1 < s.length; i++) { const k = s.slice(i, i + 2); m.set(k, (m.get(k) || 0) + 1); } return [m, Math.max(0, s.length - 1)]; };
  function dice(a, b) { const [m, x] = grams(a), [n, y] = grams(b); let c = 0; m.forEach((v, k) => { c += Math.min(v, n.get(k) || 0); }); return x + y ? (2 * c) / (x + y) : 0; }
  function common(a, b) { let i = 0, j = 0, c = 0; while (i < a.length && j < b.length) { if (a[i] === b[j]) { c++; i++; j++; } else if (a[i] < b[j]) i++; else j++; } return c; }
  // 두 쪽 견주기 → "same"(확실) / "like"(사람이 볼 것) / "". 이름·날짜·종류가 서로 다르게 읽혔으면 그림이 같을 때만 같은 서류
  function twin(p, q) {
    if (p.isId !== q.isId) return ""; if (sameImg(p.sig, q.sig)) return "same"; const a = p.text || "", b = q.text || "";
    if ((p.name && q.name && p.name !== q.name) || p.kind !== q.kind) return "";
    if (p.isId) return p.name && p.name === q.name && ["주민등록증", "운전면허", "외국인등록"].some((k) => a.includes(k) && b.includes(k)) ? "like" : "";
    if (p.date && q.date && p.date !== q.date) return ""; const n = p.nums || [], m = q.nums || [];
    if (p.words && q.words) return a.replace(/\s/g, "") === b.replace(/\s/g, "") ? "like" : ""; // 글자가 같아도 그림이 다르면(위 sameImg) 다른 서류일 수 있어 사람이 고름
    const c = common(n, m), all = Math.max(n.length, m.length), d = dice(a, b);
    if (p.name && p.name === q.name && p.date && p.date === q.date && all >= 6 && c === n.length && c === m.length && d > 0.9) return "same";
    return all >= 4 ? (c / all >= 0.7 && d > 0.7 ? "like" : "") : a.length > 60 && b.length > 60 && d > 0.85 ? "like" : "";
  }

  // 무슨 일로 치료받았는지 한 줄. 서류에 적힌 것만: 진단명 칸 → 질병분류기호 → 병·치료 낱말 → 진료과. sure = 병 이름이나 기호까지 읽힘
  const ICD = [["A00", "감염병"], ["C00", "암"], ["D00", "양성종양·혈액 질환"], ["E00", "당뇨·내분비 질환"], ["F00", "정신건강 질환"], ["G00", "신경계 질환"], ["H00", "눈 질환"], ["H60", "귀 질환"], ["I00", "심장·혈관 질환"], ["J00", "호흡기 질환"], ["K00", "치과 질환"], ["K20", "소화기 질환"], ["L00", "피부 질환"], ["M00", "관절·근육 질환"], ["M40", "척추 질환"], ["M60", "관절·근육 질환"], ["N00", "비뇨·여성 질환"], ["O00", "임신·출산"], ["P00", "신생아 질환"], ["Q00", "선천 질환"], ["R00", "증상 진료"], ["S00", "머리·얼굴 부상"], ["S10", "목 부상"], ["S20", "가슴 부상"], ["S30", "허리·배 부상"], ["S40", "어깨·팔 부상"], ["S60", "손목·손 부상"], ["S70", "다리 부상"], ["S80", "무릎·다리 부상"], ["S90", "발목·발 부상"], ["T00", "부상"], ["T20", "화상"], ["T36", "중독·부작용"], ["V00", "교통사고"], ["W00", "사고 부상"], ["Z00", "검진·상담"]];
  const WORD = /교통사고|낙상|골절|염좌|타박상|열상|화상|추간판탈출증?|디스크|백내장|녹내장|용종|폐렴|기관지염|독감|인플루엔자|장염|위염|대상포진|담석증?|요로결석|충수염|맹장염|탈장|치핵|당뇨병?|고혈압|뇌경색|뇌출혈|협심증|심근경색증?|도수치료|체외충격파|임플란트|제왕절개/g;
  const DEPT = /정형외과|신경외과|재활의학과|마취통증의학과|흉부외과|성형외과|이비인후과|소아청소년과|산부인과|비뇨의학과|비뇨기과|피부과|가정의학과|신경과|정신건강의학과|응급의학과|안과|치과|한의원|한방병원|내과|외과/;
  function treat(p) {
    const ls = (p.text || "").split("\n"), end = /[A-Z]\d{2}|주민|생년|진단일|발병|진료|연월일|환자|성명|주소|병록|등록|분류|기호|코드|상기|위와|\d{4}/;
    for (let i = 0; i < ls.length; i++) { const m = /(?:진단명|상병명|주상병|병명)(.*)/.exec(ls[i]); if (!m) continue; for (const t of [m[1], ls[i + 1] || ""]) { const n = t.replace(/^[^가-힣A-Z]+/, "").split(end)[0].replace(/[^가-힣A-Za-z,·()]+$/, "").slice(0, 25); if ((n.match(/[가-힣]/g) || []).length > 1) return { t: n, sure: true }; } }
    if (!/영수증|세부내역/.test(p.kind)) for (let i = 0; i < ls.length; i++) if (/상병|질병|분류기호|진단명|병명/.test(ls[i])) { const m = /(?:^|[^A-Za-z0-9])([A-TV-Z]\d{2})(?:\.?\d{1,2})?(?!\d)/.exec(" " + ls[i].replace(/^.*?(상병|질병|분류기호|진단명|병명)/, "") + " " + (ls[i + 1] || "")); if (m) { const r = ICD.filter((x) => x[0] <= m[1]).pop(); if (r) return { t: r[1], sure: true }; } }
    const w = [...new Set((p.text || "").match(WORD) || [])]; if (w.length) return { t: w.slice(0, 2).join("·"), sure: false };
    const d = DEPT.exec(p.text || ""); return d ? { t: d[0] + " 진료", sure: false } : null;
  }
  // 서류에 적힌 생년월일(6자리). 주민번호 앞자리나 '생년월일' 바로 뒤의 날짜만. 서로 다른 것이 둘 이상이면 누구 것인지 몰라 빈 값
  function birthOf(text) {
    const o = new Set(), ok = (y, m, d) => { if (m >= 1 && m <= 12 && d >= 1 && d <= 31) o.add(y + String(m).padStart(2, "0") + String(d).padStart(2, "0")); };
    for (const m of (text || "").matchAll(/(?<!\d)(\d\d)(\d\d)(\d\d)-[1-8*]/g)) ok(m[1], +m[2], +m[3]);
    for (const m of (text || "").matchAll(/생년월일[^\d가-힣\n]{0,4}(?:(?:19|20)?(\d\d)[.\-\/년](\d{1,2})[.\-\/월](\d{1,2})|(?:19|20)?(\d\d)(\d\d)(\d\d))(?!\d)/g)) ok(m[1] || m[4], +(m[2] || m[5]), +(m[3] || m[6]));
    return o.size === 1 ? [...o][0] : "";
  }
  // 신분증으로 보이는 글자인지: AI로 보내지 않을 쪽을 고르는 데만 씀
  const idLike = (t) => /주민등록증|운전면허증|외국인등록증|국내거소신고증/.test(t || "") && /\d{6}-?[1-8*][\d*]{3,}|\d\d-\d\d-\d{6}-\d\d/.test(t || "");
  const rawOf = (words) => words.map((w) => w.text).join("").replace(/[^가-힣A-Za-z0-9]/g, ""), keysOf = (keys) => Object.entries(keys).map(([n, t]) => [n, t.split(" ")]);
  const hitForm = (t, K) => { const r = K.map(([n, k]) => { const c = k.filter((x) => t.includes(x)).length; return [n, c, c / k.length]; }).sort((a, b) => b[2] - a[2]); return r.length > 1 && r[0][1] >= 5 && r[0][2] >= 0.15 && r[0][2] >= r[1][2] * 3 ? r[0][0] : ""; };
  const oneName = (t, K) => { const l = K.map(([n]) => n).filter((n) => t.includes(n.replace(/\(.*\)/, ""))); return l.length === 1 ? l[0] : ""; };
  // 넣은 서류 한 쪽이 어느 보험사 청구서인지(모르면 빈 값). 회사 이름만으로는 제목이 청구서일 때만 고름
  // 둘째 쪽부터는 쪽마다 뽑은 글 조각(forms-page.json)으로 봄
  const hitPage = (t, P) => { const by = new Map(); for (const [n, k] of P) { const l = k.split(" "), c = l.filter((x) => t.includes(x)).length; if (!by.has(n) || by.get(n)[0] < c) by.set(n, [c, c / l.length]); } const r = [...by].sort((a, b) => b[1][0] - a[1][0]); return r.length > 1 && r[0][1][0] >= 5 && r[0][1][1] >= 0.2 && r[0][1][0] >= r[1][1][0] * 3 ? r[0][0] : ""; };
  const pageForm = (raw, keys, P, claim) => { const K = keysOf(keys); return hitForm(raw, K) || hitPage(raw, P) || (claim ? oneName(raw, K) : ""); };
  // 어느 보험사 청구서인지: 그 양식에만 있는 글 조각(forms-key.json)이 얼마나 들어 있는지로 고름. 회사 이름은 다른 회사 양식에도 적혀 있어 하나만 나올 때만 씀. 이 PC 안에서만 읽음
  async function whichForm(file, keys, stop) {
    const K = keysOf(keys); let all = "";
    const hit = (words) => { const t = rawOf(words); all += t; return hitForm(t, K); };
    for await (const v of filePages(file)) {
      if (stop()) return ""; let n = v.words ? hit(v.words) : ""; if (n) return n;
      const w = await ocr(v.canvas); if (stop()) return ""; n = hit(w); if (n) return n;
      if (good(w) < 30) { const r = await upright(scaled(v.canvas, Math.min(1, 2400 / Math.max(v.canvas.width, v.canvas.height)))); if (stop()) return ""; if (r) { n = hit(await ocr(rotate(v.canvas, r))); if (n) return n; } }
      if (v.no >= 3) break;
    }
    return oneName(all, K);
  }
  g.Scan = { whichForm, pageForm, birthOf, idLike, treat, sig, twin, tidy, good, idName: (w) => idName(lines(w)), LANES, noRules, lib, canvas, ctx, toBlob, scaled, rotate, blobCanvas, openPdf, pdfPage, filePages, clean, grayOf, warp, warpDoc, findCard, cardImage, upright, ocr, understand, KINDS, CARD };
})(window);
