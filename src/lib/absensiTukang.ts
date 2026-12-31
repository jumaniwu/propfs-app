// ============================================================
// PropFS — Absensi tukang LINTAS PROYEK
//
// Tukang tidak menetap di satu proyek. Hari ini Pak Yono di Ruko Pak Soni,
// besok di Noble Cove, lusa kembali lagi. Absensi yang terikat ke satu buku
// proyek memaksa orangnya didaftarkan di setiap buku, atau "dipindahkan" —
// dan menjawab "minggu ini Pak Yono kerja di mana saja, berapa hari, berapa
// upahnya" berarti membuka setiap proyek satu per satu.
//
// Di sini sebaliknya: SATU daftar tukang, dan setiap hari tiap tukang
// dipilihkan proyeknya. Penyimpanannya tetap ke laporan harian proyek
// masing-masing (lihat migration_tukang_tunggal.sql), jadi rekap per proyek
// yang sudah ada tetap berlaku apa adanya.
//
// Modul murni: tanpa DOM, tanpa jaringan, bisa diuji langsung di Node.
// ============================================================

import { hokStatus, kunciPekerja, type StatusHadir } from './absensiPekerja.ts'
import { awalMinggu, akhirMinggu, type JenisUpah } from './pekerjaLapangan.ts'

// ── Bentuk data ─────────────────────────────────────────────────────────────

/** Satu orang, untuk seluruh perusahaan (tabel `pekerja`). */
export interface Tukang {
  id: string
  nama: string
  peran: string
  no_hp: string
  jenis: JenisUpah
  upah_harian: number
  foto: string
  aktif: boolean
  catatan: string
  /** Terisi bila data ini sudah digabung ke data lain (orang yang sama). */
  digabung_ke?: string | null
  created_at?: string
}

/** Buku laporan proyek — tempat absensinya disimpan. */
export interface ProyekAbsen { id: string; nama: string }

/** Satu baris dari absensi_perusahaan(): satu tukang, satu proyek, satu hari. */
export interface CatatanAbsen {
  tanggal: string
  log_id: string
  proyek: string
  laporan_id: string
  /** 'absensi_harian' = diisi lewat layar ini; 'laporan' = dikirim mandor. */
  sumber: string
  pelapor: string
  dibuat: string
  /** Id orangnya (tabel `pekerja`); null untuk nama yang belum terdaftar. */
  pekerja: string | null
  nama: string
  peran: string
  status: string
  lembur: number
}

/** Satu baris isian di layar absen: satu tukang di satu proyek. */
export interface IsianHarian {
  kunci: string
  pekerja: string
  log_id: string
  status: StatusHadir | ''
  lembur: number
  /** Terisi dari absensi yang dikirim mandor, bukan dari layar ini. */
  dariMandor?: boolean
}

const teks = (v: unknown) => String(v ?? '').trim()
const angka = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
const STATUS_SAH = ['hadir', 'setengah', 'izin', 'alpa']

export function bacaTukang(mentah: unknown): Tukang[] {
  return (Array.isArray(mentah) ? mentah : [])
    .filter(x => x && typeof x === 'object' && teks((x as Tukang).id) && teks((x as Tukang).nama))
    .map(x => {
      const t = x as Partial<Tukang>
      return {
        id: teks(t.id), nama: teks(t.nama), peran: teks(t.peran), no_hp: teks(t.no_hp),
        jenis: t.jenis === 'borongan' ? 'borongan' : 'harian',
        upah_harian: Math.max(0, angka(t.upah_harian)), foto: teks(t.foto),
        aktif: t.aktif !== false, catatan: teks(t.catatan),
        digabung_ke: t.digabung_ke ? teks(t.digabung_ke) : null, created_at: t.created_at,
      }
    })
}

export function bacaCatatan(mentah: unknown): CatatanAbsen[] {
  return (Array.isArray(mentah) ? mentah : [])
    .filter(x => x && typeof x === 'object')
    .map(x => {
      const c = x as Partial<CatatanAbsen>
      return {
        tanggal: teks(c.tanggal).slice(0, 10), log_id: teks(c.log_id), proyek: teks(c.proyek),
        laporan_id: teks(c.laporan_id), sumber: teks(c.sumber) || 'laporan', pelapor: teks(c.pelapor),
        dibuat: teks(c.dibuat), pekerja: teks(c.pekerja) || null, nama: teks(c.nama), peran: teks(c.peran),
        status: teks(c.status).toLowerCase(), lembur: Math.max(0, angka(c.lembur)),
      }
    })
    .filter(c => c.tanggal && c.log_id && c.nama)
}

/** Tukang yang ditawarkan di absen: aktif, bukan data yang sudah digabung. */
export function tukangAktif(daftar: Tukang[] | null | undefined): Tukang[] {
  return (daftar ?? [])
    .filter(t => t.aktif && !t.digabung_ke)
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID'))
}

