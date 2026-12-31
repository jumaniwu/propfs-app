// ============================================================
// Buku pengeluaran yang tahu keadaan sebenarnya.
//
// Yang dijaga paling keras di sini adalah BIAYA GANDA. Satu nota yang terhitung
// dua kali ikut ke laba rugi, ke neraca, dan ke perbandingan terhadap RAB —
// dan tidak ada yang menyadarinya sampai seseorang menghitung ulang dengan
// tangan. Karena itu setiap jalan yang bisa melahirkan baris kembar diuji di
// sini, bukan hanya jalan yang benar.
//
// Yang kedua: label "Lunas" yang menempel pada nota yang KELIRU. Itu lebih
// berbahaya daripada tidak ada label — orang berhenti menagih hutang yang
// sebenarnya masih berjalan.
// ============================================================
import {
  doUntukEntri, statusEntri, catatanBayar, penerimaanBelumTercatat,
  barisDariSuratJalan, ringkasUsul, barisDariPoKantor, poKantorBelumTercatat, poBelumJadiBiaya,
} from '../src/lib/sinkronRealisasi.ts'

let ok = 0
const assert = (c, m) => { if (!c) { console.error('GAGAL:', m); process.exit(1) } ok++ }

const PO = {
  id: 'po-1', nomor: 'PO/007/08/2026', vendor_nama: 'Global Bangunan Seraya',
  tanggal: '2026-08-01', total: 5_053_000,
  items: [
    { nama: 'Triplek 9mm Jambi', satuan: 'Lbr', qty: 31, harga: 163_000, subtotal: 5_053_000 },
  ],
}
const PO2 = {
  id: 'po-2', nomor: 'PO/008/08/2026', vendor_nama: 'Global Bangunan Seraya',
  tanggal: '2026-08-03', total: 1_200_000,
  items: [{ nama: 'Paku Kayu 3"', satuan: 'box', qty: 10, harga: 120_000, subtotal: 1_200_000 }],
}
const DO = {
  id: 'do-1', po_id: 'po-1', nomor_do: 'DO/001', nomor_nota: '00104/CR/GBS/08/2026',
  tanggal_nota: '2026-08-06', tanggal_terima: '2026-08-06', penerima: 'Budi',
  items: [{ nama: 'Triplek 9mm Jambi', satuan: 'Lbr', qty: 31 }],
  catatan: '', foto: [],
}
const BAYAR_SEBAGIAN = [{ id: 'b1', po_id: 'po-1', jumlah: 2_000_000 }]
const BAYAR_LUNAS = [{ id: 'b1', po_id: 'po-1', jumlah: 5_053_000 }]

// ── 1. Tautan yang bisa dibuktikan, dan HANYA itu ───────────────────────
assert(doUntukEntri({ doId: 'do-1' }, [DO]) === DO, 'tautan lewat doId')
assert(doUntukEntri({ nomorNota: '00104/CR/GBS/08/2026' }, [DO]) === DO, 'tautan lewat nomor nota')
assert(doUntukEntri({ nomorNota: '  00104/cr/gbs/08/2026 ' }, [DO]) === DO,
  'huruf besar-kecil & spasi bukan pembeda')
assert(doUntukEntri({ nomorNota: 'nota-lain' }, [DO]) === null, 'nota lain tidak ditautkan')
assert(doUntukEntri({}, [DO]) === null, 'tanpa penanda apa pun: tidak ditautkan')
assert(doUntukEntri({ doId: 'do-1' }, []) === null, 'tanpa surat jalan aman')
assert(doUntukEntri({ doId: 'do-1' }, null) === null, 'null aman')
{
  // Nama toko SENGAJA tidak dipakai. Satu toko bisa memasok banyak PO, dan
  // menempelkan status bayar PO yang salah membuat orang mengira hutangnya
  // sudah lunas padahal belum.
  const e = { namaSupplier: 'Global Bangunan Seraya' }
  assert(doUntukEntri(e, [DO]) === null, 'kemiripan nama toko BUKAN tautan')
}
{
  // Nomor nota kembar pada dua surat jalan bukan tautan — itu tanda ada yang
  // keliru, dan menebak salah satunya menyembunyikan kekeliruan itu.
  const kembar = { ...DO, id: 'do-2', po_id: 'po-2' }
  assert(doUntukEntri({ nomorNota: DO.nomor_nota }, [DO, kembar]) === null,
    'nota yang muncul di dua surat jalan tidak ditebak')
}

