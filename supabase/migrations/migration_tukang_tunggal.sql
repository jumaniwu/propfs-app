-- ============================================================
-- PropFS — Satu data tukang untuk SEMUA proyek, absensi harian lintas proyek
--
-- MASALAHNYA.
--
-- Pekerja selama ini menempel pada SATU buku laporan proyek (field_workers.
-- log_id). Tukang yang hari ini di Ruko Pak Soni, besok di Noble Cove, lusa
-- kembali lagi, harus terdaftar di setiap buku — atau "dipindahkan", yang
-- sebenarnya MENYALIN orangnya dengan id baru. Satu orang menjadi tiga baris,
-- upahnya bisa berbeda di tiap proyek, dan pertanyaan paling sederhana —
-- "minggu ini Pak Yono kerja di mana saja, berapa hari, berapa upahnya" —
-- tidak bisa dijawab tanpa membuka setiap proyek satu per satu.
--
-- YANG DIPASANG.
--
--   1. Tabel `pekerja`: SATU baris per orang per perusahaan. Upah, peran, dan
--      nomor HP diatur di sini, sekali.
--   2. field_workers.pekerja_id: setiap baris pekerja per proyek ditautkan ke
--      orangnya.
--   3. Absensi harian LINTAS PROYEK: satu layar, setiap tukang dipilihkan
--      proyeknya hari itu. Absensinya TETAP ditulis ke laporan harian proyek
--      masing-masing, dalam bentuk yang sama persis — rekap upah per proyek,
--      kalender pemilik, link mandor, dan seluruh hitungan yang sudah ada
--      membacanya dari tempat yang sama seperti sebelumnya.
--   4. Bacaan absensi seluruh perusahaan untuk rentang tanggal.
--   5. Menggabungkan dua data yang ternyata orang yang sama.
--
-- DATA LAMA DIPINDAHKAN, TIDAK DIUBAH.
--
--   • Setiap pekerja yang terdaftar di buku proyek mana pun menjadi satu
--     orang di daftar tukang (dikelompokkan per nama, tanpa beda huruf
--     besar/kecil dan spasi), dan baris proyeknya ditautkan ke orang itu.
--   • Nama yang hanya pernah muncul di ABSENSI LAMA — belum pernah
--     didaftarkan di buku mana pun — ikut menjadi tukang. Yang terakhir
--     masuk dalam 30 hari terakhir langsung aktif; yang lebih lama disimpan
--     sebagai tidak aktif (riwayatnya tetap terbaca, tidak memenuhi daftar
--     absen hari ini).
--   • Absensi lama TIDAK disunting sama sekali. Ia dikenali saat dibaca:
--     lewat id pekerjanya, lewat namanya di buku yang sama, atau lewat nama
--     orangnya di perusahaan — termasuk nama lama setelah orangnya diganti
--     nama atau digabung.
--
-- PENGAMAN.
--
--   • Cadangan dibuat sebelum apa pun berubah: schema `cadangan` (tidak bisa
--     dibaca lewat aplikasi atau API), berisi salinan pekerja proyek dan
--     absensi apa adanya. Dibuat sekali, pada jalan pertama.
--   • Sidik jari data lama diambil di awal dan dibandingkan di akhir. Bila
--     ada satu saja laporan, absensi, atau data pekerja lama yang berubah
--     atau berkurang, migrasi MEMBATALKAN DIRINYA dengan pesan yang jelas.
--   • Tidak ada DELETE, DROP TABLE, atau DROP COLUMN terhadap data yang ada.
--     Satu-satunya DELETE membuang baris absensi harian buatan SISTEM yang
--     isinya sudah kosong.
--   • Di SQL Editor Supabase seluruh berkas berjalan sebagai satu transaksi:
--     bila satu langkah gagal, tidak ada yang berubah.
--
-- Aman dijalankan berulang.
-- Membutuhkan: migration_field_reports.sql, migration_absensi_pekerja.sql,
--              migration_pekerja_lapangan.sql, migration_team.sql
-- ============================================================


-- ── 0. Prasyarat ────────────────────────────────────────────────────────────
-- Berhenti dengan pesan yang bisa ditindaklanjuti, bukan galat SQL di tengah.
do $$
begin
  if to_regclass('public.field_logs') is null or to_regclass('public.field_reports') is null then
    raise exception 'Jalankan dulu migration_field_reports.sql.';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'field_reports' and column_name = 'absensi') then
    raise exception 'Jalankan dulu migration_absensi_pekerja.sql.';
  end if;
  if to_regclass('public.field_workers') is null then
    raise exception 'Jalankan dulu migration_pekerja_lapangan.sql.';
  end if;
  if to_regprocedure('public.is_team_member(uuid)') is null or to_regprocedure('public.team_role_of(uuid)') is null then
    raise exception 'Jalankan dulu migration_team.sql.';
  end if;
end $$;


-- ── 0b. Cadangan sebelum apa pun berubah ───────────────────────────────────
--
-- Schema terpisah: PostgREST hanya membuka `public`, jadi isinya tidak bisa
-- dibaca lewat aplikasi maupun API — hanya dari SQL Editor. Foto laporan
-- tidak ikut (besar, dan migrasi ini tidak menyentuhnya).
create schema if not exists cadangan;
revoke all on schema cadangan from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema cadangan from anon, authenticated';
  end if;
end $$;

create table if not exists cadangan.field_workers_sebelum_tukang as
  select now() as dicadangkan, w.* from public.field_workers w;
create table if not exists cadangan.absensi_sebelum_tukang as
  select now() as dicadangkan, r.id, r.log_id, r.tanggal, r.pelapor, r.absensi, r.created_at
    from public.field_reports r;
alter table cadangan.field_workers_sebelum_tukang enable row level security;
alter table cadangan.absensi_sebelum_tukang enable row level security;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on all tables in schema cadangan from anon, authenticated';
  end if;