/** Kunci orang di rekap: id orangnya, atau namanya bila belum terdaftar. */
export function kunciOrang(c: Pick<CatatanAbsen, 'pekerja' | 'nama'>): string {
  return c.pekerja ? `p:${c.pekerja}` : `n:${kunciPekerja(c.nama)}`
}

// ── Isian hari ini ──────────────────────────────────────────────────────────

/** Tanggal sehari sebelumnya, YYYY-MM-DD, tanpa bergeser zona waktu. */
export function hariSebelum(tanggal: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(teks(tanggal))
  if (!m) return ''
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1))
  return d.toISOString().slice(0, 10)
}

/**
 * Proyek terakhir seorang tukang SEBELUM tanggal ini — usulan bawaan.
 *
 * Kebanyakan tukang bekerja di proyek yang sama beberapa hari berturut-turut;
 * mengusulkan proyek kemarin membuat absen harian tinggal mengetuk "Hadir".
 */
export function proyekTerakhir(
  catatan: CatatanAbsen[] | null | undefined, pekerja: string, sebelum: string,
): string {
  const c = (catatan ?? [])
    .filter(x => x.pekerja === pekerja && x.tanggal < sebelum && hokStatus(x.status) > 0)
    .sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.dibuat.localeCompare(a.dibuat))[0]
  return c?.log_id ?? ''
}

let urut = 0
const kunciBaru = (p: string) => `${p}#${++urut}`

/**
 * Isian awal layar absen untuk sebuah tanggal.
 *
 * Yang SUDAH tercatat lewat layar ini dimuat apa adanya (bisa disunting).
 * Bila belum ada, absensi yang dikirim mandor di tanggal itu dipakai sebagai
 * usulan — ditandai, supaya jelas dari mana asalnya. Selebihnya kosong,
 * dengan proyek terakhir orang itu sebagai usulan.
 */
export function isianAwal(
  tukang: Tukang[], catatan: CatatanAbsen[] | null | undefined, tanggal: string,
  proyekSah: ProyekAbsen[] = [],
): IsianHarian[] {
  const sah = new Set(proyekSah.map(p => p.id))
  const hariIni = (catatan ?? []).filter(c => c.tanggal === tanggal && c.pekerja)
  const hasil: IsianHarian[] = []
  for (const t of tukangAktif(tukang)) {
    const milik = hariIni.filter(c => c.pekerja === t.id)
    const sistem = milik.filter(c => c.sumber === 'absensi_harian')
    const pakai = sistem.length ? sistem : milik.filter(c => c.sumber !== 'absensi_harian')
    // Satu baris per proyek; yang terbaru menang bila satu proyek tercatat dua kali.
    const perProyek = new Map<string, CatatanAbsen>()
    for (const c of [...pakai].sort((a, b) => b.dibuat.localeCompare(a.dibuat))) {
      if (!perProyek.has(c.log_id)) perProyek.set(c.log_id, c)
    }
    if (perProyek.size) {
      for (const c of perProyek.values()) {
        hasil.push({
          kunci: kunciBaru(t.id), pekerja: t.id, log_id: c.log_id,
          status: (STATUS_SAH.includes(c.status) ? c.status : '') as StatusHadir | '',
          lembur: c.lembur, dariMandor: !sistem.length,
        })
      }
    } else {
      const usul = proyekTerakhir(catatan, t.id, tanggal)
      hasil.push({
        kunci: kunciBaru(t.id), pekerja: t.id,
        log_id: usul && (sah.size === 0 || sah.has(usul)) ? usul : '',
        status: '', lembur: 0,
      })
    }
  }
  return hasil
}

/** Yang tercatat lewat layar ini di sebuah tanggal — untuk tahu siapa yang harus dihapus. */
export function sudahTercatat(catatan: CatatanAbsen[] | null | undefined, tanggal: string): Set<string> {
  return new Set((catatan ?? [])
    .filter(c => c.tanggal === tanggal && c.sumber === 'absensi_harian' && c.pekerja)
    .map(c => c.pekerja as string))
}

/**
 * Salin penempatan hari kerja sebelumnya (paling jauh 7 hari ke belakang).
 *
 * Yang kemarin di satu proyek disalin sebagai "hadir" di proyek itu —
 * setengah hari kemarin tidak berarti setengah hari lagi hari ini. Yang
 * kemarin dibagi ke beberapa proyek disalin persis pembagiannya. Bila
 * kemarin tercatat lebih dari satu hari kerja (dua pencatat), hanya catatan
 * terbarunya yang disalin. Tukang yang hari ini SUDAH diisi tidak disentuh.
 */
