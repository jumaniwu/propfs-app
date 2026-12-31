// ============================================================
// Opname → progres item RAB
//
// Progres di Kurva S & Dashboard diambil dari persen yang diketik di RAB.
// Opname (Akuntan › Opname) menghitung progresnya sendiri dari volume yang
// diisi tukang/mandor — dan dulu angka itu berhenti di laporan opname, sehingga
// dua angka progres bisa berselisih.
//
// Di sini hasil opname DITAWARKAN sebagai progres item RAB: item opname
// dicocokkan ke item RAB lewat namanya (bisa diubah), PM melihat angka lama →
// baru, dan baru berlaku setelah ia menyetujuinya. Angka lama disimpan sebagai
// cadangan supaya bisa dikembalikan. Data opname tidak diubah.
// ============================================================
import type { OpnameItem } from './akuntan.ts'

export interface KomponenRingkas { id: string; name: string; groupName?: string; progressPercentage?: number }

const KATA_UMUM = new Set([
  'pekerjaan', 'pek', 'pas', 'pasang', 'pemasangan', 'dan', 'untuk', 'di', 'ke', 'yang', 'lt', 'lantai',
  'm2', 'm3', 'm1', 'ls', 'unit', 'bh', 'buah', 'titik',
])

export function tokenNama(s: unknown): string[] {
  return String(s ?? '').toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(t => t.length > 1 && !KATA_UMUM.has(t))
}

/** Kemiripan dua nama pekerjaan, 0–1 (irisan kata dibagi kata yang lebih sedikit). */
export function kemiripan(a: unknown, b: unknown): number {
  const ta = new Set(tokenNama(a)), tb = new Set(tokenNama(b))
  if (!ta.size || !tb.size) return 0
  let sama = 0
  for (const t of ta) if (tb.has(t)) sama++
  return sama / Math.min(ta.size, tb.size)
}

/** Usulan pasangan item opname → item RAB. '' bila tidak ada yang cukup mirip. */
export function cocokkanKeRab(items: OpnameItem[], komponen: KomponenRingkas[], ambang = 0.6): string[] {
  return (items ?? []).map(it => {
    let terbaik = '', skor = 0
    for (const k of komponen ?? []) {
      const s = Math.max(kemiripan(it.uraian, k.name), kemiripan(it.uraian, `${k.groupName ?? ''} ${k.name}`))
      if (s > skor) { skor = s; terbaik = k.id }
    }
    return skor >= ambang ? terbaik : ''
  })
}

/**
 * Progres tiap item RAB dari opname. Beberapa item opname yang dipasangkan ke
 * item RAB yang sama digabung menurut volumenya. Realisasi di atas rencana
 * dihitung 100%, bukan lebih.
 */
export function progresPerKomponen(items: OpnameItem[], pasangan: string[]): Map<string, number> {
  const kumpul = new Map<string, { ren: number; real: number }>()
  ;(items ?? []).forEach((it, i) => {
    const id = pasangan[i]
    const ren = Number(it?.vol_rencana) || 0
    if (!id || ren <= 0) return
    const real = Math.min(Math.max(0, Number(it?.vol_realisasi) || 0), ren)
    const k = kumpul.get(id) ?? { ren: 0, real: 0 }
    k.ren += ren; k.real += real
    kumpul.set(id, k)
  })
  const hasil = new Map<string, number>()
  for (const [id, k] of kumpul) hasil.set(id, Math.round((k.real / k.ren) * 1000) / 10)
  return hasil
}

// ── Cadangan progres sebelum diganti ────────────────────────────────────────

export interface CadanganProgres {
  waktu: string
  sumber: string
  nilai: Array<{ id: string; pct: number }>
}

export const kunciCadangan = (projectId: string) => `propfs:cadangan-progres:${projectId}`

/** Tambah cadangan; yang lama tetap ada (maks. 10 terakhir). */
export function tambahCadangan(daftar: CadanganProgres[] | null | undefined, c: CadanganProgres): CadanganProgres[] {
  return [c, ...(Array.isArray(daftar) ? daftar : [])].slice(0, 10)
}

export function bacaCadangan(mentah: unknown): CadanganProgres[] {
  try {
    const v = typeof mentah === 'string' ? JSON.parse(mentah) : mentah
    return Array.isArray(v)
      ? v.filter(c => c && typeof c.waktu === 'string' && Array.isArray(c.nilai))
      : []
  } catch { return [] }
}