end $$;


-- ── 1. Data tukang tingkat perusahaan ──────────────────────────────────────
create table if not exists public.pekerja (
  id uuid primary key default gen_random_uuid(),
  -- Pemilik workspace (perusahaan), sama seperti field_logs.user_id.
  user_id uuid not null references auth.users(id) on delete cascade,

  nama text not null,
  peran text not null default '',
  no_hp text not null default '',
  jenis text not null default 'harian' check (jenis in ('harian', 'borongan')),
  upah_harian numeric not null default 0 check (upah_harian >= 0),
  foto text not null default '',

  -- Tidak pernah dihapus — absensinya yang sudah lewat tetap harus terbaca
  -- dan terbayar. Yang sudah tidak bekerja dinonaktifkan.
  aktif boolean not null default true,
  catatan text not null default '',
  -- Terisi bila data ini digabung ke data lain (orang yang sama, dua ejaan).
  digabung_ke uuid references public.pekerja(id) on delete set null,

  created_at timestamptz not null default now()
);

-- Nama-nama lain orang ini (huruf kecil): nama lamanya sebelum diganti, dan
-- nama data yang digabung ke dirinya. Absensi lama yang hanya menyimpan nama
-- tetap dikenali sebagai orang ini — tanpa absensinya disunting.
alter table public.pekerja
  add column if not exists nama_lain text[] not null default '{}';

create unique index if not exists uq_pekerja_nama
  on public.pekerja(user_id, lower(btrim(nama)));
create index if not exists idx_pekerja_user
  on public.pekerja(user_id, aktif);

alter table public.pekerja enable row level security;

-- Dibaca seluruh tim perusahaan; diubah oleh yang berhak mengisi lapangan.
drop policy if exists "pekerja_baca" on public.pekerja;
create policy "pekerja_baca" on public.pekerja
  for select using (auth.uid() = user_id or public.is_team_member(user_id));

drop policy if exists "pekerja_tambah" on public.pekerja;
create policy "pekerja_tambah" on public.pekerja
  for insert with check (
    auth.uid() = user_id
    or coalesce(public.team_role_of(user_id), '') in ('manajemen', 'pm', 'pengawas'));

drop policy if exists "pekerja_ubah" on public.pekerja;
create policy "pekerja_ubah" on public.pekerja
  for update using (
    auth.uid() = user_id
    or coalesce(public.team_role_of(user_id), '') in ('manajemen', 'pm', 'pengawas'))
  with check (
    auth.uid() = user_id
    or coalesce(public.team_role_of(user_id), '') in ('manajemen', 'pm', 'pengawas'));

-- Tidak ada izin DELETE: tukang dinonaktifkan, tidak dihapus.
grant select, insert, update on public.pekerja to authenticated;


-- ── 2. Tautan pekerja proyek → orangnya ────────────────────────────────────
alter table public.field_workers
  add column if not exists pekerja_id uuid references public.pekerja(id) on delete set null;
create index if not exists idx_field_workers_pekerja
  on public.field_workers(pekerja_id);


-- ── 3. Penanda laporan absensi harian buatan sistem ────────────────────────
--
-- Absensi lintas proyek ditulis ke satu baris laporan per proyek per tanggal.
-- Penanda ini yang membedakannya dari laporan yang dikirim mandor, supaya
-- koreksi ("Yono ternyata di Noble Cove, bukan di Ruko") memindahkan catatan
-- buatan sistem — dan TIDAK PERNAH menyentuh laporan yang ditulis orang.
--
-- Indeksnya sengaja TIDAK unik: "Gabung buku" memindahkan semua laporan ke
-- satu buku, dan dua buku yang sama-sama punya absensi harian di tanggal yang
-- sama akan membuat indeks unik menolak seluruh penggabungan.
alter table public.field_reports
  add column if not exists sumber text not null default 'laporan';
drop index if exists public.uq_field_reports_absensi_harian;
create index if not exists idx_field_reports_absensi_harian
  on public.field_reports(log_id, tanggal) where sumber = 'absensi_harian';


-- ── 3b. Sidik jari data lama ────────────────────────────────────────────────
--
-- Diambil SETELAH kolom baru ditambahkan (ALTER TABLE mengunci kedua tabel
-- sampai migrasi selesai, jadi tidak ada laporan baru yang menyelinap di
-- tengah), lalu dibandingkan di langkah terakhir. Yang dibandingkan: semua
-- kolom pekerja proyek kecuali tautan barunya, dan isi absensi setiap laporan.
do $$
begin
  perform set_config('propfs.sidik_pekerja', (
    select count(*) || ':' || md5(coalesce(string_agg(md5((to_jsonb(w) - 'pekerja_id')::text), '' order by w.id), ''))
      from public.field_workers w), false);
  perform set_config('propfs.sidik_absensi', (
    select count(*) || ':' || md5(coalesce(string_agg(
             md5(r.id::text || '|' || r.log_id::text || '|' || r.tanggal::text || '|' || coalesce(r.absensi::text, '')),
             '' order by r.id), ''))
      from public.field_reports r), false);
end $$;


