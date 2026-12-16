// Inti analisis citra PINTAR Smart-Scan (tanpa DOM, bisa diuji di Node)
const SCAN = (() => {
  function borderBg(px, w, h) {
    const b = Math.max(3, Math.round(Math.min(w, h) * 0.04));
    const R = [], G = [], B = [];
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      if (x >= b && x < w - b && y >= b && y < h - b) continue;
      const i = (y * w + x) * 4; R.push(px[i]); G.push(px[i + 1]); B.push(px[i + 2]);
    }
    const med = a => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
    return [med(R), med(G), med(B)];
  }
  function otsu(hist, n) {
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, t = 0;
    for (let i = 0; i < 256; i++) {
      wB += hist[i]; if (!wB) continue; const wF = n - wB; if (!wF) break;
      sB += i * hist[i]; const mB = sB / wB, mF = (sum - sB) / wF;
      const v = wB * wF * (mB - mF) * (mB - mF); if (v > best) { best = v; t = i; }
    }
    return t;
  }
  function morph(m, w, h, r, dilate, b) { // b: batas kotak {x0,y0,x1,y1} agar cepat
    const X0 = b ? b.x0 : 0, Y0 = b ? b.y0 : 0, X1 = b ? b.x1 : w, Y1 = b ? b.y1 : h;
    const tmp = new Uint8Array(m.length), out = new Uint8Array(m.length);
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
      let v = dilate ? 0 : 1;
      for (let k = -r; k <= r; k++) { const xx = x + k; const s = xx < X0 || xx >= X1 ? 0 : m[y * w + xx]; if (dilate ? s : !s) { v = dilate ? 1 : 0; break; } }
      tmp[y * w + x] = v;
    }
    for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) {
      let v = dilate ? 0 : 1;
      for (let k = -r; k <= r; k++) { const yy = y + k; const s = yy < Y0 || yy >= Y1 ? 0 : tmp[yy * w + x]; if (dilate ? s : !s) { v = dilate ? 1 : 0; break; } }
      out[y * w + x] = v;
    }
    return out;
  }
  function label(m, w, h, val) {
    const lab = new Int32Array(m.length).fill(-1), comps = [], st = new Int32Array(m.length);
    for (let p = 0; p < m.length; p++) {
      if (m[p] !== val || lab[p] >= 0) continue;
      const id = comps.length; let top = 0, n = 0, edge = false; st[top++] = p; lab[p] = id;
      while (top) {
        const q = st[--top]; n++; const x = q % w, y = (q / w) | 0;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) edge = true;
        if (x > 0 && m[q - 1] === val && lab[q - 1] < 0) { lab[q - 1] = id; st[top++] = q - 1; }
        if (x < w - 1 && m[q + 1] === val && lab[q + 1] < 0) { lab[q + 1] = id; st[top++] = q + 1; }
        if (y > 0 && m[q - w] === val && lab[q - w] < 0) { lab[q - w] = id; st[top++] = q - w; }
        if (y < h - 1 && m[q + w] === val && lab[q + w] < 0) { lab[q + w] = id; st[top++] = q + w; }
      }
      comps.push({ id, n, edge });
    }
    return { lab, comps };
  }
  function hull(pts) {
    pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    up.pop(); lo.pop(); return lo.concat(up);
  }
  function minRect(hp) {
    let best = null;
    for (let i = 0; i < hp.length; i++) {
      const a = hp[i], b = hp[(i + 1) % hp.length];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) continue;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
      let mnu = 1e9, mxu = -1e9, mnv = 1e9, mxv = -1e9;
      for (const p of hp) { const u = p[0] * ux + p[1] * uy, v = -p[0] * uy + p[1] * ux; if (u < mnu) mnu = u; if (u > mxu) mxu = u; if (v < mnv) mnv = v; if (v > mxv) mxv = v; }
      const A = (mxu - mnu) * (mxv - mnv);
      if (!best || A < best.A) best = { A, ux, uy, mnu, mxu, mnv, mxv };
    }
    let { ux, uy, mnu, mxu, mnv, mxv } = best;
    let du = mxu - mnu, dv = mxv - mnv;
    if (dv > du) { // pastikan sumbu u = sisi panjang
      [ux, uy] = [-uy, ux];
      [mnu, mxu, mnv, mxv] = [mnv, mxv, -mxu, -mnu]; [du, dv] = [dv, du];
    }
    const P = (u, v) => [u * ux - v * uy, u * uy + v * ux];
    return { ux, uy, mnu, mxu, mnv, mxv, len: du + 1, wid: dv + 1, P,
      corners: [P(mnu, mnv), P(mxu, mnv), P(mxu, mxv), P(mnu, mxv)] };
  }
  // coverage of mask along a short edge (u fixed) – indicates a straight, intact edge
  // seberapa "penuh" ujung persegi (sisi pendek) — ujung utuh lurus ~1, ujung sobek bergerigi < 1
  function edgeCover(r, m, w, h, end) {
    let hit = 0, n = 0; const L = r.mxu - r.mnu;
    for (const f of [0.006, 0.012, 0.02, 0.03, 0.04]) {
      const u = end === 'min' ? r.mnu + Math.max(2, L * f) : r.mxu - Math.max(2, L * f);
      for (let v = r.mnv + 3; v <= r.mxv - 3; v += 1) {
        const [x, y] = r.P(u, v); const xi = Math.round(x), yi = Math.round(y); n++;
        if (xi >= 0 && yi >= 0 && xi < w && yi < h && m[yi * w + xi]) hit++;
      }
    }
    return n ? hit / n : 0;
  }

  // ---------- model latar: permukaan cahaya + klaster warna ----------
  function fitSurface(xs, ys, vs, w, h) { // L(x,y) = a + bx + cy + dx^2 + exy + fy^2
    const f = (x, y) => { const X = 2 * x / w - 1, Y = 2 * y / h - 1; return [1, X, Y, X * X, X * Y, Y * Y]; };
    const solve = (idx) => {
      const A = Array.from({ length: 6 }, () => new Float64Array(7));
      for (const k of idx) { const r = f(xs[k], ys[k]); for (let a = 0; a < 6; a++) { for (let b = 0; b < 6; b++) A[a][b] += r[a] * r[b]; A[a][6] += r[a] * vs[k]; } }
      for (let a = 0; a < 6; a++) A[a][a] += 1e-6 * (A[0][0] || 1);
      for (let col = 0; col < 6; col++) { // eliminasi Gauss
        let piv = col; for (let r = col + 1; r < 6; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
        [A[col], A[piv]] = [A[piv], A[col]]; const d = A[col][col] || 1e-9;
        for (let r = 0; r < 6; r++) if (r !== col) { const m = A[r][col] / d; for (let k = col; k < 7; k++) A[r][k] -= m * A[col][k]; }
      }
      const co = A.map((row, a) => row[6] / (row[a] || 1e-9));
      return (x, y) => { const r = f(x, y); let s = 0; for (let a = 0; a < 6; a++) s += co[a] * r[a]; return s; };
    };
    let idx = vs.map((_, k) => k), S = solve(idx);
    for (let it = 0; it < 2; it++) { // buang sampel menyimpang (benda/uang di tepi)
      const res = idx.map(k => Math.abs(vs[k] - S(xs[k], ys[k]))).sort((a, b) => a - b);
      const cut = res[Math.floor(res.length * 0.8)] * 1.5 + 2;
      idx = idx.filter(k => Math.abs(vs[k] - S(xs[k], ys[k])) <= cut); S = solve(idx);
    }
    return { S, idx };
  }
  function kmeans(pts, k, iters = 8) { // pts: array of [r,g,b]
    if (pts.length <= k) return pts.slice();
    const C = [pts[Math.floor(pts.length / 2)].slice()];
    while (C.length < k) { // k-means++ deterministik: titik terjauh
      let bi = 0, bd = -1;
      for (let i = 0; i < pts.length; i += 3) { let d = 1e9; for (const c of C) { const e = (pts[i][0] - c[0]) ** 2 + (pts[i][1] - c[1]) ** 2 + (pts[i][2] - c[2]) ** 2; if (e < d) d = e; } if (d > bd) { bd = d; bi = i; } }
      C.push(pts[bi].slice());
    }
    for (let it = 0; it < iters; it++) {
      const S = C.map(() => [0, 0, 0, 0]);
      for (const p of pts) { let bi = 0, bd = 1e9; C.forEach((c, j) => { const e = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (e < bd) { bd = e; bi = j; } }); const s = S[bi]; s[0] += p[0]; s[1] += p[1]; s[2] += p[2]; s[3]++; }
      S.forEach((s, j) => { if (s[3]) C[j] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
    }
    return C;
  }
  const nearest = (C, r, g, b) => { let d = 1e9; for (const c of C) { const e = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2; if (e < d) d = e; } return Math.sqrt(d); };
  const pctile = (arr, q) => { const a = Array.from(arr).sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * q))] || 0; };

  // img: {data,width,height}; note: {L: panjang mm, W: lebar mm}
  // opt: {maxPieces, scaleAdj, sens, box:{x0,y0,x1,y1}, seed:[x,y]}
  function analyze(img, note, opt = {}) {
    const { data: px, width: w, height: h } = img, N = w * h;
    const maxPieces = opt.maxPieces || 1, sens = opt.sens || 1;
    const m0 = Math.round(Math.min(w, h) * 0.02);
    let box = opt.box ? { ...opt.box } : { x0: m0, y0: m0, x1: w - m0, y1: h - m0 };
    box.x0 = Math.max(0, Math.round(Math.min(box.x0, box.x1))); box.x1 = Math.min(w, Math.round(Math.max(opt.box ? opt.box.x0 : 0, box.x1)));
    box.y0 = Math.max(0, Math.round(Math.min(box.y0, box.y1))); box.y1 = Math.min(h, Math.round(Math.max(opt.box ? opt.box.y0 : 0, box.y1)));
    const bw = box.x1 - box.x0, bh = box.y1 - box.y0;
    if (bw < 40 || bh < 40) return { ok: false, reason: 'Kotak fokus terlalu kecil.' };
    // 1) sampel latar: pita di tepi dalam kotak + cincin di luar kotak
    const band = Math.max(4, Math.round(Math.min(bw, bh) * 0.035));
    const sx = [], sy = [], sl = [], step = Math.max(1, Math.round(Math.sqrt((2 * (bw + bh) * band * 2) / 7000)));
    for (let y = Math.max(0, box.y0 - band); y < Math.min(h, box.y1 + band); y += step)
      for (let x = Math.max(0, box.x0 - band); x < Math.min(w, box.x1 + band); x += step) {
        const inner = x >= box.x0 + band && x < box.x1 - band && y >= box.y0 + band && y < box.y1 - band;
        if (inner) continue; const i = (y * w + x) * 4; sx.push(x); sy.push(y); sl.push((px[i] + px[i + 1] + px[i + 2]) / 3);
      }
    // 2) koreksi cahaya tak rata (multiplikatif)
    const { S, idx } = fitSurface(sx, sy, sl, w, h);
    let meanL = 0; idx.forEach(k => meanL += S(sx[k], sy[k])); meanL /= idx.length;
    const gain = new Float32Array(N); // hanya di dalam kotak
    const G = (x, y) => meanL / Math.max(12, S(x, y));
    for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) gain[y * w + x] = G(x, y);
    const col = (p) => { const i = p * 4, g = gain[p]; return [px[i] * g, px[i + 1] * g, px[i + 2] * g]; };
    // 3) klaster warna latar (menangani motif kayu/kain)
    const bgPts = idx.map(k => { const i = (sy[k] * w + sx[k]) * 4, g = G(sx[k], sy[k]); return [px[i] * g, px[i + 1] * g, px[i + 2] * g]; });
    const B = kmeans(bgPts, 5);
    const bgD = bgPts.map(p => nearest(B, p[0], p[1], p[2]));
    const floor = Math.max(7, 0.07 * meanL);
    const tB = Math.max(floor, pctile(bgD, 0.97) * 1.35) * sens;
    // 4) jarak tiap piksel ke latar
    const dB = new Float32Array(N), hist = new Float64Array(256); let nb = 0;
    for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) {
      const p = y * w + x, i = p * 4, g = gain[p], d = nearest(B, px[i] * g, px[i + 1] * g, px[i + 2] * g); dB[p] = d; hist[Math.min(255, Math.round(d))]++; nb++;
    }
    const tO = otsu(hist, nb);
    const t = Math.max(tB, Math.min(tO, tB * 2.2) * 0.85);
    let m = new Uint8Array(N);
    for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) { const p = y * w + x; m[p] = dB[p] > t ? 1 : 0; }
    // 5) penyempurnaan ala GrabCut: model warna uang vs latar
    for (let it = 0; it < 2; it++) {
      const fg = []; let cnt = 0; for (let p = 0; p < N; p++) if (m[p]) cnt++;
      if (cnt < 50) break; const fs = Math.max(1, Math.floor(cnt / 5000));
      let q = 0; for (let p = 0; p < N; p++) if (m[p] && (q++ % fs === 0)) fg.push(col(p));
      const F = kmeans(fg, 6);
      for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) {
        const p = y * w + x; if (dB[p] <= t * 0.6) { m[p] = 0; continue; } if (dB[p] > t * 1.6) { m[p] = 1; continue; }
        const i = p * 4, g = gain[p], dF = nearest(F, px[i] * g, px[i + 1] * g, px[i + 2] * g);
        m[p] = (dB[p] > t * 0.6 && dF < dB[p] * 0.9) || dB[p] > t * 1.6 ? 1 : 0;
      }
    }
    m = morph(morph(m, w, h, 1, false, box), w, h, 1, true, box);
    m = morph(morph(m, w, h, 2, true, box), w, h, 2, false, box);
    // 6) pilih komponen: yang diketuk, atau paling "seperti lembaran uang"
    const { lab, comps } = label(m, w, h, 1);
    const minN = bw * bh * 0.006;
    let cand = comps.filter(c => c.n >= minN);
    if (!cand.length) return { ok: false, reason: 'Uang tidak terdeteksi di dalam kotak fokus. Perbesar kotak atau naikkan sensitivitas.', box };
    cand.sort((a, b) => b.n - a.n); cand = cand.slice(0, 8);
    for (const c of cand) { // bentuk & sentuhan tepi kotak
      const pts = []; let touch = false, sr = 0, sg = 0, sb = 0, sn = 0;
      for (let y = box.y0; y < box.y1; y++) for (let x = box.x0; x < box.x1; x++) {
        const p = y * w + x; if (lab[p] !== c.id) continue;
        if ((x + y) % 5 === 0) { const i = p * 4, g = gain[p]; sr += px[i] * g; sg += px[i + 1] * g; sb += px[i + 2] * g; sn++; }
        if (x <= box.x0 + 1 || y <= box.y0 + 1 || x >= box.x1 - 2 || y >= box.y1 - 2) touch = true;
        if (lab[p - 1] !== c.id || lab[p + 1] !== c.id || lab[p - w] !== c.id || lab[p + w] !== c.id) pts.push([x + 0.5, y + 0.5]);
      }
      c.r = minRect(hull(pts)); c.rect = c.n / (c.r.len * c.r.wid); c.touch = touch;
      c.mean = sn ? [sr / sn, sg / sn, sb / sn] : [0, 0, 0];
      const ar = c.r.len / c.r.wid; c.arOk = ar > 0.6 && ar < 3.2;
      c.score = c.n * Math.pow(Math.min(1, c.rect / 0.9), 3) * (touch ? 0.3 : 1) * (c.arOk ? 1 : 0.4);
    }
    let main;
    if (opt.seed) {
      const [qx, qy] = opt.seed.map(Math.round); let best = null;
      for (const c of cand) { // jarak ke komponen
        if (lab[qy * w + qx] === c.id) { best = c; break; }
        const [cx, cy] = c.r.P((c.r.mnu + c.r.mxu) / 2, (c.r.mnv + c.r.mxv) / 2), d = Math.hypot(cx - qx, cy - qy);
        if (!best || d < best._d) { best = c; best._d = d; }
      }
      main = best;
    } else main = cand.reduce((a, b) => (b.score > a.score ? b : a));
    // keping lain = bentuk wajar DAN warna rata-rata mirip keping utama (bukan HP, pulpen, dll.)
    const cdist = (a2, b2) => Math.hypot(a2[0] - b2[0], a2[1] - b2[1], a2[2] - b2[2]);
    const others = cand.filter(c => c !== main && c.n >= main.n * 0.12 && c.rect > 0.55 && cdist(c.mean, main.mean) < Math.max(45, 0.25 * Math.hypot(...main.mean))).sort((a, b) => b.score - a.score);
    const keep = [main, ...others.slice(0, maxPieces - 1)];
    const extra = others.length - (maxPieces - 1) > 0 ? others.length - (maxPieces - 1) : 0;
    const ids = new Set(keep.map(c => c.id));
    let mm = new Uint8Array(N); for (let p = 0; p < N; p++) if (ids.has(lab[p])) mm[p] = 1;
    // pulihkan tepi yang buram (JPEG/fokus): tumbuh 2 piksel ke tetangga yang masih cukup beda dari latar
    for (let it = 0; it < 2; it++) {
      const add = [];
      for (let y = box.y0 + 1; y < box.y1 - 1; y++) for (let x = box.x0 + 1; x < box.x1 - 1; x++) {
        const p = y * w + x; if (mm[p] || dB[p] <= t * 0.45) continue;
        if (mm[p - 1] || mm[p + 1] || mm[p - w] || mm[p + w]) add.push(p);
      }
      for (const p of add) mm[p] = 1;
    }
    // tutup celah kecil di tepi (bintik warna mirip latar), ~1 mm
    const rc = Math.max(2, Math.round(Math.max(...keep.map(c => c.r.len)) * 0.006));
    mm = morph(morph(mm, w, h, rc, true, box), w, h, rc, false, box);
    // 7) tutup lubang: bintik kecil, atau pantulan silau (sangat terang) bila latar tidak terang
    const holes = label(mm, w, h, 0); let total = 0; keep.forEach(c => total += c.n);
    const hs = new Map(); for (let p = 0; p < N; p++) if (!mm[p]) { const id = holes.lab[p]; if (!hs.has(id)) hs.set(id, [0, 0]); const s = hs.get(id), i = p * 4; s[0] += (px[i] + px[i + 1] + px[i + 2]) / 3 * (gain[p] || 1); s[1]++; }
    const fillIds = new Set(holes.comps.filter(c => !c.edge && (c.n < total * 0.015 || (meanL < 170 && hs.get(c.id)[0] / hs.get(c.id)[1] > 225 && c.n < total * 0.2))).map(c => c.id));
    for (let p = 0; p < N; p++) if (!mm[p] && fillIds.has(holes.lab[p])) mm[p] = 1;
    // 8) ukur
    const res = keep.map(c => ({ id: c.id, r: c.r, n: c.n, edge: c.touch, rect: c.rect }));
    let area = 0; for (let p = 0; p < N; p++) area += mm[p];
    // orientasi tiap keping: default sisi panjang = arah panjang uang.
    // Untuk 2 keping, pilih kombinasi orientasi yang lebarnya seragam dan paling konsisten.
    let flips = res.map(() => false);
    if (res.length === 2) {
      let best = null;
      for (const f0 of [false, true]) for (const f1 of [false, true]) {
        const f = [f0, f1];
        const ws = res.map((q, i) => f[i] ? q.r.len : q.r.wid), ls = res.map((q, i) => f[i] ? q.r.wid : q.r.len);
        if (Math.min(...ws) / Math.max(...ws) < 0.9) continue;
        const a2 = Math.max(...ws) / note.W, b2 = (ls[0] + ls[1]) / note.L;
        const score = Math.abs(a2 - b2) / Math.max(a2, b2);
        if (!best || score < best.score) best = { score, f };
      }
      if (best) flips = best.f;
    }
    res.forEach((q, i) => { q.L = flips[i] ? q.r.wid : q.r.len; q.Wd = flips[i] ? q.r.len : q.r.wid; q.flip = flips[i]; });
    const sumLen = res.reduce((a2, q) => a2 + q.L, 0);
    const maxWid = Math.max(...res.map(q => q.Wd));
    const sW = maxWid / note.W, sL = sumLen / note.L;
    let s = Math.max(sW, sL); const from = sW >= sL ? 'lebar' : 'panjang';
    s *= (opt.scaleAdj || 1);
    const r0 = res[0].r;
    const cA = edgeCover(r0, mm, w, h, 'min'), cB = edgeCover(r0, mm, w, h, 'max');
    // kualitas foto di dalam kotak
    let over = 0, sumL = 0, nbx = 0;
    for (let y = box.y0; y < box.y1; y += 2) for (let x = box.x0; x < box.x1; x += 2) {
      const i = (y * w + x) * 4; if (px[i] > 248 && px[i + 1] > 248 && px[i + 2] > 248) over++; sumL += (px[i] + px[i + 1] + px[i + 2]) / 3; nbx++;
    }
    const md = []; for (let p = 0, k = 0; p < N; p++) if (mm[p] && (k++ % 7 === 0)) md.push(dB[p]);
    // kotak saran = batas keping + margin
    let bx0 = w, by0 = h, bx1 = 0, by1 = 0;
    for (const q of [...res, ...others.map(o => ({ r: o.r }))]) for (const [x, y] of q.r.corners) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
    const mg = Math.max(bx1 - bx0, by1 - by0) * 0.1;
    const suggest = { x0: Math.max(0, bx0 - mg), y0: Math.max(0, by0 - mg), x1: Math.min(w, bx1 + mg), y1: Math.min(h, by1 + mg) };
    return {
      ok: true, box, suggest, threshold: t, mask: mm, pieces: res, areaPx: area, scale: s, scaleFrom: from,
      areaMm2: area / (s * s), fullMm2: note.L * note.W, pct: 100 * area / (note.L * note.W * s * s),
      dims: res.map(q => ({ len: q.L / s, wid: q.Wd / s })),
      anchor: cA >= cB ? 'min' : 'max', touchesEdge: res.some(q => q.edge), extra,
      quality: { over: +(over / nbx).toFixed(3), lum: Math.round(sumL / nbx), contrast: +(pctile(md, 0.5) / t).toFixed(2), rect: +res[0].rect.toFixed(2), bgLum: Math.round(meanL), ar: +(res[0].r.len / res[0].r.wid).toFixed(2) }
    };
  }
  return { analyze, minRect, hull };
})();
if (typeof module !== 'undefined') module.exports = SCAN;
