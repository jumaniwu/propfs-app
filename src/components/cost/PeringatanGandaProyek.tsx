// ============================================================
// Peringatan "ganda" di rekap absensi PER PROYEK (Laporan Lapangan › Rekap)
//
// Rekap per proyek hanya membaca buku proyeknya sendiri, jadi tidak tahu bahwa
// tukang yang dicatat sehari penuh di sini juga dicatat sehari penuh oleh
// mandor proyek lain. Rekap Absensi Tukang menghitung hari seperti itu SATU
// hari dibagi rata; kotak ini memakai aturan yang sama (gandaDiProyek) dan
// menunjukkan selisihnya, supaya upahnya tidak dibayar dua kali.
//
// Hanya MEMBACA. Bila absensi lintas proyek belum terpasang di database
// (migration_tukang_tunggal.sql belum dijalankan), kotak ini diam saja dan
// rekapnya tampil seperti sebelumnya.
// ============================================================
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { absensiTukangApi } from '@/lib/absensiTukangApi'
import { gandaDiProyek, rentangPeriksaGanda, type CatatanAbsen, type Tukang } from '@/lib/absensiTukang'
import { bulat } from '@/lib/absensiPekerja'

const fmtTgl = (t: string) =>
  new Date(`${t}T00:00:00`).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })

export default function PeringatanGandaProyek({ logId, tanggal }: { logId?: string; tanggal: string[] }) {
  const navigate = useNavigate()
  const rentang = useMemo(() => rentangPeriksaGanda(tanggal), [tanggal])
  const [data, setData] = useState<{ catatan: CatatanAbsen[]; tukang: Tukang[] } | null>(null)

  useEffect(() => {
    if (!logId || !rentang) { setData(null); return }
    let batal = false
    const api = absensiTukangApi()
    Promise.all([api.catatan(rentang.dari, rentang.sampai), api.listTukang()])
      .then(([catatan, tukang]) => { if (!batal) setData({ catatan, tukang }) })
      // Belum terpasang / gagal dimuat: rekap tetap seperti sebelumnya.
      .catch(() => { if (!batal) setData(null) })
    return () => { batal = true }
  }, [logId, rentang?.dari, rentang?.sampai]) // eslint-disable-line react-hooks/exhaustive-deps

  const ganda = useMemo(
    () => (data && logId && rentang ? gandaDiProyek(data.catatan, data.tukang, logId, rentang.dari, rentang.sampai) : []),
    [data, logId, rentang],
  )
  if (!ganda.length) return null

  const hari = ganda.reduce((s, g) => s + g.hari.length, 0)
  const selisih = ganda.reduce((s, g) => s + (g.selisihUpah ?? 0), 0)

  return (
    <div role="alert" data-peringatan-ganda className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-2 text-amber-950">
      <p className="flex items-start gap-2 text-sm font-bold">
        <AlertTriangle aria-hidden className="w-4 h-4 mt-0.5 shrink-0 text-amber-700" />
        {ganda.length} tukang juga tercatat di proyek lain pada hari yang sama ({hari} hari)
      </p>
      <p className="text-xs leading-relaxed">
        Rekap ini hanya membaca buku proyek ini. Di Rekap Absensi Tukang, hari seperti ini dihitung
        <b> satu hari dibagi rata</b> ke proyek-proyeknya. Periksa sebelum membayar dari rekap ini.
      </p>
      <ul className="space-y-1.5">
        {ganda.slice(0, 6).map(g => (
          <li key={g.kunci} className="text-xs leading-relaxed">
            <b>{g.nama}</b> — {g.hari.map(h => fmtTgl(h.tanggal)).join(', ')} juga di{' '}
            {[...new Set(g.hari.flatMap(h => h.proyekLain))].join(', ')}.{' '}
            Untuk proyek ini dihitung <b>{bulat(g.hokDihitung)} hari</b>, bukan {bulat(g.hokTercatat)}
            {g.selisihUpah ? <> (lebih Rp {g.selisihUpah.toLocaleString('id-ID')} bila dibayar dari sini)</> : null}.
          </li>
        ))}
        {ganda.length > 6 && <li className="text-xs">…dan {ganda.length - 6} tukang lain.</li>}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        {selisih > 0 && (
          <p className="text-xs font-bold">Potensi kelebihan bayar: Rp {selisih.toLocaleString('id-ID')}</p>
        )}
        <button type="button" onClick={() => navigate('/kontraktor/absensi-tukang?tab=rekap')}
          className="min-h-11 inline-flex items-center gap-1.5 rounded-lg bg-white border border-amber-300 px-3 text-xs font-bold text-amber-900 hover:bg-amber-100">
          Buka Rekap Absensi Tukang <ArrowRight aria-hidden className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  )
}