export function salinHariSebelumnya(
  isian: IsianHarian[], catatan: CatatanAbsen[] | null | undefined, tanggal: string,
): { isian: IsianHarian[]; dari: string } {
  const masuk = (catatan ?? []).filter(c => c.pekerja && hokStatus(c.status) > 0)
  let dari = ''
  let t = tanggal
  for (let i = 0; i < 7 && !dari; i++) {
    t = hariSebelum(t)
    if (masuk.some(c => c.tanggal === t)) dari = t
  }
  if (!dari) return { isian, dari: '' }

  // Kemarin, per orang: satu catatan per proyek, yang terbaru.
  const kemarin = new Map<string, CatatanAbsen[]>()
  for (const c of masuk.filter(x => x.tanggal === dari).sort((a, b) => b.dibuat.localeCompare(a.dibuat))) {
    const rs = kemarin.get(c.pekerja as string) ?? []
    if (!rs.some(x => x.log_id === c.log_id)) rs.push(c)
    kemarin.set(c.pekerja as string, rs)
  }

  const hasil: IsianHarian[] = []
  const selesai = new Set<string>()
  for (const r of isian) {
    if (selesai.has(r.pekerja)) continue
    selesai.add(r.pekerja)
    const milik = isian.filter(x => x.pekerja === r.pekerja)
    const kc = kemarin.get(r.pekerja)
    if (!kc?.length || milik.some(x => x.status)) { hasil.push(...milik); continue }
    const total = kc.reduce((s, c) => s + hokStatus(c.status), 0)
    const salin = kc.length > 1 && total <= 1
      ? kc.map(c => ({ log_id: c.log_id, status: c.status as StatusHadir }))
      : [{ log_id: kc[0].log_id, status: 'hadir' as StatusHadir }]
    hasil.push(...salin.map(x => ({ kunci: kunciBaru(r.pekerja), pekerja: r.pekerja, lembur: 0, ...x })))
  }
  return { isian: hasil, dari }
}

/** Tambah baris kedua untuk tukang yang hari itu bekerja di dua proyek. */
export function tambahProyekKedua(isian: IsianHarian[], kunci: string): IsianHarian[] {
  const i = isian.findIndex(r => r.kunci === kunci)
  if (i < 0) return isian
  const asal = isian[i]
  const baru: IsianHarian = { kunci: kunciBaru(asal.pekerja), pekerja: asal.pekerja, log_id: '', status: 'setengah', lembur: 0 }
  const hasil = [...isian]
  hasil[i] = { ...asal, status: asal.status === 'hadir' || !asal.status ? 'setengah' : asal.status }
  hasil.splice(i + 1, 0, baru)
  return hasil
}

export interface BarisKiriman {
  pekerja: string
  log_id?: string
  status: StatusHadir | ''
  lembur?: number
}

export interface Kiriman { boleh: boolean; alasan: string; baris: BarisKiriman[] }

/**
 * Susun kiriman ke absensi_harian_simpan, dan periksa dulu.
 *
 * Tukang yang statusnya dikosongkan padahal sudah tercatat lewat layar ini
 * DIKIRIM dengan status kosong — itu perintah menghapus catatannya. Tukang
 * yang dari awal kosong tidak dikirim sama sekali.
 *
 * `mandor`: tukang yang hari itu dicatat hadir oleh mandor (lihat
 * mandorHariIni). Bila kantor mengosongkannya, ia dicatat tidak hadir di
 * proyek itu — tanpa itu catatan mandor diam-diam tetap dihitung.
 */
export function susunKiriman(
  isian: IsianHarian[], tercatat: Set<string>, namaTukang: (id: string) => string = id => id,
  mandor: Map<string, string> = new Map(),
): Kiriman {
  const baris: BarisKiriman[] = []
  const perOrang = new Map<string, IsianHarian[]>()
  for (const r of isian) {
    if (!perOrang.has(r.pekerja)) perOrang.set(r.pekerja, [])
    perOrang.get(r.pekerja)!.push(r)
  }
  for (const [pekerja, rs] of perOrang) {
    const terisi = rs.filter(r => r.status)
    const nama = namaTukang(pekerja)
    for (const r of terisi) {
      if (!r.log_id) return { boleh: false, alasan: `Pilih proyek untuk ${nama}.`, baris: [] }
    }
    const proyek = terisi.map(r => r.log_id)
    if (new Set(proyek).size !== proyek.length) {
      return { boleh: false, alasan: `${nama} tercatat dua kali di proyek yang sama.`, baris: [] }
    }
    const hok = terisi.reduce((s, r) => s + hokStatus(r.status), 0)
    if (hok > 1) {
      return { boleh: false, alasan: `${nama} lebih dari 1 hari kerja — pakai ½ hari bila di dua proyek.`, baris: [] }
    }
    if (terisi.length) {
      for (const r of terisi) {
        baris.push({ pekerja, log_id: r.log_id, status: r.status, lembur: Math.min(12, Math.max(0, angka(r.lembur))) })
      }
    } else if (mandor.has(pekerja)) {
      // Mandor mencatatnya hadir, kantor mengosongkannya: dicatat TIDAK HADIR
      // di proyek itu. Laporan mandor tetap utuh; catatan kantor yang dihitung.
      baris.push({ pekerja, log_id: mandor.get(pekerja), status: 'alpa' })
    } else if (tercatat.has(pekerja)) {
      baris.push({ pekerja, status: '' })
    }
  }
  if (!baris.length) return { boleh: false, alasan: 'Belum ada tukang yang diabsen.', baris: [] }
  return { boleh: true, alasan: '', baris }
}

