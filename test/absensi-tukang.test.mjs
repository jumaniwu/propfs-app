// ============================================================
// Absensi tukang lintas proyek: satu daftar tukang, proyek dipilih tiap hari.
//
// Yang diuji di sini adalah keadaan yang membuat rekap upah salah:
//   - tukang tercatat dua kali di hari yang sama (mandor & kantor) → dibayar dua kali;
//   - koreksi proyek yang meninggalkan catatan lama;
//   - setengah hari di dua proyek yang harus tetap dihitung SATU hari;
//   - absensi lama yang hanya berisi nama, dan data yang sudah digabung.
// ============================================================
import { readFileSync } from 'node:fs'
import {
  bacaTukang, bacaCatatan, tukangAktif, kunciOrang, hariSebelum, proyekTerakhir, isianAwal,
  sudahTercatat, salinHariSebelumnya, tambahProyekKedua, susunKiriman, ringkasIsian,
  keadaanDiProyek, pilihDiProyek, lepasDariProyek, mandorHariIni, salinKemarinDiProyek,
  kalimatRingkas, rekapPeriode, rentangPeriode, geserPeriode, calonGanda, gandaDiProyek, rentangPeriksaGanda,
} from '../src/lib/absensiTukang.ts'

let ok = 0
const assert = (c, m) => { if (!c) { console.error('GAGAL:', m); process.exit(1) } ok++ }
const baca = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

const T = bacaTukang([
  { id: 'yono', nama: 'Pak Yono', peran: 'Tukang batu', jenis: 'harian', upah_harian: 150000, aktif: true },
  { id: 'mario', nama: 'Mario', peran: 'Kenek', jenis: 'harian', upah_harian: 120000, aktif: true },
  { id: 'adi', nama: 'Adi', peran: 'Las', jenis: 'borongan', upah_harian: 0, aktif: true },
  { id: 'joko', nama: 'Joko', jenis: 'harian', upah_harian: 0, aktif: true },
  { id: 'lama', nama: 'Udin', aktif: false },
  { id: 'yono2', nama: 'Yono', aktif: false, digabung_ke: 'yono' },
  { nama: 'tanpa id' }, null, 'x',
])
const P = [{ id: 'ruko', nama: 'Ruko Pak Soni' }, { id: 'noble', nama: 'Noble Cove' }]
const c = (o) => ({ laporan_id: 'r', sumber: 'absensi_harian', pelapor: 'Budi', dibuat: '2026-11-20T10:00:00Z', peran: '', lembur: 0, proyek: o.log_id === 'noble' ? 'Noble Cove' : 'Ruko Pak Soni', ...o })

// ── 1. Membaca data ──────────────────────────────────────────────────
{
  assert(T.length === 6, 'baris rusak dibuang')
  assert(T.find(t => t.id === 'adi').jenis === 'borongan' && T.find(t => t.id === 'mario').jenis === 'harian', 'jenis upah terbaca')
  assert(tukangAktif(T).map(t => t.id).join() === 'adi,joko,mario,yono', 'yang ditawarkan: aktif & belum digabung, urut nama')
  const cat = bacaCatatan([{ tanggal: '2026-11-20T00:00:00', log_id: 'ruko', nama: 'Yono', status: 'HADIR', lembur: '2' }, { tanggal: '', log_id: 'x', nama: 'a' }])
  assert(cat.length === 1 && cat[0].tanggal === '2026-11-20' && cat[0].status === 'hadir' && cat[0].lembur === 2 && cat[0].pekerja === null, 'catatan dirapikan')
  assert(kunciOrang({ pekerja: 'yono', nama: 'x' }) === 'p:yono' && kunciOrang({ pekerja: null, nama: 'Pak Tono' }) === 'n:tono', 'kunci orang: id, atau nama tanpa gelar')
  assert(hariSebelum('2026-12-01') === '2026-11-30' && hariSebelum('2027-01-01') === '2026-12-31' && hariSebelum('x') === '', 'hari sebelumnya tanpa geser zona waktu')
}

