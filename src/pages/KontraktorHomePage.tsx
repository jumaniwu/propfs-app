// ============================================================
// HOME KONTRAKTOR AI — halaman pembuka modul (gaya aplikasi bank):
// kartu proyek, grid menu berikon per kategori, dan aktivitas terbaru.
// Halaman ini hanya "pintu masuk"; seluruh fungsi lama tetap berjalan di
// /cost-control dan dibuka lewat deep-link ?tab=&sub=&project=.
// ============================================================
import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Search, Eye, EyeOff, Plus, ChevronRight, ArrowRight,
  Building2, MapPin, X, ReceiptIcon, Info, MessageSquare, Wallet, TrendingUp, Gauge, FolderOpen,
} from 'lucide-react'
import KontraktorHeader from '@/components/cost/KontraktorHeader'
import HomePanelLapangan from '@/components/cost/HomePanelLapangan'
import HomePanelTagihan from '@/components/cost/HomePanelTagihan'
import { useAuthStore } from '@/store/authStore'
import { useCostStore, type SavedCostProject } from '@/store/costStore'
import {
  MENU_ITEMS, KATEGORI, cariMenu, targetUrl, butuhProyek,
  type MenuItem, type MenuKategori,
} from '@/lib/kontraktorMenu'
import { saringMenuKontraktor } from '@/lib/navKontraktor'
import { MEREK_KONTRAKTOR } from '@/lib/merekKontraktor'
import {
  teamApi, getWorkspaceOwner, setWorkspaceOwner, roleSaatIni, sesiTim, type Workspace,
} from '@/lib/teamApi'
import { aksesLewatPerusahaan } from '@/lib/teamLogin'
import { ROLES } from '@/lib/teamRoles'
import { useBuatProyek } from '@/hooks/useBuatProyek'
import CreateProjectModal from '@/components/cost/CreateProjectModal'
import StatusSinkron from '@/components/cost/StatusSinkron'
import PanelAkun from '@/components/home/PanelAkun'

const HIDE_KEY = 'propfs-kontraktor-hide-amount'

function salam(): string {
  const h = new Date().getHours()
  if (h < 11) return 'Selamat pagi'
  if (h < 15) return 'Selamat siang'
  if (h < 19) return 'Selamat sore'
  return 'Selamat malam'
}