export interface RingkasHarian {
  tukang: number
  hok: number
  perProyek: Array<{ log_id: string; nama: string; tukang: number; hok: number }>
  izin: number
  alpa: number
  belum: number
}

export function ringkasIsian(isian: IsianHarian[], proyek: ProyekAbsen[]): RingkasHarian {
  const nama = new Map(proyek.map(p => [p.id, p.nama]))
  const orang = new Set<string>()
  const per = new Map<string, { log_id: string; nama: string; tukang: Set<string>; hok: number }>()
  let izin = 0, alpa = 0
  const semua = new Set(isian.map(r => r.pekerja))
  for (const r of isian) {
    if (!r.status) continue
    orang.add(r.pekerja)
    if (r.status === 'izin') izin++
    if (r.status === 'alpa') alpa++
    if (!r.log_id) continue
    const p = per.get(r.log_id) ?? { log_id: r.log_id, nama: nama.get(r.log_id) ?? 'Proyek', tukang: new Set(), hok: 0 }
    if (hokStatus(r.status) > 0) p.tukang.add(r.pekerja)
    p.hok += hokStatus(r.status)
    per.set(r.log_id, p)
  }
  const perProyek = [...per.values()]
    .map(p => ({ log_id: p.log_id, nama: p.nama, tukang: p.tukang.size, hok: p.hok }))
    .filter(p => p.tukang > 0)
    .sort((a, b) => b.tukang - a.tukang || a.nama.localeCompare(b.nama, 'id-ID'))
  return {
    tukang: orang.size, hok: perProyek.reduce((s, p) => s + p.hok, 0), perProyek, izin, alpa,
    belum: [...semua].filter(p => !orang.has(p)).length,
  }
}

export function kalimatRingkas(r: RingkasHarian): string {
  if (!r.tukang) return 'Belum ada yang diabsen.'
  const bagian = [`${r.tukang} tukang`]
  if (r.perProyek.length) bagian.push(`di ${r.perProyek.length} proyek`)
  if (r.izin) bagian.push(`${r.izin} izin`)
  if (r.alpa) bagian.push(`${r.alpa} alpa`)
  if (r.belum) bagian.push(`${r.belum} belum diabsen`)
  return bagian.join(' · ')
}

// ── Absen per proyek: masuk ke proyek, pilih siapa yang hadir ─────────────
//
// Cara kerja di lapangan: buka proyeknya, ketuk nama-nama yang ada di sana.
// Yang tidak dipilih berarti tidak hadir DI PROYEK ITU. Setiap tukang tetap
// paling banyak satu hari kerja: memilih orang yang sudah tercatat di proyek
// lain berarti MEMINDAHKANNYA ke sini (paling sering: salinan kemarin yang
// ternyata hari ini pindah lokasi).

export interface KeadaanDiProyek {
  /** Barisnya di proyek ini bila ia dipilih (hadir / ½ hari), selain itu null. */
  di: IsianHarian | null
  /** Izin/alpa yang tercatat di proyek ini. */
  tidakHadir: StatusHadir | ''
  /** Tempat lain ia tercatat hari ini. */
  lain: Array<{ log_id: string; status: StatusHadir }>
}

export function keadaanDiProyek(isian: IsianHarian[], pekerja: string, logId: string): KeadaanDiProyek {
  const milik = isian.filter(r => r.pekerja === pekerja && r.status)
  const di = milik.find(r => r.log_id === logId && hokStatus(r.status) > 0) ?? null
  const sini = milik.find(r => r.log_id === logId && hokStatus(r.status) === 0)
  return {
    di,
    tidakHadir: di ? '' : ((sini?.status ?? '') as StatusHadir | ''),
    lain: milik.filter(r => r.log_id !== logId).map(r => ({ log_id: r.log_id, status: r.status as StatusHadir })),
  }
}