// ── 2. Isian awal & usulan proyek ────────────────────────────────────
{
  const cat = [
    c({ tanggal: '2026-11-19', log_id: 'ruko', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir' }),
    c({ tanggal: '2026-11-20', log_id: 'noble', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir' }),
    c({ tanggal: '2026-11-20', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'izin' }),
    c({ tanggal: '2026-11-21', log_id: 'ruko', pekerja: 'adi', nama: 'Adi', status: 'setengah', sumber: 'laporan', pelapor: 'Mandor' }),
  ]
  assert(proyekTerakhir(cat, 'yono', '2026-11-21') === 'noble', 'usulan = proyek terakhir yang benar-benar dimasuki')
  assert(proyekTerakhir(cat, 'mario', '2026-11-21') === '', 'izin bukan tempat kerja — tidak diusulkan')

  const isi = isianAwal(T, cat, '2026-11-21', P)
  const y = isi.find(r => r.pekerja === 'yono')
  assert(y.log_id === 'noble' && y.status === '', 'Yono: proyek kemarin diusulkan, status belum diisi')
  const a = isi.find(r => r.pekerja === 'adi')
  assert(a.log_id === 'ruko' && a.status === 'setengah' && a.dariMandor, 'Adi: memakai absensi mandor hari itu, ditandai')
  assert(isi.length === 4 && !isi.some(r => r.pekerja === 'lama' || r.pekerja === 'yono2'), 'yang nonaktif & digabung tidak ditawarkan')

  const isi20 = isianAwal(T, cat, '2026-11-20', P)
  assert(isi20.find(r => r.pekerja === 'yono').status === 'hadir' && !isi20.find(r => r.pekerja === 'yono').dariMandor, 'yang sudah tercatat dimuat apa adanya')
  assert([...sudahTercatat(cat, '2026-11-20')].sort().join() === 'mario,yono', 'yang sudah tercatat lewat layar ini dikenali')

  const proyekHilang = isianAwal(T, cat, '2026-11-21', [{ id: 'ruko', nama: 'Ruko' }])
  assert(proyekHilang.find(r => r.pekerja === 'yono').log_id === '', 'usulan proyek yang sudah tidak ada dibuang')

  const { isian: salin, dari } = salinHariSebelumnya(isianAwal(T, cat, '2026-11-22', P), cat, '2026-11-22')
  assert(dari === '2026-11-21', 'menyalin dari hari kerja terakhir')
  assert(salin.find(r => r.pekerja === 'adi').status === 'hadir' && salin.find(r => r.pekerja === 'adi').log_id === 'ruko', 'yang masuk kemarin disalin sebagai hadir di proyek yang sama')
  const manual = isianAwal(T, cat, '2026-11-22', P).map(r => r.pekerja === 'adi' ? { ...r, status: 'izin', log_id: 'noble' } : r)
  assert(salinHariSebelumnya(manual, cat, '2026-11-22').isian.find(r => r.pekerja === 'adi').status === 'izin', 'isian yang sudah diubah tangan tidak ditimpa')
  assert(salinHariSebelumnya(isianAwal(T, [], '2026-11-22', P), [], '2026-11-22').dari === '', 'tanpa riwayat: tidak ada yang disalin')
  const bagi = [
    c({ tanggal: '2026-11-21', log_id: 'ruko', pekerja: 'yono', nama: 'Pak Yono', status: 'setengah' }),
    c({ tanggal: '2026-11-21', log_id: 'noble', pekerja: 'yono', nama: 'Pak Yono', status: 'setengah' }),
    c({ tanggal: '2026-11-21', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'hadir', dibuat: '2026-11-21T08:00:00Z' }),
    c({ tanggal: '2026-11-21', log_id: 'noble', pekerja: 'mario', nama: 'Mario', status: 'hadir', dibuat: '2026-11-21T09:00:00Z' }),
  ]
  const sb = salinHariSebelumnya(isianAwal(T, bagi, '2026-11-22', P), bagi, '2026-11-22').isian
  const sy = sb.filter(r => r.pekerja === 'yono')
  assert(sy.length === 2 && sy.every(r => r.status === 'setengah') && sy.map(r => r.log_id).sort().join() === 'noble,ruko',
    'kemarin ½ + ½ di dua proyek: disalin persis')
  const sm = sb.filter(r => r.pekerja === 'mario')
  assert(sm.length === 1 && sm[0].log_id === 'noble' && sm[0].status === 'hadir', 'kemarin tercatat ganda: hanya yang terbaru disalin')
  assert(susunKiriman(sb, new Set(), id => id).boleh, 'hasil salinan langsung bisa disimpan')
  assert(sb.filter(r => r.pekerja === 'adi').length === 1 && !sb.find(r => r.pekerja === 'adi').status, 'yang kemarin tidak masuk tetap kosong')
}

// ── 3. Kiriman ───────────────────────────────────────────────────────
{
  const nama = id => T.find(t => t.id === id)?.nama ?? id
  const isi = [
    { kunci: 'a', pekerja: 'yono', log_id: 'ruko', status: 'hadir', lembur: 2 },
    { kunci: 'b', pekerja: 'mario', log_id: '', status: '', lembur: 0 },
    { kunci: 'c', pekerja: 'adi', log_id: 'noble', status: 'alpa', lembur: 0 },
  ]
  let k = susunKiriman(isi, new Set(['mario']), nama)
  assert(k.boleh && k.baris.length === 3, 'tiga baris dikirim')
  assert(k.baris.find(b => b.pekerja === 'mario').status === '', 'yang dikosongkan padahal sudah tercatat → perintah hapus')
  assert(k.baris.find(b => b.pekerja === 'yono').lembur === 2, 'lembur ikut')
  k = susunKiriman(isi, new Set(), nama)
  assert(k.baris.length === 2 && !k.baris.some(b => b.pekerja === 'mario'), 'yang kosong dari awal tidak dikirim')

  k = susunKiriman([{ kunci: 'a', pekerja: 'yono', log_id: '', status: 'hadir', lembur: 0 }], new Set(), nama)
  assert(!k.boleh && /Pilih proyek untuk Pak Yono/.test(k.alasan), 'hadir tanpa proyek ditolak, orangnya disebut')

  const dua = tambahProyekKedua([{ kunci: 'a', pekerja: 'yono', log_id: 'ruko', status: 'hadir', lembur: 0 }], 'a')
  assert(dua.length === 2 && dua[0].status === 'setengah' && dua[1].status === 'setengah' && dua[1].log_id === '', 'proyek kedua: keduanya jadi ½ hari')
  k = susunKiriman([{ ...dua[0] }, { ...dua[1], log_id: 'noble' }], new Set(), nama)
  assert(k.boleh && k.baris.length === 2, 'setengah hari di dua proyek diterima')
  k = susunKiriman([{ ...dua[0], status: 'hadir' }, { ...dua[1], log_id: 'noble' }], new Set(), nama)
  assert(!k.boleh && /lebih dari 1 hari/.test(k.alasan), 'lebih dari satu hari kerja ditolak')
  k = susunKiriman([{ ...dua[0] }, { ...dua[1], log_id: 'ruko' }], new Set(), nama)
  assert(!k.boleh && /dua kali di proyek yang sama/.test(k.alasan), 'dua kali di proyek yang sama ditolak')
  assert(!susunKiriman([], new Set(), nama).boleh, 'tidak ada yang diabsen: tidak dikirim')
  k = susunKiriman([{ kunci: 'a', pekerja: 'yono', log_id: 'ruko', status: 'hadir', lembur: 40 }], new Set(), nama)
  assert(k.baris[0].lembur === 12, 'lembur dibatasi 12 jam')

  const r = ringkasIsian(isi, P)
  assert(r.tukang === 2 && r.perProyek.length === 1 && r.perProyek[0].nama === 'Ruko Pak Soni' && r.alpa === 1 && r.belum === 1, 'ringkasan hari ini')
  assert(kalimatRingkas(r) === '2 tukang · di 1 proyek · 1 alpa · 1 belum diabsen', 'kalimat ringkasan')
  assert(kalimatRingkas(ringkasIsian([], P)) === 'Belum ada yang diabsen.', 'kalimat saat kosong')
}

// ── 3b. Absen per proyek: masuk ke proyek, pilih siapa yang hadir ─────
{
  const nama = id => T.find(t => t.id === id)?.nama ?? id
  const awal = isianAwal(T, [], '2026-11-23', P)   // semua kosong
  let isi = awal
  for (const id of ['yono', 'mario']) isi = pilihDiProyek(isi, id, 'ruko').isian
  isi = pilihDiProyek(isi, 'adi', 'noble').isian
  assert(keadaanDiProyek(isi, 'yono', 'ruko').di?.status === 'hadir', 'dipilih di Ruko = hadir di Ruko')
  assert(keadaanDiProyek(isi, 'adi', 'ruko').di === null && keadaanDiProyek(isi, 'adi', 'ruko').lain[0].log_id === 'noble',
    'dari layar Ruko: Adi terlihat sedang di Noble Cove')
  assert(keadaanDiProyek(isi, 'joko', 'ruko').di === null && keadaanDiProyek(isi, 'joko', 'ruko').lain.length === 0, 'Joko belum di mana pun')
  let k = susunKiriman(isi, new Set(), nama)
  assert(k.boleh && k.baris.length === 3 && !k.baris.some(b => b.pekerja === 'joko'), 'yang tidak dipilih tidak dicatat apa pun')

  // Memilih orang yang sudah di proyek lain = memindahkannya.
  const pindah = pilihDiProyek(isi, 'adi', 'ruko')
  assert(pindah.dari.join() === 'noble', 'pindah: proyek asal disebut')
  assert(pindah.isian.filter(r => r.pekerja === 'adi').length === 1 && keadaanDiProyek(pindah.isian, 'adi', 'ruko').di,
    'Adi kini hanya di Ruko — tidak tercatat dua tempat')
  assert(susunKiriman(pindah.isian, new Set(), nama).boleh, 'hasil pindah langsung bisa disimpan')

  // Memilih ulang yang sudah dipilih: status & lembur tidak direset.
  const atur = isi.map(r => r.pekerja === 'yono' ? { ...r, status: 'setengah', lembur: 2 } : r)
  const ulang = pilihDiProyek(atur, 'yono', 'ruko').isian.find(r => r.pekerja === 'yono')
  assert(ulang.status === 'setengah' && ulang.lembur === 2, 'pilih ulang tidak mengubah ½ hari & lembur')

  // Lepas pilihan.
  const lepas = lepasDariProyek(isi, 'mario', 'ruko')
  assert(lepas.filter(r => r.pekerja === 'mario').length === 1 && !lepas.find(r => r.pekerja === 'mario').status, 'dilepas: tidak hadir di Ruko')
  const dua = tambahProyekKedua(isi, isi.find(r => r.pekerja === 'yono').kunci).map(r => r.pekerja === 'yono' && !r.log_id ? { ...r, log_id: 'noble' } : r)
  const lepasDua = lepasDariProyek(dua, 'yono', 'ruko')
  assert(lepasDua.filter(r => r.pekerja === 'yono').length === 1 && lepasDua.find(r => r.pekerja === 'yono').log_id === 'noble',
    '½ di dua proyek, dilepas dari Ruko: ½ di Noble Cove tetap')
  const sudah = susunKiriman(lepas, new Set(['mario']), nama)
  assert(sudah.baris.find(b => b.pekerja === 'mario')?.status === '', 'yang dilepas padahal sudah tersimpan → catatannya dihapus')

  // Dicatat mandor, dilepas kantor → dicatat tidak hadir di proyek mandor.
  const cat = [c({ tanggal: '2026-11-23', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'hadir', sumber: 'laporan', pelapor: 'Mandor' })]
  const m = mandorHariIni(cat, '2026-11-23')
  assert(m.get('mario') === 'ruko' && !m.has('yono'), 'catatan mandor hari ini dikenali')
  const dariMandor = isianAwal(T, cat, '2026-11-23', P)
  assert(keadaanDiProyek(dariMandor, 'mario', 'ruko').di?.dariMandor, 'yang dicatat mandor muncul terpilih, bertanda')
  const lepasMandor = lepasDariProyek(dariMandor, 'mario', 'ruko')
  const km = susunKiriman(lepasMandor.filter(r => !r.dariMandor), new Set(), nama, m)
  assert(km.baris.length === 1 && km.baris[0].status === 'alpa' && km.baris[0].log_id === 'ruko',
    'dilepas kantor → dicatat tidak hadir; tanpa ini catatan mandor tetap dihitung')
  assert(!susunKiriman(dariMandor.filter(r => !r.dariMandor), new Set(), nama, m).boleh, 'catatan mandor yang tidak disentuh tidak dikirim ulang')

  // "Yang kemarin di sini".
  const kemarin = [
    c({ tanggal: '2026-11-21', log_id: 'ruko', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir' }),
    c({ tanggal: '2026-11-21', log_id: 'ruko', pekerja: 'joko', nama: 'Joko', status: 'setengah' }),
    c({ tanggal: '2026-11-21', log_id: 'noble', pekerja: 'mario', nama: 'Mario', status: 'hadir' }),
  ]
  const hariIni = pilihDiProyek(isianAwal(T, kemarin, '2026-11-23', P), 'joko', 'noble').isian
  const sk = salinKemarinDiProyek(hariIni, kemarin, '2026-11-23', 'ruko')
  assert(sk.dari === '2026-11-21' && sk.jumlah === 1, 'hari kerja terakhir Ruko ditemukan; satu orang dipilih')
  assert(keadaanDiProyek(sk.isian, 'yono', 'ruko').di && keadaanDiProyek(sk.isian, 'joko', 'noble').di && !keadaanDiProyek(sk.isian, 'mario', 'ruko').di,
    'Yono dipilih; Joko yang hari ini sudah di Noble tidak ditarik; Mario (kemarin di Noble) tidak ikut')
  const sn = salinKemarinDiProyek(hariIni, kemarin, '2026-11-23', 'noble')
  assert(sn.jumlah === 1 && keadaanDiProyek(sn.isian, 'mario', 'noble').di, 'di Noble: Mario (kemarin di sana, hari ini belum ditempatkan) dipilih')
}

// ── 4. Rekap lintas proyek ───────────────────────────────────────────
{
  const cat = [
    // Yono: Senin di Ruko, Selasa di Noble, Rabu ½ Ruko + ½ Noble.
    c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir', lembur: 2 }),
    c({ tanggal: '2026-11-17', log_id: 'noble', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir' }),
    c({ tanggal: '2026-11-18', log_id: 'ruko', pekerja: 'yono', nama: 'Pak Yono', status: 'setengah' }),
    c({ tanggal: '2026-11-18', log_id: 'noble', pekerja: 'yono', nama: 'Pak Yono', status: 'setengah' }),
    // Kamis: mandor & kantor sama-sama mencatat Yono di Ruko → sekali.
    c({ tanggal: '2026-11-19', log_id: 'ruko', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir', sumber: 'laporan', dibuat: '2026-11-19T08:00:00Z' }),
    c({ tanggal: '2026-11-19', log_id: 'ruko', pekerja: 'yono', nama: 'Pak Yono', status: 'setengah', dibuat: '2026-11-19T17:00:00Z' }),
    // Jumat: dua mandor menaruhnya di dua proyek sekaligus, masing-masing hadir → tetap 1 hari, ditandai.
    c({ tanggal: '2026-11-20', log_id: 'ruko', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir', sumber: 'laporan' }),
    c({ tanggal: '2026-11-20', log_id: 'noble', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir', sumber: 'laporan', pelapor: 'Mandor 2' }),
    // Data lama yang sudah digabung ke Yono.
    c({ tanggal: '2026-11-21', log_id: 'noble', pekerja: 'yono2', nama: 'Yono', status: 'hadir' }),
    // Mario, Adi borongan, Joko tanpa upah, Tono belum terdaftar (nama saja).
    c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'hadir' }),
    c({ tanggal: '2026-11-17', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'izin' }),
    c({ tanggal: '2026-11-16', log_id: 'noble', pekerja: 'adi', nama: 'Adi', status: 'hadir' }),
    c({ tanggal: '2026-11-16', log_id: 'noble', pekerja: 'joko', nama: 'Joko', status: 'hadir' }),
    c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: null, nama: 'Pak Tono', status: 'hadir', sumber: 'laporan' }),
    c({ tanggal: '2026-11-17', log_id: 'ruko', pekerja: null, nama: 'Tono', status: 'hadir', sumber: 'laporan' }),
    // Di luar periode.
    c({ tanggal: '2026-11-23', log_id: 'ruko', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir' }),
  ]
  const r = rekapPeriode(cat, T, '2026-11-16', '2026-11-22')
  const y = r.tukang.find(t => t.pekerja === 'yono')
  assert(y.hok === 5.5, `Yono: 1 + 1 + (½+½) + ½ (koreksi terbaru) + 1 (dua pencatat, tetap 1) + 1 (data gabungan) = 5,5 (dapat ${y.hok})`)
  assert(y.hari.length === 6 && y.hari[0].tanggal === '2026-11-21', 'riwayat harian, terbaru dulu')
  const jumat = y.hari.find(h => h.tanggal === '2026-11-20')
  assert(jumat.ganda && jumat.hok === 1 && jumat.proyek.every(p => p.hok === 0.5), 'tercatat di dua proyek sekaligus: 1 hari dibagi rata, ditandai')
  assert(y.hariGanda === 1, 'jumlah hari ganda dihitung')
  const kamis = y.hari.find(h => h.tanggal === '2026-11-19')
  assert(kamis.proyek.length === 1 && kamis.proyek[0].status === 'setengah', 'mandor & kantor di proyek sama: yang terbaru dipakai')
  const ruko = y.perProyek.find(p => p.log_id === 'ruko'), noble = y.perProyek.find(p => p.log_id === 'noble')
  assert(ruko.hok === 2.5 && noble.hok === 3, `per proyek: Ruko 2,5 · Noble 3 (dapat ${ruko.hok} · ${noble.hok})`)
  assert(y.upah === 825000 && ruko.upah + noble.upah === 825000, 'upah = 5,5 × 150.000, terbagi ke proyek tanpa selisih')
  assert(y.jamLembur === 2, 'lembur dijumlah')
  assert(y.hadir === 5 && y.setengah === 1 && y.izin === 0, `dihitung per hari: ½+½ di dua proyek = 1 hari hadir (dapat ${y.hadir} hadir, ${y.setengah} ½)`)

  const m = r.tukang.find(t => t.pekerja === 'mario')
  assert(m.hok === 1 && m.izin === 1 && m.upah === 120000, 'Mario: izin tidak dihitung hari kerja')
  const a = r.tukang.find(t => t.pekerja === 'adi')
  assert(a.upah === null && a.perProyek[0].upah === null, 'borongan: upah kosong, bukan nol')
  const tono = r.tukang.find(t => t.nama.includes('Tono'))
  assert(tono && tono.belumTerdaftar && tono.hok === 2 && tono.pekerja === null, 'nama yang belum terdaftar tetap direkap, ditandai')
  assert(r.upahBelumDiisi === 2, 'Joko & Tono: upah belum diisi (yang bekerja tanpa tarif)')

  assert(r.totalHok === 5.5 + 1 + 1 + 1 + 2, 'total hari kerja')
  assert(r.totalUpah === 825000 + 120000, 'total upah (borongan & tanpa tarif tidak ikut)')
  const pr = r.proyek.find(p => p.log_id === 'ruko')
  assert(pr.tukang === 3 && pr.hok === 2.5 + 1 + 2, 'rekap per proyek: Ruko 3 tukang (Yono, Mario, Tono)')
  assert(r.hariGanda === 1, 'hari ganda dilaporkan di tingkat periode')
  assert(!r.tukang.some(t => t.pekerja === 'yono2'), 'data yang digabung tidak muncul sebagai orang kedua')
  assert(rekapPeriode([], T, '2026-11-16', '2026-11-22').tukang.length === 0, 'periode kosong aman')

  // Koreksi kantor jadi pegangan: mandor mencatat Ruko, kantor memindahkan ke Noble.
  const pindah = [
    c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'hadir', sumber: 'laporan', pelapor: 'Mandor' }),
    c({ tanggal: '2026-11-16', log_id: 'noble', pekerja: 'mario', nama: 'Mario', status: 'hadir' }),
    // Hari berikutnya: mandor Ruko hadir; kantor membaginya ½ Ruko + ½ Noble.
    c({ tanggal: '2026-11-17', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'hadir', sumber: 'laporan', pelapor: 'Mandor' }),
    c({ tanggal: '2026-11-17', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'setengah' }),
    c({ tanggal: '2026-11-17', log_id: 'noble', pekerja: 'mario', nama: 'Mario', status: 'setengah' }),
    // Hari tanpa koreksi kantor: catatan mandor tetap dihitung.
    c({ tanggal: '2026-11-18', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'hadir', sumber: 'laporan', pelapor: 'Mandor' }),
  ]
  const rp = rekapPeriode(pindah, T, '2026-11-16', '2026-11-22').tukang[0]
  const sen = rp.hari.find(h => h.tanggal === '2026-11-16')
  assert(sen.proyek.length === 1 && sen.proyek[0].log_id === 'noble' && !sen.ganda, 'dipindah kantor ke Noble: dihitung di Noble saja, bukan ganda')
  const sel = rp.hari.find(h => h.tanggal === '2026-11-17')
  assert(sel.hok === 1 && sel.proyek.length === 2 && sel.proyek.every(p => p.hok === 0.5), 'dibagi kantor ½ + ½: pembagian kantor yang dipakai')
  assert(rp.hok === 3 && rp.hariGanda === 0, `tiga hari, tanpa ganda (dapat ${rp.hok}, ganda ${rp.hariGanda})`)
  assert(rp.perProyek.find(p => p.log_id === 'ruko').hok === 1.5 && rp.perProyek.find(p => p.log_id === 'noble').hok === 1.5, 'per proyek: Ruko 1,5 · Noble 1,5')
  const tiga = bacaTukang([{ id: 'x', nama: 'X', upah_harian: 125000, aktif: true }])
  const rt = rekapPeriode(['ruko', 'noble', 'gudang'].map(l => c({ tanggal: '2026-11-16', log_id: l, proyek: l, pekerja: 'x', nama: 'X', status: 'hadir' })), tiga, '2026-11-16', '2026-11-22')
  const xt = rt.tukang[0]
  assert(xt.hok === 1 && xt.upah === 125000 && xt.perProyek.reduce((s, p) => s + p.upah, 0) === 125000, 'dibagi tiga proyek: tanpa selisih pembulatan')
}

// ── 5. Periode & calon ganda ─────────────────────────────────────────
{
  const w = rentangPeriode('minggu', '2026-11-19')
  assert(w.dari === '2026-11-16' && w.sampai === '2026-11-22', 'minggu: Senin–Minggu')
  const b = rentangPeriode('bulan', '2026-02-10')
  assert(b.dari === '2026-02-01' && b.sampai === '2026-02-28', 'bulan Februari')
  assert(rentangPeriode('bulan', '2028-02-10').sampai === '2028-02-29', 'tahun kabisat')
  assert(geserPeriode('minggu', '2026-11-16', 1) === '2026-11-23' && geserPeriode('minggu', '2026-11-16', -1) === '2026-11-09', 'geser minggu')
  assert(geserPeriode('bulan', '2026-12-01', 1) === '2027-01-01' && geserPeriode('bulan', '2026-01-01', -1) === '2025-12-01', 'geser bulan lintas tahun')
  const g = calonGanda([...T, { ...T[1], id: 'mario2', nama: 'Pak Mario' }])
  assert(g.length === 1 && g[0].map(t => t.id).sort().join() === 'mario,mario2', 'calon data ganda: nama sama tanpa gelar')
}

// ── 6. Migrasi & layar ───────────────────────────────────────────────
{
  const sql = baca('supabase/migrations/migration_tukang_tunggal.sql')
  const kode = sql.split('\n').filter(b => !b.trim().startsWith('--')).join('\n')
  assert(/create table if not exists public\.pekerja/.test(kode) && /add column if not exists pekerja_id/.test(kode), 'tabel tukang & tautannya')
  assert(!/\b(drop\s+table|truncate|drop\s+column)\b/i.test(kode), 'tidak ada tabel/kolom yang dibuang')
  const hapus = kode.match(/delete\s+from[\s\S]*?;/gi) ?? []
  assert(hapus.length === 1 && /r\.sumber = 'absensi_harian'/.test(hapus[0]) && /r\.absensi = '\[\]'::jsonb/.test(hapus[0]),
    'satu-satunya DELETE: baris absensi buatan sistem yang sudah kosong')
  assert(/w\.id::text = \(e\.a->>'pekerja_id'\)/.test(kode), 'id di dalam JSON dibandingkan sebagai teks')
  assert(/'pemilik', 'manajemen', 'pm', 'pengawas'/.test(kode), 'yang boleh mengisi: peran yang menulis lapangan')
  assert(/where r\.sumber = 'absensi_harian'/.test(kode), 'koreksi hanya menyentuh catatan buatan sistem')
  assert(/migration_tukang_tunggal\.sql/.test(baca('supabase/migrations/CEK_MIGRASI.sql')), 'CEK_MIGRASI mengenalinya')

  // Data lama: dicadangkan, dijaga sidik jari, dipindahkan lengkap.
  assert(/create schema if not exists cadangan/.test(kode) && /revoke all on schema cadangan from anon, authenticated/.test(kode),
    'cadangan di schema tertutup dari aplikasi')
  assert(/cadangan\.field_workers_sebelum_tukang/.test(kode) && /cadangan\.absensi_sebelum_tukang/.test(kode), 'pekerja proyek & absensi dicadangkan')
  assert(kode.indexOf('propfs.sidik_pekerja') < kode.indexOf('insert into public.pekerja'), 'sidik jari diambil SEBELUM pemindahan')
  assert(/Migrasi DIBATALKAN, tidak ada yang berubah: data pekerja proyek lama berbeda/.test(kode)
    && /Migrasi DIBATALKAN, tidak ada yang berubah: absensi lama berbeda/.test(kode), 'berubah sedikit saja → migrasi batal')
  assert(/tidak tertaut ke data tukang/.test(kode), 'pekerja proyek yang tidak tertaut → migrasi batal')
  assert(/-- ── 4b\. Pindahkan nama yang hanya ada di absensi lama/.test(sql) && /terakhir >= current_date - 30/.test(kode),
    'nama dari absensi lama ikut dipindahkan; yang lama disimpan tidak aktif')
  assert(/add column if not exists nama_lain/.test(kode) && /trg_pekerja_catat_nama/.test(kode), 'nama lama diingat')
  assert(!/create unique index if not exists uq_field_reports_absensi_harian/.test(kode)
    && /drop index if exists public\.uq_field_reports_absensi_harian/.test(kode), 'tidak ada indeks unik yang menggagalkan gabung buku')
  assert(/pg_advisory_xact_lock/.test(kode), 'penyimpanan bersamaan di tanggal yang sama diantre')
  assert(/Jalankan dulu migration_pekerja_lapangan\.sql/.test(kode), 'prasyarat diperiksa dengan pesan yang jelas')
  assert(/and r\.kegiatan = '\["Absensi harian"\]'::jsonb/.test(kode) && /and r\.photos = '\[\]'::jsonb/.test(kode),
    'yang dibuang hanya baris kosong berbentuk persis buatan sistem')
}

// ── Ganda lintas proyek dilihat dari satu proyek (rekap Laporan Lapangan) ──
{
  const cat = [
    // Yono dicatat sehari penuh oleh dua mandor di dua proyek, dua hari.
    c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'yono', nama: 'Yono', status: 'hadir', sumber: 'laporan' }),
    c({ tanggal: '2026-11-16', log_id: 'noble', pekerja: 'yono', nama: 'Pak Yono', status: 'hadir', sumber: 'laporan' }),
    c({ tanggal: '2026-11-17', log_id: 'ruko', pekerja: 'yono', nama: 'Yono', status: 'hadir', sumber: 'laporan' }),
    c({ tanggal: '2026-11-17', log_id: 'noble', pekerja: 'yono', nama: 'Yono', status: 'setengah', sumber: 'laporan' }),
    // Hari biasa: hanya di Ruko → bukan ganda.
    c({ tanggal: '2026-11-18', log_id: 'ruko', pekerja: 'yono', nama: 'Yono', status: 'hadir', sumber: 'laporan' }),
    // ½ + ½ yang sah → bukan ganda.
    c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'mario', nama: 'Mario', status: 'setengah' }),
    c({ tanggal: '2026-11-16', log_id: 'noble', pekerja: 'mario', nama: 'Mario', status: 'setengah' }),
    // Borongan ganda: selisih upah null, bukan nol.
    c({ tanggal: '2026-11-16', log_id: 'ruko', pekerja: 'adi', nama: 'Adi', status: 'hadir', sumber: 'laporan' }),
    c({ tanggal: '2026-11-16', log_id: 'noble', pekerja: 'adi', nama: 'Adi', status: 'hadir', sumber: 'laporan' }),
  ]
  const g = gandaDiProyek(cat, T, 'ruko', '2026-11-16', '2026-11-22')
  const yono = g.find(x => x.kunci === 'p:yono')
  assert(g.length === 2 && !g.some(x => x.kunci === 'p:mario'), 'setengah + setengah yang sah tidak ditandai ganda')
  assert(yono.hari.map(h => h.tanggal).join() === '2026-11-16,2026-11-17' && yono.hari[0].proyekLain.join() === 'Noble Cove',
    'hari ganda & proyek lainnya tercantum; hari biasa tidak')
  assert(yono.hokTercatat === 2, 'di Ruko tercatat 2 hari pada hari-hari ganda')
  assert(Math.abs(yono.hokDihitung - (0.5 + 1 / 1.5)) < 1e-9, 'aturan lintas proyek: 1 hari dibagi rata (½ dan ⅔)')
  assert(yono.selisihUpah === Math.round((2 - (0.5 + 1 / 1.5)) * 150000), 'selisih upah = kelebihan bayar bila dari rekap proyek ini saja')
  assert(g.find(x => x.kunci === 'p:adi').selisihUpah === null, 'borongan: selisih upah null, bukan nol')
  // Dari sisi proyek lain, angkanya simetris dan tidak ada yang hilang.
  const n = gandaDiProyek(cat, T, 'noble', '2026-11-16', '2026-11-22').find(x => x.kunci === 'p:yono')
  assert(Math.abs(yono.hokDihitung + n.hokDihitung - 2) < 1e-9, 'jumlah kedua proyek = 2 hari, bukan 3,5')
  assert(gandaDiProyek(cat, T, 'gudang', '2026-11-16', '2026-11-22').length === 0, 'proyek tanpa catatan: tidak ada peringatan')
  assert(gandaDiProyek(null, null, 'ruko', '2026-11-16', '2026-11-22').length === 0, 'tanpa data aman')
  assert(gandaDiProyek(cat, T, 'ruko', '2026-11-20', '2026-11-22').length === 0, 'di luar periode tidak dihitung')
  const rg = rentangPeriksaGanda(['2026-12-20', '2026-01-02', '', 'x', '2026-11-30T08:00:00'])
  assert(rg.sampai === '2026-12-20' && rg.dari === '2026-09-19', 'rentang: 92 hari sebelum absensi terbaru')
  assert(rentangPeriksaGanda(['2026-12-10', '2026-12-20']).dari === '2026-12-10', 'buku baru: mulai dari absensi pertamanya')
  assert(rentangPeriksaGanda([]) === null && rentangPeriksaGanda(['']) === null, 'tanpa tanggal: tidak memeriksa')
  // Panel per proyek memakai fungsi ini, bukan menghitung sendiri, dan tidak menulis apa pun.
  const panel = baca('src/components/cost/PeringatanGandaProyek.tsx')
  assert(/gandaDiProyek\(/.test(panel) && !/simpan\(|ubahTukang|gabung\(/.test(panel), 'peringatan hanya membaca')
  assert(/<PeringatanGandaProyek logId=\{logId\}/.test(baca('src/components/cost/PanelRekapAbsensi.tsx')), 'rekap per proyek memasang peringatan')
}

console.log(`absensi-tukang: ${ok} pemeriksaan lolos`)
