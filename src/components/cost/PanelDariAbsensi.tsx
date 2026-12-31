// ============================================================
// Upah dari Absensi Tukang — ditawarkan ke Buku Pengeluaran proyek ini.
//
// Pola yang sama dengan PanelDariProcurement: ditawarkan, bukan dimasukkan
// sendiri. Hanya menambah baris; periode & tukang yang sudah pernah dicatat
// dari sini ditolak (penandanya di nomor nota).
//
// Bila absensi lintas proyek belum terpasang di database, atau proyek ini
// belum punya buku laporan, panel ini tidak tampil sama sekali.
// ============================================================
import { useEffect, useMemo, useState } from 'react'
import { HardHat, Plus, ChevronLeft, ChevronRight, AlertTriangle, CheckCircle2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import type { RealisasiEntry } from '@/lib/ai-realisasi'
import { absensiTukangApi } from '@/lib/absensiTukangApi'
import { rekapPeriode, rentangPeriode, geserPeriode, type CatatanAbsen, type Tukang } from '@/lib/absensiTukang'
import { usulUpahDariAbsensi, entriUpahAbsensi } from '@/lib/upahKeRealisasi'
import { bukuMilikProyek } from '@/lib/bukuLaporan'
import { bulat } from '@/lib/absensiPekerja'
import { tanggalHariIni } from '@/lib/leads'

const fmt = (n: number) => `Rp ${Math.round(n || 0).toLocaleString('id-ID')}`
const fmtTgl = (t: string) =>
  new Date(`${t}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

export default function PanelDariAbsensi({
  namaProyek, entries, onCatat,
}: {
  namaProyek: string
  entries: RealisasiEntry[]
  onCatat: (baris: RealisasiEntry[]) => void
}) {
  const { toast } = useToast()
  const [dari, setDari] = useState(() => rentangPeriode('minggu', tanggalHariIni()).dari)
  const sampai = rentangPeriode('minggu', dari).sampai
  const [logIds, setLogIds] = useState<string[] | null>(null)
  const [tukang, setTukang] = useState<Tukang[]>([])
  const [catatan, setCatatan] = useState<CatatanAbsen[] | null>(null)
  const [buka, setBuka] = useState(false)

  // Buku laporan proyek ini: namanya harus sama persis. Buku tanpa nama proyek
  // TIDAK ikut — upah dari buku yang tidak jelas proyeknya bisa milik proyek lain.
  useEffect(() => {
    if (!namaProyek.trim()) { setLogIds(null); return }
    let batal = false
    const api = absensiTukangApi()
    Promise.all([api.listProyek(), api.listTukang()])
      .then(([proyek, t]) => {
        if (batal) return
        setLogIds(proyek.filter(p => bukuMilikProyek({ project_name: p.nama }, namaProyek)).map(p => p.id))
        setTukang(t)
      })
      .catch(() => { if (!batal) setLogIds(null) })
    return () => { batal = true }
  }, [namaProyek])

  useEffect(() => {
    if (!logIds?.length) return
    let batal = false
    setCatatan(null)
    absensiTukangApi().catatan(dari, sampai)
      .then(c => { if (!batal) setCatatan(c) })
      .catch(() => { if (!batal) setCatatan([]) })
    return () => { batal = true }
  }, [logIds, dari, sampai])

  const usul = useMemo(
    () => (catatan && logIds ? usulUpahDariAbsensi(rekapPeriode(catatan, tukang, dari, sampai), logIds, entries) : null),
    [catatan, logIds, tukang, dari, sampai, entries],
  )

  if (!logIds?.length) return null

  function catat() {
    if (!usul?.baris.length) return
    const baris = entriUpahAbsensi(usul, sampai, tanggalHariIni(), () => `absen-${dari}-${Math.random().toString(36).slice(2, 10)}`)
    onCatat(baris)
    toast({ title: `${baris.length} baris upah dicatat`, description: `${fmt(usul.total)} — periode ${fmtTgl(dari)} s/d ${fmtTgl(sampai)}.` })
  }

  const ringkas = !usul ? 'Memuat absensi…'
    : usul.baris.length ? `${usul.baris.length} tukang · ${fmt(usul.total)} belum dicatat`
    : usul.sudah.length ? 'Upah minggu ini sudah dicatat'
    : 'Tidak ada upah harian untuk dicatat'

  return (
    <div data-panel-absensi className="bg-white rounded-3xl border border-border p-4 space-y-3">
      <button type="button" onClick={() => setBuka(b => !b)} aria-expanded={buka}
        className="w-full min-h-11 flex items-start gap-2 text-left">
        <span className="w-8 h-8 rounded-lg bg-orange-50 text-orange-700 grid place-items-center shrink-0">
          <HardHat aria-hidden className="w-4 h-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold text-navy text-sm">Upah dari Absensi Tukang</span>
          <span className="block text-xs text-muted-foreground">{ringkas}</span>
        </span>
        <ChevronRight aria-hidden className={`w-4 h-4 mt-2 text-muted-foreground transition-transform ${buka ? 'rotate-90' : ''}`} />
      </button>

      {buka && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button type="button" aria-label="Minggu sebelumnya" onClick={() => setDari(geserPeriode('minggu', dari, -1))}
              className="w-11 h-11 rounded-lg border border-border grid place-items-center hover:bg-slate-50">
              <ChevronLeft aria-hidden className="w-4 h-4" />
            </button>
            <p className="text-sm font-semibold text-navy text-center">{fmtTgl(dari)} – {fmtTgl(sampai)}</p>
            <button type="button" aria-label="Minggu berikutnya" onClick={() => setDari(geserPeriode('minggu', dari, 1))}
              className="w-11 h-11 rounded-lg border border-border grid place-items-center hover:bg-slate-50">
              <ChevronRight aria-hidden className="w-4 h-4" />
            </button>
          </div>

          {!usul ? <p className="text-xs text-muted-foreground">Memuat absensi…</p> : (
            <>
              {usul.baris.length > 0 && (
                <ul className="divide-y divide-border rounded-xl border border-border">
                  {usul.baris.map(b => (
                    <li key={b.kunci} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                      <span className="min-w-0">
                        <span className="block font-semibold text-navy truncate">{b.nama}</span>
                        <span className="block text-muted-foreground">{bulat(b.hok)} hari × {fmt(b.upahHarian)}</span>
                      </span>
                      <span className="font-bold text-navy tabular-nums shrink-0">{fmt(b.upah)}</span>
                    </li>
                  ))}
                </ul>
              )}

              {usul.sudah.length > 0 && (
                <p className="flex items-start gap-1.5 text-xs text-emerald-800">
                  <CheckCircle2 aria-hidden className="w-3.5 h-3.5 shrink-0 mt-px" />
                  Sudah dicatat dari periode ini: {usul.sudah.map(s => s.nama).join(', ')}.
                </p>
              )}
              {usul.dilewati.length > 0 && (
                <div className="text-xs text-amber-900 space-y-0.5">
                  <p className="font-bold">Dicatat manual ({usul.dilewati.length}):</p>
                  {usul.dilewati.map(d => <p key={d.nama}>• {d.nama} — {bulat(d.hok)} hari. {d.alasan}</p>)}
                </div>
              )}
              {usul.upahLain.jumlah > 0 && usul.baris.length > 0 && (
                <p className="flex items-start gap-1.5 text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2">
                  <AlertTriangle aria-hidden className="w-3.5 h-3.5 shrink-0 mt-px" />
                  Sudah ada {usul.upahLain.jumlah} catatan upah lain di minggu ini ({fmt(usul.upahLain.total)}).
                  Pastikan bukan upah yang sama sebelum mencatat.
                </p>
              )}

              {usul.baris.length > 0 && (
                <button type="button" data-catat-upah onClick={catat}
                  className="w-full min-h-11 flex items-center justify-center gap-1.5 rounded-xl bg-primary text-primary-foreground px-3 text-sm font-bold hover:bg-primary/90">
                  <Plus aria-hidden className="w-4 h-4" /> Catat {usul.baris.length} baris upah ({fmt(usul.total)})
                </button>
              )}
              {!usul.baris.length && !usul.sudah.length && !usul.dilewati.length && (
                <p className="text-xs text-muted-foreground">Tidak ada tukang yang tercatat hadir di proyek ini pada minggu ini.</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
