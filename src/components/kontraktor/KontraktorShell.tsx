// ============================================================
// Kerangka sistem kontraktor — tampilan keluarga "One"
// (PropFS One, PMS One): sidebar gelap di kiri, bilah atas putih, isi di
// latar slate-50. design-system/kontraktor/MASTER.md.
//
// Kerangka ini HANYA tampilan & navigasi. Tidak ada data yang dibaca atau
// ditulis selain yang sudah dilakukan halaman-halamannya sendiri: daftar
// proyek dari costStore, workspace dari teamApi, menu dari katalog yang sama
// dengan Beranda.
// ============================================================
import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  Menu, X, Search, ChevronDown, ChevronRight, LayoutDashboard, Users, LogOut,
  HardHat, Building2, Loader2, FolderKanban,
} from 'lucide-react'
import { useAuthStore } from '@/store/authStore'
import { useCostStore } from '@/store/costStore'
import { MENU_ITEMS, cariMenu, targetUrl, butuhProyek, type MenuItem, type MenuKategori } from '@/lib/kontraktorMenu'
import { saringMenuKontraktor, grupMenu, menuAktif, grupAktif, inisial } from '@/lib/navKontraktor'
import { teamApi, getWorkspaceOwner, setWorkspaceOwner, roleSaatIni, sesiTim, type Workspace } from '@/lib/teamApi'
import { ROLES } from '@/lib/teamRoles'
import { MEREK_KONTRAKTOR } from '@/lib/merekKontraktor'
import PanelNotifikasi from '@/components/cost/PanelNotifikasi'
import { ShellKontraktor } from './konteksShell'

const KUNCI_GRUP = 'propfs:kontraktor:grup-terbuka'

function bacaGrup(): Partial<Record<MenuKategori, boolean>> {
  try { return JSON.parse(localStorage.getItem(KUNCI_GRUP) || '{}') } catch { return {} }
}

export function LogoProduk({ kecil = false }: { kecil?: boolean }) {
  return (
    <span aria-hidden className={`${kecil ? 'w-8 h-8 rounded-lg' : 'w-9 h-9 rounded-xl'} shrink-0 bg-gradient-to-br from-orange-500 to-orange-700 text-white flex items-center justify-center shadow-sm`}>
      <HardHat className={kecil ? 'w-4 h-4' : 'w-5 h-5'} />
    </span>
  )
}

