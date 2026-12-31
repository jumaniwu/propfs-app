// ============================================================
// Hasil opname → progres item RAB (dengan persetujuan PM)
//
// Ditampilkan di dialog laporan opname. Item opname dicocokkan ke item RAB
// lewat namanya (bisa diganti), angka lama → baru terlihat, dan baru berlaku
// setelah tombol "Pakai" ditekan. Angka lama disimpan sebagai cadangan di
// perangkat ini dan bisa dikembalikan. Data opname tidak diubah, dan tidak ada
// yang disimpan ke database selain progres RAB yang memang disetujui.
// ============================================================
import { useMemo, useState } from 'react'
import { TrendingUp, Undo2, CheckCircle2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { useCostStore } from '@/store/costStore'
import type { OpnameDoc } from '@/lib/spkApi'
import {
  cocokkanKeRab, progresPerKomponen, tambahCadangan, bacaCadangan, kunciCadangan,
} from '@/lib/opnameProgres'

const kunciPasangan = (opnameId: string) => `propfs:opname-rab:${opnameId}`
const sama = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export default function PanelOpnameKeRab({ opname, boleh }: { opname: OpnameDoc; boleh: boolean }) {
  const { toast } = useToast()
  const activePlan = useCostStore(s => s.activePlan)
  const projectInfo = useCostStore(s => s.projectInfo)
  const updateComponentProgress = useCostStore(s => s.updateComponentProgress)
  const komponen = useMemo(() => activePlan?.components ?? [], [activePlan])

  const [pasangan, setPasangan] = useState<string[]>(() => {
    try {
      const simpan = JSON.parse(localStorage.getItem(kunciPasangan(opname.id)) || 'null')
      if (Array.isArray(simpan) && simpan.length === opname.items.length) return simpan.map(String)
    } catch { /* abaikan */ }
    return cocokkanKeRab(opname.items, komponen)
  })
  const [dipilih, setDipilih] = useState<Record<string, boolean>>({})
  const [cadangan, setCadangan] = useState(() =>
    projectInfo ? bacaCadangan(localStorage.getItem(kunciCadangan(projectInfo.id))) : [])

  const progres = useMemo(() => progresPerKomponen(opname.items, pasangan), [opname.items, pasangan])
  const baris = useMemo(() => [...progres].map(([id, pct]) => {
    const k = komponen.find(c => c.id === id)
    return { id, nama: k?.name ?? '?', lama: k?.progressPercentage ?? 0, baru: pct }
  }), [progres, komponen])

  const proyekCocok = !!projectInfo && !!opname.project_name.trim() && sama(opname.project_name, projectInfo.projectName ?? '')
  const adaIsi = opname.items.some(i => (Number(i.vol_realisasi) || 0) > 0)
  if (!activePlan || !komponen.length || !adaIsi) return null
  if (!proyekCocok) {
    return opname.project_name.trim() ? (
      <p className="text-xs text-muted-foreground bg-slate-50 border border-border rounded-lg p-2.5">
        Untuk memakai hasil opname ini sebagai progres RAB, buka dulu proyek <b>{opname.project_name}</b>.
      </p>
    ) : null
  }

  const terpilih = baris.filter(b => (dipilih[b.id] ?? Math.abs(b.baru - b.lama) >= 0.1))

  function ubahPasangan(i: number, id: string) {
    const baru = pasangan.map((p, j) => (j === i ? id : p))
    setPasangan(baru)
    try { localStorage.setItem(kunciPasangan(opname.id), JSON.stringify(baru)) } catch { /* penuh */ }
  }

  function pakai() {
    if (!projectInfo || !terpilih.length) return
    const daftar = tambahCadangan(cadangan, {
      waktu: new Date().toISOString(), sumber: opname.judul,
      nilai: terpilih.map(b => ({ id: b.id, pct: b.lama })),
    })
    try { localStorage.setItem(kunciCadangan(projectInfo.id), JSON.stringify(daftar)) } catch { /* penuh */ }
    setCadangan(daftar)
    for (const b of terpilih) updateComponentProgress(b.id, b.baru)
    toast({ title: `Progres ${terpilih.length} item RAB diperbarui`, description: 'Angka lama disimpan — bisa dikembalikan dari kotak ini.' })
  }

  function kembalikan() {
    const c = cadangan[0]
    if (!c || !projectInfo) return
    for (const n of c.nilai) if (komponen.some(k => k.id === n.id)) updateComponentProgress(n.id, n.pct)
    const sisa = cadangan.slice(1)
    try { localStorage.setItem(kunciCadangan(projectInfo.id), JSON.stringify(sisa)) } catch { /* penuh */ }
    setCadangan(sisa)
    toast({ title: 'Progres dikembalikan', description: `${c.nilai.length} item RAB kembali ke angka sebelum "${c.sumber}".` })
  }

  return (
    <div data-opname-ke-rab className="rounded-xl border border-border p-3 space-y-3">
      <div className="flex items-start gap-2">
        <TrendingUp aria-hidden className="w-4 h-4 mt-0.5 text-navy shrink-0" />
        <div>
          <p className="text-sm font-bold text-navy">Pakai sebagai progres RAB</p>
          <p className="text-xs text-muted-foreground">
            Kurva S & Dashboard memakai progres item RAB. Pasangkan item opname ke item RAB-nya, periksa
            angkanya, lalu pakai. Angka lama disimpan dan bisa dikembalikan.
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        {opname.items.map((it, i) => (
          <label key={i} className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2 text-xs">
            <span className="sm:w-2/5 min-w-0 truncate font-semibold text-navy">{it.uraian || `Item ${i + 1}`}</span>
            <select value={pasangan[i] ?? ''} onChange={e => ubahPasangan(i, e.target.value)} disabled={!boleh}
              aria-label={`Item RAB untuk ${it.uraian || `item ${i + 1}`}`}
              className="flex-1 min-w-0 h-10 rounded-md border border-input bg-white px-2 text-base sm:text-xs text-navy">
              <option value="">— tidak dipakai —</option>
              {komponen.map(k => <option key={k.id} value={k.id}>{k.groupName ? `${k.groupName} · ` : ''}{k.name}</option>)}
            </select>
          </label>
        ))}
      </div>

      {baris.length > 0 && (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {baris.map(b => {
            const centang = dipilih[b.id] ?? Math.abs(b.baru - b.lama) >= 0.1
            return (
              <li key={b.id}>
                <label className="flex items-center gap-2 px-2.5 py-2 text-xs min-h-11">
                  <input type="checkbox" className="w-4 h-4" checked={centang} disabled={!boleh}
                    onChange={e => setDipilih(d => ({ ...d, [b.id]: e.target.checked }))} />
                  <span className="flex-1 min-w-0 truncate text-navy">{b.nama}</span>
                  <span className="tabular-nums text-muted-foreground">{b.lama.toFixed(1)}%</span>
                  <span aria-hidden>→</span>
                  <span className={`tabular-nums font-bold ${b.baru < b.lama ? 'text-rose-700' : 'text-emerald-700'}`}>{b.baru.toFixed(1)}%</span>
                </label>
              </li>
            )
          })}
        </ul>
      )}

      {!boleh ? (
        <p className="text-xs text-muted-foreground">Peran Anda hanya bisa melihat. Progres RAB diubah oleh PM / manajemen.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" className="min-h-11 gap-1.5" disabled={!terpilih.length} onClick={pakai}>
            <CheckCircle2 aria-hidden className="w-4 h-4" /> Pakai untuk {terpilih.length} item RAB
          </Button>
          {cadangan.length > 0 && (
            <Button size="sm" variant="outline" className="min-h-11 gap-1.5" onClick={kembalikan}>
              <Undo2 aria-hidden className="w-4 h-4" /> Kembalikan progres sebelumnya
            </Button>
          )}
        </div>
      )}
    </div>
  )
}
