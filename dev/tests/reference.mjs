// Runner referensi mesin ukur JavaScript (dev/engine-js/core.js).
// Dipakai sebagai PATOKAN untuk port Rust: hasil Rust harus sama dengan angka ini.
//
//   cd dev/tests && npm install && node reference.mjs            -> cetak tabel
//   node reference.mjs --write                                   -> perbarui fixtures/expected.json
//   node reference.mjs --dump-raw                                -> tulis fixtures/raw/*.rgba (piksel identik untuk uji Rust)
//
// Setiap kasus dijalankan 2 tahap, sama seperti UI:
//   tahap 1: analyze(foto penuh)                       -> pct1, suggest box
//   tahap 2: analyze(foto penuh, box=suggest, seed=pusat keping utama) -> pct2 (angka yang tampil di UI*)
// (*UI menjalankan tahap 1 pada foto setengah ukuran; di sini tahap 1 memakai ukuran penuh agar deterministik.)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import jpeg from 'jpeg-js';

const require = createRequire(import.meta.url);
const here = path.dirname(new URL(import.meta.url).pathname);
const SCAN = require(path.join(here, '../engine-js/core.js'));
const cases = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/cases.json'), 'utf8'));

const round = (v, d = 2) => Math.round(v * 10 ** d) / 10 ** d;
const out = [];
for (const c of cases) {
  const raw = jpeg.decode(fs.readFileSync(path.join(here, 'fixtures', c.file)), { useTArray: true, formatAsRGBA: true });
  const img = { data: new Uint8ClampedArray(raw.data.buffer), width: raw.width, height: raw.height };
  if (process.argv.includes('--dump-raw')) { // piksel RGBA hasil decode jpeg-js -> dipakai uji paritas Rust agar inputnya identik
    fs.mkdirSync(path.join(here, 'fixtures/raw'), { recursive: true });
    fs.writeFileSync(path.join(here, 'fixtures/raw', c.file.replace(/\.jpg$/, '.rgba')), Buffer.from(raw.data.buffer));
  }
  const note = { L: c.L, W: 65 };
  const t0 = performance.now();
  const a1 = SCAN.analyze(img, note, { maxPieces: c.maxPieces });
  let a2 = null, seed = null;
  if (a1.ok) {
    const r = a1.pieces[0].r; seed = r.P((r.mnu + r.mxu) / 2, (r.mnv + r.mxv) / 2);
    a2 = SCAN.analyze(img, note, { maxPieces: c.maxPieces, box: a1.suggest, seed });
  }
  const ms = performance.now() - t0;
  const pick = a => a && a.ok ? {
    pct: round(a.pct), areaPx: a.areaPx, scale: round(a.scale, 4), scaleFrom: a.scaleFrom, anchor: a.anchor,
    extra: a.extra, pieces: a.pieces.length, dims: a.dims.map(d => [round(d.len, 1), round(d.wid, 1)]),
    threshold: round(a.threshold, 3), quality: a.quality,
    suggest: Object.fromEntries(Object.entries(a.suggest).map(([k, v]) => [k, round(v, 2)]))
  } : { ok: false, reason: a && a.reason };
  out.push({ file: c.file, L: c.L, maxPieces: c.maxPieces, truePct: c.truePct, seed: seed && seed.map(v => round(v, 2)), pass1: pick(a1), pass2: pick(a2), ms: Math.round(ms) });
  console.log(c.file.padEnd(26), 'benar', String(c.truePct).padStart(6), '| tahap1', String(a1.ok ? round(a1.pct, 1) : 'GAGAL').padStart(5),
    '| tahap2', String(a2 && a2.ok ? round(a2.pct, 1) : 'GAGAL').padStart(5), '| extra', a2 ? a2.extra : '-', '|', Math.round(ms), 'ms');
}
if (process.argv.includes('--write')) {
  fs.writeFileSync(path.join(here, 'fixtures/expected.json'), JSON.stringify(out, null, 1));
  console.log('-> fixtures/expected.json diperbarui');
}
