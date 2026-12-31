// ============================================================
// Header halaman sistem kontraktor — dipakai SEMUA halaman modul ini (Home,
// workspace proyek, Konsolidasi, Material, Tim, …) supaya tampilannya satu
// konsep.
//
// Tampilan keluarga "One" (PropFS One, PMS One): judul halaman di latar
// putih, tautan kembali kecil di atasnya, tombol aksi di kanan. Bilah atas
// (nama produk, tim, notifikasi, profil) kini milik KontraktorShell, jadi
// tidak diulang di setiap halaman.
//
// Antarmukanya (props) TIDAK berubah, sehingga halaman pemakainya tidak perlu
// disentuh selain warna isi `aksi`/`subjudul` yang dulu dibuat untuk latar navy.
// ============================================================
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Menu } from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { useShellKontraktor } from '@/components/kontraktor/konteksShell'
import PanelNotifikasi from '@/components/cost/PanelNotifikasi'

interface Props {
  /** Judul halaman. Kosong = hanya isi tambahan (Home). */
  judul?: string
  /** Baris kecil di bawah judul, mis. nama proyek. */
  subjudul?: React.ReactNode
  /** Bila diisi, tautan kembali ditampilkan menuju route ini. */
  kembaliKe?: string
  labelKembali?: string
  /** Tombol tambahan di sisi kanan judul, mis. "Simpan Data". */
  aksi?: React.ReactNode
  /** Konten tambahan di bawah judul (Home memakai ini untuk pencarian). */
  children?: React.ReactNode
  /** Dulu: ruang ekstra agar konten menimpa header gelap. Kini tidak dipakai. */
  pbExtra?: boolean
  /** Blok identitas di bawah judul (Home memakai pemilih workspace). */
  identitas?: React.ReactNode
  /** Bila diisi, tombol menu proyek tampil di kiri judul pada layar kecil. */
  onMenu?: () => void
  /** Lebar kolom header — samakan dengan lebar isi halamannya. */
  lebarMaks?: string
}

export default function KontraktorHeader({
  judul, subjudul, kembaliKe, labelKembali = 'Beranda',
  aksi, children, identitas, onMenu, lebarMaks = 'max-w-5xl',
}: Props) {
  const navigate = useNavigate()
  const { dalamShell } = useShellKontraktor()
  const { profile } = useAuthStore()

  return (
    <div data-header-halaman className="bg-white border-b border-border">
      <div className={`${lebarMaks} mx-auto px-4 lg:px-6 pt-3 pb-4`}>
        {/* Di luar kerangka (mis. pratinjau lama) baris identitas tetap ada. */}
        {!dalamShell && (
          <div className="flex items-center justify-between gap-3 pb-2">
            <button onClick={() => navigate('/kontraktor')}
              className="min-h-11 font-semibold text-navy hover:text-gold transition-colors text-left">
              Kontraktor AI
              <span className="block text-xs font-normal text-muted-foreground">{profile?.company || 'Workspace Saya'}</span>
            </button>
            <span className="text-navy"><PanelNotifikasi /></span>
          </div>
        )}

        {kembaliKe && (
          <button onClick={() => navigate(kembaliKe)}
            className="min-h-11 -mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-navy transition-colors">
            <ArrowLeft aria-hidden className="h-4 w-4" /> {labelKembali}
          </button>
        )}

        {(judul || aksi || identitas || subjudul) && (
          <div className={`flex flex-col sm:flex-row sm:items-end justify-between gap-3 ${kembaliKe ? '' : 'pt-1'}`}>
            <div className="min-w-0 flex items-start gap-2">
              {/* Di dalam kerangka, laci menu utama sudah memuat semua tab proyek. */}
              {onMenu && !dalamShell && (
                <button onClick={onMenu} aria-label="Menu proyek"
                  className="md:hidden w-11 h-11 -ml-1 rounded-lg border border-border text-navy hover:bg-slate-50 flex items-center justify-center shrink-0">
                  <Menu aria-hidden className="w-5 h-5" />
                </button>
              )}
              <div className="min-w-0">
                {judul && <h1 className="text-xl md:text-2xl font-semibold text-navy leading-tight break-words">{judul}</h1>}
                {identitas}
                {subjudul && <div className="text-sm text-muted-foreground mt-1 min-w-0">{subjudul}</div>}
              </div>
            </div>
            {aksi && <div className="shrink-0 w-full sm:w-auto">{aksi}</div>}
          </div>
        )}

        {children}
      </div>
    </div>
  )
}