-- ── 4. Pindahkan pekerja yang sudah terdaftar di buku proyek ───────────────
--
-- Satu orang = satu nama per perusahaan, sama seperti daftar absen dan
-- penggabungan buku mengenali orang selama ini. Data wakilnya diambil dari
-- baris yang paling mungkin terkini: yang masih aktif, yang upahnya sudah
-- diisi, yang terbaru. Upah di baris proyek TIDAK diubah — rekap upah yang
-- sudah lewat tetap sama persis.
--
-- Hanya baris yang BELUM tertaut, dan nama yang belum dikenal sebagai nama
-- lain seseorang: menjalankan ulang migrasi setelah orangnya diganti nama
-- tidak boleh melahirkan orang kedua dengan nama lamanya.
--
-- Buku yang pemiliknya sudah tidak ada dilewati (bukan digagalkan): satu
-- buku yatim tidak boleh membatalkan pemindahan seluruh perusahaan lain.
with sumber as (
  select l.user_id, w.*, lower(btrim(w.nama)) as k
    from public.field_workers w
    join public.field_logs l on l.id = w.log_id
   where w.pekerja_id is null
     and length(btrim(w.nama)) >= 2
     and exists (select 1 from auth.users u where u.id = l.user_id)
     and not exists (select 1 from public.pekerja p
                      where p.user_id = l.user_id and lower(btrim(w.nama)) = any(p.nama_lain))
), kelompok as (
  select user_id, k, bool_or(aktif) as aktif from sumber group by user_id, k
), wakil as (
  select distinct on (user_id, k) user_id, k, peran, no_hp, jenis, upah_harian, foto
    from sumber
   order by user_id, k, aktif desc, (upah_harian > 0) desc, created_at desc
), ejaan as (
  -- Ejaan nama yang paling rapi: yang berhuruf kapital ("Yono", bukan
  -- "yono"), lalu yang masih aktif, lalu yang terbaru.
  select distinct on (user_id, k) user_id, k, btrim(nama) as nama
    from sumber
   order by user_id, k, (btrim(nama) <> lower(btrim(nama))) desc, aktif desc, created_at desc
)
insert into public.pekerja (user_id, nama, peran, no_hp, jenis, upah_harian, foto, aktif)
select w.user_id, e.nama, w.peran, w.no_hp, w.jenis, w.upah_harian, w.foto, k.aktif
  from wakil w
  join kelompok k on k.user_id = w.user_id and k.k = w.k
  join ejaan e on e.user_id = w.user_id and e.k = w.k
on conflict (user_id, lower(btrim(nama))) do nothing;

-- Tautkan: lewat nama orangnya, atau nama lainnya. Data yang sudah digabung
-- dialihkan ke orang tujuannya.
update public.field_workers w
   set pekerja_id = x.pekerja
  from (
    select w2.id,
           (select coalesce(p.digabung_ke, p.id)
              from public.pekerja p
             where p.user_id = l.user_id
               and (lower(btrim(p.nama)) = lower(btrim(w2.nama)) or lower(btrim(w2.nama)) = any(p.nama_lain))
             order by (lower(btrim(p.nama)) = lower(btrim(w2.nama))) desc, p.created_at
             limit 1) as pekerja
      from public.field_workers w2
      join public.field_logs l on l.id = w2.log_id
     where w2.pekerja_id is null
  ) x
 where w.id = x.id
   and x.pekerja is not null
   and w.pekerja_id is null;


-- ── 4b. Pindahkan nama yang hanya ada di absensi lama ──────────────────────
--
-- Absensi dari sebelum ada daftar pekerja hanya menyimpan nama. Orang-orang
-- itu tetap tukang perusahaan ini — dan rekapnya harus tetap bisa dibaca
-- sebagai orang, bukan sebagai "belum terdaftar".
--
-- Yang dipindahkan hanya nama yang BELUM dikenal: id pekerjanya tidak
-- menunjuk ke pekerja proyek mana pun, dan namanya bukan nama (atau nama
-- lain) siapa pun di perusahaan itu.
with entri as (
  select l.user_id, btrim(e.a->>'nama') as nama, lower(btrim(e.a->>'nama')) as k,
         btrim(coalesce(e.a->>'peran', '')) as peran, r.tanggal, r.created_at
    from public.field_reports r
    join public.field_logs l on l.id = r.log_id
   cross join lateral jsonb_array_elements(
           case when jsonb_typeof(r.absensi) = 'array' then r.absensi else '[]'::jsonb end) e(a)
   where jsonb_typeof(e.a) = 'object'
     and length(btrim(coalesce(e.a->>'nama', ''))) >= 2
     and exists (select 1 from auth.users u where u.id = l.user_id)
     -- Dibandingkan sebagai TEKS: absensi lama bisa membawa id kosong atau bukan uuid.
     and not exists (select 1 from public.field_workers w where w.id::text = (e.a->>'pekerja_id'))
), baru as (
  select e.user_id, e.k,
         (array_agg(e.nama order by (e.nama <> lower(e.nama)) desc, e.tanggal desc, e.created_at desc))[1] as nama,
         coalesce((array_agg(e.peran order by e.tanggal desc, e.created_at desc) filter (where e.peran <> ''))[1], '') as peran,
         max(e.tanggal) as terakhir
    from entri e
   where not exists (select 1 from public.pekerja p
                      where p.user_id = e.user_id
                        and (lower(btrim(p.nama)) = e.k or e.k = any(p.nama_lain)))
   group by e.user_id, e.k
)
insert into public.pekerja (user_id, nama, peran, aktif, catatan)
select user_id, nama, peran, terakhir >= current_date - 30,
       'Dari absensi lama — belum pernah didaftarkan di buku proyek.'
  from baru
on conflict (user_id, lower(btrim(nama))) do nothing;


