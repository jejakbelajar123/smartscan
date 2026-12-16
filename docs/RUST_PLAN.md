# Rencana: mesin ukur Rust (WebAssembly) — lebih cepat & lebih akurat

**Tujuan:** mengganti mesin ukur `dev/engine-js/core.js` dengan mesin **Rust → WebAssembly** yang
**lebih ngebut** dan **lebih akurat** daripada versi JS, dengan angka yang terukur.
Tampilan, PWA, dan deploy Vercel tetap. `core.js` tetap disimpan sebagai cadangan bila WASM gagal dimuat.

## Target (diukur dengan `dev/tests/score.mjs` pada 14 foto uji + foto asli Fase 4)

| Ukuran | Baseline JS (sekarang) | Target Rust |
|---|---|---|
| Rata-rata selisih absolut vs persen sebenarnya | 1,11 poin | **≤ 0,4 poin** |
| Selisih terbesar | 3,78 poin (latar putih + silau) | **≤ 1,5 poin** |
| Bias (kecenderungan) | −0,99 poin (selalu terlalu kecil) | **antara −0,3 dan +0,3** |
| Kasus 3 bagian terdeteksi (`extra > 0`) | lulus | tetap lulus |
| Waktu 2 tahap, foto 1000×760, laptop | 400–970 ms (Node) | **≤ 150 ms** di browser |
| Waktu 2 tahap di HP Android menengah | belum diukur | **≤ 400 ms** |
| UI saat memindai | membeku sebentar | **tidak membeku** (Web Worker) |
| Resolusi analisis tahap 2 | sisi terpanjang 900 px | **1600 px** |
| Ukuran berkas `.wasm` | — | ≤ 300 KB |

Aturan main: **setiap perubahan algoritma harus menaikkan skor dan tidak memperburuk satu pun foto uji
lebih dari 0,3 poin.** Bila tidak, batalkan perubahan itu.

---

## Fase 0 — Persiapan
```bash
# Rust (bila belum): https://rustup.rs
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli            # versi = versi crate wasm-bindgen di Cargo.toml
# opsional: binaryen (wasm-opt) dari package manager untuk memperkecil .wasm
cd dev/tests && npm install
node reference.mjs --dump-raw             # piksel identik (fixtures/raw/*.rgba) untuk uji Rust
node score.mjs                            # tampilkan baseline akurasi JS
```

## Fase 1 — Port 1:1 dulu (jaring pengaman)
Tujuan fase ini **bukan** memperbaiki, tetapi memastikan port Rust benar. Hasilnya menjadi titik awal
yang aman untuk Fase 3.

Crate di `engine/` (dikecualikan dari deploy):
```
engine/
  Cargo.toml        [lib] crate-type = ["cdylib", "rlib"]
                    [profile.release] opt-level = 3, lto = true, codegen-units = 1, panic = "abort"
  src/lib.rs        pub fn analyze(px: &[u8], w: usize, h: usize, note: Note, opt: &Opts) -> Analysis
  src/*.rs          otsu, morph, label, geom (hull, min_rect, edge_cover), surface, kmeans
  tests/parity.rs   bandingkan dengan dev/tests/fixtures/expected.json
  tests/accuracy.rs tulis engine/target/results.json (format sama dengan expected.json) untuk score.mjs
```

| core.js | Catatan port |
|---|---|
| `otsu` | histogram 256 bin `f64` |
| `morph` | lintasan horizontal lalu vertikal, terbatas pada kotak |
| `label` | id menurut urutan pindai raster; flag `edge` |
| `hull` | monotone chain, urut x lalu y (`sort_by` stabil) |
| `minRect` | rotating calipers; sumbu `u` = sisi panjang; simpan `ux, uy, mnu, mxu, mnv, mxv, len, wid` |
| `edgeCover` | kedalaman 0,6/1,2/2/3/4 % panjang |
| `fitSurface` | kuadratik 6 koefisien, eliminasi Gauss + pivot, 2× buang outlier persentil 80 |
| `kmeans` | init `pts[len/2]` lalu titik terjauh langkah 3; 8 iterasi |
| `analyze` | ikuti langkah 1–8 core.js persis |

Presisi: `gain`/`dB` disimpan `f32` (JS `Float32Array`) tapi dihitung `f64`; `Math.round(x≥0)` ≡ `(x+0.5).floor()`.