// ── 2. Status bayar yang sebenarnya ─────────────────────────────────────
{
  const s = statusEntri({ doId: 'do-1' }, [DO], [PO, PO2], [])
  assert(s.po === PO, 'PO-nya ketemu')
  assert(s.status === 'belum', 'tanpa pembayaran: belum')
  assert(s.sisa === 5_053_000, 'sisanya penuh')
  assert(/Belum lunas/.test(catatanBayar(s)), 'catatannya berbunyi belum lunas')
  assert(/Rp 5.053.000/.test(catatanBayar(s)), 'menyebut angkanya')
  assert(/Global Bangunan Seraya/.test(catatanBayar(s)), 'dan kepada siapa')
}
{
  const s = statusEntri({ doId: 'do-1' }, [DO], [PO], BAYAR_SEBAGIAN)
  assert(s.status === 'sebagian', 'dibayar sebagian')
  assert(s.sisa === 3_053_000, 'sisanya dihitung')
  assert(/kurang Rp 3.053.000/.test(catatanBayar(s)), `catatannya: ${catatanBayar(s)}`)
}
{
  const s = statusEntri({ doId: 'do-1' }, [DO], [PO], BAYAR_LUNAS)
  assert(s.status === 'lunas', 'lunas')
  // Yang lunas tidak diberi catatan: menandai SEMUA baris membuat catatannya
  // berhenti dibaca, dan yang hilang justru "belum lunas".
  assert(catatanBayar(s) === '', 'yang lunas tidak diberi catatan apa pun')
}
{
  const s = statusEntri({ nomorNota: 'entah' }, [DO], [PO], [])
  assert(s.po === null && s.status === null, 'entri tanpa tautan tidak diberi status karangan')
  assert(catatanBayar(s) === '', 'dan tanpa catatan')
}
{
  // Surat jalan yang PO-nya sudah dihapus: jangan meledak, jangan mengarang.
  const s = statusEntri({ doId: 'do-1' }, [DO], [], [])
  assert(s.po === null && s.status === null, 'PO hilang tidak menghasilkan status')
  assert(s.doId === 'do-1', 'tetapi tautan surat jalannya tetap dilaporkan')
}