const rp = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`
const rpRingkas = (n: number) => {
  if (n >= 1_000_000_000) return `Rp ${(n / 1_000_000_000).toFixed(2)} M`
  if (n >= 1_000_000) return `Rp ${(n / 1_000_000).toFixed(1)} Jt`
  return rp(n)
}

/** "2026-07-24" → "24 Jul". Kembalikan apa adanya bila bukan tanggal. */
function tglSingkat(iso: string): string {
  const d = new Date(iso)
  if (!iso || Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

/** Ringkasan angka satu proyek untuk kartu di Home. */
function ringkasProyek(p: SavedCostProject) {
  const rab = p.plan?.totalBaselineBudget ?? 0
  const realisasi = (p.realisasiEntries ?? []).reduce((s, e) => s + (e.jumlah ?? 0), 0)
  const comps = p.plan?.components ?? []
  const totalBobot = comps.reduce((s, c) => s + c.totalPlannedCost, 0)
  const progress = totalBobot > 0
    ? comps.reduce((s, c) => s + (c.progressPercentage ?? 0) * c.totalPlannedCost, 0) / totalBobot
    : 0
  const terpakaiPct = rab > 0 ? (realisasi / rab) * 100 : 0
  return { rab, realisasi, progress, terpakaiPct, deviasi: progress - terpakaiPct }
}

export default function KontraktorHomePage() {
  const navigate = useNavigate()
  const { profile, isFeatureEnabled, fiturTambahan } = useAuthStore()
  const superadmin = profile?.role === 'superadmin'
  const { savedProjects, loadProjects, loadProject, projectInfo } = useCostStore()

  // Gerbang kuota + dialog buat proyek, sama persis dengan yang dipakai
  // Dashboard Kontraktor AI.
  const buatProyek = useBuatProyek()

  const [q, setQ] = useState('')
  const [kategori, setKategori] = useState<MenuKategori | 'semua'>('semua')
  const [hideAmount, setHideAmount] = useState(() => localStorage.getItem(HIDE_KEY) === '1')
  const [pickerFor, setPickerFor] = useState<MenuItem | null>(null)
  const [bannerTutup, setBannerTutup] = useState(false)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [wsOwner, setWsOwner] = useState<string | null>(() => getWorkspaceOwner())
  const [wsDimuat, setWsDimuat] = useState(false)
  const timSession = sesiTim()

  useEffect(() => {
    loadProjects()
    // daftar workspace perusahaan tempat pengguna ini menjadi anggota tim
    teamApi().myWorkspaces()
      .then(setWorkspaces)
      .catch(() => setWorkspaces([]))
      .finally(() => setWsDimuat(true))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const role = roleSaatIni(workspaces)
  const wsAktif = workspaces.find(w => w.owner_id === wsOwner)

  function gantiWorkspace(ownerId: string | null) {
    setWorkspaceOwner(ownerId)
    setWsOwner(ownerId)
    // muat ulang agar seluruh store menarik data workspace yang dipilih
    window.location.reload()
  }

  const toggleAmount = () => setHideAmount(v => {
    localStorage.setItem(HIDE_KEY, v ? '0' : '1')
    return !v
  })

  // proyek aktif = yang sedang dibuka, kalau tidak ada → yang terakhir diperbarui
  const urut = useMemo(
    () => [...savedProjects].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
    [savedProjects],
  )
  const proyekAktif = useMemo(
    () => urut.find(p => p.info.id === projectInfo?.id) ?? urut[0] ?? null,
    [urut, projectInfo],
  )

  const menuTersaring = useMemo(() => {
    // Fitur tambahan → paket langganan → peran: lib/navKontraktor.ts, dipakai
    // juga oleh sidebar, supaya keduanya tidak pernah berbeda daftar.
    const byRole = saringMenuKontraktor(MENU_ITEMS, { fiturTambahan, superadmin, isFeatureEnabled, role })
    const byKategori = kategori === 'semua' ? byRole : byRole.filter(i => i.kategori === kategori)
    return cariMenu(byKategori, q)
  }, [kategori, q, isFeatureEnabled, role, fiturTambahan, superadmin])

  // Angka ringkasan seluruh proyek — dihitung dari data yang sudah dimuat.
  const kpi = useMemo(() => {
    let rab = 0, realisasi = 0, bobot = 0
    for (const p of urut) {
      const r = ringkasProyek(p)
      rab += r.rab; realisasi += r.realisasi; bobot += r.progress * r.rab
    }
    return {
      proyek: urut.length, rab, realisasi,
      terpakaiPct: rab > 0 ? (realisasi / rab) * 100 : 0,
      progress: rab > 0 ? bobot / rab : 0,
    }
  }, [urut])

  function bukaMenu(item: MenuItem, projectId?: string) {
    if (butuhProyek(item)) {
      const id = projectId ?? proyekAktif?.info.id
      if (!id) { setPickerFor(item); return }
      loadProject(id)
      navigate(targetUrl(item, id))
      return
    }
    navigate(targetUrl(item))
  }

  // ── Bahan untuk panel dashboard (progres & stok) ──────────────────────────
  const proyekProgres = useMemo(
    () => urut.map(p => ({
      id: p.info.id,
      nama: p.info.projectName,
      progressPct: ringkasProyek(p).progress,
      startDate: p.info.startDate,
      durasiBulan: p.info.targetDurationMonths,
    })),
    [urut],
  )
  // sisa stok dihitung terhadap gabungan Material Schedule seluruh proyek
  const rencanaMaterial = useMemo(
    () => urut.flatMap(p => p.materialSchedule ?? []),
    [urut],
  )

  // ── Aktivitas terbaru: diturunkan dari data lokal (tanpa loading) ──────────
  const aktivitas = useMemo(() => {
    const items: { id: string; ikon: 'biaya' | 'proyek'; teks: string; sub: string; waktu: string }[] = []
    for (const p of urut) {
      for (const e of (p.realisasiEntries ?? []).slice(-4)) {
        items.push({
          id: `${p.info.id}-${e.id}`,
          ikon: 'biaya',
          teks: e.namaMaterial || e.jenisKerja || e.keterangan || 'Pengeluaran dicatat',
          sub: `${p.info.projectName} · ${rpRingkas(e.jumlah ?? 0)}`,
          waktu: e.tanggal ?? '',
        })
      }
    }
    return items.sort((a, b) => b.waktu.localeCompare(a.waktu)).slice(0, 5)
  }, [urut])

  const banner = useMemo(() => {
    const list: string[] = []
    if (savedProjects.length === 0) list.push('Belum ada proyek. Buat proyek pertama Anda untuk mulai memakai Kontraktor AI.')
    else {
      const tanpaRab = savedProjects.filter(p => !p.plan).length
      if (tanpaRab > 0) list.push(`${tanpaRab} proyek belum punya RAB — unggah RAB agar Kurva S & realisasi bisa dihitung.`)
    }
    return list
  }, [savedProjects])

  // Akun tim tidak punya langganan sendiri — aksesnya menumpang langganan
  // Kontraktor AI perusahaan. Diperiksa di sini karena penjaga rute tidak bisa
  // menunggu data workspace yang datang dari jaringan.
  if (timSession && wsDimuat && !aksesLewatPerusahaan(wsAktif ?? workspaces[0])) {
    return (
      <div className="min-h-screen bg-navy flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-3xl p-8 text-center space-y-4 shadow-2xl">
          <div className="w-16 h-16 rounded-full bg-amber-50 flex items-center justify-center mx-auto">
            <Info className="w-7 h-7 text-amber-600" />
          </div>
          <h1 className="font-serif text-xl font-bold text-navy">Langganan Perusahaan Berakhir</h1>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {wsAktif?.perusahaan || workspaces[0]?.perusahaan || 'Perusahaan Anda'} belum
            memperpanjang langganan Kontraktor AI, jadi akun tim untuk sementara tidak bisa dipakai.
            Silakan hubungi admin perusahaan Anda.
          </p>
          <button onClick={() => useAuthStore.getState().signOut().then(() => navigate('/tim/masuk'))}
            className="w-full h-11 rounded-xl bg-navy text-white font-bold text-sm hover:bg-navy/90">
            Keluar
          </button>
        </div>
      </div>
    )
  }

  const namaDepan = (profile?.full_name || 'Rekan').split(' ')[0]
  const sembunyi = (v: string) => (hideAmount ? 'Rp ••••••' : v)

  return (
    <div className="pb-10">
      <KontraktorHeader
        judul={`${salam()}, ${namaDepan}`}
        subjudul="Ringkasan seluruh proyek Anda hari ini"
        identitas={timSession ? (
          // sesi tim dikunci ke satu perusahaan — tidak ada penukar workspace
          <p className="mt-1 text-sm text-muted-foreground">
            {wsAktif?.perusahaan || 'Perusahaan'} · {ROLES.find(r => r.key === role)?.label ?? role}
          </p>
        ) : workspaces.length > 0 ? (
          // pengguna ini anggota tim di perusahaan lain → bisa berpindah workspace
          <label className="mt-2 inline-flex items-center gap-2 text-sm text-muted-foreground">
            <span>Workspace</span>
            <select
              value={wsOwner ?? ''} onChange={e => gantiWorkspace(e.target.value || null)}
              className="h-11 sm:h-9 rounded-lg border border-border bg-white text-navy text-base sm:text-sm px-2 max-w-[240px]">
              <option value="">Workspace Saya</option>
              {workspaces.map(w => (
                <option key={w.owner_id} value={w.owner_id}>
                  {w.perusahaan || w.nama || 'Perusahaan'} ({ROLES.find(r => r.key === w.role)?.label ?? w.role})
                </option>
              ))}
            </select>
          </label>
        ) : undefined}
        aksi={
          <div className="flex gap-2">
            {/* Chat AI bukan modul, melainkan cara memakai semua modul. */}
            <button onClick={() => navigate('/kontraktor/chat')}
              title="Chat AI — catat nota, pemasukan, & pembayaran sekaligus"
              className="flex-1 sm:flex-none h-11 px-4 rounded-lg border border-border bg-white text-navy text-sm font-medium flex items-center justify-center gap-2 hover:bg-slate-50 transition-colors">
              <MessageSquare aria-hidden className="w-4 h-4" /> Chat AI
            </button>
            <button onClick={buatProyek.mulai}
              className="flex-1 sm:flex-none h-11 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold flex items-center justify-center gap-2 hover:bg-orange-800 transition-colors">
              <Plus aria-hidden className="w-4 h-4" /> Proyek baru
            </button>
          </div>
        }
      />

      <div className="max-w-5xl mx-auto px-4 lg:px-6 pt-5 space-y-5">
        {/* ── Angka ringkasan ─────────────────────────────────────────── */}
        <section aria-label="Ringkasan" className="rounded-xl bg-white border border-border">
          <div className="flex items-center justify-between px-4 pt-3">
            <h2 className="text-sm font-semibold text-navy">Ringkasan seluruh proyek</h2>
            <button onClick={toggleAmount} aria-pressed={hideAmount}
              aria-label={hideAmount ? 'Tampilkan nominal' : 'Sembunyikan nominal'}
              className="w-11 h-11 -mr-2 rounded-lg text-muted-foreground hover:text-navy hover:bg-slate-50 flex items-center justify-center">
              {hideAmount ? <EyeOff aria-hidden className="w-4 h-4" /> : <Eye aria-hidden className="w-4 h-4" />}
            </button>
          </div>
          <dl className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-border">
            {[
              { ikon: FolderOpen, label: 'Proyek', nilai: String(kpi.proyek), sub: proyekAktif ? `Aktif: ${proyekAktif.info.projectName}` : 'Belum ada proyek' },
              { ikon: Wallet, label: 'Nilai RAB', nilai: sembunyi(rpRingkas(kpi.rab)), sub: 'Total anggaran' },
              { ikon: ReceiptIcon, label: 'Realisasi', nilai: sembunyi(rpRingkas(kpi.realisasi)), sub: `${kpi.terpakaiPct.toFixed(1)}% dari RAB` },
              { ikon: Gauge, label: 'Progres fisik', nilai: `${kpi.progress.toFixed(1)}%`, sub: 'Rata-rata, dibobot RAB' },
            ].map((k, i) => (
              <div key={k.label} className={`px-4 py-3 ${i % 2 === 1 ? 'border-l border-border' : ''} ${i >= 1 ? 'lg:border-l' : ''}`}>
                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <k.ikon aria-hidden className="w-3.5 h-3.5" /> {k.label}
                </dt>
                <dd className="mt-0.5 text-xl font-semibold text-navy tabular-nums break-words">{k.nilai}</dd>
                <dd className="text-xs text-muted-foreground break-words">{k.sub}</dd>
              </div>
            ))}
          </dl>
        </section>

        {/* Apakah proyek di perangkat ini juga ada di server. */}
        <StatusSinkron />

        {/* Tagihan langganan yang belum dibayar & sambutan pemakai baru. */}
        <PanelAkun />

        {/* ── Banner info ─────────────────────────────────────────────── */}
        {!bannerTutup && banner.length > 0 && (
          <div role="status" className="rounded-xl bg-orange-50 border border-orange-200 p-3 flex items-start gap-3">
            <Info aria-hidden className="w-5 h-5 text-orange-700 shrink-0 mt-0.5" />
            <p className="text-sm text-orange-950 flex-1 leading-relaxed">{banner[0]}</p>
            <button onClick={() => setBannerTutup(true)} aria-label="Tutup pemberitahuan"
              className="w-11 h-11 -m-2.5 rounded-lg text-orange-900 hover:bg-orange-100 flex items-center justify-center shrink-0">
              <X aria-hidden className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* ── Proyek ──────────────────────────────────────────────────── */}
        <section aria-labelledby="judul-proyek" className="rounded-xl bg-white border border-border">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border">
            <h2 id="judul-proyek" className="text-sm font-semibold text-navy">Proyek</h2>
            <span className="text-xs text-muted-foreground">{urut.length} proyek</span>
          </div>
          {urut.length === 0 ? (
            <div className="px-4 py-10 text-center space-y-3">
              <Building2 aria-hidden className="w-9 h-9 mx-auto text-slate-300" />
              <p className="text-sm text-muted-foreground">Belum ada proyek. Buat proyek pertama untuk mulai mengelola RAB, biaya & lapangan.</p>
              <button onClick={buatProyek.mulai}
                className="h-11 px-5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 hover:bg-orange-800 transition-colors">
                <Plus aria-hidden className="w-4 h-4" /> Buat proyek
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {urut.map(p => {
                const r = ringkasProyek(p)
                const aktif = p.info.id === proyekAktif?.info.id
                const bukaProyek = () => { loadProject(p.info.id); navigate('/cost-control?tab=overview') }
                return (
                  <li key={p.info.id} data-proyek-home={p.info.id}
                    className={`px-4 py-3 grid gap-3 md:grid-cols-[minmax(0,1.6fr)_repeat(2,minmax(0,1fr))_minmax(0,1.2fr)_auto] md:items-center ${aktif ? 'bg-orange-50/60' : ''}`}>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy break-words flex items-center gap-2">
                        {p.info.projectName}
                        {aktif && <span className="text-xs font-medium px-1.5 py-0.5 rounded bg-orange-100 text-orange-800">Aktif</span>}
                      </p>
                      <p className="text-xs text-muted-foreground flex items-center gap-1 break-words">
                        <MapPin aria-hidden className="w-3 h-3 shrink-0" />{p.info.location || 'Lokasi belum diisi'}
                        <span aria-hidden>·</span>{p.info.type || 'Proyek'}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-3 md:contents">
                      <div>
                        <p className="text-xs text-muted-foreground">Nilai RAB</p>
                        <p className="text-sm font-semibold text-navy tabular-nums">{sembunyi(rpRingkas(r.rab))}</p>
                      </div>
                      <div>
                        <p className="text-xs text-muted-foreground">Realisasi · {r.terpakaiPct.toFixed(1)}%</p>
                        <p className="text-sm font-semibold text-navy tabular-nums">{hideAmount ? '••••' : rpRingkas(r.realisasi)}</p>
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-xs mb-1">
                        <span className="text-muted-foreground">Progres fisik</span>
                        <span className={`font-semibold tabular-nums ${r.deviasi >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                          {r.progress.toFixed(1)}% ({r.deviasi >= 0 ? '+' : ''}{r.deviasi.toFixed(1)})
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden" role="progressbar"
                        aria-label={`Progres fisik ${p.info.projectName}`} aria-valuemin={0} aria-valuemax={100}
                        aria-valuenow={Math.round(Math.min(100, Math.max(0, r.progress)))}>
                        <div className="h-full bg-navy rounded-full transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, r.progress))}%` }} />
                      </div>
                    </div>
                    <button onClick={bukaProyek}
                      className="h-11 px-4 rounded-lg border border-border text-sm font-medium text-navy hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 transition-colors">
                      Buka <ArrowRight aria-hidden className="w-4 h-4" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        {/* ── Akses cepat (menu) ──────────────────────────────────────── */}
        <section aria-labelledby="judul-menu" className="rounded-xl bg-white border border-border p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <h2 id="judul-menu" className="text-sm font-semibold text-navy">Akses cepat</h2>
            <label className="relative sm:w-64">
              <span className="sr-only">Cari menu</span>
              <Search aria-hidden className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input value={q} onChange={e => setQ(e.target.value)} placeholder="Cari menu…"
                className="w-full h-11 sm:h-10 pl-9 pr-3 rounded-lg border border-border bg-white text-navy text-base sm:text-sm placeholder:text-muted-foreground" />
            </label>
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Kategori menu">
            {KATEGORI.map(k => (
              <button key={k.key} onClick={() => setKategori(k.key)} aria-pressed={kategori === k.key}
                className={`min-h-11 sm:min-h-9 px-3.5 rounded-lg text-sm font-medium transition-colors ${
                  kategori === k.key ? 'bg-navy text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`}>
                {k.label}
              </button>
            ))}
          </div>

          {menuTersaring.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">Menu "{q}" tidak ditemukan.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
              {menuTersaring.map(item => {
                const Icon = item.icon
                return (
                  <button key={item.key} onClick={() => bukaMenu(item)} data-menu-home={item.key}
                    className="min-h-14 flex items-center gap-3 p-2.5 rounded-lg border border-border text-left hover:border-slate-300 hover:bg-slate-50 transition-colors">
                    <span aria-hidden className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${item.tone}`}>
                      <Icon className="w-5 h-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-navy leading-tight break-words">{item.label}</span>
                      {item.tag && <span className="mt-0.5 inline-block text-xs font-semibold text-orange-700">{item.tag}</span>}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </section>

        {/* ── Panel lapangan: approval material, progres, stok menipis ── */}
        <HomePanelLapangan
          role={role}
          proyek={proyekProgres}
          rencanaMaterial={rencanaMaterial}
          approverNama={profile?.full_name || 'Manajemen'}
          onBukaProyek={id => { loadProject(id); navigate('/cost-control?tab=overview') }}
          onBukaMaterial={sub => navigate(`/kontraktor/material?sub=${sub}`)}
          onBukaProcurement={() => navigate('/kontraktor/procurement?sub=po')}
        />

        {/* ── Tagihan vendor yang menunggu diperiksa ──────────────────── */}
        <HomePanelTagihan
          role={role}
          onBuka={() => navigate('/kontraktor/procurement?sub=invoice')}
        />

        {/* ── Aktivitas terbaru ───────────────────────────────────────── */}
        <section aria-labelledby="judul-aktivitas" className="rounded-xl bg-white border border-border">
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <h2 id="judul-aktivitas" className="text-sm font-semibold text-navy flex items-center gap-2">
              <TrendingUp aria-hidden className="w-4 h-4 text-muted-foreground" /> Aktivitas terbaru
            </h2>
            {proyekAktif && (
              <button onClick={() => { loadProject(proyekAktif.info.id); navigate('/cost-control?tab=realisasi') }}
                className="min-h-11 -my-2 text-sm font-medium text-orange-700 hover:text-orange-800 flex items-center gap-0.5">
                Lihat semua <ChevronRight aria-hidden className="w-4 h-4" />
              </button>
            )}
          </div>
          {aktivitas.length === 0 ? (
            <p className="text-sm text-muted-foreground px-4 py-8 text-center">
              Belum ada aktivitas. Catat pengeluaran atau minta pekerja mengisi laporan harian.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {aktivitas.map(a => (
                <li key={a.id} className="flex items-center gap-3 px-4 py-2.5">
                  <span aria-hidden className="w-9 h-9 rounded-lg bg-rose-50 text-rose-700 flex items-center justify-center shrink-0">
                    <ReceiptIcon className="w-4 h-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-navy break-words">{a.teks}</p>
                    <p className="text-xs text-muted-foreground break-words">{a.sub}</p>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0 tabular-nums">{tglSingkat(a.waktu)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <p className="text-center text-xs text-muted-foreground">
          {MEREK_KONTRAKTOR.nama} · {MEREK_KONTRAKTOR.keluarga}
        </p>
      </div>

      {/* ══ PILIH PROYEK ═════════════════════════════════════════════════ */}
      {pickerFor && (
        <div className="fixed inset-0 z-[80] bg-slate-950/50 flex items-end sm:items-center justify-center"
          onClick={() => setPickerFor(null)} role="dialog" aria-modal="true" aria-label="Pilih proyek">
          <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[80vh] overflow-y-auto"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-semibold text-navy">Pilih proyek</h3>
                <p className="text-sm text-muted-foreground">
                  Menu <b>{pickerFor.label}</b> dibuka per proyek.
                </p>
              </div>
              <button onClick={() => setPickerFor(null)} aria-label="Tutup"
                className="w-11 h-11 -mr-2 -mt-2 rounded-lg text-muted-foreground hover:bg-slate-100 flex items-center justify-center">
                <X aria-hidden className="w-5 h-5" />
              </button>
            </div>

            {urut.length === 0 ? (
              <div className="py-8 text-center space-y-3">
                <Building2 aria-hidden className="w-10 h-10 mx-auto text-slate-300" />
                <p className="text-sm text-muted-foreground">Belum ada proyek tersimpan.</p>
                <button onClick={buatProyek.mulai}
                  className="h-11 px-5 rounded-lg bg-primary text-primary-foreground text-sm font-semibold">
                  Buat Proyek Baru
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {urut.map(p => (
                  <button key={p.info.id}
                    onClick={() => { const it = pickerFor; setPickerFor(null); bukaMenu(it, p.info.id) }}
                    className="w-full min-h-11 text-left rounded-lg border border-border px-3 py-2.5 hover:border-slate-400 hover:bg-slate-50 transition-colors">
                    <p className="text-sm font-medium text-navy break-words">{p.info.projectName}</p>
                    <p className="text-xs text-muted-foreground break-words">
                      {p.info.location || 'Lokasi belum diisi'} · {rpRingkas(p.plan?.totalBaselineBudget ?? 0)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Dialog buat proyek — dibuka langsung dari Beranda. Setelah tersimpan,
          langsung dibawa ke RAB proyek barunya: itu langkah berikutnya. */}
      {buatProyek.terbuka && (
        <CreateProjectModal
          onClose={buatProyek.tutup}
          onCreated={() => { buatProyek.tutup(); navigate('/cost-control?tab=rab') }}
        />
      )}
    </div>
  )
}
