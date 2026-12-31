// ============================================================
// Upah dari Absensi Tukang → Buku Pengeluaran.
// Yang dijaga: tidak tercatat dua kali, borongan & upah kosong tidak ditebak,
// hanya proyek ini, dan tidak ada catatan lama yang diubah.
// ============================================================
import { readFileSync } from 'node:fs'
import { bacaTukang, rekapPeriode } from '../src/lib/absensiTukang.ts'
import { notaAbsensi, usulUpahDariAbsensi, entriUpahAbsensi } from '../src/lib/upahKeRealisasi.ts'

let ok = 0
const assert = (c, m) => { if (!c) { console.error('GAGAL:', m); process.exit(1) } ok++ }
const baca = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

const T = bacaTukang([
  { id: 'yono', nama: 'Pak Yono', peran: 'Tukang batu', jenis: 'harian', upah_harian: 150000, aktif: true },
  { id: 'mario', nama: 'Mario', peran: 'Kenek', jenis: 'harian', upah_harian: 120000, aktif: true },
  { id: 'adi', nama: 'Adi', jenis: 'borongan', upah_harian: 0, aktif: true },
  { id: 'joko', nama: 'Joko', jenis: 'harian', upah_harian: 0, aktif: true },
])
const c = o => ({ laporan_id: 'r', sumber: 'absensi_harian', pelapor: 'Budi', dibuat: '2026-11-20T10:00:00Z', peran: '', lembur: 0,
  proyek: o.log_id === 'noble' ? 'Noble Cove' : 'Ruko Pak Soni', ...o })
const cat = [
  c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'yono', nama: 'Yono', status: 'hadir' }),
  c({ tanggal: '2026-11-17', log_id: 'ruko', pekerja: 'yono', nama: 'Yono', status: 'setengah' }),
  c({ tanggal: '2026-11-17', log_id: 'noble', pekerja: 'yono', nama: 'Yono', status: 'setengah' }),
  c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'hadir' }),
  c({ tanggal: '2026-11-16', log_id: 'noble', pekerja: 'mario', nama: 'Mario', status: 'hadir' }), // ganda → ½ di Ruko
  c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'adi', nama: 'Adi', status: 'hadir' }),
  c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'joko', nama: 'Joko', status: 'hadir' }),
  c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: null, nama: 'Orang Baru', status: 'hadir' }),
  c({ tanggal: '2026-11-18', log_id: 'noble', pekerja: 'yono', nama: 'Yono', status: 'hadir' }), // proyek lain
]
const R = rekapPeriode(cat, T, '2026-11-16', '2026-11-22')

{
  const u = usulUpahDariAbsensi(R, ['ruko'], [])
  assert(u.nota === notaAbsensi('2026-11-16', '2026-11-22') && u.nota === 'ABSENSI 2026-11-16 s/d 2026-11-22', 'penanda periode di nomor nota')
  const yono = u.baris.find(b => b.nama === 'Pak Yono'), mario = u.baris.find(b => b.nama === 'Mario')
  assert(yono.hok === 1.5 && yono.upah === 225000, 'Yono di Ruko: 1 + ½ hari; hari di Noble Cove tidak ikut')
  assert(mario.hok === 0.5 && mario.upah === 60000, 'hari ganda dihitung ½ di tiap proyek (aturan lintas proyek)')
  assert(u.total === 285000 && u.baris.length === 2, 'total hanya baris yang bisa dihitung')
  assert(u.dilewati.map(d => d.nama).sort().join() === 'Adi,Joko,Orang Baru', 'borongan, upah kosong, belum terdaftar: dicatat manual')
  assert(/Borongan/.test(u.dilewati.find(d => d.nama === 'Adi').alasan) && /belum diisi/.test(u.dilewati.find(d => d.nama === 'Joko').alasan)
    && /Belum terdaftar/.test(u.dilewati.find(d => d.nama === 'Orang Baru').alasan), 'alasannya jelas')

  const e = entriUpahAbsensi(u, '2026-11-22', '2026-11-20', (() => { let i = 0; return () => `id${++i}` })())
  assert(e.length === 2 && e.every(x => x.tipe === 'upah' && x.kategori === 'upah' && x.nomorNota === u.nota), 'baris upah berpenanda')
  assert(e.every(x => x.tanggal === '2026-11-20'), 'tanggal tidak melewati hari ini')
  assert(entriUpahAbsensi(u, '2026-11-22', '2026-12-01', () => 'x')[0].tanggal === '2026-11-22', 'periode lewat: tanggal akhir periode')
  const ey = e.find(x => x.namaTukang === 'Pak Yono')
  assert(ey.hariKerja === 1.5 && ey.upahHarian === 150000 && ey.jumlah === 225000 && ey.jumlahOrang === 1, 'rincian upah terisi')
  assert(new Set(e.map(x => x.id)).size === 2, 'id unik')

  // Sudah dicatat → tidak ditawarkan lagi; ejaan nama berbeda tetap dikenali.
  const lagi = usulUpahDariAbsensi(R, ['ruko'], [...e, { ...e[0], id: 'z', namaTukang: 'pak yono' }])
  assert(lagi.baris.length === 0 && lagi.sudah.length === 2, 'periode yang sama tidak bisa dicatat dua kali')
  // Satu dihapus pengguna → hanya yang itu ditawarkan lagi.
  const sebagian = usulUpahDariAbsensi(R, ['ruko'], [e.find(x => x.namaTukang === 'Mario')])
  assert(sebagian.baris.map(b => b.nama).join() === 'Pak Yono' && sebagian.sudah.length === 1, 'yang belum saja yang ditawarkan')
  // Upah manual di periode sama → diperingatkan, tidak ditolak.
  const manual = usulUpahDariAbsensi(R, ['ruko'], [{ id: 'm', tipe: 'upah', tanggal: '2026-11-21', namaTukang: 'Mandor', jumlah: 900000, keterangan: '', kategori: 'upah', status: '' },
    { id: 'm2', tipe: 'upah', tanggal: '2026-11-30', jumlah: 1, keterangan: '', kategori: 'upah', status: '' },
    { id: 'm3', tipe: 'material', tanggal: '2026-11-21', jumlah: 5, keterangan: '', kategori: 'bangunan', status: '' }])
  assert(manual.upahLain.jumlah === 1 && manual.upahLain.total === 900000 && manual.baris.length === 2, 'upah manual di periode ini diperingatkan')
  // Proyek tanpa buku / periode lain.
  assert(usulUpahDariAbsensi(R, [], []).baris.length === 0, 'tanpa buku proyek: tidak ada usulan')
  assert(usulUpahDariAbsensi(rekapPeriode(cat, T, '2026-11-23', '2026-11-29'), ['ruko'], []).baris.length === 0, 'minggu tanpa absensi kosong')
}

// ── Panelnya hanya menambah, dan buku tanpa nama proyek tidak ikut ──
{
  const panel = baca('src/components/cost/PanelDariAbsensi.tsx')
  assert(/onCatat\(baris\)/.test(panel) && !/deleteRealisasiEntry|updateRealisasiEntry|\.simpan\(/.test(panel), 'panel hanya menambah baris')
  assert(/bukuMilikProyek\(\{ project_name: p\.nama \}, namaProyek\)/.test(panel) && /if \(!namaProyek\.trim\(\)\)/.test(panel), 'hanya buku yang namanya sama dengan proyek')
  assert(/<PanelDariAbsensi namaProyek=/.test(baca('src/components/cost/TabRealisasiBiaya.tsx')), 'panel terpasang di Realisasi Biaya')
}

console.log(`upah-ke-realisasi: ${ok} pemeriksaan lolos`)
