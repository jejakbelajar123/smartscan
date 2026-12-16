# PINTAR Smart-Scan — konteks proyek untuk Claude Code

Alat **pra-asesmen uang Rupiah kertas rusak** untuk internal (prototipe Unit Operasional Kas).
Pengguna memilih pecahan, memfoto/mengunggah uang, lalu alat mengukur **luas, panjang, lebar sisa fisik**
dan **persentase keutuhan** terhadap ukuran asli, dibandingkan batas **lebih dari 2/3**.

- Produksi: https://smartscan-sigma-eight.vercel.app (Vercel, auto-deploy dari branch `main`)
- PWA: bisa dipasang di HP, berjalan offline. **Tanpa backend** — foto tidak pernah keluar dari HP.
- Bahasa antarmuka: Indonesia. Warna utama biru BI `#0072C6` → navy `#062a5c`, aksen emas `#c9a227`.

## Struktur repo

```
index.html            HASIL BUILD (jangan edit langsung) — UI + mesin ukur + kode PWA dalam satu file
sw.js                 service worker (cache offline). Nama cache `smartscan-vN` naik tiap build berubah
manifest.json, *.png  identitas & ikon PWA
dev/
  build.py            build index.html dari sumber:  python3 dev/build.py
  ui/ui.html          sumber tampilan + logika UI (penanda /*CORE*/ dan /*PWA*/)
  engine-js/core.js   mesin ukur JavaScript (objek global SCAN, fungsi SCAN.analyze) — SUMBER KEBENARAN algoritma
  tests/
    reference.mjs     runner patokan: jalankan core.js pada semua foto uji
    score.mjs         penilai akurasi & kecepatan vs persen sebenarnya (target ada di docs/RUST_PLAN.md)
    fixtures/*.jpg    14 foto uji (latar gelap, kayu, kain, silau, gelap, benda lain, terbelah 2/3, potret)
    fixtures/cases.json    daftar kasus + persentase sebenarnya (truePct)
    fixtures/expected.json hasil core.js per kasus (tahap 1 & 2) = target paritas port Rust
    gen/hard.js       generator adegan sintetis untuk membuat foto uji baru
docs/RUST_PLAN.md     rencana migrasi mesin ukur ke Rust → WebAssembly
```

## Perintah

```bash
python3 dev/build.py                         # build index.html (+ naikkan cache sw.js bila berubah)
cd dev/tests && npm install && node reference.mjs          # uji mesin JS pada 14 foto
node score.mjs [hasil.json]                  # nilai akurasi (default: baseline JS)
node reference.mjs --write                   # perbarui expected.json (hanya bila algoritma JS sengaja diubah)
python3 -m http.server 8080                  # coba lokal: http://localhost:8080
```
Deploy = commit + push ke `main`. Vercel menyajikan file statis apa adanya (tanpa langkah build).
Folder `dev/`, `docs/`, `engine/` dan berkas ini dikecualikan dari deploy lewat `.vercelignore`.

## Aturan bisnis (PBI No. 3 Tahun 2026 Pasal 79) — jangan diubah tanpa dasar hukum
- Uang kertas berlubang / hilang sebagian / robek / mengerut diganti bila fisik **> 2/3** ukuran asli
  (tepat 2/3 = tidak diganti), tidak dirusak sengaja, ciri keaslian dikenali, dan
  satu kesatuan (nomor seri boleh tidak lengkap) **atau** terpisah 2 bagian dengan kedua nomor seri lengkap & sama.
- Uang **terbakar** sebagian: tanpa batas luas 2/3; diganti bila keaslian dikenali menurut penelitian BI.
- Status UI: ≥70% "Kemungkinan Layak", 63–70% "Zona Batas", <63% "Tidak Layak" (margin kesalahan foto).
- Ukuran asli (lebar semua 65 mm): TE 2022 panjang 151/146/141/136/131/126/121 mm (Rp100rb→Rp1rb);
  TE 2016 151/149/147/145/143/141/141 mm.

## Cara kerja mesin ukur (ringkas — detail ada di core.js)
1. Sampel latar dari pita tepi kotak fokus → **koreksi cahaya** (permukaan kuadratik, buang outlier) →
   **k-means 5 klaster** warna latar (tahan motif kayu/kain).
2. Jarak tiap piksel ke latar, ambang adaptif (persentil 97 + Otsu) → penyempurnaan ala GrabCut (k-means 6 warna uang).
3. Morfologi buka/tutup → label komponen → pilih yang paling "seperti lembaran uang"
   (rectangularity, rasio sisi, tidak menyentuh tepi) atau yang diketuk (seed). Keping lain wajib warna mirip.
4. Pulihkan tepi buram (tumbuh 2 px), tutup celah ~1 mm, isi lubang kecil / pantulan silau.
5. Persegi panjang minimum (convex hull + rotating calipers) → **skala px/mm = max(lebar/65, panjang/L)**
   (asumsi minimal satu sisi asli utuh) → persen = luas piksel / (L × 65 × skala²).
6. Kualitas foto: silau, gelap, kontras, bentuk tidak wajar → peringatan di UI.

UI menjalankan 2 tahap: tahap 1 di foto ½ ukuran untuk mencari uang → kotak saran → tahap 2 di foto penuh dalam kotak.

## Konvensi
- Jangan ubah `id` elemen di ui.html tanpa memperbarui JS-nya; UI bergantung pada bentuk objek hasil `SCAN.analyze`
  (lihat docs/RUST_PLAN.md bagian "Kontrak API").
- Setiap perubahan yang tampil ke pengguna: jalankan build, cek di lebar 360/390 px dan desktop, lalu push.
- Pesan commit dalam Bahasa Indonesia.

## Status migrasi Rust
Lihat **docs/RUST_PLAN.md**. Tujuan: mesin ukur Rust → WebAssembly yang **lebih cepat dan lebih akurat**
dari core.js, dengan target terukur:
- akurasi: rata-rata selisih ≤ 0,4 poin (baseline JS 1,11), terbesar ≤ 1,5 (baseline 3,78), bias ±0,3 (baseline −0,99)
- kecepatan: 2 tahap ≤ 150 ms di laptop, ≤ 400 ms di HP, UI tidak membeku (Web Worker)
Urutan: port 1:1 + uji paritas dulu → WASM/Worker/SIMD → perbaikan akurasi satu per satu (diukur score.mjs)
→ uji foto asli → integrasi. UI tetap HTML/JS; core.js tetap sebagai cadangan.
Setiap perubahan algoritma harus menaikkan skor dan tidak memperburuk satu pun foto uji > 0,3 poin.