// ── 3. INTI: yang sudah tercatat TIDAK diusulkan lagi ───────────────────
{
  const sudah = [{ id: 'e1', doId: 'do-1', jumlah: 5_053_000, tanggal: '2026-08-06',
    keterangan: 'x', kategori: 'bangunan', status: '✅ Dicatat', tipe: 'material' }]
  assert(penerimaanBelumTercatat([DO], [PO], sudah, []).length === 0,
    'surat jalan yang sudah punya baris biaya TIDAK diusulkan lagi')
}
{
  // Diketik manual tanpa tautan doId, tetapi nomor notanya sama. Ini jalan
  // paling mudah melahirkan biaya ganda, dan justru yang paling tidak terlihat.
  const manual = [{ id: 'e1', nomorNota: '00104/CR/GBS/08/2026', jumlah: 5_053_000,
    tanggal: '2026-08-06', keterangan: 'x', kategori: 'bangunan',
    status: '✅ Dicatat', tipe: 'material' }]
  assert(penerimaanBelumTercatat([DO], [PO], manual, []).length === 0,
    'nota yang sama sudah diketik manual pun tidak diusulkan — biaya ganda dicegah')
}
{
  const usul = penerimaanBelumTercatat([DO], [PO], [], [])
  assert(usul.length === 1, 'yang benar-benar belum tercatat memang diusulkan')
  assert(usul[0].po === PO && usul[0].suratJalan === DO, 'membawa PO & surat jalannya')
  assert(usul[0].status === 'belum', 'beserta status bayarnya')
  assert(usul[0].total === 5_053_000, `totalnya benar: ${usul[0].total}`)
  assert(usul[0].entri.length === 1, 'satu baris barang')
  assert(usul[0].entri[0].doId === 'do-1',
    'baris usulannya SUDAH ditandai doId — sekali dicatat, ia tidak akan diusulkan lagi')
}
assert(penerimaanBelumTercatat([], [PO], [], []).length === 0, 'tanpa surat jalan: tidak ada usul')
assert(penerimaanBelumTercatat([DO], [], [], []).length === 0, 'PO hilang: dilewati, tidak meledak')
assert(penerimaanBelumTercatat(null, null, null, null).length === 0, 'semua null aman')
{
  // PO yang barangnya BELUM datang bukan biaya. Membukukannya berarti mencatat
  // uang yang belum tentu keluar.
  const usul = penerimaanBelumTercatat([], [PO, PO2], [], [])
  assert(usul.length === 0, 'PO tanpa surat jalan tidak pernah menjadi usulan biaya')
}

// ── 4. Baris yang dibuat: QTY dari surat jalan, HARGA dari PO ───────────
{
  // Kiriman sebagian: 20 dari 31 lembar. Memakai qty PO akan membukukan
  // 11 lembar yang belum datang sebagai biaya.
  const sebagian = { ...DO, items: [{ nama: 'Triplek 9mm Jambi', satuan: 'Lbr', qty: 20 }] }
  const baris = barisDariSuratJalan(sebagian, PO)
  assert(baris[0].volume === 20, 'qty diambil dari yang BENAR-BENAR datang')
  assert(baris[0].hargaSatuan === 163_000, 'harga diambil dari PO')
  assert(baris[0].jumlah === 3_260_000, `nilainya 20 x 163.000 = ${baris[0].jumlah}`)
}
{
  const b = barisDariSuratJalan(DO, PO)[0]
  assert(b.namaSupplier === 'Global Bangunan Seraya', 'toko terbawa')
  assert(b.nomorNota === '00104/CR/GBS/08/2026', 'nomor nota terbawa')
  assert(b.tanggal === '2026-08-06', 'tanggal nota dipakai')
  assert(b.tipe === 'material', 'jenisnya material')
  assert(/PO\/007\/08\/2026/.test(b.keterangan), 'keterangannya menyebut PO asalnya')
  assert(!/lunas/i.test(b.status),
    'status pembayaran TIDAK dibekukan ke dalam teks — ia berubah begitu vendornya dibayar')
}
{
  // Barang yang ada di surat jalan tetapi tidak di PO: tetap dicatat, dengan
  // harga nol. Menghilangkannya berarti barang yang datang tidak terlihat.
  const asing = { ...DO, items: [{ nama: 'Barang tak terduga', satuan: 'pcs', qty: 3 }] }
  const baris = barisDariSuratJalan(asing, PO)
  assert(baris.length === 1 && baris[0].hargaSatuan === 0,
    'barang di luar PO tetap muncul, harganya nol untuk diisi manusia')
}
{
  const nol = { ...DO, items: [{ nama: 'X', satuan: 'pcs', qty: 0 }] }
  assert(barisDariSuratJalan(nol, PO).length === 0, 'baris berqty nol dibuang')
  const kosong = { ...DO, items: [{ nama: '', satuan: 'pcs', qty: 5 }] }
  assert(barisDariSuratJalan(kosong, PO).length === 0, 'baris tanpa nama dibuang')
  assert(barisDariSuratJalan({ ...DO, items: null }, PO).length === 0, 'items null aman')
}
{
  const tanpaTanggalNota = { ...DO, tanggal_nota: null }
  assert(barisDariSuratJalan(tanpaTanggalNota, PO)[0].tanggal === '2026-08-06',
    'tanpa tanggal nota, dipakai tanggal terima — bukan hari ini')
}

