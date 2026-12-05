// ============================================================
// Link owner gagal LAGI: "canceling statement due to statement timeout".
//
// migration_owner_foto_perhari.sql berhenti MENGIRIM foto, tetapi fungsinya
// masih MEMBACA seluruh foto: `to_jsonb(r) - 'photos'` menyusun seluruh baris
// (termasuk foto base64 di TOAST) baru membuang kuncinya, dan
// `jsonb_array_length(r.photos)` membaca seluruh isinya untuk menghitung.
// Waktunya tumbuh bersama jumlah foto sampai melewati batas peran `anon`.
//
// Diukur di PostgreSQL 16, 120 laporan × 4 foto (122 MB), sebagai `anon`:
// versi lama 430–600 ms untuk kiriman 35 kB; versi baru 2–4 ms.
// ============================================================
import { readFileSync } from 'node:fs'
import { bacaGalatServer } from '../src/lib/galatServer.ts'

let ok = 0
const assert = (c, m) => { if (!c) { console.error('GAGAL:', m); process.exit(1) } ok++ }
const baca = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
const tanpaKomentar = t => t.split('\n').filter(b => !b.trim().startsWith('--')).join('\n')

// ── 1. Daftar kalender tidak menyentuh foto ─────────────────────────
{
  const sql = tanpaKomentar(baca('supabase/migrations/migration_owner_ringan.sql'))
  const daftar = sql.slice(sql.indexOf('function public.field_log_by_view_token('), sql.indexOf('function public.field_log_foto_by_view_token('))
  assert(daftar.length > 100, 'fungsi daftar ditemukan')
  assert(!/to_jsonb\(r\)/.test(daftar), 'tidak ada to_jsonb(r): seluruh baris — termasuk foto — tidak disusun')
  assert(!/jsonb_array_length\(r\.photos\)/.test(daftar), 'jumlah foto tidak dihitung dengan membaca isinya')
  const sebut = (daftar.match(/r\.photos/g) ?? []).length
  const lewatUkuran = (daftar.match(/pg_column_size\(r\.photos\)/g) ?? []).length
  assert(sebut > 0 && sebut === lewatUkuran, 'photos hanya disentuh lewat pg_column_size (ukuran, tanpa membaca isi)')
  assert(/'foto_ada', pg_column_size\(r\.photos\) > 64/.test(daftar), 'layar tetap tahu ada foto')
  for (const k of ['id', 'log_id', 'tanggal', 'pelapor', 'kegiatan', 'catatan', 'created_at']) {
    assert(new RegExp(`'${k}', r\\.${k}`).test(daftar), `kolom ${k} tetap dikirim`)
  }
  assert(!/'absensi'/.test(daftar) && !/r\.absensi/.test(daftar), 'absensi tidak pernah dikirim ke pemilik rumah')
  assert(/r\.sumber <> 'absensi_harian'/.test(daftar), 'catatan absensi harian buatan sistem tidak tampil di kalender owner')
  assert(/r\.kegiatan = '\["Absensi harian"\]'::jsonb/.test(daftar), 'laporan mandor yang isinya hanya absensi juga tidak')
  assert(/stable/.test(daftar), 'fungsi bacaan ditandai stable')
}

// ── 2. Foto per hari tetap ada, dibatasi token & tanggal ────────────
{
  const sql = tanpaKomentar(baca('supabase/migrations/migration_owner_ringan.sql'))
  const foto = sql.slice(sql.indexOf('function public.field_log_foto_by_view_token('))
  assert(/l\.view_token = p_token/.test(foto) && /r\.tanggal = p_tanggal/.test(foto), 'foto: satu buku, satu hari')
  assert(/r\.sumber <> 'absensi_harian'/.test(foto), 'foto dari baris yang tidak tampil tidak bisa diminta')
  assert(/grant execute on function public\.field_log_by_view_token\(text\) to anon, authenticated/.test(sql)
    && /grant execute on function public\.field_log_foto_by_view_token\(text, date\) to anon, authenticated/.test(sql),
    'tetap bisa dibuka pemilik rumah yang tidak login')
}

// ── 3. Aman: tidak mengubah data, mandiri dari urutan migrasi ───────
{
  const sql = tanpaKomentar(baca('supabase/migrations/migration_owner_ringan.sql'))
  assert(!/\b(delete\s+from|truncate|drop\s+table|drop\s+column)\b/i.test(sql), 'tidak ada data yang dihapus')
  assert(!/^\s*update\s/im.test(sql), 'tidak ada data yang diubah')
  assert(/add column if not exists sumber text not null default 'laporan'/.test(sql), 'kolom penanda dibuat bila belum ada')
  assert(/Jalankan dulu migration_absensi_pekerja\.sql/.test(sql), 'prasyarat diperiksa dengan pesan yang jelas')
  assert(/migration_owner_ringan\.sql/.test(baca('supabase/migrations/CEK_MIGRASI.sql')), 'CEK_MIGRASI mengenalinya')
}

// ── 4. Halaman owner ─────────────────────────────────────────────────
{
  const hal = baca('src/pages/ProgressKalenderPage.tsx')
  assert(/r\.foto_jumlah \?\? \(r\.foto_ada \? -1 : r\.photos\.length\)/.test(hal), 'memakai penanda foto dari server baru')
  assert(/Coba lagi/.test(hal) && /setPercobaan\(n => n \+ 1\)/.test(hal) && /\[token, percobaan\]/.test(hal), 'galat bisa dicoba lagi tanpa muat ulang')
  const g = bacaGalatServer(500, { code: '57014', message: 'canceling statement due to statement timeout' }, 'Data')
  assert(/terlalu lama menyiapkan data/.test(g.pesan) && !/canceling/.test(g.pesan), 'pemilik rumah tidak melihat istilah database')
  assert(bacaGalatServer(500, { message: 'canceling statement due to statement timeout' }, 'Data').kode === '57014', 'dikenali walau tanpa kode')
}

console.log(`owner-ringan: ${ok} pemeriksaan lolos`)