**Lulus bila:** 14/14 kasus — selisih `pct` tahap 1 & 2 ≤ 0,05 poin dari expected.json; `extra`,
`scaleFrom`, `anchor`, jumlah keping sama.

## Fase 2 — Kecepatan: WebAssembly + Web Worker + SIMD
1. Pembungkus `wasm-bindgen`: `analyze(data: &[u8], w, h, note_l, note_w, opts: JsValue) -> JsValue`
   (serde-wasm-bindgen); `mask` dikirim terpisah sebagai `Uint8Array`.
2. **Web Worker**: mesin berjalan di worker (`wasm/worker.js`) agar UI dan animasi pindai tidak membeku.
   Kirim piksel dengan `postMessage(buffer, [buffer])` (transfer, tanpa salin).
3. **SIMD**: build dengan `RUSTFLAGS="-C target-feature=+simd128"` (didukung Chrome/Safari modern);
   sediakan build tanpa SIMD sebagai cadangan, pilih saat runtime dengan deteksi fitur.
4. Optimasi algoritmik yang aman (hasil harus tetap sama dengan Fase 1):
   - `morph` → algoritma van Herk / jumlah berjalan (biaya tetap per piksel, tidak tergantung radius)
   - k-means pada sampel tersubsampel seperti JS; `nearest` tanpa `sqrt` sampai perlu
   - hindari alokasi di loop panas; pakai satu buffer kerja yang dipakai ulang
   - perkecil foto (tahap 1) di Rust, bukan lewat canvas
5. Build:
   ```bash
   cargo build -p smartscan-engine --release --target wasm32-unknown-unknown
   wasm-bindgen target/wasm32-unknown-unknown/release/smartscan_engine.wasm --target web --out-dir wasm --no-typescript
   wasm-opt -O3 wasm/smartscan_engine_bg.wasm -o wasm/smartscan_engine_bg.wasm
   ```
   Simpan perintah ini di `dev/build-wasm.sh`. Folder `wasm/` di-commit (Vercel tanpa langkah build).
6. Halaman `dev/bench.html`: JS vs WASM pada 14 foto di browser (ms per tahap + selisih persen).

**Lulus bila:** target waktu tercapai dan uji paritas Fase 1 tetap lulus.

## Fase 3 — Akurasi (kerjakan satu per satu, ukur dengan score.mjs setiap langkah)
Urutan berdasarkan dampak terbesar pada baseline:

1. **Tepi sub-piksel (hilangkan bias −1 poin).** Piksel di pita tepi dihitung pecahan, bukan 0/1:
   `cakupan = clamp((dB − t_bawah) / (t_atas − t_bawah), 0, 1)` di pita ±2 px dari batas.
   Penyebab utama hasil selalu terlalu kecil adalah tepi yang terkikis morfologi dan blur JPEG.
2. **Skala dari garis tepi presisi.** Ganti ukuran dari persegi minimum piksel dengan **fitting garis**
   (least squares + RANSAC) pada titik tepi sisi yang utuh, sehingga lebar 65 mm terukur sub-piksel.
   Galat 1 px pada lebar ±270 px ≈ 0,7 poin luas.
3. **Latar terang / tanda air pucat** (kasus terburuk 3,78 poin). Gabungkan warna dengan **gradien tepi
   (Sobel)**: area pucat yang tertutup oleh tepi lurus uang di sekelilingnya (≥ 80 % keliling) dihitung
   sebagai uang. Lubang asli (latar terlihat, tepi tidak lurus) tetap dihitung hilang.
4. **Bayangan.** Di pita luar tepi saja: piksel dengan kromatisitas sama dengan latar tetapi lebih gelap
   (rasio kecerahan 0,35–0,85) = bayangan → bukan uang.
5. **Resolusi lebih tinggi.** Tahap 2 pada sisi terpanjang 1600 px (Rust cukup cepat), sehingga galat tepi
   relatif mengecil.
6. **Koreksi perspektif ringan.** Bila dua sisi panjang yang utuh tidak sejajar (> 1,5°), perkirakan
   homografi dari 4 sudut utuh dan ukur luas pada bidang yang sudah diluruskan.

Setiap butir: commit terpisah + tabel `score.mjs` sebelum/sesudah di pesan commit.
Setelah Fase 3, `expected.json` tidak lagi menjadi target paritas (algoritma sengaja berbeda); gunakan
`score.mjs` sebagai patokan. Perbarui juga core.js dengan perbaikan yang mudah (opsional) agar cadangan
JS tidak tertinggal jauh.