// ── 5. Ringkasan ────────────────────────────────────────────────────────
{
  const r = ringkasUsul(penerimaanBelumTercatat([DO], [PO], [], []))
  assert(/1 penerimaan barang/.test(r), 'menyebut jumlah penerimaan')
  assert(/Rp 5.053.000/.test(r), 'menyebut nilainya')
}
assert(ringkasUsul([]) === '', 'tanpa usul, tanpa kalimat')

// ── Biaya kantor: beban perusahaan, bukan stok proyek ──────────────────
{
  const PO_KANTOR = {
    id: 'pk1', nomor: 'PO/009/08/2026', vendor_nama: 'Toko ATK Jaya',
    jenis: 'kantor', project_name: '', tanggal: '2026-08-01', total: 550_000,
    items: [{ nama: 'Kertas A4 80gr', satuan: 'rim', qty: 10, harga: 55_000 }],
  }
  const DO_KANTOR = {
    id: 'dk1', po_id: 'pk1', nomor_nota: 'ATK-991',
    tanggal_nota: '2026-08-03', tanggal_terima: '2026-08-03',
    items: [{ nama: 'Kertas A4 80gr', satuan: 'rim', qty: 10 }],
  }

  const baris = barisDariPoKantor(DO_KANTOR, PO_KANTOR)
  assert(baris.length === 1, 'satu baris barang menghasilkan satu baris biaya')
  const b = baris[0]
  assert(b.jumlah === 550_000, 'nilainya qty yang datang x harga PO')
  assert(b.kategori === 'kantor', 'kategorinya kantor, mengalir sendiri ke Laba Rugi')

  // Tiga hal yang membedakannya dari barisDariSuratJalan, semuanya disengaja.
  assert(b.tipe === 'operasional',
    'BUKAN material — hitungInventori hanya menghitung material sebagai stok')
  assert(b.doId === undefined,
    'tanpa doId: penanda itu mencegah stok dihitung dua kali, dan di sini tidak ada stok')
  assert(b.keterangan.includes('PO/009/08/2026'),
    'nomor PO ikut di keterangan — itulah bukti "sudah dicatat" bagi usul berikutnya')

  assert(barisDariPoKantor({ items: [] }, PO_KANTOR).length === 0, 'surat jalan kosong aman')
  assert(barisDariPoKantor({ items: [{ nama: 'X', qty: 0 }] }, PO_KANTOR).length === 0,
    'qty nol tidak jadi baris biaya')

  // ── Usulan: hanya PO kantor, dan hanya yang belum tercatat ──
  const usul = poKantorBelumTercatat([DO_KANTOR], [PO_KANTOR], [], [])
  assert(usul.length === 1, 'PO kantor yang barangnya datang diusulkan')
  assert(usul[0].total === 550_000, 'totalnya benar')

  // PO proyek TIDAK ikut ke sini — itu urusan penerimaanBelumTercatat.
  const poProyek = { ...PO_KANTOR, id: 'pp1', jenis: 'proyek', project_name: 'Noble Cove' }
  assert(poKantorBelumTercatat([{ ...DO_KANTOR, po_id: 'pp1' }], [poProyek], [], []).length === 0,
    'PO proyek tidak pernah diusulkan sebagai biaya kantor')
  // PO alat juga tidak: alat jadi aset, dan yang jadi beban hanya penyusutannya.
  const poAlat = { ...PO_KANTOR, id: 'pa1', jenis: 'alat' }
  assert(poKantorBelumTercatat([{ ...DO_KANTOR, po_id: 'pa1' }], [poAlat], [], []).length === 0,
    'PO alat tidak diusulkan sebagai biaya — ia aset, bukan beban')

  // Yang sudah dicatat tidak diusulkan lagi — lewat nomor nota…
  const sudahNota = [{ id: 'x', nomorNota: 'ATK 991', keterangan: 'apa saja', jumlah: 1 }]
  assert(poKantorBelumTercatat([DO_KANTOR], [PO_KANTOR], sudahNota, []).length === 0,
    'nomor nota yang sudah dipakai (beda spasi pun) menghentikan usulan')
  // …maupun lewat nomor PO di keterangannya.
  const sudahPo = [{ id: 'y', nomorNota: '', keterangan: 'Kertas A4 80gr — dari PO/009/08/2026', jumlah: 1 }]
  assert(poKantorBelumTercatat([DO_KANTOR], [PO_KANTOR], sudahPo, []).length === 0,
    'nomor PO di keterangan juga dianggap bukti sudah tercatat')

  assert(poKantorBelumTercatat(null, null, null, null).length === 0, 'masukan null aman')
  assert(poKantorBelumTercatat([DO_KANTOR], [], [], []).length === 0, 'tanpa PO-nya tidak diusulkan')
}

