// Penilai akurasi & kecepatan mesin ukur terhadap persentase sebenarnya (truePct).
//
//   node score.mjs                          -> nilai fixtures/expected.json (mesin JS = baseline)
//   node score.mjs ../../engine/target/results.json   -> nilai hasil mesin Rust (format sama dengan expected.json)
//
// Format hasil: array objek { file, truePct, pass2: { pct, extra, ... }, ms }
// Target rilis Rust ada di docs/RUST_PLAN.md (bagian "Target").
import fs from 'node:fs';
import path from 'node:path';

const here = path.dirname(new URL(import.meta.url).pathname);
const file = process.argv[2] || path.join(here, 'fixtures/expected.json');
const res = JSON.parse(fs.readFileSync(file, 'utf8'));
const base = JSON.parse(fs.readFileSync(path.join(here, 'fixtures/expected.json'), 'utf8'));
const byFile = Object.fromEntries(base.map(b => [b.file, b]));

const T = { meanAbs: 0.4, maxAbs: 1.5, bias: 0.3 };   // target akurasi (poin persen)
let sum = 0, sumSigned = 0, n = 0, max = 0, worst = '', failed = 0, ms = 0;
const rows = [];
for (const r of res) {
  const p = r.pass2 && r.pass2.pct;
  if (r.file === 'tiga.jpg') { // kasus khusus: harus terdeteksi lebih dari 2 bagian
    const ok = r.pass2 && r.pass2.extra > 0;
    if (!ok) failed++;
    rows.push({ foto: r.file, benar: '—', ukur: p ?? 'GAGAL', selisih: ok ? 'extra OK' : 'extra GAGAL', js: byFile[r.file]?.pass2?.pct, ms: r.ms });
    continue;
  }
  if (p == null) { failed++; rows.push({ foto: r.file, benar: r.truePct, ukur: 'GAGAL' }); continue; }
  const d = p - r.truePct;
  sum += Math.abs(d); sumSigned += d; n++; ms += r.ms || 0;
  if (Math.abs(d) > max) { max = Math.abs(d); worst = r.file; }
  rows.push({ foto: r.file, benar: r.truePct, ukur: +p.toFixed(2), selisih: +d.toFixed(2), js: byFile[r.file]?.pass2?.pct, ms: r.ms });
}
console.table(rows);
const meanAbs = sum / n, bias = sumSigned / n;
const ok = (v, t) => (v <= t ? 'LULUS' : 'BELUM');
console.log(`rata-rata selisih absolut : ${meanAbs.toFixed(2)} poin  (target ≤ ${T.meanAbs})  ${ok(meanAbs, T.meanAbs)}`);
console.log(`selisih terbesar          : ${max.toFixed(2)} poin  (${worst}, target ≤ ${T.maxAbs})  ${ok(max, T.maxAbs)}`);
console.log(`bias (+ terlalu besar)    : ${bias.toFixed(2)} poin  (target |bias| ≤ ${T.bias})  ${ok(Math.abs(bias), T.bias)}`);
console.log(`kasus gagal               : ${failed}`);
console.log(`total waktu 2 tahap       : ${Math.round(ms)} ms untuk ${n} foto`);
