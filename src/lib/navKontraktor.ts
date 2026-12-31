// ============================================================
// Navigasi kerangka sistem kontraktor (sidebar keluarga "One").
//
// Penyaringan menu di sini SAMA PERSIS dengan yang dulu ditulis langsung di
// Beranda (KontraktorHomePage): fitur tambahan dulu, lalu paket langganan, lalu
// peran di workspace aktif. Dipindahkan ke satu tempat supaya sidebar dan
// Beranda tidak pernah menampilkan daftar menu yang berbeda.
//
// Tanpa DOM supaya bisa diuji di Node.
// ============================================================
import type { AppFeature } from './supabase'
import { saringTambahan, type ModeFitur } from './fiturTambahan.ts'
import { can, MENU_KE_MODUL, type TeamRole } from './teamRoles.ts'
import type { MenuItem, MenuKategori } from './kontraktorMenu'

export interface SyaratMenu {
  fiturTambahan: Record<string, ModeFitur>
  superadmin: boolean
  isFeatureEnabled: (f: AppFeature) => boolean
  role: TeamRole
}

/** Menu yang boleh dilihat pengguna ini — urutan katalog dipertahankan. */
export function saringMenuKontraktor(items: MenuItem[], s: SyaratMenu): MenuItem[] {
  // Fitur tambahan disaring lebih dulu: yang belum dirilis tidak boleh sampai
  // ke pemeriksaan paket, karena pemeriksaan itu sendiri sudah bocor
  // (superadmin selalu lolos) dan akan memunculkannya untuk orang yang salah.
  const byTambahan = saringTambahan(items, s.fiturTambahan, kunci => ({
    superadmin: s.superadmin,
    berlangganan: kunci === 'fs_module' ? s.isFeatureEnabled('fs_module') : undefined,
  }))
  const byFeature = byTambahan.filter(i => i.tambahan || !i.feature || s.isFeatureEnabled(i.feature))
  // saring sesuai role pada workspace aktif (pemilik sendiri = akses penuh)
  return byFeature.filter(i => {
    const modul = MENU_KE_MODUL[i.key]
    return !modul || can(s.role, modul, 'baca')
  })
}

export interface GrupMenu {
  kategori: MenuKategori
  label: string
  items: MenuItem[]
}

const LABEL_GRUP: Record<MenuKategori, string> = {
  proyek: 'Proyek',
  keuangan: 'Keuangan',
  lapangan: 'Lapangan',
  tim: 'Tim & Pemasaran',
}
const URUT_GRUP: MenuKategori[] = ['proyek', 'keuangan', 'lapangan', 'tim']

/** Kelompokkan menu per kategori untuk sidebar; grup kosong tidak ditampilkan. */
export function grupMenu(items: MenuItem[]): GrupMenu[] {
  return URUT_GRUP
    .map(k => ({ kategori: k, label: LABEL_GRUP[k], items: items.filter(i => i.kategori === k) }))
    .filter(g => g.items.length > 0)
}

/**
 * Menu yang sedang dibuka, dari alamat halaman.
 *
 * Item ber-`path` cocok dengan jalurnya (termasuk sub-halamannya). Item ber-`tab`
 * cocok bila workspace /cost-control sedang membuka tab itu — dan sub-tabnya,
 * bila item itu menyebut sub. Tanpa `?tab=`, workspace membuka Dashboard Proyek.
 */
export function menuAktif(items: MenuItem[], pathname: string, search: string): string | null {
  const jalur = String(pathname ?? '').replace(/\/+$/, '') || '/'
  if (jalur === '/cost-control') {
    const q = new URLSearchParams(search ?? '')
    const tab = q.get('tab') || 'overview'
    const sub = q.get('sub') || ''
    const kandidat = items.filter(i => i.tab === tab)
    const tepat = kandidat.find(i => i.sub && i.sub === sub)
    return (tepat ?? kandidat.find(i => !i.sub) ?? kandidat[0])?.key ?? null
  }
  let terbaik: MenuItem | null = null
  for (const i of items) {
    if (!i.path) continue
    const p = i.path.replace(/\/+$/, '')
    if (jalur === p || jalur.startsWith(`${p}/`)) {
      if (!terbaik || p.length > (terbaik.path ?? '').length) terbaik = i
    }
  }
  return terbaik?.key ?? null
}

/** Grup yang memuat menu aktif — dibuka otomatis di sidebar. */
export function grupAktif(grup: GrupMenu[], kunciAktif: string | null): MenuKategori | null {
  if (!kunciAktif) return null
  return grup.find(g => g.items.some(i => i.key === kunciAktif))?.kategori ?? null
}

/** Inisial untuk avatar: dua huruf dari nama, atau satu dari surel. */
export function inisial(nama: string | null | undefined, cadangan = 'P'): string {
  const kata = String(nama ?? '').trim().split(/\s+/).filter(Boolean)
  if (!kata.length) return cadangan.slice(0, 1).toUpperCase()
  const a = kata[0][0] ?? ''
  const b = kata.length > 1 ? kata[kata.length - 1][0] ?? '' : ''
  return (a + b).toUpperCase()
}