/**
 * Pilih seorang tukang sebagai hadir di proyek ini.
 *
 * Seluruh harinya menjadi satu baris di proyek ini; bila sebelumnya ia
 * tercatat di proyek lain, `dari` menyebut proyek-proyek itu supaya layar
 * bisa mengatakannya.
 */
export function pilihDiProyek(
  isian: IsianHarian[], pekerja: string, logId: string,
): { isian: IsianHarian[]; dari: string[] } {
  const milik = isian.filter(r => r.pekerja === pekerja)
  if (!milik.length || !logId) return { isian, dari: [] }
  const tetap = milik.find(r => r.log_id === logId) ?? milik[0]
  const dari = milik.filter(r => r.log_id !== logId && hokStatus(r.status) > 0).map(r => r.log_id)
  const sudahDiSini = tetap.log_id === logId && hokStatus(tetap.status) > 0
  const baru: IsianHarian = {
    ...tetap, log_id: logId, dariMandor: false,
    status: sudahDiSini ? tetap.status : 'hadir',
    lembur: tetap.log_id === logId ? tetap.lembur : 0,
  }
  const hasil: IsianHarian[] = []
  for (const r of isian) {
    if (r.pekerja !== pekerja) hasil.push(r)
    else if (r.kunci === tetap.kunci) hasil.push(baru)
  }
  return { isian: hasil, dari }
}

/** Batalkan pilihan: tidak hadir di proyek ini. Catatannya di proyek lain tidak disentuh. */
export function lepasDariProyek(isian: IsianHarian[], pekerja: string, logId: string): IsianHarian[] {
  const milik = isian.filter(r => r.pekerja === pekerja)
  const lain = milik.filter(r => r.log_id !== logId)
  const hasil: IsianHarian[] = []
  for (const r of isian) {
    if (r.pekerja !== pekerja) { hasil.push(r); continue }
    if (r.log_id !== logId) { hasil.push({ ...r, dariMandor: false }); continue }
    // Satu-satunya barisnya: dikosongkan, proyeknya tetap sebagai usulan.
    if (!lain.length) hasil.push({ ...r, status: '', lembur: 0, dariMandor: false })
  }
  return hasil
}

/** Siapa yang dicatat hadir oleh MANDOR di tanggal ini, dan di proyek mana (yang terbaru). */
export function mandorHariIni(catatan: CatatanAbsen[] | null | undefined, tanggal: string): Map<string, string> {
  const hasil = new Map<string, string>()
  const urut = (catatan ?? [])
    .filter(c => c.tanggal === tanggal && c.pekerja && c.sumber !== 'absensi_harian' && hokStatus(c.status) > 0)
    .sort((a, b) => b.dibuat.localeCompare(a.dibuat))
  for (const c of urut) if (!hasil.has(c.pekerja as string)) hasil.set(c.pekerja as string, c.log_id)
  return hasil
}

/**
 * "Yang kemarin di sini": pilih tukang yang pada hari kerja terakhir proyek
 * ini (paling jauh 7 hari) bekerja di sini — kecuali yang hari ini sudah
 * tercatat di mana pun.
 */
export function salinKemarinDiProyek(
  isian: IsianHarian[], catatan: CatatanAbsen[] | null | undefined, tanggal: string, logId: string,
): { isian: IsianHarian[]; dari: string; jumlah: number } {
  const di = (catatan ?? []).filter(c => c.log_id === logId && c.pekerja && hokStatus(c.status) > 0)
  let dari = ''
  let t = tanggal
  for (let i = 0; i < 7 && !dari; i++) {
    t = hariSebelum(t)
    if (di.some(c => c.tanggal === t)) dari = t
  }
  if (!dari) return { isian, dari: '', jumlah: 0 }
  const orang = new Set(di.filter(c => c.tanggal === dari).map(c => c.pekerja as string))
  let hasil = isian
  let jumlah = 0
  for (const p of orang) {
    const milik = hasil.filter(r => r.pekerja === p)
    if (!milik.length || milik.some(r => r.status)) continue
    hasil = pilihDiProyek(hasil, p, logId).isian
    jumlah++
  }
  return { isian: hasil, dari, jumlah }
}

// ── Rekap lintas proyek ─────────────────────────────────────────────────────

export interface HariTukang {
  tanggal: string
  proyek: Array<{ log_id: string; nama: string; status: string; hok: number }>
  hok: number
  /** Tercatat lebih dari 1 hari kerja di tanggal itu — biasanya dua pencatat. */
  ganda: boolean
}