-- ── 5. Satu data, satu tarif: perubahan ikut ke semua proyek ───────────────
--
-- SECURITY DEFINER: anggota tim yang berhak mengubah data tukang tidak
-- selalu berhak menulis field_workers secara langsung (kebijakannya hanya
-- untuk pemilik buku). Tanpa ini, perubahannya berhenti di data tukang dan
-- rekap upah per proyek diam-diam tetap memakai tarif lama.
create or replace function public.pekerja_sinkron_proyek()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update field_workers w set
    peran = new.peran,
    no_hp = new.no_hp,
    jenis = new.jenis,
    upah_harian = new.upah_harian,
    foto = case when btrim(new.foto) <> '' then new.foto else w.foto end
   where w.pekerja_id = new.id
     and (
       (w.peran, w.no_hp, w.jenis, w.upah_harian) is distinct from
       (new.peran, new.no_hp, new.jenis, new.upah_harian)
       or (btrim(new.foto) <> '' and w.foto is distinct from new.foto)
     );

  -- Ganti nama ikut ke proyek — kecuali di buku yang sudah punya orang LAIN
  -- dengan nama itu (uq_field_workers_nama akan menolak seluruh perubahan).
  if lower(btrim(new.nama)) is distinct from lower(btrim(old.nama)) or new.nama is distinct from old.nama then
    update field_workers w set nama = btrim(new.nama)
     where w.pekerja_id = new.id
       and w.nama is distinct from btrim(new.nama)
       and not exists (
         select 1 from field_workers x
          where x.log_id = w.log_id and x.id <> w.id
            and lower(btrim(x.nama)) = lower(btrim(new.nama)));
  end if;

  -- Berhenti bekerja: berhenti ditawarkan di absen SEMUA proyek. Yang
  -- diaktifkan kembali tidak otomatis muncul lagi di semua proyek lama —
  -- ia muncul di proyek tempat ia diabsen berikutnya.
  if not new.aktif and old.aktif then
    update field_workers w set aktif = false
     where w.pekerja_id = new.id and w.aktif;
  end if;
  return new;
end $$;

drop trigger if exists trg_pekerja_sinkron_proyek on public.pekerja;
create trigger trg_pekerja_sinkron_proyek
  after update on public.pekerja
  for each row execute function public.pekerja_sinkron_proyek();

-- Nama lama tidak pernah dilupakan: saat orangnya diganti nama, nama lamanya
-- masuk ke nama_lain. Daftar ini hanya bisa BERTAMBAH — menghapusnya akan
-- memutus absensi lama dari orangnya.
create or replace function public.pekerja_catat_nama()
returns trigger language plpgsql set search_path = public as $$
begin
  new.nama_lain := array(
    select distinct x from unnest(
      coalesce(old.nama_lain, '{}') || coalesce(new.nama_lain, '{}')
      || case when lower(btrim(new.nama)) is distinct from lower(btrim(old.nama))
              then array[lower(btrim(old.nama))] else '{}'::text[] end) x
     where x <> '' and x <> lower(btrim(new.nama)));
  return new;
end $$;

drop trigger if exists trg_pekerja_catat_nama on public.pekerja;
create trigger trg_pekerja_catat_nama
  before update on public.pekerja
  for each row execute function public.pekerja_catat_nama();


