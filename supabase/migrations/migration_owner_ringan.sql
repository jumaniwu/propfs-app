-- ============================================================
-- PropFS — Link owner (kalender progres) berhenti MEMBACA seluruh foto
--
-- GEJALANYA (lagi):
--
--   "Data gagal: canceling statement due to statement timeout"
--
-- migration_owner_foto_perhari.sql berhenti MENGIRIM foto ke halaman owner,
-- tetapi fungsinya masih MEMBACA seluruh foto setiap kali link dibuka:
--
--   to_jsonb(r) - 'absensi' - 'photos'
--
-- `to_jsonb(r)` menyusun SELURUH baris lebih dulu — termasuk `photos`, foto
-- base64 yang tersimpan di luar baris (TOAST) — baru kemudian kuncinya
-- dibuang. `jsonb_array_length(r.photos)` untuk menghitung fotonya pun harus
-- membaca seluruh isinya. Kirimannya kecil, pekerjaannya tidak: setiap foto
-- yang pernah diunggah ke buku itu dibaca ulang dari disk.
--
-- Saat diperbaiki bulan September laporannya masih sedikit. Setiap hari
-- menambah empat foto, dan waktunya tumbuh bersama jumlah foto sampai
-- melewati batas waktu peran `anon` (pemilik rumah tidak login).
--
-- Diukur di PostgreSQL 16 dengan 120 laporan × 4 foto (122 MB):
--   versi lama : ±500 ms untuk kiriman 35 kB — di server lokal yang cepat,
--                semua data sudah di memori. Di Supabase jauh lebih lambat.
--   versi ini  : ±3 ms, kiriman yang sama.
--
-- YANG DIUBAH.
--
--   1. Kolom disebut SATU PER SATU, dan `photos` tidak pernah disentuh.
--      Yang dikirim tetap persis yang dibutuhkan kalender: tanggal,
--      pelapor, kegiatan, catatan, waktu. Menyebut kolom satu per satu juga
--      berarti kolom baru di kemudian hari TIDAK ikut terkirim ke pemilik
--      rumah tanpa diputuskan dulu.
--   2. Ada-tidaknya foto dibaca dari UKURAN kolomnya (pg_column_size), yang
--      tersedia tanpa membaca isinya. Jumlah persisnya diketahui begitu
--      harinya dibuka.
--   3. Absensi tidak ikut ke pemilik rumah — sekarang termasuk barisnya:
--      catatan absensi harian buatan sistem (layar Absensi Tukang) dan
--      laporan yang isinya hanya absensi dari mandor. Itu bukan laporan
--      progres, dan nama-nama tukangnya memang tidak pernah dikirim.
--
-- TIDAK ADA DATA YANG DIUBAH ATAU DIHAPUS. Hanya fungsi bacaan yang diganti.
-- Aman dijalankan berulang.
-- Jalankan SETELAH migration_field_reports.sql dan migration_absensi_pekerja.sql.
-- ============================================================

do $$
begin
  if to_regclass('public.field_reports') is null or to_regclass('public.field_logs') is null then
    raise exception 'Jalankan dulu migration_field_reports.sql.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'field_reports' and column_name = 'absensi') then
    raise exception 'Jalankan dulu migration_absensi_pekerja.sql.';
  end if;
end $$;

-- Penanda baris absensi buatan sistem. Sama persis dengan yang dipasang
-- migration_tukang_tunggal.sql; diulang di sini supaya migrasi ini tidak
-- bergantung pada urutan menjalankannya. Menambah kolom dengan nilai bawaan
-- tetap tidak menulis ulang tabelnya.
alter table public.field_reports
  add column if not exists sumber text not null default 'laporan';

-- Laporan sebuah buku, terurut tanggal (sudah ada bila migration_owner_foto_perhari.sql dijalankan).
create index if not exists idx_field_reports_log_tanggal
  on public.field_reports(log_id, tanggal desc, created_at desc);


-- ── Daftar kalender: tanpa menyentuh foto ──────────────────────────────────
create or replace function public.field_log_by_view_token(p_token text)
returns table (project_name text, reports jsonb)
language sql security definer stable set search_path = public as $$
  select l.project_name,
         coalesce((
           select jsonb_agg(
                    jsonb_build_object(
                      'id', r.id,
                      'log_id', r.log_id,
                      'tanggal', r.tanggal,
                      'pelapor', r.pelapor,
                      'kegiatan', r.kegiatan,
                      'catatan', r.catatan,
                      'created_at', r.created_at,
                      -- Ukuran kolom tersedia tanpa membaca isinya. Larik
                      -- kosong berukuran beberapa byte; satu foto saja sudah
                      -- puluhan ribu.
                      'foto_ada', pg_column_size(r.photos) > 64)
                    order by r.tanggal desc, r.created_at desc)
             from field_reports r
            where r.log_id = l.id
              -- Catatan absensi harian buatan sistem: bukan laporan progres.
              and r.sumber <> 'absensi_harian'
              -- Laporan mandor yang isinya HANYA absensi (formulir Absensi):
              -- tanpa catatan, tanpa foto, kegiatannya hanya "Absensi harian".
              and not (r.kegiatan = '["Absensi harian"]'::jsonb
                       and coalesce(btrim(r.catatan), '') = ''
                       and pg_column_size(r.photos) <= 64)
         ), '[]'::jsonb)
    from field_logs l
   where l.view_token = p_token;
$$;

revoke all on function public.field_log_by_view_token(text) from public;
grant execute on function public.field_log_by_view_token(text) to anon, authenticated;


-- ── Foto untuk SATU hari — hanya laporan yang memang tampil ────────────────
--
-- Sama dengan migration_owner_foto_perhari.sql, ditambah penyaring yang
-- sama dengan daftar di atas: foto dari baris yang tidak tampil di kalender
-- tidak bisa diminta lewat pintu ini.
create or replace function public.field_log_foto_by_view_token(
  p_token text,
  p_tanggal date
)
returns table (id uuid, photos jsonb)
language sql security definer stable set search_path = public as $$
  select r.id, coalesce(r.photos, '[]'::jsonb)
    from field_reports r
    join field_logs l on l.id = r.log_id
   where l.view_token = p_token
     and r.tanggal = p_tanggal
     and r.sumber <> 'absensi_harian'
   order by r.created_at desc;
$$;

revoke all on function public.field_log_foto_by_view_token(text, date) from public;
grant execute on function public.field_log_foto_by_view_token(text, date) to anon, authenticated;