**Lulus bila:** semua target akurasi di tabel atas tercapai.

## Fase 4 — Uji foto asli (wajib sebelum dianggap "lebih akurat")
Foto sintetis belum cukup. Kumpulkan 15–20 foto HP sungguhan di `dev/tests/fixtures/real/` +
`real.json` (`truePct` diketahui):
- **Karton/kertas polos berwarna** dipotong tepat 151 × 65 mm, lalu dipotong sebagian dengan ukuran
  terukur (penggaris/jangka sorong) → persen sebenarnya bisa dihitung pasti.
  Jangan membuat tiruan/fotokopi uang.
- Uang rusak asli bila tersedia, diukur di atas **kertas milimeter**.
- Variasi: meja kayu, kain, latar putih, lampu neon, cahaya jendela, sedikit miring, HP berbeda.
Target akurasi yang sama berlaku untuk set ini.

## Fase 5 — Integrasi & rilis
- `dev/engine-js/scan-adapter.js`: `SCAN.analyze` versi async lewat Worker+WASM, bentuk objek **sama**
  (lihat Kontrak API); cadangan ke core.js bila WASM/Worker gagal. Sesuaikan `run()` di ui.html untuk `await`.
- `sw.js`: tambahkan berkas `wasm/*` ke `STATIC_ASSETS` agar tetap offline.
- Cek manual di HP: 3 mode kondisi, kotak fokus (geser & ketuk), Koreksi, Mulai ulang, offline,
  tombol Pasang hilang di aplikasi terpasang.
- `python3 dev/build.py` → commit (termasuk `wasm/`) → push `main` → cek Vercel READY → buka ulang aplikasi di HP.

---

## Kontrak API — `SCAN.analyze(img, note, opt)` (harus dipertahankan)
Masukan: `img = { data: Uint8ClampedArray RGBA, width, height }`, `note = { L: panjang_mm, W: 65 }`,
`opt = { maxPieces: 1|2, sens: 0.6–1.4, scaleAdj?, box?: {x0,y0,x1,y1}, seed?: [x,y] }`

Gagal: `{ ok: false, reason: string, box? }`

Berhasil (★ = dipakai UI):
```
ok ★, box, suggest ★ {x0,y0,x1,y1}, threshold, mask ★ (Uint8Array w*h, 1 = uang),
pieces ★ [ { id, n, edge, rect, flip, L ★, Wd ★,
             r ★ { ux, uy, mnu ★, mxu ★, mnv ★, mxv ★, len ★, wid ★, corners ★ [[x,y]×4], P ★ (u,v)=>[x,y] } } ],
areaPx ★, scale ★, scaleFrom ★ ('lebar'|'panjang'), areaMm2, fullMm2, pct,
dims [{len, wid}], anchor ★ ('min'|'max'), touchesEdge ★, extra ★,
quality ★ { over, lum, contrast, rect, bgLum, ar }
```
`r.P(u,v) = [u*ux − v*uy, u*uy + v*ux]` dan `r.corners` dapat direkonstruksi di JS dari `ux, uy, mn*, mx*`.
Bila tepi sub-piksel dipakai, `areaPx` boleh pecahan; `mask` tetap 0/1 untuk tampilan.

---

## Prompt untuk Claude Code (jalankan berurutan)
1. > Baca CLAUDE.md dan docs/RUST_PLAN.md. Kerjakan Fase 0 dan Fase 1: buat crate `engine/` yang mem-port
   > `dev/engine-js/core.js` 1:1 ke Rust dengan uji paritas. Jangan ubah algoritma dulu. Tunjukkan tabel
   > 14 kasus (JS vs Rust). Berhenti setelah semua lulus.
2. > Lanjut Fase 2 (WASM + Web Worker + SIMD + optimasi). Tunjukkan tabel kecepatan dari dev/bench.html.
3. > Lanjut Fase 3 butir 1. Tunjukkan skor score.mjs sebelum dan sesudah. (ulangi untuk butir 2–6)
4. > Saya sudah menaruh foto asli di dev/tests/fixtures/real/. Kerjakan Fase 4.
5. > Lanjut Fase 5, integrasikan ke UI, uji, lalu push.