// ── Hutang PO: sudah dibayar tetapi belum menjadi biaya ──
{
  const POL = { id: 'po-3', nomor: 'PO/009', vendor_nama: 'X', tanggal: '2026-08-04', total: 500_000, items: [] }
  const bayarL = [...BAYAR_SEBAGIAN, { id: 'b3', po_id: 'po-3', jumlah: 500_000 }]
  const m = poBelumJadiBiaya([PO, PO2, POL], [DO], [], bayarL)
  assert(m.get('po-1')?.alasan === 'nota_belum_dicatat' && m.get('po-1').suratJalan === 1 && m.get('po-1').nilai === 5_053_000,
    'DP sudah keluar, barang datang, belum dicatat → ditandai beserta nilainya')
  assert(!m.has('po-2'), 'belum dibayar & belum datang: bukan urusan tanda ini')
  assert(m.get('po-3')?.alasan === 'barang_belum_diterima', 'lunas tetapi penerimaan belum dicatat → ditandai')
  // Sudah dicatat (tautan surat jalan ATAU nomor nota, di proyek mana pun) → tidak ditandai.
  const tercatat = [{ id: 'e1', tipe: 'material', tanggal: '2026-08-06', doId: 'do-1', jumlah: 5_053_000, keterangan: '', kategori: 'bangunan', status: '' }]
  assert(!poBelumJadiBiaya([PO], [DO], tercatat, BAYAR_LUNAS).has('po-1'), 'tertaut surat jalan: sudah jadi biaya')
  const notaManual = [{ id: 'e2', tipe: 'material', tanggal: '2026-08-06', nomorNota: '00104/cr/gbs/08/2026', jumlah: 1, keterangan: '', kategori: 'bangunan', status: '' }]
  assert(!poBelumJadiBiaya([PO], [DO], notaManual, BAYAR_LUNAS).has('po-1'), 'nota diketik manual dengan nomor sama: sudah jadi biaya')
  assert(!poBelumJadiBiaya([PO], [DO], [], []).has('po-1'), 'belum dibayar sama sekali: tidak ditandai (panel Realisasi yang menawarkannya)')
  assert(poBelumJadiBiaya(null, null, null, null).size === 0, 'tanpa data aman')
  const { readFileSync } = await import('node:fs')
  const tab = readFileSync(new URL('../src/components/cost/TabAkuntan.tsx', import.meta.url), 'utf8')
  assert(/entriSemua=\{entriSemua\}/.test(tab) && /\[\.\.\.semuaRealisasi\(\), \.\.\.biayaUmumEntries\]/.test(tab),
    'Hutang PO memeriksa biaya SEMUA proyek, bukan hanya lingkup yang dipilih')
}

console.log(`sinkron-realisasi: ${ok} assert lulus`)