export interface RekapTukang {
  kunci: string
  pekerja: string | null
  nama: string
  peran: string
  jenis: JenisUpah
  upahHarian: number
  hok: number
  hadir: number
  setengah: number
  izin: number
  alpa: number
  jamLembur: number
  /** HOK per proyek — dasar membebankan upahnya ke biaya proyek. */
  perProyek: Array<{ log_id: string; nama: string; hok: number; upah: number | null }>
  hari: HariTukang[]
  /** null untuk borongan — null BUKAN nol (lihat pekerjaLapangan.ts). */
  upah: number | null
  /** Belum terdaftar di data tukang: namanya ada di absensi, orangnya tidak. */
  belumTerdaftar: boolean
  hariGanda: number
}

export interface RekapPeriode {
  dari: string
  sampai: string
  tukang: RekapTukang[]
  proyek: Array<{ log_id: string; nama: string; hok: number; tukang: number; upah: number }>
  totalHok: number
  totalUpah: number
  upahBelumDiisi: number
  hariGanda: number
}

/**
 * Rekap per tukang dan per proyek untuk satu rentang tanggal.
 *
 * SATU ORANG, SATU PROYEK, SATU TANGGAL, SATU HITUNGAN: dua catatan untuk
 * tukang yang sama di proyek & tanggal yang sama (mandor dan kantor sama-sama
 * mencatat) dihitung sekali — yang TERBARU yang dipakai.
 *
 * Di proyek BERBEDA pada tanggal yang sama, hitungannya dijumlah — setengah
 * hari di sini dan setengah di sana. Bila jumlahnya melebihi satu hari kerja,
 * yang hampir pasti terjadi adalah dua pencatat yang tidak saling tahu: hari
 * itu tetap dihitung SATU hari, dibagi rata ke proyek-proyeknya, dan
 * ditandai supaya diperiksa. Membayar dua hari untuk satu hari adalah
 * kesalahan yang paling mahal di rekap ini.
 *
 * KOREKSI KANTOR JADI PEGANGAN: bila hari seorang tukang sudah disimpan
 * lewat layar Absensi Tukang, catatan itulah yang dihitung untuk hari itu.
 * Laporan mandor di hari yang sama tetap tersimpan apa adanya — hanya tidak
 * ikut dihitung lagi. Tanpa aturan ini, memindahkan Yono dari Ruko (catatan
 * mandor) ke Noble Cove (koreksi kantor) terbaca sebagai dua tempat sekaligus.
 */
/** Dua catatan untuk orang-tanggal-proyek yang sama: koreksi kantor dulu, lalu yang terbaru. */
function menang(a: CatatanAbsen, b: CatatanAbsen): boolean {
  const ka = a.sumber === 'absensi_harian', kb = b.sumber === 'absensi_harian'
  return ka !== kb ? ka : a.dibuat > b.dibuat
}

