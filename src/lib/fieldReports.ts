// ============================================================
// PropFS — Laporan Harian Lapangan (Kontraktor AI)
// - 1 link untuk pekerja upload laporan harian (kerja, progress, foto)
// - 1 link untuk owner melihat kalender progress
// - Auto-upload foto ke Google Drive lewat Apps Script webhook
// REST langsung (bypass session supabase-js yang bisa menggantung).
// window.__fieldApiMock dipakai test E2E.
// ============================================================

import { useAuthStore } from '@/store/authStore'
import { bacaGalatServer, badanRespons } from './galatServer'
import { tautanPublik } from './tautanPendek'
import { segarkanToken, perluSegarkan } from './sesiSupabase.ts'
import type { BarisAbsensi } from './absensiPekerja'
import { bacaDaftarPekerja, type PekerjaLapangan } from './pekerjaLapangan'
import { dataOwnerId } from './teamApi'

export interface FieldLog {
  id: string
  project_name: string
  drive_webhook: string
  report_token: string
  view_token: string
  created_at?: string
}

export interface FieldReport {
  id: string
  log_id: string
  tanggal: string           // YYYY-MM-DD
  pelapor: string
  kegiatan: string[]
  catatan: string
  photos: string[]          // data URL
  /**
   * Berapa foto yang ada, TANPA membawa fotonya.
   *
   * Halaman kalender pemilik rumah menerima daftar laporan tanpa `photos`:
   * satu buku dengan 31 laporan berfoto menghasilkan payload 26 MB, yang
   * melewati statement_timeout sebelum sempat terkirim. Fotonya diambil per
   * hari begitu harinya diketuk. Angka ini yang membuat layar tetap tahu ada
   * foto yang bisa dibuka sebelum diambil.
   */
  foto_jumlah?: number
  /**
   * Halaman owner: laporan ini punya foto (diambil saat harinya dibuka).
   * Dibaca dari ukuran kolomnya, tanpa membaca fotonya — jumlah persisnya
   * baru diketahui saat fotonya diambil.
   */
  foto_ada?: boolean
  /**
   * Siapa saja yang bekerja hari itu. Opsional: baris laporan yang dibuat
   * sebelum kolomnya ada tidak punya ini sama sekali.
   */
  absensi?: BarisAbsensi[]
  created_at?: string
}

/** Header halaman pekerja, beserta daftar pekerja yang terdaftar di sana. */
export interface FieldHeader {
  project_name: string
  drive_webhook: string
  /** Pekerja terdaftar; kosong bila migrasinya belum jalan. */
  pekerja?: PekerjaLapangan[]
}

/** Data pendaftaran seorang pekerja oleh pengawas. */
export interface DaftarPekerjaInput {
  nama: string
  peran?: string
  no_hp?: string
  jenis?: 'harian' | 'borongan'
  upah_harian?: number
  foto?: string
}

/** Yang benar-benar berpindah — dilaporkan apa adanya, bukan "berhasil". */
export interface GabungHasil {
  laporan_pindah: number
  pekerja_pindah: number
  buku_dihapus: number
}

