// SPK Digital memilih vendor dari daftar Procurement — tanpa mengubah cara SPK disimpan.
import { readFileSync } from 'node:fs'
import { pilihanVendorSpk, isiDariVendor } from '../src/lib/spkVendor.ts'

let ok = 0
const assert = (c, m) => { if (!c) { console.error('GAGAL:', m); process.exit(1) } ok++ }

const V = [
  { id: '1', nama: 'UD Sumber Rejeki', no_wa: '0812', email: '', status: 'aktif', pic: 'Pak Ali' },
  { id: '2', nama: 'CV Karya Mandiri', no_wa: '', email: 'karya@contoh.id', status: 'baru' },
  { id: '3', nama: 'Toko Lama', no_wa: '0813', email: '', status: 'nonaktif' },
  { id: '4', nama: '  ', no_wa: '', email: '', status: 'aktif' },
  null,
]
const p = pilihanVendorSpk(V)
assert(p.map(v => v.id).join() === '2,1', 'nonaktif & tanpa nama dibuang, urut abjad; vendor baru tetap ditawarkan')
assert(pilihanVendorSpk(null).length === 0, 'tanpa daftar aman')

const isi = isiDariVendor(V[1], { vendor: 'ketikan', wa: '0899', email: 'lama@x.id' })
assert(isi.vendor === 'CV Karya Mandiri' && isi.wa === '0899' && isi.email === 'karya@contoh.id',
  'nama diganti; WA kosong di daftar tidak menghapus WA yang sudah diketik')
assert(isiDariVendor(V[0], { vendor: '', wa: '', email: '' }).wa === '0812', 'WA dari daftar vendor')

const spk = readFileSync(new URL('../src/components/cost/TabSPK.tsx', import.meta.url), 'utf8')
assert(/procurementApi\(\)\.listVendors\(\)/.test(spk) && /\.catch\(\(\) => \{ if \(!batal\) setDaftarVendor\(\[\]\) \}\)/.test(spk), 'daftar vendor dimuat; gagal = isi manual seperti biasa')
assert(/!isKonsumen && daftarVendor\.length > 0/.test(spk), 'hanya untuk SPK vendor, bukan kontrak konsumen')
assert(/vendor_name: vendor\.trim\(\)/.test(spk), 'SPK tetap menyimpan nama vendor sebagai teks')

console.log(`spk-vendor: ${ok} pemeriksaan lolos`)
