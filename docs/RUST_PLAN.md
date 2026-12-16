# Rencana migrasi mesin ukur ke Rust (WebAssembly)

**Tujuan:** mesin ukur `dev/engine-js/core.js` (≈300 baris) di-port **1:1** ke Rust, dikompilasi ke
WebAssembly, dan dipakai oleh UI yang sudah ada. Tampilan, PWA, dan deploy Vercel **tidak berubah**.
Pengguna tidak boleh melihat perbedaan selain pemindaian yang lebih cepat.

**Prinsip:**
1. **Port setia, bukan tulis ulang.** Urutan operasi, inisialisasi k-means, urutan sampel, pembulatan,
   dan tipe presisi harus sama dengan core.js agar hasilnya identik. Perbaikan algoritma dilakukan
   **setelah** paritas tercapai, di commit terpisah.
2. **core.js tetap ada sebagai cadangan.** Bila WebAssembly gagal dimuat (browser lama, error), UI
   otomatis memakai mesin JS.
3. **Tidak ada langkah build di Vercel.** Berkas `.wasm` hasil build di-commit ke folder `wasm/` dan
   disajikan sebagai file statis.

---

## Fase 0 — Persiapan (sekali saja)
```bash
# Rust (bila belum): https://rustup.rs
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli        # versi HARUS sama dengan crate wasm-bindgen di Cargo.toml
# opsional, memperkecil .wasm:  cargo install wasm-opt   (atau binaryen dari package manager)
cd dev/tests && npm install && node reference.mjs --dump-raw   # siapkan piksel identik untuk uji paritas
```
Selesai bila: `cargo build --target wasm32-unknown-unknown` berhasil untuk crate kosong.

## Fase 1 — Port ke Rust murni + uji paritas (inti pekerjaan)
Struktur crate di `engine/` (dikecualikan dari deploy):
```
engine/
  Cargo.toml        [lib] crate-type = ["cdylib", "rlib"]
                    [profile.release] opt-level = "s", lto = true, codegen-units = 1, panic = "abort"
  src/lib.rs        pub fn analyze(px: &[u8], w: usize, h: usize, note: Note, opt: &Opts) -> Analysis
  src/{otsu,morph,label,geom,surface,kmeans}.rs   (opsional dipecah per fungsi core.js)
  src/wasm.rs       pembungkus #[wasm_bindgen] (Fase 2)
  tests/parity.rs   uji terhadap dev/tests/fixtures
```
Pemetaan fungsi core.js → Rust (port satu per satu, masing-masing dengan unit test kecil):

| core.js | Catatan port |
|---|---|
| `otsu(hist, n)` | hist 256 bin `f64` |
| `morph(m,w,h,r,dilate,box)` | dua lintasan terpisah (horizontal lalu vertikal), batas kotak sama persis |
| `label(m,w,h,val)` | id komponen menurut urutan pindai raster; flag `edge` = menyentuh tepi gambar |
| `hull(pts)` | monotone chain, urut x lalu y (`sort_by` stabil, perbandingan `f64`) |
| `minRect(hp)` | rotating calipers; sisi `u` = sisi panjang; simpan `ux, uy, mnu, mxu, mnv, mxv, len, wid` |
| `edgeCover(r,m,w,h,end)` | kedalaman 0.6/1.2/2/3/4 % panjang |
| `fitSurface(xs,ys,vs,w,h)` | kuadratik 6 koefisien, eliminasi Gauss + pivot, 2× buang outlier persentil 80 |
| `kmeans(pts,k,8)` | init: titik tengah `pts[len/2]`, lalu titik terjauh dengan langkah 3; 8 iterasi |
| `nearest`, `pctile` | `pctile` = urutkan salinan, ambil indeks `floor(len*q)` |
| `analyze(img,note,opt)` | ikuti urutan langkah 1–8 di core.js persis |

**Presisi harus sama:** `gain` dan `dB` di JS memakai `Float32Array` → pakai `f32` untuk menyimpan,
tetapi hitung dengan `f64` seperti JS (JS menghitung dalam double lalu membulatkan saat disimpan).
Mask `Uint8Array` → `Vec<u8>`, label `Int32Array` → `Vec<i32>`. `Math.round(x)` untuk x ≥ 0 ≡ `(x + 0.5).floor()`.

**Uji paritas (`cargo test --release`):** baca `dev/tests/fixtures/raw/*.rgba` (piksel identik hasil
decode jpeg-js), jalankan tahap 1 dan tahap 2 persis seperti `reference.mjs`, bandingkan dengan
`fixtures/expected.json`:
- `pct` tahap 1 & 2: selisih **≤ 0,05 poin** (target: identik)
- `extra`, `scaleFrom`, `anchor`, jumlah `pieces`: **harus sama**
- `areaPx`: selisih ≤ 0,1 %