export interface FieldApi {
  listLogs(): Promise<FieldLog[]>
  createLog(projectName: string, driveWebhook: string): Promise<FieldLog>
  updateLog(id: string, patch: Partial<Pick<FieldLog, 'project_name' | 'drive_webhook'>>): Promise<void>
  deleteLog(id: string): Promise<void>
  /**
   * Daftar laporan satu buku — TANPA foto.
   *
   * Fotonya diambil belakangan lewat `fotoLaporan`, begitu orang memintanya.
   * Membawanya serta membuat panel ini gagal terbuka di ponsel.
   */
  listReports(logId: string): Promise<FieldReport[]>
  /** Foto satu laporan, diambil saat diminta. */
  fotoLaporan(id: string): Promise<string[]>
  /**
   * Laporan harian TERBARU lintas semua log, untuk lonceng notifikasi.
   * Dibatasi jumlahnya karena yang dibutuhkan hanya kabar terkini — menarik
   * seluruh riwayat hanya memperlambat pembukaan panel.
   */
  listReportsTerbaru(batas?: number): Promise<FieldReport[]>
  deleteReport(id: string): Promise<void>
  /**
   * Gabungkan buku laporan yang kembar ke satu buku.
   *
   * Dikerjakan di server dalam satu transaksi — penggabungan yang gagal
   * separuh jalan meninggalkan data terpecah dengan cara baru, lebih buruk
   * daripada sebelum dimulai.
   */
  gabungLog(targetId: string, sumberId: string[]): Promise<GabungHasil>
  /**
   * Berapa laporan di tiap buku. Dipakai untuk memilih buku mana yang
   * dipertahankan saat menggabungkan yang kembar, dan untuk memberi tahu
   * berapa banyak yang ikut hangus sebelum sebuah buku dihapus.
   *
   * Kegagalannya SENGAJA ditelan menjadi peta kosong: ini keterangan
   * tambahan, dan daftar buku harus tetap tampil tanpanya.
   */
  hitungLaporan(): Promise<Map<string, number>>
  // publik (token)
  getLogByReportToken(token: string): Promise<FieldHeader | null>
  submitReport(token: string, r: Omit<FieldReport, 'id' | 'log_id' | 'created_at'>): Promise<boolean>
  getOwnerView(token: string): Promise<{ project_name: string; reports: FieldReport[] } | null>
  /**
   * Foto laporan untuk SATU tanggal, diambil saat harinya dibuka.
   *
   * Dipisahkan dari getOwnerView karena foto disimpan sebagai data URL base64
   * di dalam barisnya. Mengangkut semuanya sekaligus membuat halaman pemilik
   * rumah gagal terbuka sama sekali — bukan lambat, melainkan
   * "canceling statement due to statement timeout".
   */
  getOwnerFoto(token: string, tanggal: string): Promise<Map<string, string[]>>

  // ── Daftar pekerja (pengawas, lewat link yang sama) ──
  /** Pekerja terdaftar di buku laporan ini. Hanya yang masih aktif. */
  listPekerja(token: string): Promise<PekerjaLapangan[]>
  /**
   * Pekerja buku ini TERMASUK yang sudah dinonaktifkan.
   *
   * Dipakai rekap upah di kantor. Daftar yang hanya berisi yang aktif membuat
   * tarif orang yang sudah dinonaktifkan tidak ditemukan — dan upahnya jatuh
   * ke nol berapa kali pun diperbarui, tanpa satu pun galat. Absensi yang
   * sudah lewat tetap harus bisa dibayar.
   */
  listPekerjaSemua(token: string): Promise<PekerjaLapangan[]>
  /**
   * Pindahkan pekerja ke buku proyek lain.
   *
   * MENYALIN, bukan memindahkan. Absensi lama menunjuk id yang lama; kalau
   * barisnya ikut berpindah buku, rekap upah proyek sebelumnya tidak
   * menemukannya lagi dan gajinya hangus.
   */
  pindahPekerja(tokenAsal: string, id: string, tokenTujuan: string): Promise<string>
  /** Daftarkan pekerja. Mendaftarkan orang yang sama dua kali memperbaruinya. */
  daftarPekerja(token: string, p: DaftarPekerjaInput): Promise<string>
  /** Berhenti menawarkan pekerja di absen harian; absensinya yang lalu tetap. */
  nonaktifkanPekerja(token: string, id: string): Promise<boolean>
  /**
   * Perbaiki upah pekerja yang SUDAH terdaftar, berdasarkan id.
   *
   * Berdasarkan ID, bukan nama, dan itu yang penting. Mendaftarkan ulang
   * orang yang sama untuk mengubah upahnya berkunci pada namanya: salah
   * ketik satu huruf melahirkan orang KEDUA, sementara absensi yang sudah
   * tercatat tetap menempel pada yang lama.
   */
  ubahUpah(token: string, id: string, jenis: 'harian' | 'borongan', upah: number): Promise<void>
}