export function rekapPeriode(
  catatan: CatatanAbsen[] | null | undefined, tukang: Tukang[] | null | undefined,
  dari: string, sampai: string,
): RekapPeriode {
  const orang = new Map((tukang ?? []).map(t => [t.id, t]))
  const terbaru = new Map<string, CatatanAbsen>()   // orang|tanggal|proyek
  for (const c of catatan ?? []) {
    if (c.tanggal < dari || c.tanggal > sampai) continue
    if (!STATUS_SAH.includes(c.status)) continue
    // Data yang sudah digabung dibaca sebagai orang tujuannya.
    const tujuan = c.pekerja && orang.get(c.pekerja)?.digabung_ke
    const cc = tujuan ? { ...c, pekerja: tujuan } : c
    const k = `${kunciOrang(cc)}|${cc.tanggal}|${cc.log_id}`
    const ada = terbaru.get(k)
    if (!ada || menang(cc, ada)) terbaru.set(k, cc)
  }

  const per = new Map<string, { info: CatatanAbsen; hari: Map<string, CatatanAbsen[]> }>()
  for (const c of terbaru.values()) {
    const k = kunciOrang(c)
    const r = per.get(k) ?? { info: c, hari: new Map() }
    if (!r.hari.has(c.tanggal)) r.hari.set(c.tanggal, [])
    r.hari.get(c.tanggal)!.push(c)
    per.set(k, r)
  }
  for (const { hari } of per.values()) {
    for (const [tanggal, cs] of hari) {
      const kantor = cs.filter(c => c.sumber === 'absensi_harian')
      if (kantor.length && kantor.length < cs.length) hari.set(tanggal, kantor)
    }
  }

  const hasil: RekapTukang[] = []
  for (const [kunci, { info, hari }] of per) {
    const t = info.pekerja ? orang.get(info.pekerja) : undefined
    const jenis: JenisUpah = t?.jenis ?? 'harian'
    const upahHarian = t?.upah_harian ?? 0
    const r: RekapTukang = {
      kunci, pekerja: info.pekerja, nama: t?.nama ?? info.nama, peran: t?.peran || info.peran,
      jenis, upahHarian, hok: 0, hadir: 0, setengah: 0, izin: 0, alpa: 0, jamLembur: 0,
      perProyek: [], hari: [], upah: null, belumTerdaftar: !t, hariGanda: 0,
    }
    const proyek = new Map<string, { log_id: string; nama: string; hok: number }>()
    for (const [tanggal, cs] of [...hari].sort((a, b) => b[0].localeCompare(a[0]))) {
      const mentah = cs.reduce((s, c) => s + hokStatus(c.status), 0)
      const ganda = mentah > 1
      const skala = ganda ? 1 / mentah : 1
      const h: HariTukang = { tanggal, proyek: [], hok: 0, ganda }
      for (const c of cs.sort((a, b) => a.proyek.localeCompare(b.proyek, 'id-ID'))) {
        const hok = hokStatus(c.status) * skala
        h.proyek.push({ log_id: c.log_id, nama: c.proyek, status: c.status, hok })
        h.hok += hok
        r.jamLembur += c.lembur
        const p = proyek.get(c.log_id) ?? { log_id: c.log_id, nama: c.proyek, hok: 0 }
        p.hok += hok
        proyek.set(c.log_id, p)
      }
      r.hok += h.hok
      // Dihitung per HARI, bukan per catatan: ½ + ½ di dua proyek adalah
      // satu hari hadir — bukan "2 × ½ hari", yang terbaca dua setengah hari.
      if (h.hok >= 1) r.hadir += 1
      else if (h.hok > 0) r.setengah += 1
      else if (cs.some(c => c.status === 'izin')) r.izin += 1
      else r.alpa += 1
      if (ganda) r.hariGanda += 1
      r.hari.push(h)
    }
    r.upah = jenis === 'borongan' ? null : Math.round(r.hok * upahHarian)
    r.perProyek = [...proyek.values()]
      .sort((a, b) => b.hok - a.hok || a.nama.localeCompare(b.nama, 'id-ID'))
      .map(p => ({ ...p, upah: jenis === 'borongan' ? null : Math.round(p.hok * upahHarian) }))
    // Sisa pembulatan masuk ke proyek terbesar, supaya jumlah per proyek = upah tukang.
    if (r.upah !== null && r.perProyek.length) {
      const selisih = r.upah - r.perProyek.reduce((s, p) => s + (p.upah ?? 0), 0)
      if (selisih) r.perProyek[0].upah = (r.perProyek[0].upah ?? 0) + selisih
    }
    hasil.push(r)
  }
  hasil.sort((a, b) => b.hok - a.hok || a.nama.localeCompare(b.nama, 'id-ID'))

  const proyek = new Map<string, { log_id: string; nama: string; hok: number; tukang: Set<string>; upah: number }>()
  for (const r of hasil) {
    for (const p of r.perProyek) {
      const x = proyek.get(p.log_id) ?? { log_id: p.log_id, nama: p.nama, hok: 0, tukang: new Set<string>(), upah: 0 }
      x.hok += p.hok
      if (p.hok > 0) x.tukang.add(r.kunci)
      x.upah += p.upah ?? 0
      proyek.set(p.log_id, x)
    }
  }
  return {
    dari, sampai, tukang: hasil,
    proyek: [...proyek.values()]
      .map(p => ({ log_id: p.log_id, nama: p.nama, hok: p.hok, tukang: p.tukang.size, upah: p.upah }))
      .sort((a, b) => b.hok - a.hok || a.nama.localeCompare(b.nama, 'id-ID')),
    totalHok: hasil.reduce((s, r) => s + r.hok, 0),
    totalUpah: hasil.reduce((s, r) => s + (r.upah ?? 0), 0),
    upahBelumDiisi: hasil.filter(r => r.jenis === 'harian' && r.hok > 0 && !(r.upahHarian > 0)).length,
    hariGanda: hasil.reduce((s, r) => s + r.hariGanda, 0),
  }
}

// ── Ganda lintas proyek, dilihat dari SATU proyek ──────────────────────────

export interface GandaDiProyek {
  kunci: string
  nama: string
  upahHarian: number
  jenis: JenisUpah
  hari: Array<{ tanggal: string; proyekLain: string[]; hokTercatat: number; hokDihitung: number }>
  /** HOK yang tercatat di proyek ini pada hari-hari ganda. */
  hokTercatat: number
  /** HOK proyek ini menurut aturan lintas proyek (satu hari dibagi rata). */
  hokDihitung: number
  /** Kelebihan upah bila dibayar dari rekap proyek ini saja; null untuk borongan. */
  selisihUpah: number | null
}

