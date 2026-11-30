-- ============================================================
-- PropFS — Pratinjau SEBELUM menjalankan migration_tukang_tunggal.sql
--
-- Menjawab: apa yang akan dipindahkan ke "satu data tukang", dan apakah ada
-- yang perlu diperhatikan — DARI DATA ANDA SENDIRI, sebelum apa pun berubah.
--
-- Cara pakai: tempel seluruh isi berkas ini ke Supabase SQL Editor, jalankan.
-- Hasilnya satu tabel. Seluruh berkas ini SATU perintah, disengaja: SQL
-- Editor hanya menampilkan hasil perintah terakhir.
--
-- Hanya MEMBACA. Tidak mengubah apa pun. Aman dijalankan kapan saja,
-- sebelum maupun sesudah migrasinya.
--
-- Bagian yang tampil:
--   RINGKASAN   — jumlah data lama dan berapa orang yang akan terbentuk.
--   DISATUKAN   — orang yang terdaftar di lebih dari satu proyek; akan
--                 menjadi SATU orang. Bila upahnya berbeda antarproyek,
--                 upah yang dipakai di data tukang ditunjukkan.
--   DARI ABSENSI LAMA — nama yang hanya ada di absensi (belum pernah
--                 didaftarkan); akan ikut menjadi tukang.
--   MUNGKIN SAMA — nama yang hanya berbeda gelar ("Pak Yono" / "Yono");
--                 TIDAK disatukan otomatis — gabungkan di aplikasi bila
--                 memang orang yang sama.
-- ============================================================

with
buku as (
  select l.id, l.user_id, l.project_name
    from public.field_logs l
   where exists (select 1 from auth.users u where u.id = l.user_id)
),
pkj as (
  select b.user_id, b.project_name, w.*, lower(btrim(w.nama)) as k
    from public.field_workers w join buku b on b.id = w.log_id
   where length(btrim(w.nama)) >= 2
),
orang as (
  select user_id, k,
         count(*) as baris,
         count(distinct log_id) as proyek,
         string_agg(project_name || ' (' || case when jenis = 'borongan' then 'borongan'
                    else 'Rp ' || replace(to_char(upah_harian, 'FM999,999,999'), ',', '.') end || case when aktif then '' else ', nonaktif' end || ')',
                    '; ' order by project_name) as rincian,
         count(distinct case when jenis = 'borongan' then -1 else upah_harian end) as ragam_upah
    from pkj group by user_id, k
),
wakil as (
  select distinct on (user_id, k) user_id, k, btrim(nama) as nama, jenis, upah_harian
    from pkj order by user_id, k, aktif desc, (upah_harian > 0) desc, created_at desc
),
entri as (
  select b.user_id, b.project_name, btrim(e.a->>'nama') as nama, lower(btrim(e.a->>'nama')) as k, r.tanggal, r.created_at
    from public.field_reports r join buku b on b.id = r.log_id
   cross join lateral jsonb_array_elements(
           case when jsonb_typeof(r.absensi) = 'array' then r.absensi else '[]'::jsonb end) e(a)
   where jsonb_typeof(e.a) = 'object'
),
lama as (
  select e.user_id, e.k,
         (array_agg(e.nama order by (e.nama <> lower(e.nama)) desc, e.tanggal desc, e.created_at desc))[1] as nama,
         string_agg(distinct e.project_name, ', ') as proyek,
         max(e.tanggal) as terakhir, count(*) as catatan
    from entri e
   where length(coalesce(e.nama, '')) >= 2
     and not exists (select 1 from pkj p where p.user_id = e.user_id and p.k = e.k)
   group by e.user_id, e.k
),
gelar as (
  select user_id, k,
         regexp_replace(regexp_replace(k, '^((pak|bapak|bpk|bu|ibu|mas|mbak|bang|kang|abang|haji|hj|h)\.?\s+)+', ''), '\s+', ' ', 'g') as inti
    from (select user_id, k from orang union select user_id, k from lama) x
),
mirip as (
  select user_id, inti, string_agg(k, ' / ' order by k) as nama, count(*) as n
    from gelar where inti <> '' group by user_id, inti having count(*) > 1
)
select bagian, nama, keterangan from (
  select 1 as u, 1 as v, 'RINGKASAN' as bagian, 'Pekerja terdaftar di buku proyek' as nama,
         (select count(*) from public.field_workers)::text || ' baris — tetap ada, tidak diubah' as keterangan
  union all
  select 1, 2, 'RINGKASAN', 'Laporan harian', (select count(*) from public.field_reports)::text || ' laporan — tetap ada, tidak diubah'
  union all
  select 1, 3, 'RINGKASAN', 'Catatan absensi', (select count(*) from entri)::text || ' catatan — tetap ada, tidak diubah'
  union all
  select 1, 4, 'RINGKASAN', 'Akan menjadi tukang (dari buku proyek)', (select count(*) from orang)::text || ' orang'
  union all
  select 1, 5, 'RINGKASAN', 'Akan menjadi tukang (dari absensi lama)',
         (select count(*) from lama)::text || ' orang — ' || (select count(*) from lama where terakhir >= current_date - 30)::text
         || ' aktif (masuk dalam 30 hari terakhir), sisanya disimpan tidak aktif'
  union all
  select 1, 6, 'RINGKASAN', 'Buku proyek tanpa pemilik yang sah',
         (select count(*) from public.field_logs l where not exists (select 1 from auth.users u where u.id = l.user_id))::text
         || ' buku — dilewati, isinya tidak disentuh'
  union all
  select 2, row_number() over (order by w.nama)::int, 'DISATUKAN', w.nama,
         o.proyek || ' proyek: ' || o.rincian
         || case when o.ragam_upah > 1 then ' → UPAH BERBEDA; data tukang memakai '
                 || case when w.jenis = 'borongan' then 'borongan' else 'Rp ' || replace(to_char(w.upah_harian, 'FM999,999,999'), ',', '.') end
                 || ' (bisa diubah di Data Tukang)' else '' end
    from orang o join wakil w on w.user_id = o.user_id and w.k = o.k
   where o.baris > 1
  union all
  select 3, row_number() over (order by l.terakhir desc)::int, 'DARI ABSENSI LAMA', l.nama,
         l.catatan || ' catatan di ' || l.proyek || ', terakhir ' || to_char(l.terakhir, 'DD-MM-YYYY')
         || case when l.terakhir >= current_date - 30 then ' → aktif' else ' → disimpan tidak aktif' end
    from lama l
  union all
  select 4, row_number() over (order by m.nama)::int, 'MUNGKIN SAMA', m.nama,
         'tidak disatukan otomatis — bila orang yang sama, buka Absensi Tukang › Data Tukang › Gabungkan'
    from mirip m
) t
order by u, v;
