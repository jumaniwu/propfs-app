// ============================================================
// Tampilan sistem kontraktor — keluarga "One" (PropFS One, PMS One).
//
// Yang dijaga di sini:
//   1. Sidebar dan Beranda menampilkan menu yang SAMA (satu fungsi saring).
//   2. Menu aktif dikenali dari alamat, termasuk tab ruang kerja.
//   3. Tema hanya berlaku di dalam kerangka kontraktor: warna & font bawaan
//      (dipakai halaman Feasibility Study & publik) bernilai sama persis
//      dengan heksa lama.
//   4. Kerangka berada di dalam penjaga paket; laporan cetak di luarnya.
//   5. Tidak ada yang menyentuh data: tanpa migrasi, tanpa perubahan API.
// ============================================================
import { readFileSync, readdirSync } from 'node:fs'
import { MENU_ITEMS } from '../src/lib/kontraktorMenu.ts'
import { saringMenuKontraktor, grupMenu, menuAktif, grupAktif, inisial } from '../src/lib/navKontraktor.ts'

let ok = 0
const assert = (c, m) => { if (!c) { console.error('GAGAL:', m); process.exit(1) } ok++ }
const baca = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8')

// ── 1. Penyaringan menu ──────────────────────────────────────────────
{
  const semua = { fiturTambahan: {}, superadmin: false, isFeatureEnabled: () => true, role: 'pemilik' }
  const pemilik = saringMenuKontraktor(MENU_ITEMS, semua)
  assert(pemilik.length > 10 && pemilik.every((m, i, a) => i === 0 || MENU_ITEMS.indexOf(a[i - 1]) < MENU_ITEMS.indexOf(m)),
    'pemilik melihat menu, urutan katalog dipertahankan')
  const tanpaRab = saringMenuKontraktor(MENU_ITEMS, { ...semua, isFeatureEnabled: f => f !== 'cost_rab' })
  assert(!tanpaRab.some(m => m.key === 'rab') && pemilik.some(m => m.key === 'rab'), 'menu berpaket disembunyikan bila paketnya tidak aktif')
  const viewer = saringMenuKontraktor(MENU_ITEMS, { ...semua, role: 'viewer' })
  assert(viewer.length < pemilik.length, 'peran membatasi menu')
  const keuangan = saringMenuKontraktor(MENU_ITEMS, { ...semua, role: 'keuangan' })
  assert(!keuangan.some(m => m.key === 'lapangan') && keuangan.some(m => m.key === 'akuntan'), 'keuangan: akuntan ya, lapangan tidak')

  const home = baca('src/pages/KontraktorHomePage.tsx')
  const shell = baca('src/components/kontraktor/KontraktorShell.tsx')
  assert(/saringMenuKontraktor\(MENU_ITEMS, \{ fiturTambahan, superadmin, isFeatureEnabled, role \}\)/.test(home)
    && /saringMenuKontraktor\(MENU_ITEMS, \{ fiturTambahan, superadmin, isFeatureEnabled, role \}\)/.test(shell),
    'Beranda & sidebar memakai fungsi saring yang sama')
  assert(!/saringTambahan\(MENU_ITEMS/.test(home), 'logika saring tidak lagi ditulis ulang di Beranda')
}

// ── 2. Grup & menu aktif ─────────────────────────────────────────────
{
  const g = grupMenu(MENU_ITEMS)
  assert(g.map(x => x.kategori).join() === 'proyek,keuangan,lapangan,tim', 'urutan grup sidebar')
  assert(g.reduce((s, x) => s + x.items.length, 0) === MENU_ITEMS.length, 'setiap menu masuk satu grup')
  assert(menuAktif(MENU_ITEMS, '/cost-control', '?tab=rab&project=x') === 'rab', 'tab ruang kerja dikenali')
  assert(menuAktif(MENU_ITEMS, '/cost-control', '') === 'overview', 'tanpa ?tab = Dashboard Proyek')
  assert(menuAktif(MENU_ITEMS, '/kontraktor/absensi-tukang', '') === 'absensi_tukang', 'menu ber-path dikenali')
  assert(menuAktif(MENU_ITEMS, '/kontraktor/material/', '?sub=request') === 'material_lapangan', 'garis miring & query tidak mengganggu')
  assert(menuAktif(MENU_ITEMS, '/kontraktor', '') === null, 'Beranda bukan item katalog')
  assert(grupAktif(g, 'akuntan') === 'keuangan' && grupAktif(g, null) === null, 'grup menu aktif dibuka')
  assert(inisial('Budi Santoso') === 'BS' && inisial('budi') === 'B' && inisial('') === 'P', 'inisial avatar')

  // Setiap tab sidebar ruang kerja lama ada di katalog — sidebar baru boleh menggantikannya di layar lebar.
  const ws = baca('src/components/cost/WorkspaceSidebar.tsx')
  const tabLama = [...ws.matchAll(/\{ key: '([a-z_]+)',\s+label:/g)].map(m => m[1])
  assert(tabLama.length >= 8 && tabLama.every(t => MENU_ITEMS.some(m => m.tab === t)), `semua tab ruang kerja ada di sidebar baru (${tabLama.join(',')})`)
  assert(/hidden md:flex \$\{dalamShell \? 'lg:hidden' : ''\}/.test(ws), 'sidebar ruang kerja disembunyikan di layar lebar hanya di dalam kerangka')
}

// ── 3. Tema hanya di dalam kerangka ──────────────────────────────────
{
  const css = baca('src/index.css')
  const root = css.slice(css.indexOf(':root {'), css.indexOf('.dark {'))
  const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)).join(' ')
  for (const [v, h] of [['navy', '#0D1B2A'], ['steel', '#1B3A5C'], ['gold', '#C9A84C'], ['gold-lt', '#FAF0D0'], ['cream', '#F5F0E8']]) {
    assert(root.includes(`--c-${v}: ${hex(h)};`), `bawaan --c-${v} = ${h} (halaman lain tidak berubah)`)
  }
  assert(/--font-serif: 'Playfair Display';/.test(root) && /--font-sans: 'DM Sans';/.test(root) && /--font-mono: 'DM Mono';/.test(root), 'font bawaan tetap')
  const tema = css.slice(css.indexOf('.tema-kontraktor {'))
  assert(/--font-sans: 'Fira Sans';/.test(tema) && /--primary: 17 88% 40%;/.test(tema), 'tema kontraktor: Fira Sans + oranye #C2410C')
  const tw = baca('tailwind.config.js')
  assert(/navy:\s+'rgb\(var\(--c-navy\) \/ <alpha-value>\)'/.test(tw) && /gold:\s+'rgb\(var\(--c-gold\) \/ <alpha-value>\)'/.test(tw), 'warna merek lewat variabel, opasitas tetap bekerja')
  const bn = baca('src/components/layout/BottomNav.tsx')
  assert(/temaKontraktor \? 'tema-kontraktor ' : ''/.test(bn), 'navigasi bawah ikut tema hanya di halaman kontraktor')
}

