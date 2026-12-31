// ============================================================
// Upah dari Absensi Tukang → Buku Pengeluaran (Realisasi Biaya)
//
// Absensi Tukang sudah menghitung berapa hari tiap tukang bekerja di proyek
// ini dan berapa upahnya. Tanpa jembatan ini angkanya harus diketik ulang di
// Realisasi Biaya — dan baru di sana ia masuk ke Laba Rugi.
//
// DITAWARKAN, BUKAN DIMASUKKAN SENDIRI (sama dengan PanelDariProcurement):
// upah minggu itu bisa sudah diketik manual. Yang ditolak otomatis hanya yang
// PASTI sama — baris yang dulu dibuat dari periode & tukang yang sama
// (penandanya di nomor nota). Catatan upah lain di periode yang sama
// ditunjukkan supaya diperiksa, bukan disembunyikan.
//
// Hanya MENAMBAH baris. Tidak ada catatan absensi maupun biaya yang diubah.
// ============================================================
import type { RealisasiEntry } from './ai-realisasi.ts'
import type { RekapPeriode } from './absensiTukang.ts'
import { kunciPekerja } from './absensiPekerja.ts'

/** Penanda di nomor nota — dari sinilah baris yang sudah pernah dicatat dikenali. */
export function notaAbsensi(dari: string, sampai: string): string {
  return `ABSENSI ${dari} s/d ${sampai}`
}

export interface BarisUpah {
  kunci: string
  nama: string
  peran: string
  hok: number
  upahHarian: number
  upah: number
}

export interface UsulUpah {
  nota: string
  /** Siap dicatat. */
  baris: BarisUpah[]
  /** Sudah pernah dicatat dari periode yang sama. */
  sudah: Array<{ nama: string; jumlah: number }>
  /** Tidak bisa dihitung otomatis — harus dicatat manual. */
  dilewati: Array<{ nama: string; hok: number; alasan: string }>
  /** Catatan upah lain (bukan dari absensi) yang tanggalnya di periode ini. */
  upahLain: { jumlah: number; total: number }
  total: number
}

const bulatHok = (n: number) => Math.round(n * 100) / 100

export function usulUpahDariAbsensi(
  rekap: RekapPeriode, logIds: string[], entries: RealisasiEntry[] | null | undefined,
): UsulUpah {
  const nota = notaAbsensi(rekap.dari, rekap.sampai)
  const ids = new Set(logIds)
  const upahEntri = (entries ?? []).filter(e => e?.tipe === 'upah')
  const sudahKunci = new Map<string, number>()
  for (const e of upahEntri) {
    if (e.nomorNota !== nota) continue
    const k = kunciPekerja(e.namaTukang ?? '')
    if (k) sudahKunci.set(k, (sudahKunci.get(k) ?? 0) + (Number(e.jumlah) || 0))
  }

  const hasil: UsulUpah = { nota, baris: [], sudah: [], dilewati: [], upahLain: { jumlah: 0, total: 0 }, total: 0 }
  for (const t of rekap.tukang) {
    const sini = t.perProyek.filter(p => ids.has(p.log_id))
    const hok = sini.reduce((s, p) => s + p.hok, 0)
    if (hok <= 0) continue
    const k = kunciPekerja(t.nama)
    if (k && sudahKunci.has(k)) { hasil.sudah.push({ nama: t.nama, jumlah: sudahKunci.get(k)! }); continue }
    if (t.jenis === 'borongan') {
      hasil.dilewati.push({ nama: t.nama, hok, alasan: 'Borongan — upahnya per pekerjaan, catat manual.' })
      continue
    }
    if (!(t.upahHarian > 0)) {
      hasil.dilewati.push({
        nama: t.nama, hok,
        alasan: t.belumTerdaftar ? 'Belum terdaftar di Data Tukang.' : 'Upah harian belum diisi di Data Tukang.',
      })
      continue
    }
    const upah = sini.reduce((s, p) => s + (p.upah ?? 0), 0)
    hasil.baris.push({ kunci: t.kunci, nama: t.nama, peran: t.peran, hok: bulatHok(hok), upahHarian: t.upahHarian, upah })
    hasil.total += upah
  }
  hasil.baris.sort((a, b) => b.upah - a.upah || a.nama.localeCompare(b.nama, 'id-ID'))

  for (const e of upahEntri) {
    if (e.nomorNota === nota) continue
    if (e.tanggal >= rekap.dari && e.tanggal <= rekap.sampai) {
      hasil.upahLain.jumlah += 1
      hasil.upahLain.total += Number(e.jumlah) || 0
    }
  }
  return hasil
}

/** Baris Buku Pengeluaran dari usulan. Tanggalnya akhir periode, tidak melewati hari ini. */
export function entriUpahAbsensi(
  usul: UsulUpah, sampai: string, hariIni: string, buatId: () => string,
): RealisasiEntry[] {
  const tanggal = sampai > hariIni ? hariIni : sampai
  return usul.baris.map(b => ({
    id: buatId(),
    tipe: 'upah' as const,
    tanggal,
    namaTukang: b.nama,
    jenisKerja: b.peran || undefined,
    jumlahOrang: 1,
    hariKerja: b.hok,
    upahHarian: b.upahHarian,
    nomorNota: usul.nota,
    keterangan: `Upah ${b.nama} dari Absensi Tukang (${usul.nota.replace('ABSENSI ', '')})`,
    kategori: 'upah',
    jumlah: b.upah,
    status: '✅ Dicatat',
  }))
}