/**
 * Tukang yang di hari yang sama juga tercatat di proyek LAIN sampai melebihi
 * satu hari kerja — dilihat dari satu buku laporan.
 *
 * Rekap per proyek hanya membaca bukunya sendiri, jadi tidak bisa tahu bahwa
 * Yono yang dicatat sehari penuh di sini juga dicatat sehari penuh oleh mandor
 * proyek lain. Rekap Absensi Tukang menghitung hari itu SATU hari dibagi rata;
 * fungsi ini memakai aturan yang sama (rekapPeriode) lalu mengembalikan
 * selisihnya untuk proyek ini, supaya rekap per proyek bisa memperingatkan
 * sebelum upahnya dibayar dua kali. Tidak mengubah catatan apa pun.
 */
export function gandaDiProyek(
  catatan: CatatanAbsen[] | null | undefined, tukang: Tukang[] | null | undefined,
  logId: string, dari: string, sampai: string,
): GandaDiProyek[] {
  const r = rekapPeriode(catatan, tukang, dari, sampai)
  const hasil: GandaDiProyek[] = []
  for (const t of r.tukang) {
    const hari: GandaDiProyek['hari'] = []
    for (const h of t.hari) {
      if (!h.ganda) continue
      const sini = h.proyek.filter(p => p.log_id === logId)
      if (!sini.length) continue
      const lain = [...new Set(h.proyek.filter(p => p.log_id !== logId).map(p => p.nama))]
      if (!lain.length) continue
      hari.push({
        tanggal: h.tanggal,
        proyekLain: lain,
        hokTercatat: sini.reduce((s, p) => s + hokStatus(p.status), 0),
        hokDihitung: sini.reduce((s, p) => s + p.hok, 0),
      })
    }
    if (!hari.length) continue
    hari.sort((a, b) => a.tanggal.localeCompare(b.tanggal))
    const hokTercatat = hari.reduce((s, h) => s + h.hokTercatat, 0)
    const hokDihitung = hari.reduce((s, h) => s + h.hokDihitung, 0)
    hasil.push({
      kunci: t.kunci, nama: t.nama, upahHarian: t.upahHarian, jenis: t.jenis,
      hari, hokTercatat, hokDihitung,
      selisihUpah: t.jenis === 'borongan' ? null : Math.round((hokTercatat - hokDihitung) * t.upahHarian),
    })
  }
  return hasil.sort((a, b) => (b.hokTercatat - b.hokDihitung) - (a.hokTercatat - a.hokDihitung)
    || a.nama.localeCompare(b.nama, 'id-ID'))
}

/** Rentang yang diperiksa: 3 bulan terakhir dari absensi terbaru buku ini. */
export function rentangPeriksaGanda(tanggal: string[]): { dari: string; sampai: string } | null {
  const ada = tanggal.map(t => String(t ?? '').slice(0, 10)).filter(t => /^\d{4}-\d{2}-\d{2}$/.test(t)).sort()
  if (!ada.length) return null
  const sampai = ada[ada.length - 1]
  const d = new Date(`${sampai}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 92)
  const batas = d.toISOString().slice(0, 10)
  return { dari: ada[0] > batas ? ada[0] : batas, sampai }
}

// ── Periode ─────────────────────────────────────────────────────────────────

export type JenisPeriode = 'minggu' | 'bulan'

/** Rentang periode yang memuat sebuah tanggal. Minggu: Senin–Minggu. */
export function rentangPeriode(jenis: JenisPeriode, tanggal: string): { dari: string; sampai: string } {
  if (jenis === 'minggu') {
    const a = awalMinggu(tanggal)
    return { dari: a, sampai: akhirMinggu(a) }
  }
  const m = /^(\d{4})-(\d{2})/.exec(teks(tanggal))
  if (!m) return { dari: '', sampai: '' }
  const akhir = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate()
  return { dari: `${m[1]}-${m[2]}-01`, sampai: `${m[1]}-${m[2]}-${String(akhir).padStart(2, '0')}` }
}

/** Geser periode ke depan (+1) atau ke belakang (−1). */
export function geserPeriode(jenis: JenisPeriode, dari: string, arah: 1 | -1): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(teks(dari))
  if (!m) return dari
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])))
  if (jenis === 'minggu') d.setUTCDate(d.getUTCDate() + 7 * arah)
  else d.setUTCMonth(d.getUTCMonth() + arah, 1)
  return d.toISOString().slice(0, 10)
}

/** Data tukang yang tampaknya orang yang sama: kunci nama (tanpa gelar) sama. */
export function calonGanda(daftar: Tukang[] | null | undefined): Tukang[][] {
  const kel = new Map<string, Tukang[]>()
  for (const t of (daftar ?? []).filter(x => !x.digabung_ke)) {
    const k = kunciPekerja(t.nama)
    if (!k) continue
    kel.set(k, [...(kel.get(k) ?? []), t])
  }
  return [...kel.values()].filter(g => g.length > 1)
}