// ── 4. Rute ──────────────────────────────────────────────────────────
{
  const app = baca('src/App.tsx')
  const awal = app.indexOf('<Route element={<FeatureRoute feature="cost_control"><KontraktorShell /></FeatureRoute>}>')
  const akhir = app.indexOf('</Route>', awal)
  assert(awal > 0, 'kerangka di dalam penjaga paket')
  const isi = app.slice(awal, akhir)
  for (const r of ['/kontraktor"', '/kontraktor/absensi-tukang"', '/kontraktor/procurement"', '/kontraktor/tim"', '/cost-control"']) {
    assert(isi.includes(`path="${r}`), `${r.replace('"', '')} di dalam kerangka`)
  }
  assert(!isi.includes('/cost-report'), 'laporan cetak di luar kerangka')
  const cd = baca('src/pages/CostDashboard.tsx')
  assert(/const tabDiAlamat = searchParams\.get\('tab'\)/.test(cd) && /if \(p\.tab !== activeTab\) setActiveTab\(p\.tab\)/.test(cd),
    'ruang kerja mengikuti alamat yang diubah dari sidebar')
}

// ── 5. Tidak menyentuh data ──────────────────────────────────────────
{
  const produk = baca('src/lib/produk.ts')
  assert(/nama: 'Kontraktor AI'/.test(produk), 'nama produk di langganan/tagihan TIDAK diubah')
  assert(/nama: 'Bangun One'/.test(baca('src/lib/merekKontraktor.ts')), 'nama tampilan di satu tempat terpisah')
  const migrasi = readdirSync(new URL('../supabase/migrations', import.meta.url))
  assert(!migrasi.some(f => /tampilan|one|tema/i.test(f)), 'tidak ada migrasi untuk perubahan tampilan')
  const ds = baca('design-system/kontraktor/MASTER.md')
  assert(/Fira Sans/.test(ds) && /#C2410C/.test(ds) && /PropFS One/.test(ds), 'sistem desain tercatat beserta verifikasinya')
}

console.log(`tampilan-one: ${ok} pemeriksaan lolos`)