export default function KontraktorShell({ children }: { children?: ReactNode }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { profile, user, isFeatureEnabled, fiturTambahan } = useAuthStore()
  const superadmin = profile?.role === 'superadmin'
  const savedProjects = useCostStore(s => s.savedProjects)
  const projectInfo = useCostStore(s => s.projectInfo)
  const loadProject = useCostStore(s => s.loadProject)
  const loadProjects = useCostStore(s => s.loadProjects)

  const [laci, setLaci] = useState(false)
  const [q, setQ] = useState('')
  const [pickerFor, setPickerFor] = useState<MenuItem | null>(null)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [grupTerbuka, setGrupTerbuka] = useState(bacaGrup)
  const cariDesktop = useRef<HTMLInputElement>(null)
  const cariLaci = useRef<HTMLInputElement>(null)
  const timSession = sesiTim()
  const wsOwner = getWorkspaceOwner()

  useEffect(() => {
    teamApi().myWorkspaces().then(setWorkspaces).catch(() => setWorkspaces([]))
  }, [user?.id])

  // Halaman yang dibuka langsung dari tautan (mis. /kontraktor/procurement)
  // belum memuat daftar proyek, jadi "Proyek aktif" kosong. Beranda & ruang
  // kerja memuatnya sendiri — di sana tidak dipanggil dua kali.
  useEffect(() => {
    const jalur = location.pathname.replace(/\/+$/, '')
    if (user && savedProjects.length === 0 && jalur !== '/kontraktor' && jalur !== '/cost-control') loadProjects()
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  const role = roleSaatIni(workspaces)
  const wsAktif = workspaces.find(w => w.owner_id === wsOwner)
  const labelPeran = ROLES.find(r => r.key === role)?.label ?? role

  const menu = useMemo(
    () => saringMenuKontraktor(MENU_ITEMS, { fiturTambahan, superadmin, isFeatureEnabled, role }),
    [fiturTambahan, superadmin, isFeatureEnabled, role],
  )
  const grup = useMemo(() => grupMenu(menu), [menu])
  const hasilCari = useMemo(() => (q.trim() ? cariMenu(menu, q) : []), [menu, q])
  const kunciAktif = menuAktif(menu, location.pathname, location.search)
  const diBeranda = location.pathname.replace(/\/+$/, '') === '/kontraktor'
  const grupSekarang = grupAktif(grup, kunciAktif)

  const urut = useMemo(
    () => [...savedProjects].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')),
    [savedProjects],
  )
  // Aturan yang sama dengan Beranda: yang sedang dibuka, atau yang terakhir
  // diperbarui. Menu per proyek juga dibuka untuk proyek ini.
  const proyekAktif = projectInfo ?? urut[0]?.info ?? null

  // Berpindah halaman menutup laci & mengosongkan pencarian.
  useEffect(() => { setLaci(false); setQ('') }, [location.pathname, location.search])
  // Halaman baru dibuka dari atas — posisi gulir halaman sebelumnya tidak
  // ikut terbawa (judul & tautan kembali tertutup bilah atas). Pergantian tab
  // di dalam ruang kerja (hanya ?tab= yang berubah) tidak menggulir.
  useEffect(() => { window.scrollTo(0, 0) }, [location.pathname])

  // Ctrl/⌘ + K: cari menu.
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (window.matchMedia('(min-width: 1024px)').matches) cariDesktop.current?.focus()
        else { setLaci(true); setTimeout(() => cariLaci.current?.focus(), 50) }
      }
      if (e.key === 'Escape') { setLaci(false); setPickerFor(null) }
    }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])

  function bukaMenu(item: MenuItem, projectId?: string) {
    if (butuhProyek(item)) {
      const id = projectId ?? proyekAktif?.id
      if (!id) { setPickerFor(item); return }
      loadProject(id)
      navigate(targetUrl(item, id))
      return
    }
    navigate(targetUrl(item))
  }

  function aturGrup(k: MenuKategori, buka: boolean) {
    setGrupTerbuka(lama => {
      const baru = { ...lama, [k]: buka }
      try { localStorage.setItem(KUNCI_GRUP, JSON.stringify(baru)) } catch { /* tidak apa-apa */ }
      return baru
    })
  }

  function gantiWorkspace(ownerId: string | null) {
    setWorkspaceOwner(ownerId)
    // muat ulang agar seluruh store menarik data workspace yang dipilih
    window.location.reload()
  }

  async function keluar() {
    await useAuthStore.getState().signOut()
    navigate(timSession ? '/tim/masuk' : '/auth')
  }

  const namaProyek = proyekAktif?.projectName

  const isiSidebar = (cariRef: React.RefObject<HTMLInputElement>) => (
    <div className="flex flex-col h-full min-h-0">
      {/* Merek */}
      <button onClick={() => navigate('/kontraktor')}
        className="flex items-center gap-2.5 px-3 py-2.5 text-left rounded-lg mx-1 hover:bg-white/5 transition-colors">
        <LogoProduk kecil />
        <span className="min-w-0">
          <span className="block text-[15px] font-semibold text-white leading-tight truncate">{MEREK_KONTRAKTOR.nama}</span>
          <span className="block text-xs text-slate-400 truncate">{MEREK_KONTRAKTOR.deskripsi}</span>
        </span>
      </button>

      <div className="px-3 space-y-1.5">
        {/* Perusahaan — sesi tim dikunci ke satu perusahaan */}
        {timSession ? (
          <p className="px-1 text-xs text-slate-400 truncate">
            {wsAktif?.perusahaan || workspaces[0]?.perusahaan || 'Perusahaan'} · {labelPeran}
          </p>
        ) : workspaces.length > 0 ? (
          <label className="relative block" title="Perusahaan">
            <span className="sr-only">Perusahaan</span>
            <Building2 aria-hidden className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <select value={wsOwner ?? ''} onChange={e => gantiWorkspace(e.target.value || null)}
              className="w-full h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-base lg:text-sm pl-9 pr-2">
              <option value="">Workspace Saya</option>
              {workspaces.map(w => (
                <option key={w.owner_id} value={w.owner_id}>
                  {w.perusahaan || w.nama || 'Perusahaan'} ({ROLES.find(r => r.key === w.role)?.label ?? w.role})
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {/* Proyek aktif — memilih di sini sama dengan memilih di header modul */}
        <label className="relative block" title="Proyek aktif">
          <span className="sr-only">Proyek aktif</span>
          <FolderKanban aria-hidden className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
          <select data-shell-proyek value={proyekAktif?.id ?? ''} disabled={!urut.length && !projectInfo}
            onChange={e => { if (e.target.value) loadProject(e.target.value) }}
            className="w-full h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 text-base lg:text-sm pl-9 pr-2 disabled:opacity-60">
            {!proyekAktif && <option value="">Belum ada proyek</option>}
            {projectInfo && !urut.some(p => p.info.id === projectInfo.id) && (
              <option value={projectInfo.id}>{projectInfo.projectName}</option>
            )}
            {urut.map(p => <option key={p.info.id} value={p.info.id}>{p.info.projectName}</option>)}
          </select>
        </label>

        <label className="relative block">
          <span className="sr-only">Cari menu</span>
          <Search aria-hidden className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input ref={cariRef} data-shell-cari value={q} onChange={e => setQ(e.target.value)} placeholder="Cari menu…"
            className="w-full h-10 rounded-lg bg-slate-800 border border-slate-700 text-slate-100 placeholder:text-slate-400 text-base lg:text-sm pl-9 pr-3" />
        </label>
      </div>

      <nav aria-label="Menu utama" className="flex-1 min-h-0 overflow-y-auto px-2 py-2 space-y-px">
        {q.trim() ? (
          hasilCari.length ? hasilCari.map(i => (
            <ItemMenu key={i.key} item={i} aktif={i.key === kunciAktif} onBuka={() => bukaMenu(i)} />
          )) : <p className="px-3 py-4 text-sm text-slate-400">Menu "{q}" tidak ditemukan.</p>
        ) : (
          <>
            <button onClick={() => navigate('/kontraktor')} aria-current={diBeranda ? 'page' : undefined}
              className={`w-full min-h-10 flex items-center gap-3 px-3 rounded-lg text-sm font-medium transition-colors ${
                diBeranda ? 'bg-primary text-primary-foreground' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}>
              <LayoutDashboard aria-hidden className="w-[18px] h-[18px] shrink-0" /> Beranda
            </button>
            {grup.map(g => {
              const terbuka = grupTerbuka[g.kategori] ?? (g.kategori === grupSekarang || g.kategori === 'proyek')
              const idDaftar = `grup-${g.kategori}`
              return (
                <div key={g.kategori} className="pt-1">
                  <button onClick={() => aturGrup(g.kategori, !terbuka)} aria-expanded={terbuka} aria-controls={idDaftar}
                    className="w-full min-h-9 flex items-center justify-between px-3 rounded-lg text-xs font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-200 transition-colors">
                    <span>{g.label}</span>
                    <span className="flex items-center gap-1.5">
                      <span className="tabular-nums font-medium">{g.items.length}</span>
                      <ChevronRight aria-hidden className={`w-4 h-4 transition-transform ${terbuka ? 'rotate-90' : ''}`} />
                    </span>
                  </button>
                  {terbuka && (
                    <div id={idDaftar} className="space-y-px">
                      {g.items.map(i => (
                        <ItemMenu key={i.key} item={i} aktif={i.key === kunciAktif} onBuka={() => bukaMenu(i)} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </>
        )}
      </nav>

      {/* Pengguna — satu baris: ketuk nama untuk profil, ikon untuk keluar */}
      <div className="border-t border-slate-800 p-2 flex items-center gap-1">
        <button onClick={() => navigate('/profile')} title="Profil & langganan"
          className="flex-1 min-w-0 min-h-11 flex items-center gap-2.5 px-2 rounded-lg text-left hover:bg-white/5 transition-colors">
          <span aria-hidden className="w-8 h-8 rounded-full bg-slate-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {inisial(profile?.full_name || user?.email)}
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-white truncate">{profile?.full_name || user?.email || 'Pengguna'}</span>
            <span className="block text-xs text-slate-400 truncate">{labelPeran}<span className="sr-only"> — buka profil &amp; langganan</span></span>
          </span>
        </button>
        <button onClick={() => void keluar()} aria-label="Keluar" title="Keluar"
          className="w-11 h-11 shrink-0 rounded-lg text-slate-300 hover:bg-white/5 hover:text-white flex items-center justify-center transition-colors">
          <LogOut aria-hidden className="w-[18px] h-[18px]" />
        </button>
      </div>
    </div>
  )

  return (
    <ShellKontraktor.Provider value={{ dalamShell: true, bukaMenu: () => setLaci(true) }}>
      <div className="tema-kontraktor min-h-screen">
        <a href="#isi-utama"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:bg-white focus:text-navy focus:px-4 focus:py-2 focus:rounded-lg focus:shadow">
          Lewati ke isi halaman
        </a>

        {/* Sidebar desktop */}
        <aside data-shell-sidebar className="hidden lg:flex fixed inset-y-0 left-0 w-64 bg-navy z-40 flex-col" aria-label="Navigasi">
          {isiSidebar(cariDesktop)}
        </aside>

        {/* Laci HP & tablet */}
        {laci && (
          <div className="lg:hidden fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label="Menu">
            <button className="absolute inset-0 bg-slate-950/60" onClick={() => setLaci(false)} aria-label="Tutup menu" tabIndex={-1} />
            <aside data-shell-laci className="relative h-full w-[86%] max-w-xs bg-navy shadow-2xl flex flex-col">
              <button onClick={() => setLaci(false)} aria-label="Tutup menu"
                className="absolute top-1.5 right-1.5 z-10 w-11 h-11 rounded-lg text-slate-300 hover:bg-white/10 flex items-center justify-center">
                <X aria-hidden className="w-5 h-5" />
              </button>
              {isiSidebar(cariLaci)}
            </aside>
          </div>
        )}

        <div className="lg:pl-64 min-h-screen flex flex-col">
          {/* Bilah atas */}
          <header data-shell-atas className="sticky top-0 z-30 h-14 bg-white/95 backdrop-blur border-b border-border flex items-center gap-2 px-2 sm:px-4 lg:px-6">
            <button onClick={() => setLaci(true)} aria-label="Buka menu" aria-expanded={laci}
              className="lg:hidden w-11 h-11 rounded-lg text-navy hover:bg-slate-100 flex items-center justify-center shrink-0">
              <Menu aria-hidden className="w-5 h-5" />
            </button>
            <button onClick={() => navigate('/kontraktor')} className="lg:hidden min-h-11 flex items-center gap-2 min-w-0 text-left">
              <LogoProduk kecil />
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-navy leading-tight truncate">{MEREK_KONTRAKTOR.nama}</span>
                <span className="block text-xs text-muted-foreground truncate">{namaProyek || MEREK_KONTRAKTOR.deskripsi}</span>
              </span>
            </button>
            <p className="hidden lg:flex items-center gap-2 min-w-0 text-sm text-muted-foreground">
              <Building2 aria-hidden className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Proyek aktif: <b className="font-semibold text-navy">{namaProyek || 'belum dipilih'}</b>
              </span>
            </p>

            <div className="ml-auto flex items-center gap-1 shrink-0">
              <button onClick={() => cariDesktop.current?.focus()}
                className="hidden lg:flex items-center gap-2 h-10 pl-3 pr-2 rounded-lg border border-border text-sm text-muted-foreground hover:border-slate-300 transition-colors">
                <Search aria-hidden className="w-4 h-4" /> Cari menu
                <kbd className="ml-2 text-xs font-mono px-1.5 py-0.5 rounded border border-border bg-slate-50">Ctrl K</kbd>
              </button>
              <button onClick={() => { setLaci(true); setTimeout(() => cariLaci.current?.focus(), 50) }} aria-label="Cari menu"
                className="lg:hidden w-11 h-11 rounded-lg text-navy hover:bg-slate-100 flex items-center justify-center">
                <Search aria-hidden className="w-5 h-5" />
              </button>
              <button onClick={() => navigate('/kontraktor/tim')} aria-label="Tim & pengguna" title="Tim & pengguna"
                className="w-11 h-11 rounded-lg text-navy hover:bg-slate-100 flex items-center justify-center">
                <Users aria-hidden className="w-5 h-5" />
              </button>
              <span className="text-navy"><PanelNotifikasi /></span>
              <button onClick={() => navigate('/profile')} aria-label="Profil"
                className="hidden sm:flex items-center gap-2 h-11 pl-1 pr-2 rounded-lg hover:bg-slate-100 transition-colors">
                <span aria-hidden className="w-8 h-8 rounded-full bg-navy text-white text-xs font-semibold flex items-center justify-center">
                  {inisial(profile?.full_name || user?.email)}
                </span>
                <span className="hidden xl:block text-left leading-tight">
                  <span className="block text-sm font-medium text-navy max-w-[160px] truncate">{profile?.full_name || 'Pengguna'}</span>
                  <span className="block text-xs text-muted-foreground">{labelPeran}</span>
                </span>
                <ChevronDown aria-hidden className="hidden xl:block w-4 h-4 text-muted-foreground" />
              </button>
            </div>
          </header>

          <main id="isi-utama" className="flex-1 min-w-0">
            {/* Batas muat sendiri: berpindah halaman tidak membuat seluruh
                kerangka berkedip menjadi layar muat. */}
            <Suspense fallback={
              <div className="p-12 flex justify-center text-muted-foreground" role="status" aria-label="Memuat halaman">
                <Loader2 aria-hidden className="w-6 h-6 animate-spin" />
              </div>
            }>
              {children ?? <Outlet />}
            </Suspense>
          </main>
        </div>

        {/* Pilih proyek untuk menu yang dibuka per proyek */}
        {pickerFor && (
          <div className="fixed inset-0 z-[80] bg-slate-950/50 flex items-end sm:items-center justify-center"
            onClick={() => setPickerFor(null)} role="dialog" aria-modal="true" aria-label="Pilih proyek">
            <div className="bg-white w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl p-5 space-y-3 max-h-[80vh] overflow-y-auto"
              onClick={e => e.stopPropagation()}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-semibold text-navy">Pilih proyek</h2>
                  <p className="text-sm text-muted-foreground">Menu <b>{pickerFor.label}</b> dibuka per proyek.</p>
                </div>
                <button onClick={() => setPickerFor(null)} aria-label="Tutup"
                  className="w-11 h-11 -mr-2 -mt-2 rounded-lg text-muted-foreground hover:bg-slate-100 flex items-center justify-center">
                  <X aria-hidden className="w-5 h-5" />
                </button>
              </div>
              {urut.length === 0 ? (
                <p className="text-sm text-muted-foreground py-6 text-center">
                  Belum ada proyek tersimpan. Buat proyek dari Beranda.
                </p>
              ) : urut.map(p => (
                <button key={p.info.id}
                  onClick={() => { const it = pickerFor; setPickerFor(null); bukaMenu(it, p.info.id) }}
                  className="w-full min-h-11 text-left rounded-lg border border-border px-3 py-2.5 hover:border-slate-400 hover:bg-slate-50 transition-colors">
                  <span className="block text-sm font-medium text-navy">{p.info.projectName}</span>
                  <span className="block text-xs text-muted-foreground">{p.info.location || 'Lokasi belum diisi'}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </ShellKontraktor.Provider>
  )
}

function ItemMenu({ item, aktif, onBuka }: { item: MenuItem; aktif: boolean; onBuka: () => void }) {
  const Ikon = item.icon
  return (
    <button onClick={onBuka} aria-current={aktif ? 'page' : undefined} data-shell-menu={item.key}
      className={`w-full min-h-10 py-1.5 flex items-center gap-3 px-3 rounded-lg text-sm transition-colors text-left ${
        aktif ? 'bg-primary text-primary-foreground font-medium' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}>
      <Ikon aria-hidden className="w-[18px] h-[18px] shrink-0" />
      <span className="flex-1 min-w-0 break-words">{item.label}</span>
      {item.tag && (
        <span className={`text-xs font-semibold px-1.5 py-0.5 rounded ${aktif ? 'bg-white/20 text-white' : 'bg-orange-500/15 text-orange-300'}`}>
          {item.tag}
        </span>
      )}
    </button>
  )
}
