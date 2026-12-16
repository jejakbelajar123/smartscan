# PINTAR Smart-Scan (PWA)

Alat pra-asesmen keutuhan uang Rupiah kertas rusak. Semua proses di browser, tanpa backend.

## Isi folder
| File | Fungsi |
|---|---|
| index.html | Alat utama (UI + mesin ukur) |
| manifest.json | Identitas aplikasi agar bisa dipasang |
| sw.js | Service worker: cache & mode offline |
| icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png | Ikon aplikasi |

## Deploy ke GitHub Pages
1. Buat repository baru, misalnya `smartscan`.
2. Unggah **semua isi folder ini** ke root repository (Add file > Upload files).
3. Settings > Pages > Source: `Deploy from a branch`, Branch: `main`, folder `/ (root)` > Save.
4. Tunggu 1–2 menit, buka `https://USERNAME.github.io/smartscan/`.

## Memasang di HP
- **Android (Chrome):** tombol emas **Pasang aplikasi** muncul di kanan atas, atau menu ⋮ > Instal aplikasi.
- **iPhone (Safari):** ketuk **Pasang aplikasi** untuk panduan, lalu Bagikan > Tambah ke Layar Utama.

## Saat memperbarui
Setiap kali mengubah file, naikkan versi di baris `CACHE_NAME` pada `sw.js` (misal `smartscan-v2`) agar HP pengguna mengambil versi baru.

## Pengembangan
Sumber ada di folder `dev/` (lihat **CLAUDE.md**). Jangan edit `index.html` langsung — ubah `dev/ui/ui.html`
atau `dev/engine-js/core.js`, lalu jalankan `python3 dev/build.py`.
Rencana migrasi mesin ukur ke Rust/WebAssembly: **docs/RUST_PLAN.md**.

