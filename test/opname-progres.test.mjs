// Opname → progres item RAB: dicocokkan lewat nama, disetujui PM, bisa dikembalikan.
import { readFileSync } from 'node:fs'
import {
  tokenNama, kemiripan, cocokkanKeRab, progresPerKomponen, tambahCadangan, bacaCadangan, kunciCadangan,
} from '../src/lib/opnameProgres.ts'

let ok = 0
const assert = (c, m) => { if (!c) { console.error('GAGAL:', m); process.exit(1) } ok++ }

const K = [
  { id: 'k1', groupName: 'Struktur', name: 'Pengecoran kolom beton K-250', progressPercentage: 40 },
  { id: 'k2', groupName: 'Arsitektur', name: 'Pasangan bata ringan', progressPercentage: 10 },
  { id: 'k3', groupName: 'Arsitektur', name: 'Plester & acian dinding', progressPercentage: 0 },
]
assert(tokenNama('Pek. Pasang Bata Ringan (m2)').join() === 'bata,ringan', 'kata umum & satuan dibuang')
assert(kemiripan('Bata ringan lt 2', 'Pasangan bata ringan') === 1, 'kata inti sama → mirip penuh')
assert(kemiripan('', 'x') === 0, 'nama kosong tidak mirip apa pun')

const I = [
  { uraian: 'Pasang bata ringan lantai 2', satuan: 'm2', vol_rencana: 100, vol_realisasi: 60 },
  { uraian: 'Cor kolom beton', satuan: 'm3', vol_rencana: 10, vol_realisasi: 12 },
  { uraian: 'Pekerjaan galian', satuan: 'm3', vol_rencana: 5, vol_realisasi: 5 },
  { uraian: 'Bata ringan tangga', satuan: 'm2', vol_rencana: 50, vol_realisasi: 0 },
]
const p = cocokkanKeRab(I, K)
assert(p[0] === 'k2' && p[1] === 'k1' && p[3] === 'k2', 'usulan pasangan dari nama')
assert(p[2] === '', 'tidak ada yang mirip → tidak dipasangkan (tidak menebak)')

const g = progresPerKomponen(I, p)
assert(g.get('k2') === 40, 'dua item ke satu item RAB: digabung menurut volume (60 / 150)')
assert(g.get('k1') === 100, 'realisasi di atas rencana dihitung 100%, bukan 120%')
assert(!g.has('') && g.size === 2, 'item yang tidak dipasangkan tidak mengubah apa pun')
assert(progresPerKomponen([{ uraian: 'x', vol_rencana: 0, vol_realisasi: 5 }], ['k1']).size === 0, 'rencana 0 tidak dihitung')
assert(progresPerKomponen(null, []).size === 0, 'tanpa data aman')

// Cadangan: yang lama tidak hilang, maksimal 10.
let c = []
for (let i = 0; i < 12; i++) c = tambahCadangan(c, { waktu: `2026-12-${String(i + 1).padStart(2, '0')}`, sumber: `op${i}`, nilai: [{ id: 'k1', pct: i }] })
assert(c.length === 10 && c[0].sumber === 'op11' && c[9].sumber === 'op2', 'cadangan terbaru di depan, 10 terakhir disimpan')
assert(bacaCadangan(JSON.stringify(c)).length === 10 && bacaCadangan('rusak{').length === 0 && bacaCadangan(null).length === 0, 'cadangan rusak tidak membuat galat')
assert(kunciCadangan('p1') === 'propfs:cadangan-progres:p1', 'cadangan per proyek')

const panel = readFileSync(new URL('../src/components/cost/PanelOpnameKeRab.tsx', import.meta.url), 'utf8')
assert(/sama\(opname\.project_name, projectInfo\.projectName/.test(panel), 'hanya untuk proyek opname itu sendiri')
assert(/tambahCadangan\(cadangan/.test(panel) && /function kembalikan\(\)/.test(panel), 'angka lama dicadangkan & bisa dikembalikan')
assert(!/spkApi\(\)|updateOpname|fill_token/.test(panel) && /import type \{ OpnameDoc \}/.test(panel), 'data opname tidak diubah (hanya tipe yang dipakai)')
assert(/boleh=\{bolehUbahRab\}/.test(readFileSync(new URL('../src/components/cost/TabAkuntan.tsx', import.meta.url), 'utf8'))
  && /can\(roleSaatIni\(workspaces\), 'rab', 'tulis'\)/.test(readFileSync(new URL('../src/components/cost/TabAkuntan.tsx', import.meta.url), 'utf8')),
  'hanya peran yang boleh mengubah RAB')

console.log(`opname-progres: ${ok} pemeriksaan lolos`)