// ── REST langsung ────────────────────────────────────────────────────────────
// Kolom daftar laporan — `photos` SENGAJA TIDAK ikut.
//
// Foto disimpan sebagai data URL base64 di dalam barisnya sendiri. Satu buku
// dengan foto sebulan bisa berukuran puluhan megabita, dan `select=*`
// mengangkut semuanya setiap kali panel dibuka — walau tidak satu pun foto
// ditampilkan di layar itu.
//
// Di laptop lewat wifi permintaannya masih sempat selesai. Di ponsel lewat
// data seluler ia melewati batas 15 detik, lalu gagal dengan "Waktu habis" —
// dan yang terlihat pemakainya adalah data yang ada di laptop tapi hilang di
// ponsel. Bukan lambat; gagal sama sekali.
//
// Halaman pemilik sudah diperbaiki begini sejak migration_owner_foto_perhari:
// daftarnya tanpa foto, fotonya diambil belakangan begitu diketuk. Panel
// internal tidak pernah ikut diperbaiki — di sinilah sisanya.
const KOLOM_DAFTAR = 'id,log_id,tanggal,pelapor,kegiatan,catatan,absensi,created_at'

function supaConf() {
  const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env
  return {
    url: env.VITE_SUPABASE_URL || 'https://ciazztqmkhzrgbaqfyyz.supabase.co',
    key: env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_1BxZhA48DtR8KG94xUm0zg_6w-dg1xD',
  }
}
function storedAccessToken(url: string): string | null {
  try {
    const ref = url.replace(/^https?:\/\//, '').split('.')[0]
    const raw = localStorage.getItem(`sb-${ref}-auth-token`)
    if (!raw) return null
    const p = JSON.parse(raw)
    return p.access_token ?? p.currentSession?.access_token ?? p.session?.access_token ?? null
  } catch { return null }
}
/**
 * `publik: true` memakai KUNCI ANON saja, tidak pernah JWT pengguna.
 *
 * Halaman bertoken dibuka tanpa login, tetapi perangkatnya bisa saja menyimpan
 * sesi Supabase yang sudah kedaluwarsa — milik pemakai aplikasi yang membuka
 * linknya sendiri, atau sisa login lama. JWT kedaluwarsa yang ikut terkirim
 * ditolak sebagai HTTP 401, dan halamannya gagal walau tokennya sah. Muat ulang
 * "menyembuhkan" karena supabase-js sempat menyegarkan token di latar belakang
 * — itulah kenapa gagalnya hanya di pembukaan pertama.
 */
async function restFetch(
  path: string, init: RequestInit = {}, ms = 15000, publik = false,
): Promise<Response> {
  const { url, key } = supaConf()
  // Token dari localStorage bisa saja sudah kedaluwarsa — supabase-js
  // menyegarkannya di latar belakang, dan pada pembukaan PERTAMA halaman
  // sering mendahuluinya. Dulu itu tampil sebagai "HTTP 401, muat ulang dulu".
  // Sekali ditolak, sesinya disegarkan lalu permintaannya diulang satu kali.
  const token = publik ? null : storedAccessToken(url)
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), ms)
  try {
    // Dikirim lewat fungsi supaya bisa diulang dengan token baru tanpa
    // menyusun ulang permintaannya — badan dan header harus persis sama.
    const kirim = (jwt: string | null) => fetch(`${url}/rest/v1/${path}`, {
      ...init, signal: ctrl.signal,
      headers: { apikey: key, Authorization: `Bearer ${jwt ?? key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
    })
    const res = await kirim(token)
    if (!perluSegarkan(res.status, !!token)) return res
    const baru = await segarkanToken()
    return baru && baru !== token ? await kirim(baru) : res
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw new Error('Waktu habis — periksa koneksi internet lalu coba lagi.')
    throw e
  } finally { clearTimeout(timer) }
}
async function rpc<T>(fn: string, body: unknown, publik = false): Promise<T> {
  const res = await restFetch(`rpc/${fn}`, { method: 'POST', body: JSON.stringify(body) }, 15000, publik)
  if (!res.ok) {
    // Pesan server DIBACA, tidak dibuang.
    //
    // Dulu baris ini hanya menyusun "Gagal (HTTP 500)." dari nomor statusnya.
    // Padahal PostgREST selalu mengirim badan JSON berisi `message`, `code`,
    // dan `hint` — dan nomor 500 menutupi sebab yang sangat berbeda-beda:
    // fungsinya belum ada karena migrasinya belum dijalankan, tabelnya belum
    // ada, kolomnya berubah, atau ada kekeliruan di dalam fungsinya. Pemilik
    // rumah yang membuka tautan kalender progres melihat nomor itu dan tidak
    // bisa berbuat apa-apa; yang memperbaikinya pun tidak bisa menebak.
    throw new Error(bacaGalatServer(res.status, await badanRespons(res), 'Data').pesan)
  }
  return await res.json() as T
}
/**
 * Pemilik data yang dipakai saat menyimpan — pemilik WORKSPACE, bukan akun
 * yang sedang menekan tombol.
 *
 * Ini bukan detail. RLS pada field_logs berbunyi
 * `auth.uid() = user_id or is_team_member(user_id)`, dan `is_team_member`
 * hanya berlaku SATU ARAH: ia menjawab "apakah saya anggota tim si pemilik".
 *
 * Jadi ketika pengawas membuat buku laporan atas namanya sendiri, bukunya
 * menjadi miliknya. Ia melihatnya; pemilik perusahaan TIDAK — karena pemilik
 * bukan anggota tim pengawasnya. Laporan yang masuk lewat buku itu hilang dari
 * pandangan orang yang paling membutuhkannya, tanpa satu pun pesan galat.
 * Pola yang sama sudah dipakai di procurement.ts (milikWorkspace) justru
 * karena alasan ini; berkas ini yang tertinggal.
 */
function pemilikData(): string {
  const id = dataOwnerId() ?? useAuthStore.getState().user?.id
  if (!id) throw new Error('Sesi login tidak ditemukan — muat ulang halaman lalu coba lagi.')
  return id
}

const realApi: FieldApi = {
  async listLogs() {
    const res = await restFetch('field_logs?select=*&order=created_at.desc')
    if (!res.ok) {
      throw new Error(bacaGalatServer(res.status, await badanRespons(res), 'Buku laporan').pesan)
    }
    return await res.json() as FieldLog[]
  },
  async createLog(projectName, driveWebhook) {
    const res = await restFetch('field_logs', {
      method: 'POST', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ user_id: pemilikData(), project_name: projectName, drive_webhook: driveWebhook }),
    })
    if (!res.ok) throw new Error(`Gagal membuat (HTTP ${res.status}).`)
    return (await res.json() as FieldLog[])[0]
  },
  async updateLog(id, patch) {
    const res = await restFetch(`field_logs?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify(patch) })
    if (!res.ok) throw new Error(`Gagal memperbarui (HTTP ${res.status}).`)
  },
  async deleteLog(id) {
    // `select=id` + `return=representation` bukan hiasan: DELETE yang tidak
    // mengenai satu baris pun BUKAN galat bagi Postgres. Tanpa memeriksa
    // barisnya, buku yang gagal dihapus karena RLS tetap dilaporkan
    // "berhasil", lalu muncul lagi setelah muat ulang — persis keluhan
    // "tombol hapus tidak bisa" yang tidak pernah menampilkan pesan apa pun.
    const res = await restFetch(`field_logs?id=eq.${id}&select=id`, {
      method: 'DELETE', headers: { Prefer: 'return=representation' },
    })
    if (!res.ok) {
      throw new Error(bacaGalatServer(res.status, await badanRespons(res), 'Buku laporan').pesan)
    }
    const baris = await res.json().catch(() => []) as unknown[]
    if (!Array.isArray(baris) || baris.length === 0) {
      throw new Error(
        'Buku laporan tidak terhapus — mungkin sudah dihapus dari perangkat lain,'
        + ' atau akun ini tidak berhak menghapusnya. Muat ulang halaman untuk melihat daftar terbaru.')
    }
  },
  async listReportsTerbaru(batas = 30) {
    const res = await restFetch(
      `field_reports?select=${KOLOM_DAFTAR}&order=created_at.desc,tanggal.desc&limit=${Math.max(1, batas)}`)
    if (!res.ok) throw new Error(`Gagal memuat laporan (HTTP ${res.status}).`)
    const baris = await res.json() as FieldReport[]
    return (baris ?? []).map(r => ({ ...r, photos: r.photos ?? [] }))
  },
  async listReports(logId) {
    const res = await restFetch(
      `field_reports?select=${KOLOM_DAFTAR}&log_id=eq.${logId}&order=tanggal.desc,created_at.desc`)
    if (!res.ok) throw new Error(`Gagal memuat laporan (HTTP ${res.status}).`)
    const baris = await res.json() as FieldReport[]
    // `photos` diisi larik kosong, bukan dibiarkan undefined: seluruh pembaca
    // `r.photos.length` tetap bekerja tanpa penjagaan tambahan di tiap tempat.
    return (baris ?? []).map(r => ({ ...r, photos: r.photos ?? [] }))
  },
  async fotoLaporan(id) {
    const res = await restFetch(`field_reports?select=photos&id=eq.${id}`)
    if (!res.ok) throw new Error(`Gagal memuat foto (HTTP ${res.status}).`)
    const baris = await res.json() as Array<{ photos?: string[] }>
    return baris?.[0]?.photos ?? []
  },
  async deleteReport(id) {
    // Sama seperti deleteLog: DELETE yang tidak mengenai satu baris pun BUKAN
    // galat bagi Postgres. Tanpa memeriksa barisnya, laporan yang ditolak RLS
    // dilaporkan "terhapus", daftarnya dimuat ulang, dan barisnya masih di
    // sana — yang terbaca sebagai "tombol hapusnya tidak berfungsi".
    const res = await restFetch(`field_reports?id=eq.${id}&select=id`, {
      method: 'DELETE', headers: { Prefer: 'return=representation' },
    })
    if (!res.ok) {
      throw new Error(bacaGalatServer(res.status, await badanRespons(res), 'Laporan').pesan)
    }
    const baris = await res.json().catch(() => []) as unknown[]
    if (!Array.isArray(baris) || baris.length === 0) {
      throw new Error(
        'Laporan tidak terhapus — mungkin sudah dihapus dari perangkat lain,'
        + ' atau akun ini tidak berhak menghapusnya.')
    }
  },
  async hitungLaporan() {
    const peta = new Map<string, number>()
    try {
      const res = await restFetch('field_logs?select=id,field_reports(count)')
      if (!res.ok) return peta
      const baris = await res.json() as { id?: string; field_reports?: { count?: number }[] }[]
      for (const b of baris ?? []) {
        if (!b?.id) continue
        peta.set(b.id, Number(b.field_reports?.[0]?.count) || 0)
      }
    } catch { /* keterangan tambahan; daftarnya tetap tampil tanpa ini */ }
    return peta
  },
  async gabungLog(targetId, sumberId) {
    const baris = await rpc<GabungHasil[] | GabungHasil>('field_log_gabung', {
      p_target: targetId, p_sumber: sumberId,
    })
    const h = (Array.isArray(baris) ? baris[0] : baris) ?? null
    // Nol buku terhapus berarti TIDAK ADA yang digabungkan — bukan sukses
    // diam-diam. Itu terjadi kalau bukunya sudah tergabung lebih dulu di
    // perangkat lain, atau id-nya sudah tidak ada.
    if (!h || Number(h.buku_dihapus) < 1) {
      throw new Error(
        'Tidak ada buku yang digabungkan — mungkin sudah digabungkan dari perangkat lain.'
        + ' Muat ulang halaman untuk melihat daftar yang terbaru.')
    }
    return {
      laporan_pindah: Number(h.laporan_pindah) || 0,
      pekerja_pindah: Number(h.pekerja_pindah) || 0,
      buku_dihapus: Number(h.buku_dihapus) || 0,
    }
  },
  async getLogByReportToken(token) {
    const data = await rpc<FieldHeader[]>('field_log_by_report_token', { p_token: token }, true)
    const row = (Array.isArray(data) ? data[0] : data) ?? null
    if (!row) return null
    // `pekerja` hanya ada setelah migrasi pekerja dijalankan. Tanpanya
    // halaman absensi tetap terbuka — daftarnya saja yang kosong.
    return { ...row, pekerja: bacaDaftarPekerja(row.pekerja) }
  },
  async submitReport(token, r) {
    const inti = {
      p_token: token, p_tanggal: r.tanggal, p_pelapor: r.pelapor,
      p_kegiatan: r.kegiatan, p_catatan: r.catatan, p_photos: r.photos,
    }
    try {
      return await rpc<boolean>('field_report_submit', { ...inti, p_absensi: r.absensi ?? [] }, true) === true
    } catch (e) {
      // Selama migrasi absensi belum dijalankan, fungsi bertujuh parameter
      // belum ada dan Supabase menjawab 404. Laporan harian adalah pekerjaan
      // tiap sore yang tidak boleh ikut mati karena kolom baru — kirim ulang
      // tanpa absensi, dan katakan terus terang apa yang tidak tersimpan.
      if (!(e instanceof Error) || !/HTTP 40[04]/.test(e.message)) throw e
      const ok = await rpc<boolean>('field_report_submit', inti, true) === true
      if (ok && (r.absensi?.length ?? 0) > 0) {
        throw new Error('Laporan tersimpan, tetapi absensi belum — migrasi absensi belum dijalankan di Supabase.')
      }
      return ok
    }
  },
  async listPekerja(token) {
    // Migrasi pekerja belum tentu sudah dijalankan. Halaman absensi harus
    // tetap terbuka tanpanya — hanya daftarnya yang kosong.
    try {
      return bacaDaftarPekerja(await rpc('field_workers_by_token', { p_token: token }, true))
    } catch (e) {
      if (e instanceof Error && /HTTP 40[04]/.test(e.message)) return []
      throw e
    }
  },
  async daftarPekerja(token, p) {
    return await rpc<string>('field_worker_daftar', {
      p_token: token,
      p_nama: p.nama,
      p_peran: p.peran ?? '',
      p_no_hp: p.no_hp ?? '',
      p_jenis: p.jenis ?? 'harian',
      p_upah: p.upah_harian ?? 0,
      p_foto: p.foto ?? '',
    }, true)
  },
  async listPekerjaSemua(token) {
    try {
      const data = await rpc<unknown[]>('field_workers_semua_by_token', { p_token: token }, true)
      return bacaDaftarPekerja(data)
    } catch {
      // Migrasinya mungkin belum dijalankan. Jatuh ke daftar yang aktif saja —
      // rekapnya tetap tampil, hanya tarif orang yang sudah dinonaktifkan yang
      // belum terbaca.
      return await realApi.listPekerja(token)
    }
  },
  async pindahPekerja(tokenAsal, id, tokenTujuan) {
    const baru = await rpc<string>('field_worker_pindah', {
      p_token_asal: tokenAsal, p_id: id, p_token_tujuan: tokenTujuan,
    })
    const t = String(baru ?? '').trim()
    if (!t) throw new Error('Pekerja tidak jadi dipindahkan — coba muat ulang halaman.')
    return t
  },
  async nonaktifkanPekerja(token, id) {
    return await rpc<boolean>('field_worker_nonaktif', { p_token: token, p_id: id }, true) === true
  },

  async ubahUpah(token, id, jenis, upah) {
    const ok = await rpc<boolean>('field_worker_upah', {
      p_token: token, p_id: id, p_jenis: jenis, p_upah: Math.max(0, Math.round(upah) || 0),
    }, true)
    // `false` berarti tidak ada baris yang berubah — pekerjanya sudah
    // dihapus, atau id-nya milik buku lain. Itu bukan "tersimpan".
    if (ok !== true) {
      throw new Error(
        'Upah tidak tersimpan — pekerja ini sudah tidak ada di buku laporan tersebut.'
        + ' Muat ulang halaman lalu coba lagi.')
    }
  },
  async getOwnerView(token) {
    const data = await rpc<Array<{ project_name: string; reports: FieldReport[] }>>('field_log_by_view_token', { p_token: token }, true)
    const row = Array.isArray(data) ? data[0] : data
    if (!row) return null
    // `photos` sudah tidak ikut dikirim server. Diisi larik kosong supaya
    // seluruh pembaca `r.photos.length` tetap bekerja tanpa penjagaan
    // tambahan di tiap tempat.
    const reports = (row.reports ?? []).map(r => ({ ...r, photos: r.photos ?? [] }))
    return { project_name: row.project_name, reports }
  },
  async getOwnerFoto(token, tanggal) {
    const baris = await rpc<Array<{ id: string; photos: string[] }>>(
      'field_log_foto_by_view_token', { p_token: token, p_tanggal: tanggal }, true)
    const peta = new Map<string, string[]>()
    for (const b of baris ?? []) {
      if (b?.id) peta.set(b.id, Array.isArray(b.photos) ? b.photos : [])
    }
    return peta
  },
}

