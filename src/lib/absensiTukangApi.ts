// ============================================================
// PropFS — Jalur data absensi tukang lintas proyek.
//
// Satu daftar tukang untuk seluruh perusahaan (tabel `pekerja`); absensinya
// tetap ditulis ke laporan harian MASING-MASING proyek, lewat
// absensi_harian_simpan — sehingga rekap per proyek, laporan harian, dan
// kalender progres yang sudah ada membaca catatan yang sama.
//
// Memakai `restFetch` milik procurementApi, bukan salinannya: penyegaran
// token dan batas waktunya sudah terbukti.
// ============================================================
import { restFetch } from './procurementApi'
import { dataOwnerId } from './teamApi'
import { fieldApi } from './fieldReports'
import {
  bacaTukang, bacaCatatan,
  type Tukang, type CatatanAbsen, type BarisKiriman, type ProyekAbsen,
} from './absensiTukang'

export type DataTukang = Pick<Tukang, 'nama' | 'peran' | 'no_hp' | 'jenis' | 'upah_harian' | 'catatan'>

export interface HasilSimpan { tercatat: number; proyek: number; tukang: number }

export interface AbsensiTukangApi {
  listTukang(): Promise<Tukang[]>
  tambahTukang(d: DataTukang): Promise<Tukang>
  ubahTukang(id: string, patch: Partial<DataTukang & { aktif: boolean }>): Promise<void>
  listProyek(): Promise<ProyekAbsen[]>
  catatan(dari: string, sampai: string): Promise<CatatanAbsen[]>
  simpan(tanggal: string, pelapor: string, baris: BarisKiriman[]): Promise<HasilSimpan>
  gabung(utama: string, lain: string[]): Promise<number>
}

const MIGRASI = 'Jalankan migration_tukang_tunggal.sql di Supabase SQL Editor.'

/** Pesan yang bisa ditindaklanjuti dari jawaban yang gagal. */
export async function jelaskanGagalTukang(res: Response, apa: string): Promise<string> {
  const isi = await res.text().catch(() => '')
  let j: { code?: string; message?: string } = {}
  try { j = JSON.parse(isi) } catch { /* bukan JSON */ }
  const kode = j.code ?? ''
  // Fungsi/tabel belum ada: PostgREST menjawab 404 (PGRST202/PGRST205) atau
  // 400 dengan 42P01/42883 dari Postgres.
  if (res.status === 404 || ['PGRST202', 'PGRST205', '42P01', '42883'].includes(kode)
    || /does not exist|Could not find the (function|table)/i.test(j.message ?? '')) {
    return `Gagal ${apa}: fitur absensi tukang belum dipasang di database. ${MIGRASI}`
  }
  if (kode === '23505' || /uq_pekerja_nama|duplicate key/i.test(isi)) {
    return 'Nama tukang ini sudah ada di daftar. Cari namanya, atau beri nama pembeda (mis. "Yono Batu").'
  }
  // Pesan dari fungsi database sudah ditulis untuk dibaca orang.
  if (j.message && (kode === 'P0001' || kode === '42501' || res.status === 400)) return j.message
  if (res.status === 401 || res.status === 403) {
    return `Gagal ${apa}: akses ditolak. Coba keluar lalu masuk lagi. Bila tetap begitu, minta pemilik akun memeriksa peran Anda di Tim.`
  }
  return `Gagal ${apa} (HTTP ${res.status}).`
}

function pemilik(): string {
  const id = dataOwnerId()
  if (!id) throw new Error('Sesi login tidak ditemukan. Silakan masuk lagi.')
  return id
}

async function rpc<T>(fn: string, body: unknown, apa: string): Promise<T> {
  const res = await restFetch(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(body) }, 20000)
  if (!res.ok) throw new Error(await jelaskanGagalTukang(res, apa))
  return await res.json() as T
}

const nyata: AbsensiTukangApi = {
  async listTukang() {
    const res = await restFetch(`pekerja?select=*&user_id=eq.${pemilik()}&order=nama.asc`)
    if (!res.ok) throw new Error(await jelaskanGagalTukang(res, 'memuat daftar tukang'))
    return bacaTukang(await res.json())
  },
  async tambahTukang(d) {
    const res = await restFetch('pekerja', {
      method: 'POST',
      headers: { Prefer: 'return=representation' },
      // Pemilik distempel di sini: baris tanpa pemilik membuat RLS bernilai
      // NULL dan ditolak dengan 403 yang tidak menyebut kolom kosong.
      body: JSON.stringify({ ...d, nama: d.nama.trim(), user_id: pemilik() }),
    })
    if (!res.ok) throw new Error(await jelaskanGagalTukang(res, 'menyimpan tukang'))
    return bacaTukang(await res.json())[0]
  },
  async ubahTukang(id, patch) {
    const res = await restFetch(`pekerja?id=eq.${encodeURIComponent(id)}`, {
      method: 'PATCH', body: JSON.stringify(patch),
    })
    if (!res.ok) throw new Error(await jelaskanGagalTukang(res, 'memperbarui tukang'))
  },
  async listProyek() {
    // Anggota beberapa perusahaan melihat buku semua perusahaannya; yang
    // ditawarkan hanya milik perusahaan yang sedang dibuka.
    const owner = pemilik()
    const logs = await fieldApi().listLogs() as Array<{ id: string; project_name: string; user_id?: string }>
    return logs
      .filter(l => !l.user_id || l.user_id === owner)
      .map(l => ({ id: l.id, nama: (l.project_name ?? '').trim() || 'Tanpa nama proyek' }))
      .sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID'))
  },
  async catatan(dari, sampai) {
    const rows = await rpc<unknown>('absensi_perusahaan',
      { p_owner: pemilik(), p_dari: dari, p_sampai: sampai }, 'memuat absensi')
    return bacaCatatan(rows)
  },
  async simpan(tanggal, pelapor, baris) {
    const r = await rpc<Partial<HasilSimpan>>('absensi_harian_simpan',
      { p_owner: pemilik(), p_tanggal: tanggal, p_pelapor: pelapor, p_baris: baris }, 'menyimpan absensi')
    return { tercatat: Number(r?.tercatat ?? 0), proyek: Number(r?.proyek ?? 0), tukang: Number(r?.tukang ?? 0) }
  },
  async gabung(utama, lain) {
    return Number(await rpc<number>('pekerja_gabung', { p_utama: utama, p_lain: lain }, 'menggabungkan data tukang'))
  },
}

export function absensiTukangApi(): AbsensiTukangApi {
  return (window as { __absensiTukangApiMock?: AbsensiTukangApi }).__absensiTukangApiMock ?? nyata
}