-- ── 6. Pastikan seorang tukang punya baris di buku proyek ──────────────────
--
-- Dipakai absensi lintas proyek: tukang yang hari ini diabsen di proyek yang
-- belum pernah ia datangi mendapat baris di buku proyek itu, tertaut ke
-- orangnya, dengan tarifnya. Tidak di-GRANT ke siapa pun — hanya dipanggil
-- fungsi lain yang sudah memeriksa haknya.
create or replace function public.pekerja_di_buku(p_pekerja uuid, p_log uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  p record;
  v_id uuid;
begin
  select * into p from pekerja where id = p_pekerja;
  if not found then raise exception 'Tukang tidak ditemukan.'; end if;

  -- Sudah tertaut di buku ini.
  select id into v_id from field_workers
   where log_id = p_log and pekerja_id = p_pekerja
   order by aktif desc, created_at asc limit 1;

  -- Belum tertaut, tetapi namanya sudah ada di buku ini: orang yang sama.
  if v_id is null then
    select id into v_id from field_workers
     where log_id = p_log and lower(btrim(nama)) = lower(btrim(p.nama)) limit 1;
    if v_id is not null then
      update field_workers set pekerja_id = p_pekerja where id = v_id and pekerja_id is null;
    end if;
  end if;

  if v_id is null then
    insert into field_workers (log_id, pekerja_id, nama, peran, no_hp, jenis, upah_harian, foto)
    values (p_log, p_pekerja, btrim(p.nama), p.peran, p.no_hp, p.jenis, p.upah_harian, p.foto)
    returning id into v_id;
  else
    update field_workers set aktif = true where id = v_id and not aktif;
  end if;
  return v_id;
end $$;

revoke all on function public.pekerja_di_buku(uuid, uuid) from public;


-- ── 7. Simpan absensi harian lintas proyek ─────────────────────────────────
--
-- p_baris: [{ "pekerja": "<id tukang>", "log_id": "<id buku proyek>",
--             "status": "hadir|setengah|izin|alpa", "lembur": 2 }, ...]
-- status kosong = HAPUS absensi tukang itu di tanggal itu.
--
-- Untuk setiap tukang yang dikirim, catatan buatan sistem di tanggal itu
-- DIPINDAHKAN, bukan ditambah: catatannya dibuang dulu dari SEMUA proyek,
-- lalu ditulis di proyek yang dipilih. Mengoreksi proyek seorang tukang tidak
-- meninggalkan dirinya tercatat di dua tempat. Laporan yang ditulis mandor
-- (sumber 'laporan') tidak pernah disentuh.
--
-- Seorang tukang BOLEH muncul dua kali dengan proyek berbeda — setengah hari
-- di masing-masing.
create or replace function public.absensi_harian_simpan(
  p_owner uuid, p_tanggal date, p_pelapor text, p_baris jsonb
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_role text;
  v_set uuid[];
  v_tukang uuid;
  v_log uuid;
  v_fw uuid;
  v_status text;
  v_lembur numeric;
  v_entri jsonb;
  v_lap uuid;
  v_tulis int := 0;
  v_proyek uuid[] := '{}';
  b jsonb;
  p record;
begin
  if p_owner is null or p_tanggal is null then raise exception 'Tanggal dan perusahaan wajib diisi.'; end if;
  v_role := case when p_owner = auth.uid() then 'pemilik' else coalesce(public.team_role_of(p_owner), '') end;
  if v_role not in ('pemilik', 'manajemen', 'pm', 'pengawas') then
    raise exception 'Anda tidak berhak mengisi absensi perusahaan ini.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_baris) <> 'array' then raise exception 'Isi absensi tidak sah.'; end if;
  if p_tanggal > current_date + 1 then raise exception 'Tanggal absensi di masa depan.'; end if;

  -- Dua orang menyimpan absensi tanggal yang sama bersamaan: yang kedua
  -- menunggu yang pertama selesai, bukan menulis di atasnya.
  perform pg_advisory_xact_lock(hashtextextended('absensi_harian:' || p_owner::text || ':' || p_tanggal::text, 0));

  -- Tukang yang disebut — hanya milik perusahaan ini. Id asing diabaikan.
  select coalesce(array_agg(distinct pk.id), '{}') into v_set
    from jsonb_array_elements(p_baris) e(x)
    join pekerja pk on pk.id::text = (e.x->>'pekerja') and pk.user_id = p_owner;

  -- 1. Catatan buatan sistem untuk tukang-tukang ini di tanggal ini dibuang
  --    dari SEMUA proyek perusahaan. Dibandingkan sebagai TEKS: absensi lama
  --    bisa membawa pekerja_id yang bukan uuid.
  if array_length(v_set, 1) is not null then
    update field_reports r set absensi = coalesce((
      select jsonb_agg(e.a order by e.ord)
        from jsonb_array_elements(r.absensi) with ordinality e(a, ord)
       where not exists (
         select 1 from field_workers w
          where w.id::text = (e.a->>'pekerja_id') and w.pekerja_id = any(v_set))
    ), '[]'::jsonb)
     where r.sumber = 'absensi_harian'
       and r.tanggal = p_tanggal
       and jsonb_typeof(r.absensi) = 'array'
       and r.log_id in (select id from field_logs where user_id = p_owner);
  end if;

  -- 2. Tulis yang baru, ke proyek masing-masing.
  for b in select x from jsonb_array_elements(p_baris) e(x) loop
    v_status := lower(btrim(coalesce(b->>'status', '')));
    continue when v_status not in ('hadir', 'setengah', 'izin', 'alpa');

    select * into p from pekerja where id::text = (b->>'pekerja') and user_id = p_owner;
    continue when not found;

    select id into v_log from field_logs where id::text = (b->>'log_id') and user_id = p_owner;
    if v_log is null then
      raise exception 'Proyek untuk % tidak ditemukan di perusahaan ini.', p.nama;
    end if;

    v_lembur := case when (b->>'lembur') ~ '^[0-9]+(\.[0-9]+)?$'
                     then least((b->>'lembur')::numeric, 12) else 0 end;
    v_fw := public.pekerja_di_buku(p.id, v_log);
    v_entri := jsonb_build_object(
      'pekerja_id', v_fw::text, 'nama', btrim(p.nama), 'peran', p.peran,
      'status', v_status, 'lembur', v_lembur);

    select id into v_lap from field_reports
     where log_id = v_log and tanggal = p_tanggal and sumber = 'absensi_harian'
     order by created_at, id limit 1;
    if v_lap is null then
      insert into field_reports (log_id, tanggal, pelapor, kegiatan, catatan, photos, absensi, sumber)
      values (v_log, p_tanggal, coalesce(nullif(btrim(p_pelapor), ''), 'Absensi harian'),
              '["Absensi harian"]'::jsonb, '', '[]'::jsonb, jsonb_build_array(v_entri), 'absensi_harian');
    else
      -- Tukang yang sama dua kali di proyek yang sama: yang terakhir menang.
      update field_reports r set
        absensi = coalesce((
          select jsonb_agg(e.a order by e.ord)
            from jsonb_array_elements(
                   case when jsonb_typeof(r.absensi) = 'array' then r.absensi else '[]'::jsonb end)
                 with ordinality e(a, ord)
           where (e.a->>'pekerja_id') is distinct from (v_entri->>'pekerja_id')
        ), '[]'::jsonb) || jsonb_build_array(v_entri),
        pelapor = coalesce(nullif(btrim(p_pelapor), ''), r.pelapor)
       where r.id = v_lap;
    end if;

    v_tulis := v_tulis + 1;
    if not (v_log = any(v_proyek)) then v_proyek := v_proyek || v_log; end if;
  end loop;

  -- 3. Baris absensi harian buatan sistem yang kini kosong dibuang — hanya
  --    bila bentuknya persis buatan fungsi ini: tanpa catatan, tanpa foto,
  --    kegiatannya hanya "Absensi harian".
  -- BOLEH-HAPUS: hanya baris buatan sistem (sumber 'absensi_harian') yang isinya sudah kosong; laporan mandor tidak pernah tersentuh.
  delete from field_reports r
   where r.sumber = 'absensi_harian'
     and r.tanggal = p_tanggal
     and r.absensi = '[]'::jsonb
     and r.kegiatan = '["Absensi harian"]'::jsonb
     and coalesce(r.catatan, '') = ''
     and r.photos = '[]'::jsonb
     and r.log_id in (select id from field_logs where user_id = p_owner);

  return jsonb_build_object(
    'tercatat', v_tulis,
    'proyek', coalesce(array_length(v_proyek, 1), 0),
    'tukang', coalesce(array_length(v_set, 1), 0));
end $$;

revoke all on function public.absensi_harian_simpan(uuid, date, text, jsonb) from public;
grant execute on function public.absensi_harian_simpan(uuid, date, text, jsonb) to authenticated;


-- ── 8. Absensi seluruh perusahaan untuk rentang tanggal ────────────────────
--
-- Siapa di proyek mana, tiap hari — dari SEMUA laporan, termasuk yang dikirim
-- mandor lewat link. `pekerja` adalah id orangnya (bukan id per proyek), jadi
-- satu tukang di tiga proyek terbaca sebagai satu orang.
--
-- Absensi dikenali tanpa disunting, berurutan:
--   1. lewat id pekerja proyeknya;
--   2. lewat namanya di buku yang sama (absensi dari sebelum ada daftar);
--   3. lewat nama — atau nama lama — orangnya di perusahaan (absensi lama di
--      proyek tempat ia tidak pernah didaftarkan, atau id yang rusak).
-- Data yang sudah digabung dibaca sebagai orang tujuannya.
--
-- Foto TIDAK ikut: ini untuk rekap, dan foto membuat jawabannya berukuran
-- puluhan megabita.
drop function if exists public.absensi_perusahaan(uuid, date, date);
create or replace function public.absensi_perusahaan(p_owner uuid, p_dari date, p_sampai date)
returns table (
  tanggal date, log_id uuid, proyek text, laporan_id uuid, sumber text, pelapor text,
  dibuat timestamptz, pekerja uuid, pekerja_proyek text, nama text, peran text,
  status text, lembur numeric
) language plpgsql security definer stable set search_path = public as $$
begin
  if not (p_owner = auth.uid() or public.is_team_member(p_owner)) then
    raise exception 'Anda bukan anggota perusahaan ini.' using errcode = '42501';
  end if;
  if p_dari is null or p_sampai is null or p_sampai < p_dari then
    raise exception 'Rentang tanggal tidak sah.';
  end if;
  if p_sampai - p_dari > 92 then
    raise exception 'Rentang paling panjang tiga bulan.';
  end if;

  return query
  select r.tanggal, l.id, l.project_name, r.id, r.sumber, r.pelapor, r.created_at,
         coalesce(pw.digabung_ke, pw.id, pn.id),
         (e.a->>'pekerja_id'),
         btrim(coalesce(e.a->>'nama', '')),
         coalesce(e.a->>'peran', ''),
         lower(coalesce(e.a->>'status', '')),
         case when (e.a->>'lembur') ~ '^[0-9]+(\.[0-9]+)?$' then (e.a->>'lembur')::numeric else 0 end
    from field_logs l
    join field_reports r on r.log_id = l.id
   cross join lateral jsonb_array_elements(
           case when jsonb_typeof(r.absensi) = 'array' then r.absensi else '[]'::jsonb end) e(a)
    left join field_workers w on w.id::text = (e.a->>'pekerja_id')
    left join field_workers wn on w.id is null and wn.log_id = l.id
          and lower(btrim(wn.nama)) = lower(btrim(coalesce(e.a->>'nama', '')))
    left join pekerja pw on pw.id = coalesce(w.pekerja_id, wn.pekerja_id)
    left join lateral (
      select coalesce(pk.digabung_ke, pk.id) as id
        from pekerja pk
       where pw.id is null
         and pk.user_id = l.user_id
         and (lower(btrim(pk.nama)) = lower(btrim(coalesce(e.a->>'nama', '')))
              or lower(btrim(coalesce(e.a->>'nama', ''))) = any(pk.nama_lain))
       order by (lower(btrim(pk.nama)) = lower(btrim(coalesce(e.a->>'nama', '')))) desc,
                (pk.digabung_ke is null) desc, pk.created_at
       limit 1
    ) pn on true
   where l.user_id = p_owner
     and r.tanggal between p_dari and p_sampai
     and jsonb_typeof(e.a) = 'object'
     and length(btrim(coalesce(e.a->>'nama', ''))) >= 1
   order by r.tanggal desc, r.created_at desc;
end $$;

revoke all on function public.absensi_perusahaan(uuid, date, date) from public;
grant execute on function public.absensi_perusahaan(uuid, date, date) to authenticated;


-- ── 9. Gabungkan dua data yang ternyata orang yang sama ────────────────────
--
-- "Yono" dan "Pak Yono": dua data, satu orang. Semua baris proyeknya
-- dialihkan ke data utama; data yang lain dinonaktifkan dan ditandai, TIDAK
-- dihapus. Absensinya tidak perlu disunting: ia menunjuk baris proyek, dan
-- baris proyek itu kini tertaut ke orang yang benar.
create or replace function public.pekerja_gabung(p_utama uuid, p_lain uuid[])
returns int language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
  v_role text;
  v_n int;
begin
  select user_id into v_owner from pekerja where id = p_utama;
  if v_owner is null then raise exception 'Data utama tidak ditemukan.'; end if;
  v_role := case when v_owner = auth.uid() then 'pemilik' else coalesce(public.team_role_of(v_owner), '') end;
  if v_role not in ('pemilik', 'manajemen', 'pm') then
    raise exception 'Hanya pemilik, manajemen, atau PM yang boleh menggabungkan data tukang.' using errcode = '42501';
  end if;

  update field_workers set pekerja_id = p_utama
   where pekerja_id = any(p_lain)
     and pekerja_id in (select id from pekerja where user_id = v_owner and id <> p_utama);

  -- Nama-nama data yang digabung menjadi nama lain data utama: absensi lama
  -- yang hanya menyimpan nama tetap dikenali sebagai orang ini.
  update pekerja u set nama_lain = u.nama_lain || array(
    select lower(btrim(o.nama)) from pekerja o
     where o.id = any(p_lain) and o.id <> p_utama and o.user_id = v_owner
    union
    select x from pekerja o, unnest(o.nama_lain) x
     where o.id = any(p_lain) and o.id <> p_utama and o.user_id = v_owner)
   where u.id = p_utama;

  -- Yang dulu digabung ke salah satu data ini ikut dialihkan.
  update pekerja set digabung_ke = p_utama
   where digabung_ke = any(p_lain) and user_id = v_owner and id <> p_utama;

  update pekerja set aktif = false, digabung_ke = p_utama
   where id = any(p_lain) and id <> p_utama and user_id = v_owner;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

revoke all on function public.pekerja_gabung(uuid, uuid[]) from public;
grant execute on function public.pekerja_gabung(uuid, uuid[]) to authenticated;


-- ── 10. Jalur lama ikut menautkan ──────────────────────────────────────────
--
-- Pendaftaran lewat link mandor, perbaikan upah dari rekap per proyek, dan
-- "pindah proyek" tetap berjalan seperti biasa — dan kini juga menautkan
-- orangnya ke data tunggal. Tanpa ini, setiap pekerja yang didaftarkan lewat
-- jalur lama lahir sebagai orang KEDUA di luar data tukang.

-- Pendaftaran oleh pengawas (link bertoken). Isinya sama persis dengan
-- versi migration_pekerja_lapangan.sql; yang bertambah hanya bagian akhirnya.
create or replace function public.field_worker_daftar(
  p_token text,
  p_nama text,
  p_peran text default '',
  p_no_hp text default '',
  p_jenis text default 'harian',
  p_upah numeric default 0,
  p_foto text default ''
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_log uuid;
  v_owner uuid;
  v_id uuid;
  v_pk uuid;
  v_nama text := btrim(coalesce(p_nama, ''));
  v_jenis text := case when p_jenis = 'borongan' then 'borongan' else 'harian' end;
begin
  select id, user_id into v_log, v_owner from field_logs where report_token = p_token;
  if v_log is null then raise exception 'Link tidak berlaku'; end if;
  if length(v_nama) < 2 then raise exception 'Nama pekerja terlalu pendek'; end if;

  insert into field_workers (log_id, nama, peran, no_hp, jenis, upah_harian, foto)
  values (v_log, v_nama, coalesce(p_peran, ''), coalesce(p_no_hp, ''),
          v_jenis, greatest(coalesce(p_upah, 0), 0), coalesce(p_foto, ''))
  on conflict (log_id, lower(btrim(nama))) do update set
    peran = case when excluded.peran <> '' then excluded.peran else field_workers.peran end,
    no_hp = case when excluded.no_hp <> '' then excluded.no_hp else field_workers.no_hp end,
    jenis = excluded.jenis,
    upah_harian = excluded.upah_harian,
    foto = case when excluded.foto <> '' then excluded.foto else field_workers.foto end,
    aktif = true
  returning id into v_id;

  -- Tautkan ke data tukang perusahaan. Upah data tunggal hanya diperbarui
  -- bila yang mendaftarkan MENGISINYA: mandor yang belum tahu tarifnya
  -- (upah 0) tidak boleh menolkan upah orang itu di semua proyek.
  if to_regclass('public.pekerja') is not null then
    insert into pekerja (user_id, nama, peran, no_hp, jenis, upah_harian, foto)
    values (v_owner, v_nama, coalesce(p_peran, ''), coalesce(p_no_hp, ''),
            v_jenis, greatest(coalesce(p_upah, 0), 0), coalesce(p_foto, ''))
    on conflict (user_id, lower(btrim(nama))) do update set
      peran = case when excluded.peran <> '' then excluded.peran else pekerja.peran end,
      no_hp = case when excluded.no_hp <> '' then excluded.no_hp else pekerja.no_hp end,
      jenis = case when excluded.upah_harian > 0 or excluded.jenis = 'borongan' then excluded.jenis else pekerja.jenis end,
      upah_harian = case when excluded.upah_harian > 0 then excluded.upah_harian else pekerja.upah_harian end,
      foto = case when excluded.foto <> '' then excluded.foto else pekerja.foto end,
      -- Data yang sudah digabung tidak dihidupkan lagi sebagai orang kedua.
      aktif = case when pekerja.digabung_ke is null then true else pekerja.aktif end
    returning coalesce(digabung_ke, id) into v_pk;
    update field_workers set pekerja_id = v_pk where id = v_id and pekerja_id is distinct from v_pk;
  end if;

  return v_id;
end;
$$;

revoke all on function public.field_worker_daftar(text, text, text, text, text, numeric, text) from public;
grant execute on function public.field_worker_daftar(text, text, text, text, text, numeric, text) to anon, authenticated;

-- Perbaikan upah dari rekap per proyek: kini mengubah upah ORANGNYA, dan
-- pemicu di atas meneruskannya ke semua proyek. Isinya sama dengan versi
-- migration_upah_pekerja.sql ditambah satu langkah di akhir.
create or replace function public.field_worker_upah(
  p_token text,
  p_id uuid,
  p_jenis text,
  p_upah numeric
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_log uuid;
  v_pk uuid;
  v_jenis text := case when p_jenis = 'borongan' then 'borongan' else 'harian' end;
  v_upah numeric;
begin
  select id into v_log from field_logs where report_token = p_token;
  if v_log is null then raise exception 'Link tidak berlaku'; end if;
  if coalesce(p_upah, 0) < 0 then raise exception 'Upah tidak boleh minus'; end if;
  v_upah := case when v_jenis = 'borongan' then 0 else coalesce(p_upah, 0) end;

  update field_workers
     set jenis = v_jenis, upah_harian = v_upah
   where id = p_id and log_id = v_log
  returning pekerja_id into v_pk;

  if not found then return false; end if;

  if v_pk is not null and to_regclass('public.pekerja') is not null then
    update pekerja set jenis = v_jenis, upah_harian = v_upah
     where id = v_pk and (jenis, upah_harian) is distinct from (v_jenis, v_upah);
  end if;
  return true;
end;
$$;

revoke all on function public.field_worker_upah(text, uuid, text, numeric) from public;
grant execute on function public.field_worker_upah(text, uuid, text, numeric) to anon, authenticated;

-- "Pindah proyek" tetap ada untuk yang terbiasa memakainya. Salinannya kini
-- membawa tautan orangnya, jadi tetap terbaca sebagai satu orang.
create or replace function public.field_worker_pindah(
  p_token_asal text,
  p_id uuid,
  p_token_tujuan text,
  p_nonaktifkan_asal boolean default true
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_asal uuid;
  v_tujuan uuid;
  v_pemilik_asal uuid;
  v_pemilik_tujuan uuid;
  v_baru uuid;
  w record;
begin
  select id, user_id into v_asal, v_pemilik_asal
    from field_logs where report_token = p_token_asal;
  if v_asal is null then raise exception 'Link proyek asal tidak berlaku'; end if;

  select id, user_id into v_tujuan, v_pemilik_tujuan
    from field_logs where report_token = p_token_tujuan;
  if v_tujuan is null then raise exception 'Link proyek tujuan tidak berlaku'; end if;

  if v_asal = v_tujuan then
    raise exception 'Proyek asal dan tujuan sama.';
  end if;
  if v_pemilik_asal is distinct from v_pemilik_tujuan then
    raise exception 'Proyek tujuan milik perusahaan lain.';
  end if;

  select * into w from field_workers where id = p_id and log_id = v_asal;
  if not found then raise exception 'Pekerja tidak ditemukan di proyek asal.'; end if;

  select id into v_baru from field_workers
   where log_id = v_tujuan and lower(btrim(nama)) = lower(btrim(w.nama));

  if v_baru is null then
    insert into field_workers (log_id, nama, peran, no_hp, jenis, upah_harian, foto, catatan, pekerja_id)
    values (v_tujuan, w.nama, w.peran, w.no_hp, w.jenis, w.upah_harian, w.foto, w.catatan, w.pekerja_id)
    returning id into v_baru;
  else
    update field_workers t set
      peran = case when btrim(w.peran) <> '' then w.peran else t.peran end,
      no_hp = case when btrim(w.no_hp) <> '' then w.no_hp else t.no_hp end,
      jenis = w.jenis,
      upah_harian = w.upah_harian,
      foto = case when btrim(w.foto) <> '' then w.foto else t.foto end,
      pekerja_id = coalesce(t.pekerja_id, w.pekerja_id),
      aktif = true
     where t.id = v_baru;
  end if;

  if coalesce(p_nonaktifkan_asal, true) then
    update field_workers set aktif = false where id = p_id and log_id = v_asal;
  end if;

  return v_baru;
end $$;

revoke all on function public.field_worker_pindah(text, uuid, text, boolean) from public;
grant execute on function public.field_worker_pindah(text, uuid, text, boolean) to authenticated;


-- ── 11. Pemeriksaan akhir: data lama utuh, semua terpindah ────────────────
--
-- Bila gagal, SELURUH migrasi dibatalkan — tidak ada yang berubah.
do $$
declare
  v_pekerja text;
  v_absensi text;
  v_lepas int;
begin
  select count(*) || ':' || md5(coalesce(string_agg(md5((to_jsonb(w) - 'pekerja_id')::text), '' order by w.id), ''))
    into v_pekerja from public.field_workers w;
  select count(*) || ':' || md5(coalesce(string_agg(
           md5(r.id::text || '|' || r.log_id::text || '|' || r.tanggal::text || '|' || coalesce(r.absensi::text, '')),
           '' order by r.id), ''))
    into v_absensi from public.field_reports r;

  if v_pekerja is distinct from current_setting('propfs.sidik_pekerja', true) then
    raise exception 'Migrasi DIBATALKAN, tidak ada yang berubah: data pekerja proyek lama berbeda dari sebelum migrasi (% → %).',
      current_setting('propfs.sidik_pekerja', true), v_pekerja;
  end if;
  if v_absensi is distinct from current_setting('propfs.sidik_absensi', true) then
    raise exception 'Migrasi DIBATALKAN, tidak ada yang berubah: absensi lama berbeda dari sebelum migrasi (% → %).',
      current_setting('propfs.sidik_absensi', true), v_absensi;
  end if;

  select count(*) into v_lepas
    from public.field_workers w
    join public.field_logs l on l.id = w.log_id
   where w.pekerja_id is null
     and length(btrim(w.nama)) >= 2
     and exists (select 1 from auth.users u where u.id = l.user_id);
  if v_lepas > 0 then
    raise exception 'Migrasi DIBATALKAN, tidak ada yang berubah: % pekerja proyek tidak tertaut ke data tukang.', v_lepas;
  end if;
end $$;


-- ── 12. Ringkasan (tampil di SQL Editor) ───────────────────────────────────
select bagian, jumlah from (
  select 1 as u, 'Pekerja proyek lama (utuh, tidak diubah)' as bagian, count(*)::text as jumlah from public.field_workers
  union all
  select 2, 'Pekerja proyek yang tertaut ke data tukang', count(*)::text from public.field_workers where pekerja_id is not null
  union all
  select 3, 'Laporan harian (utuh, tidak diubah)', count(*)::text from public.field_reports
  union all
  select 4, 'Catatan absensi lama (utuh, tidak diubah)', count(*)::text
    from public.field_reports r,
         jsonb_array_elements(case when jsonb_typeof(r.absensi) = 'array' then r.absensi else '[]'::jsonb end) e
   where r.sumber = 'laporan' and jsonb_typeof(e) = 'object'
  union all
  select 5, 'Tukang di data perusahaan (aktif)', count(*)::text from public.pekerja where aktif and digabung_ke is null
  union all
  select 6, 'Tukang tidak aktif (riwayat tetap terbaca)', count(*)::text from public.pekerja where not aktif and digabung_ke is null
  union all
  select 7, 'Tukang yang dipindahkan dari absensi lama', count(*)::text from public.pekerja where catatan like 'Dari absensi lama%'
  union all
  select 8, 'Cadangan pekerja proyek (schema cadangan)', count(*)::text from cadangan.field_workers_sebelum_tukang
  union all
  select 9, 'Cadangan absensi (schema cadangan)', count(*)::text from cadangan.absensi_sebelum_tukang
) t order by u;