export function fieldApi(): FieldApi {
  return (window as { __fieldApiMock?: FieldApi }).__fieldApiMock ?? realApi
}

// ── Link publik ──────────────────────────────────────────────────────────────
// Jalur pendek; bentuk lamanya tetap dilayani, lihat lib/tautanPendek.ts.
export function laporLink(token: string): string { return tautanPublik('lapor', token, window.location.origin) }
export function progresLink(token: string): string { return tautanPublik('progress', token, window.location.origin) }
export function waShare(message: string): string { return `https://wa.me/?text=${encodeURIComponent(message)}` }

// ── Google Drive webhook (Apps Script) ───────────────────────────────────────
const DRIVE_KEY = 'propfs-drive-webhook'
export function getDriveWebhook(): string {
  try { return localStorage.getItem(DRIVE_KEY) ?? '' } catch { return '' }
}
export function setDriveWebhook(url: string): void {
  try { localStorage.setItem(DRIVE_KEY, url.trim()) } catch { /* ignore */ }
}

/** Kirim satu foto ke Apps Script Web App (fire-and-forget, tidak memblok UI). */
export async function uploadToDrive(webhookUrl: string, file: { name: string; mimeType: string; base64Data: string; folder?: string }): Promise<void> {
  if (!webhookUrl) return
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 20000)
  try {
    await fetch(webhookUrl, {
      method: 'POST',
      signal: ctrl.signal,
      // Apps Script Web App menerima text/plain agar tanpa preflight CORS
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ name: file.name, mimeType: file.mimeType, data: file.base64Data, folder: file.folder ?? '' }),
    })
  } catch (e) {
    console.warn('[Drive] upload gagal:', e)
  } finally { clearTimeout(timer) }
}