Selesai bila 14/14 kasus lulus.

## Fase 2 — Pembungkus WebAssembly
- `wasm-bindgen`: ekspor `analyze(data: &[u8], w: u32, h: u32, note_l: f64, note_w: f64, opts: JsValue) -> JsValue`
  (opts & hasil lewat `serde-wasm-bindgen`). Kirim `mask` sebagai `Uint8Array` terpisah agar tidak diserialisasi per elemen.
- Build:
  ```bash
  cargo build -p smartscan-engine --release --target wasm32-unknown-unknown
  wasm-bindgen target/wasm32-unknown-unknown/release/smartscan_engine.wasm --target web --out-dir wasm --no-typescript
  wasm-opt -Os wasm/smartscan_engine_bg.wasm -o wasm/smartscan_engine_bg.wasm   # opsional
  ```
  Tambahkan skrip `dev/build-wasm.sh` berisi perintah di atas.
- Target ukuran `.wasm` ≤ 300 KB.

## Fase 3 — Integrasi ke UI
- Buat `dev/engine-js/scan-adapter.js` yang mengekspos **`SCAN.analyze` dengan bentuk objek yang sama**
  (lihat Kontrak API). Adapter: muat WASM secara async saat halaman dibuka; selama belum siap atau bila
  gagal → pakai `core.js`. Rekonstruksi `r.P(u,v) = [u*ux − v*uy, u*uy + v*ux]` dan `r.corners` di JS.
- `dev/build.py`: sisipkan adapter; muat `./wasm/smartscan_engine.js` sebagai module.
- `sw.js`: tambahkan `./wasm/smartscan_engine.js` dan `./wasm/smartscan_engine_bg.wasm` ke `STATIC_ASSETS`
  (cache naik otomatis lewat build.py) agar tetap jalan offline.
- `ui.html` **tidak perlu berubah**, kecuali label kecil opsional "Mesin: Rust/WASM" di Panduan.

## Fase 4 — Ukur & verifikasi
- Halaman `dev/bench.html`: jalankan JS vs WASM pada 14 foto di browser, tampilkan ms dan selisih persen.
- Target: WASM lebih cepat minimal 1,5× di HP Android kelas menengah; selisih persen ≤ 0,05 poin.
- Cek manual di HP: 3 mode kondisi, kotak fokus (geser & ketuk), Koreksi, Mulai ulang, offline (mode pesawat),
  tombol Pasang hilang di aplikasi terpasang.

## Fase 5 — Rilis
`python3 dev/build.py` → commit (sertakan `wasm/`) → push `main` → cek deployment Vercel READY →
buka di HP, tutup & buka ulang aplikasi terpasang agar cache baru termuat.

---

## Kontrak API — `SCAN.analyze(img, note, opt)` (harus dipertahankan)
Masukan:
- `img` = `{ data: Uint8ClampedArray RGBA, width, height }`
- `note` = `{ L: panjang_mm, W: 65 }`
- `opt` = `{ maxPieces: 1|2, sens: 0.6–1.4, scaleAdj?: number, box?: {x0,y0,x1,y1}, seed?: [x,y] }`

Keluaran saat gagal: `{ ok: false, reason: string, box? }`

Keluaran saat berhasil (field yang dipakai UI ditandai ★):
```
ok ★, box, suggest ★ {x0,y0,x1,y1}, threshold, mask ★ (Uint8Array w*h, 1 = uang),
pieces ★ [ { id, n, edge, rect, flip, L ★, Wd ★,
             r ★ { ux, uy, mnu ★, mxu ★, mnv ★, mxv ★, len ★, wid ★, corners ★ [[x,y]×4], P ★ (u,v)=>[x,y] } } ],
areaPx ★, scale ★, scaleFrom ★ ('lebar'|'panjang'), areaMm2, fullMm2, pct,
dims [{len, wid}], anchor ★ ('min'|'max'), touchesEdge ★, extra ★,
quality ★ { over, lum, contrast, rect, bgLum, ar }
```

---

## Prompt pembuka untuk Claude Code
> Baca CLAUDE.md dan docs/RUST_PLAN.md. Kerjakan Fase 0 dan Fase 1: buat crate `engine/` yang mem-port
> `dev/engine-js/core.js` 1:1 ke Rust beserta uji paritas `engine/tests/parity.rs` terhadap
> `dev/tests/fixtures/expected.json`. Jangan ubah algoritma. Laporkan hasil 14 kasus dalam tabel
> (persen JS vs Rust, selisih). Jangan lanjut ke Fase 2 sebelum semua lulus.

Setelah lulus, lanjutkan per fase dengan prompt "Lanjut Fase 2", dst.
