// ============================================================
// PropFS — Absensi Tukang lintas proyek
//
// Tukang tidak menetap di satu proyek: hari ini di ruko, besok di
// perumahan, lusa setengah hari di dua tempat. Selama absensi dicatat PER
// PROYEK, setiap pindah berarti mendaftarkan orangnya lagi di buku proyek
// lain — dan rekap seorang tukang tersebar di banyak buku.
//
// Di sini: SATU daftar tukang untuk seluruh perusahaan, dan setiap hari
// cukup memilih di proyek mana masing-masing bekerja. Catatannya tetap masuk
// ke laporan harian proyek itu, jadi rekap per proyek, laporan harian, dan
// kalender progres yang sudah ada membaca data yang sama.
// ============================================================
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  ArrowLeft, Users, CalendarDays, BarChart3, UserCog, Loader2, RefreshCw, ChevronLeft,
  ChevronRight, Copy, CheckCheck, Plus, X, Search, AlertTriangle, CheckCircle2, FileSpreadsheet,
  Pencil, Merge, ChevronDown, Check, Building2, UserCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/store/authStore'
import { teamApi, roleSaatIni, getWorkspaceOwner, type Workspace } from '@/lib/teamApi'
import { can } from '@/lib/teamRoles'
import { tanggalHariIni } from '@/lib/leads'
import { STATUS_HADIR, bulat, type StatusHadir } from '@/lib/absensiPekerja'
import { bacaAngkaRupiah, tampilRupiah } from '@/lib/isianRupiah'
import { simpanXlsx } from '@/lib/unduhBerkas'
import { absensiTukangApi, type DataTukang } from '@/lib/absensiTukangApi'
import {
  isianAwal, sudahTercatat, salinHariSebelumnya, tambahProyekKedua, susunKiriman, ringkasIsian,
  kalimatRingkas, rekapPeriode, rentangPeriode, geserPeriode, calonGanda, tukangAktif,
  keadaanDiProyek, pilihDiProyek, lepasDariProyek, mandorHariIni, salinKemarinDiProyek,
  type Tukang, type ProyekAbsen, type CatatanAbsen, type IsianHarian, type JenisPeriode, type RekapTukang,
} from '@/lib/absensiTukang'

type Tab = 'absen' | 'rekap' | 'tukang'

const pesanGalat = (e: unknown) => (e instanceof Error ? e.message : String(e))
const rp = (n: number | null | undefined) => (n == null ? '—' : `Rp ${Math.round(n).toLocaleString('id-ID')}`)
const rpRingkas = (n: number) => (!n ? '—' : n >= 1_000_000
  ? `Rp ${(n / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} jt`
  : `Rp ${Math.round(n / 1000).toLocaleString('id-ID')} rb`)

/** Geser tanggal YYYY-MM-DD sekian hari, tanpa bergeser zona waktu. */
function geserHari(tanggal: string, hari: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(tanggal)
  if (!m) return tanggal
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + hari)).toISOString().slice(0, 10)
}

function labelTanggal(t: string, panjang = false): string {
  const d = new Date(`${t}T00:00:00`)
  if (Number.isNaN(d.getTime())) return t
  return d.toLocaleDateString('id-ID', panjang
    ? { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }
    : { weekday: 'short', day: 'numeric', month: 'short' })
}

// Pilihan yang diingat per perangkat: cara mengabsen & proyek terakhir.
const KUNCI_MODE = 'propfs:absensi-tukang:mode'
const KUNCI_PROYEK = 'propfs:absensi-tukang:proyek'
function bacaLaci(k: string): string {
  try { return localStorage.getItem(k) ?? '' } catch { return '' }
}
function simpanLaci(k: string, v: string) {
  try { localStorage.setItem(k, v) } catch { /* tidak apa-apa */ }
}

function labelPeriode(jenis: JenisPeriode, dari: string, sampai: string): string {
  if (jenis === 'bulan') {
    return new Date(`${dari}T00:00:00`).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' })
  }
  const a = new Date(`${dari}T00:00:00`), b = new Date(`${sampai}T00:00:00`)
  const kiri = a.toLocaleDateString('id-ID', { day: 'numeric', ...(a.getMonth() !== b.getMonth() ? { month: 'short' } : {}) })
  return `${kiri} – ${b.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}`
}

export default function AbsensiTukangPage() {
  const navigate = useNavigate()
  const profile = useAuthStore(s => s.profile)
  const user = useAuthStore(s => s.user)

  const [tab, setTab] = useState<Tab>('absen')
  const [tukang, setTukang] = useState<Tukang[]>([])
  const [proyek, setProyek] = useState<ProyekAbsen[]>([])
  const [memuat, setMemuat] = useState(true)
  const [galat, setGalat] = useState('')
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const [peranSiap, setPeranSiap] = useState(!getWorkspaceOwner())

  const muat = useCallback(async () => {
    setMemuat(true)
    try {
      const [t, p] = await Promise.all([absensiTukangApi().listTukang(), absensiTukangApi().listProyek()])
      setTukang(t); setProyek(p); setGalat('')
    } catch (e) {
      setGalat(pesanGalat(e))
    } finally { setMemuat(false) }
  }, [])
  useEffect(() => { void muat() }, [muat])

  useEffect(() => {
    if (!getWorkspaceOwner()) return
    teamApi().myWorkspaces().then(setWorkspaces).catch(() => { /* server tetap menjaga */ })
      .finally(() => setPeranSiap(true))
  }, [])

  const peran = roleSaatIni(workspaces)
  // Sebelum peran diketahui, tombolnya tetap tersedia: server yang menjaga.
  const bolehTulis = !peranSiap || can(peran, 'lapangan', 'tulis')
  const bolehGabung = !peranSiap || ['pemilik', 'manajemen', 'pm'].includes(peran)
  const pelaporAwal = (profile?.full_name ?? '').trim() || (user?.email ?? '').split('@')[0]

  const muatTukang = useCallback(async () => {
    try { setTukang(await absensiTukangApi().listTukang()) } catch (e) { setGalat(pesanGalat(e)) }
  }, [])

  return (
    <div className="fokus-jelas min-h-screen bg-slate-100 pb-6">
      <div className="bg-navy text-white px-4 py-4">
        <button onClick={() => navigate(-1)} className="min-h-11 -my-2 flex items-center gap-1.5 text-white/80 text-xs mb-0 focus-visible:outline-white">
          <ArrowLeft aria-hidden className="w-3.5 h-3.5" /> Kembali
        </button>
        <div className="flex items-center gap-2">
          <Users aria-hidden className="w-5 h-5 shrink-0" />
          <div className="min-w-0">
            <p className="font-bold text-sm">Absensi Tukang</p>
            <p className="text-white/70 text-xs">Satu daftar tukang untuk semua proyek — pilih lokasi kerjanya tiap hari</p>
          </div>
        </div>
      </div>

      <div className="max-w-lg mx-auto p-3 space-y-3">
        <div role="tablist" aria-label="Bagian absensi tukang" className="bg-white rounded-2xl border border-border grid grid-cols-3 overflow-hidden">
          {([['absen', 'Absen Harian', CalendarDays], ['rekap', 'Rekap', BarChart3], ['tukang', 'Data Tukang', UserCog]] as const)
            .map(([key, label, Ikon]) => (
              <button key={key} data-tab={key} onClick={() => setTab(key)} role="tab" aria-selected={tab === key}
                className={`min-h-11 flex flex-col items-center gap-1 py-2.5 text-xs font-bold transition-colors ${
                  tab === key ? 'text-navy border-b-2 border-navy bg-navy/5' : 'text-muted-foreground'}`}>
                <Ikon aria-hidden className="w-4 h-4" />
                {label}
              </button>
            ))}
        </div>

        {memuat ? (
          <div className="p-10 flex justify-center text-muted-foreground"><Loader2 aria-hidden className="w-5 h-5 animate-spin" /></div>
        ) : galat ? (
          <div data-galat className="bg-white rounded-2xl border border-rose-200 p-4 space-y-3">
            <p className="text-xs text-rose-800 leading-relaxed break-words">{galat}</p>
            <Button size="sm" variant="outline" className="h-11 px-4 gap-1.5" onClick={() => void muat()}>
              <RefreshCw aria-hidden className="w-3.5 h-3.5" /> Coba lagi
            </Button>
          </div>
        ) : tab === 'absen' ? (
          <TabAbsen tukang={tukang} proyek={proyek} bolehTulis={bolehTulis} pelaporAwal={pelaporAwal}
            keDataTukang={() => setTab('tukang')} onTukangBaru={t => setTukang(d => [...d, t])} />
        ) : tab === 'rekap' ? (
          <TabRekap tukang={tukang} proyek={proyek} />
        ) : (
          <TabTukang tukang={tukang} bolehTulis={bolehTulis} bolehGabung={bolehGabung}
            onUbah={muatTukang} onTukangBaru={t => setTukang(d => [...d, t])} />
        )}
      </div>
    </div>
  )
}

// ── Absen harian ────────────────────────────────────────────────────────────

function TabAbsen({ tukang, proyek, bolehTulis, pelaporAwal, keDataTukang, onTukangBaru }: {
  tukang: Tukang[]; proyek: ProyekAbsen[]; bolehTulis: boolean; pelaporAwal: string
  keDataTukang: () => void; onTukangBaru: (t: Tukang) => void
}) {
  const hariIni = tanggalHariIni()
  const [tanggal, setTanggal] = useState(hariIni)
  const [catatan, setCatatan] = useState<CatatanAbsen[]>([])
  const [isian, setIsian] = useState<IsianHarian[]>([])
  const [memuat, setMemuat] = useState(true)
  const [galat, setGalat] = useState('')
  const [info, setInfo] = useState('')
  const [berhasil, setBerhasil] = useState('')
  const [menyimpan, setMenyimpan] = useState(false)
  const [diubah, setDiubah] = useState(false)
  const [cari, setCari] = useState('')
  const [belumSaja, setBelumSaja] = useState(false)
  const [pelapor, setPelapor] = useState(pelaporAwal)
  const [tambah, setTambah] = useState(false)
  // Bawaan: masuk ke proyek, lalu pilih siapa yang hadir di sana.
  const [mode, setMode] = useState<'proyek' | 'tukang'>(() => (bacaLaci(KUNCI_MODE) === 'tukang' ? 'tukang' : 'proyek'))
  const [pilihanProyek, setPilihanProyek] = useState(() => bacaLaci(KUNCI_PROYEK))
  const [saring, setSaring] = useState<'semua' | 'dipilih' | 'bebas'>('semua')

  // Bilah Simpan menempel di bawah layar: kontrol yang difokus lewat papan
  // ketik digulir sampai di atasnya, tidak tertutup (WCAG 2.4.11).
  useEffect(() => {
    const akar = document.documentElement
    const lama = akar.style.scrollPaddingBottom
    akar.style.scrollPaddingBottom = '11rem'
    return () => { akar.style.scrollPaddingBottom = lama }
  }, [])

  const tukangRef = useRef(tukang)
  tukangRef.current = tukang
  const proyekRef = useRef(proyek)
  proyekRef.current = proyek

  const muat = useCallback(async (tgl: string) => {
    setMemuat(true); setGalat(''); setInfo('')
    try {
      // Dua minggu ke belakang: cukup untuk usulan proyek terakhir & salin kemarin.
      const c = await absensiTukangApi().catatan(geserHari(tgl, -14), tgl)
      setCatatan(c)
      setIsian(isianAwal(tukangRef.current, c, tgl, proyekRef.current))
      setDiubah(false)
    } catch (e) {
      setGalat(pesanGalat(e)); setIsian([])
    } finally { setMemuat(false) }
  }, [])
  useEffect(() => { void muat(tanggal) }, [tanggal, muat])

  // Tukang yang baru ditambahkan langsung muncul — tanpa membuang isian yang belum disimpan.
  useEffect(() => {
    setIsian(lama => {
      if (memuat) return lama
      const ada = new Set(lama.map(r => r.pekerja))
      const baru = tukangAktif(tukang).filter(t => !ada.has(t.id))
      return baru.length ? [...lama, ...isianAwal(baru, catatan, tanggal, proyek)] : lama
    })
  }, [tukang]) // eslint-disable-line react-hooks/exhaustive-deps

  const nama = useMemo(() => new Map(tukang.map(t => [t.id, t])), [tukang])
  const ringkas = useMemo(() => ringkasIsian(isian, proyek), [isian, proyek])
  const tercatat = useMemo(() => sudahTercatat(catatan, tanggal), [catatan, tanggal])
  const mandor = useMemo(() => mandorHariIni(catatan, tanggal), [catatan, tanggal])
  const namaProyek = (id: string) => proyek.find(p => p.id === id)?.nama ?? 'proyek lain'
  // Proyek yang dibuka: yang terakhir dipakai, lalu yang paling ramai hari ini, lalu yang pertama.
  const logAktif = proyek.some(p => p.id === pilihanProyek)
    ? pilihanProyek : (ringkas.perProyek[0]?.log_id ?? proyek[0]?.id ?? '')
  const gantiProyek = (id: string) => { setPilihanProyek(id); simpanLaci(KUNCI_PROYEK, id); setInfo(''); setSaring('semua') }
  const gantiMode = (m: 'proyek' | 'tukang') => { setMode(m); simpanLaci(KUNCI_MODE, m); setInfo('') }

  const pilih = (pekerja: string) => {
    const r = pilihDiProyek(isian, pekerja, logAktif)
    setIsian(r.isian); setDiubah(true); setBerhasil('')
    setInfo(r.dari.length
      ? `${nama.get(pekerja)?.nama ?? 'Tukang'} dipindah dari ${r.dari.map(namaProyek).join(', ')} ke ${namaProyek(logAktif)}.`
      : '')
  }
  const lepas = (pekerja: string) => {
    setIsian(lepasDariProyek(isian, pekerja, logAktif)); setDiubah(true); setBerhasil('')
    setInfo(mandor.get(pekerja) === logAktif
      ? `${nama.get(pekerja)?.nama ?? 'Tukang'} dicatat mandor hadir di sini — bila disimpan, dicatat tidak hadir. Laporan mandornya tetap tersimpan.`
      : '')
  }

  // Menyunting satu baris seorang tukang mengambil alih SELURUH harinya:
  // semua barisnya ikut dikirim, supaya tidak tersisa setengah di laporan
  // mandor dan setengah di sini — yang terbaca 1½ hari.
  const ambilAlih = (d: IsianHarian[], pekerja: string) =>
    d.map(r => (r.pekerja === pekerja && r.dariMandor ? { ...r, dariMandor: false } : r))
  const ganti = (kunci: string, patch: Partial<IsianHarian>) => {
    setIsian(d => {
      const pekerja = d.find(r => r.kunci === kunci)?.pekerja ?? ''
      return ambilAlih(d.map(r => (r.kunci === kunci ? { ...r, ...patch } : r)), pekerja)
    })
    setDiubah(true); setBerhasil('')
  }

  const pindahTanggal = (t: string) => {
    if (!t || t > hariIni) return
    if (diubah && !window.confirm('Isian absensi belum disimpan. Tetap pindah tanggal?')) return
    setBerhasil(''); setTanggal(t)
  }

  // Dikelompokkan per orang; baris seorang tukang selalu bersebelahan.
  const kelompok = useMemo(() => {
    const per = new Map<string, IsianHarian[]>()
    for (const r of isian) per.set(r.pekerja, [...(per.get(r.pekerja) ?? []), r])
    const q = cari.trim().toLowerCase()
    return [...per.entries()].filter(([id, rs]) => {
      const t = nama.get(id)
      if (q && !`${t?.nama ?? ''} ${t?.peran ?? ''}`.toLowerCase().includes(q)) return false
      if (belumSaja && rs.some(r => r.status)) return false
      return true
    })
  }, [isian, cari, belumSaja, nama])

  const simpan = async () => {
    // Baris dari laporan mandor yang tidak disentuh tidak dikirim lagi:
    // catatannya sudah ada di laporan proyeknya.
    const k = susunKiriman(isian.filter(r => !r.dariMandor), tercatat, id => nama.get(id)?.nama ?? 'tukang ini', mandor)
    if (!k.boleh) { setGalat(k.alasan); return }
    setMenyimpan(true); setGalat('')
    try {
      const r = await absensiTukangApi().simpan(tanggal, pelapor.trim() || pelaporAwal, k.baris)
      await muat(tanggal)
      setBerhasil(r.tercatat
        ? `Tersimpan: ${r.tukang} tukang di ${r.proyek} proyek. Sudah masuk ke laporan harian masing-masing proyek.`
        : 'Tersimpan.')
    } catch (e) {
      setGalat(pesanGalat(e))
    } finally { setMenyimpan(false) }
  }

  if (!proyek.length) {
    return (
      <div className="bg-white rounded-2xl border border-border p-4 text-xs text-muted-foreground leading-relaxed">
        Belum ada buku laporan proyek. Absensi disimpan di laporan harian proyek, jadi buat dulu buku
        laporannya di menu <b>Laporan Lapangan</b>.
      </div>
    )
  }

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-border p-3 space-y-2.5">
        <div className="flex items-center gap-2">
          <button aria-label="Hari sebelumnya" onClick={() => pindahTanggal(geserHari(tanggal, -1))}
            className="h-11 w-11 shrink-0 rounded-xl border border-border flex items-center justify-center text-navy">
            <ChevronLeft aria-hidden className="w-4 h-4" />
          </button>
          <label className="flex-1 min-w-0">
            <span className="sr-only">Tanggal absensi</span>
            <input data-tanggal type="date" value={tanggal} max={hariIni}
              onChange={e => pindahTanggal(e.target.value)}
              className="w-full h-11 rounded-xl border border-border bg-white px-2 text-base font-semibold text-navy text-center" />
          </label>
          <button aria-label="Hari berikutnya" disabled={tanggal >= hariIni}
            onClick={() => pindahTanggal(geserHari(tanggal, 1))}
            className="h-11 w-11 shrink-0 rounded-xl border border-border flex items-center justify-center text-navy disabled:opacity-30">
            <ChevronRight aria-hidden className="w-4 h-4" />
          </button>
        </div>
        <p className="text-xs text-center text-muted-foreground">
          {labelTanggal(tanggal, true)}{tanggal === hariIni ? ' · hari ini' : ''}
        </p>
        <p data-ringkas className="text-xs font-semibold text-navy text-center">{kalimatRingkas(ringkas)}</p>
        {ringkas.perProyek.length > 0 && (
          <div className="flex flex-wrap gap-1.5 justify-center">
            {ringkas.perProyek.map(p => (
              <span key={p.log_id} className="text-xs px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                {p.nama} · {p.tukang} tukang
              </span>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-xl p-1">
          {([['proyek', 'Per Proyek', Building2], ['tukang', 'Per Tukang', Users]] as const).map(([m, label, Ikon]) => (
            <button key={m} data-mode={m} aria-pressed={mode === m} onClick={() => gantiMode(m)}
              className={`h-11 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 ${
                mode === m ? 'bg-white text-navy shadow-sm' : 'text-muted-foreground'}`}>
              <Ikon aria-hidden className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
        {bolehTulis && mode === 'tukang' && (
          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <Button size="sm" variant="outline" className="h-11 text-xs gap-1.5" disabled={memuat}
              onClick={() => {
                const s = salinHariSebelumnya(isian, catatan, tanggal)
                if (!s.dari) { setInfo('Tidak ada absensi 7 hari terakhir untuk disalin.'); return }
                setIsian(s.isian); setDiubah(true)
                setInfo(`Penempatan disalin dari ${labelTanggal(s.dari)}. Ubah yang pindah, lalu simpan.`)
              }}>
              <Copy aria-hidden className="w-3.5 h-3.5" /> Salin hari kemarin
            </Button>
            <Button size="sm" variant="outline" className="h-11 text-xs gap-1.5" disabled={memuat}
              onClick={() => {
                const tampil = new Set(kelompok.map(([id]) => id))
                const kena = isian.filter(r => tampil.has(r.pekerja) && !r.status && r.log_id).map(r => r.kunci)
                if (!kena.length) {
                  setInfo('Tidak ada yang bisa ditandai: yang belum diabsen belum punya proyek. Pilih proyeknya dulu.')
                  return
                }
                setIsian(isian.map(r => (kena.includes(r.kunci) ? { ...r, status: 'hadir' as StatusHadir } : r)))
                setDiubah(true); setBerhasil('')
                setInfo(`${kena.length} tukang ditandai hadir di proyek yang terpilih. Periksa, lalu simpan.`)
              }}>
              <CheckCheck aria-hidden className="w-3.5 h-3.5" /> Hadir semua
            </Button>
          </div>
        )}
      </div>

      {mode === 'proyek' && !memuat && tukangAktif(tukang).length > 0 && (
        <PilihPerProyek isian={isian} tukang={tukangAktif(tukang)} proyek={proyek} logId={logAktif}
          perProyek={ringkas.perProyek} bolehTulis={bolehTulis} cari={cari} setCari={setCari}
          saring={saring} setSaring={setSaring} namaProyek={namaProyek}
          onProyek={gantiProyek} onPilih={pilih} onLepas={lepas} onGanti={ganti}
          onKemarin={() => {
            const r = salinKemarinDiProyek(isian, catatan, tanggal, logAktif)
            if (!r.dari) { setInfo(`Tidak ada absensi di ${namaProyek(logAktif)} dalam 7 hari terakhir.`); return }
            if (!r.jumlah) { setInfo(`Yang ${labelTanggal(r.dari)} di sini sudah tercatat semua hari ini.`); return }
            setIsian(r.isian); setDiubah(true); setBerhasil('')
            setInfo(`${r.jumlah} tukang yang ${labelTanggal(r.dari)} di ${namaProyek(logAktif)} dipilih. Lepas yang hari ini tidak datang.`)
          }} />
      )}

      {mode === 'tukang' && tukangAktif(tukang).length > 6 && (
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search aria-hidden className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={cari} onChange={e => setCari(e.target.value)} placeholder="Cari tukang…" aria-label="Cari tukang"
              className="w-full h-11 rounded-xl border border-border bg-white pl-8 pr-2 text-base" />
          </div>
          <button onClick={() => setBelumSaja(v => !v)}
            className={`h-11 px-3 rounded-xl border text-xs font-semibold ${
              belumSaja ? 'bg-navy text-white border-navy' : 'bg-white text-navy border-border'}`}>
            Belum diabsen
          </button>
        </div>
      )}

      {memuat ? (
        <div className="p-8 flex justify-center text-muted-foreground"><Loader2 aria-hidden className="w-5 h-5 animate-spin" /></div>
      ) : !tukangAktif(tukang).length ? (
        <div className="bg-white rounded-2xl border border-border p-4 text-center space-y-2">
          <p className="text-xs text-muted-foreground">Belum ada tukang di daftar perusahaan.</p>
          <Button size="sm" onClick={keDataTukang} className="h-11 px-4 gap-1.5"><Plus aria-hidden className="w-3.5 h-3.5" /> Tambah tukang</Button>
        </div>
      ) : mode === 'proyek' ? null : (
        <div className="space-y-2">
          {kelompok.map(([id, rs]) => (
            <KartuAbsen key={id} tukang={nama.get(id)} baris={rs} proyek={proyek} bolehTulis={bolehTulis}
              onGanti={ganti}
              onProyekKedua={k => { setIsian(d => ambilAlih(tambahProyekKedua(d, k), id)); setDiubah(true) }}
              onHapusBaris={k => { setIsian(d => ambilAlih(d.filter(r => r.kunci !== k), id)); setDiubah(true) }} />
          ))}
          {!kelompok.length && <p className="text-center text-xs text-muted-foreground py-4">Tidak ada yang cocok.</p>}
        </div>
      )}

      {bolehTulis && !memuat && (
        tambah ? (
          <FormTukang judul="Tukang baru" onBatal={() => setTambah(false)}
            onSimpan={async d => {
              const t = await absensiTukangApi().tambahTukang(d)
              // Di mode per proyek, tukang baru langsung dipilih hadir di proyek yang sedang dibuka.
              setIsian(lama => {
                const ada = lama.some(r => r.pekerja === t.id) ? lama : [...lama, ...isianAwal([t], catatan, tanggal, proyek)]
                return mode === 'proyek' && logAktif ? pilihDiProyek(ada, t.id, logAktif).isian : ada
              })
              if (mode === 'proyek') { setDiubah(true); setBerhasil('') }
              onTukangBaru(t); setTambah(false)
            }} />
        ) : (
          <button data-tambah-tukang onClick={() => setTambah(true)}
            className="w-full h-11 rounded-2xl border border-dashed border-navy/40 text-navy text-xs font-semibold flex items-center justify-center gap-1.5 bg-white/60">
            <Plus aria-hidden className="w-3.5 h-3.5" /> Tukang baru hari ini
          </button>
        )
      )}

      {bolehTulis && !memuat && tukangAktif(tukang).length > 0 && (
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] lg:bottom-0 z-40 bg-white rounded-2xl border border-border p-3 shadow-lg space-y-2">
          {info && <p data-info role="status" className="text-xs text-blue-900 bg-blue-50 border border-blue-200 rounded-lg p-2">{info}</p>}
          {galat && <p data-galat-absen role="alert" className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2 break-words">{galat}</p>}
          {berhasil && (
            <p data-berhasil role="status" className="text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-lg p-2 flex gap-1.5">
              <CheckCircle2 aria-hidden className="w-3.5 h-3.5 shrink-0 mt-px" /> {berhasil}
            </p>
          )}
          {/* Boleh turun ke dua baris: di layar sempit atau teks sistem besar,
              memaksa satu baris membuat halaman bergeser ke samping. */}
          <div className="flex flex-wrap items-center gap-2">
            <input value={pelapor} onChange={e => setPelapor(e.target.value)} aria-label="Dicatat oleh"
              placeholder="Dicatat oleh" className="h-11 basis-28 grow min-w-0 rounded-xl border border-border px-2 text-base" />
            <Button data-simpan className="basis-40 grow-[2] min-h-11 h-auto whitespace-normal gap-1.5" disabled={menyimpan} onClick={() => void simpan()}>
              {menyimpan ? <Loader2 aria-hidden className="w-4 h-4 animate-spin" /> : <CheckCircle2 aria-hidden className="w-4 h-4" />}
              {menyimpan ? 'Menyimpan…' : diubah ? 'Simpan absensi' : 'Simpan'}
            </Button>
          </div>
        </div>
      )}
      {!bolehTulis && (
        <p className="text-xs text-muted-foreground px-1">Peran Anda hanya bisa melihat. Absensi diisi oleh pengawas, PM, atau manajemen.</p>
      )}
    </div>
  )
}

function PilihPerProyek({
  isian, tukang, proyek, logId, perProyek, bolehTulis, cari, setCari, saring, setSaring, namaProyek,
  onProyek, onPilih, onLepas, onGanti, onKemarin,
}: {
  isian: IsianHarian[]; tukang: Tukang[]; proyek: ProyekAbsen[]; logId: string
  perProyek: Array<{ log_id: string; tukang: number }>; bolehTulis: boolean
  cari: string; setCari: (v: string) => void
  saring: 'semua' | 'dipilih' | 'bebas'; setSaring: (v: 'semua' | 'dipilih' | 'bebas') => void
  namaProyek: (id: string) => string
  onProyek: (id: string) => void; onPilih: (pekerja: string) => void; onLepas: (pekerja: string) => void
  onGanti: (kunci: string, patch: Partial<IsianHarian>) => void; onKemarin: () => void
}) {
  const jumlah = (id: string) => perProyek.find(p => p.log_id === id)?.tukang ?? 0
  const keadaan = useMemo(() => new Map(tukang.map(t => [t.id, keadaanDiProyek(isian, t.id, logId)])), [isian, tukang, logId])
  const dipilih = tukang.filter(t => keadaan.get(t.id)?.di).length
  const bebas = tukang.filter(t => !isian.some(r => r.pekerja === t.id && r.status)).length
  const q = cari.trim().toLowerCase()
  const tampil = tukang.filter(t => {
    const k = keadaan.get(t.id)
    if (q && !`${t.nama} ${t.peran}`.toLowerCase().includes(q)) return false
    if (saring === 'dipilih') return !!k?.di
    if (saring === 'bebas') return !isian.some(r => r.pekerja === t.id && r.status)
    return true
  })

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-border p-3 space-y-2.5">
        <p className="text-xs font-bold text-navy">1. Pilih proyek</p>
        {proyek.length <= 8 ? (
          <div className="flex flex-wrap gap-1.5">
            {proyek.map(p => (
              <button key={p.id} data-proyek={p.id} aria-pressed={p.id === logId} onClick={() => onProyek(p.id)}
                className={`h-11 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
                  p.id === logId ? 'bg-navy text-white border-navy' : 'bg-white text-navy border-border'}`}>
                {p.nama}
                <span className={`text-xs px-1.5 rounded-full ${p.id === logId ? 'bg-white/20' : 'bg-slate-100 text-slate-600'}`}>
                  {jumlah(p.id)}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <select data-pilih-proyek-utama aria-label="Proyek" value={logId} onChange={e => onProyek(e.target.value)}
            className="w-full h-11 rounded-xl border border-border bg-white px-2 text-base font-semibold text-navy">
            {proyek.map(p => <option key={p.id} value={p.id}>{p.nama} · {jumlah(p.id)} tukang</option>)}
          </select>
        )}
      </div>

      <div className="bg-white rounded-2xl border border-border p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-navy">2. Ketuk yang hadir di {namaProyek(logId)}</p>
            <p className="text-xs text-muted-foreground">Yang tidak dipilih berarti tidak hadir di proyek ini.</p>
          </div>
          <span data-jumlah-dipilih role="status" aria-atomic="true" className="shrink-0 text-xs font-bold px-2 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200">
            {dipilih} hadir<span className="sr-only"> di {namaProyek(logId)}</span>
          </span>
        </div>
        {bolehTulis && (
          <Button size="sm" variant="outline" className="w-full h-11 text-xs gap-1.5" onClick={onKemarin}>
            <UserCheck aria-hidden className="w-3.5 h-3.5" /> Pilih yang kemarin di sini
          </Button>
        )}
        {tukang.length > 6 && (
          <div className="relative">
            <Search aria-hidden className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input value={cari} onChange={e => setCari(e.target.value)} placeholder="Cari tukang…" aria-label="Cari tukang"
              className="w-full h-11 rounded-xl border border-border bg-white pl-8 pr-2 text-base" />
          </div>
        )}
        <div className="grid grid-cols-3 gap-1 bg-slate-100 rounded-xl p-1">
          {([['semua', `Semua ${tukang.length}`], ['dipilih', `Dipilih ${dipilih}`], ['bebas', `Belum di mana pun ${bebas}`]] as const).map(([k, label]) => (
            <button key={k} data-saring={k} aria-pressed={saring === k} onClick={() => setSaring(k)}
              className={`h-11 rounded-lg text-xs font-bold leading-tight ${saring === k ? 'bg-white text-navy shadow-sm' : 'text-muted-foreground'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1.5">
        {tampil.map(t => {
          const k = keadaan.get(t.id)!
          const di = k.di
          const ket = di ? '' : k.lain.length
            ? `sudah di ${k.lain.map(l => `${namaProyek(l.log_id)}${l.status === 'setengah' ? ' (½)' : l.status === 'izin' ? ' (izin)' : l.status === 'alpa' ? ' (alpa)' : ''}`).join(', ')}`
            : k.tidakHadir ? (k.tidakHadir === 'izin' ? 'izin' : 'tidak hadir') : ''
          return (
            <div key={t.id} data-pilih-tukang={t.nama}
              className={`rounded-2xl border p-2.5 transition-colors ${di ? 'bg-emerald-50 border-emerald-300' : 'bg-white border-border'}`}>
              <button aria-pressed={!!di} disabled={!bolehTulis}
                onClick={() => (di ? onLepas(t.id) : onPilih(t.id))}
                className="w-full min-h-11 flex items-center gap-3 text-left">
                <span className={`w-6 h-6 shrink-0 rounded-lg border-2 flex items-center justify-center ${
                  di ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'}`}>
                  {di && <Check aria-hidden className="w-4 h-4" strokeWidth={3} />}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-bold text-navy break-words">{t.nama}</span>
                  <span className="block text-xs break-words">
                    <span className="text-muted-foreground">{t.peran}</span>
                    {ket && <span className={k.lain.length ? 'text-amber-700' : 'text-slate-500'}>{t.peran ? ' · ' : ''}{ket}</span>}
                  </span>
                </span>
                {di?.dariMandor && (
                  <span className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 shrink-0">mandor</span>
                )}
              </button>
              {di && bolehTulis && (
                <div className="flex flex-wrap items-center justify-between gap-2 mt-2 pl-9">
                  <div className="shrink-0 grid grid-cols-2 gap-0.5 bg-white rounded-lg p-0.5 border border-emerald-200">
                    {([['hadir', 'Sehari'], ['setengah', '½ Hari']] as const).map(([st, label]) => (
                      <button key={st} data-lama={st} aria-pressed={di.status === st} onClick={() => onGanti(di.kunci, { status: st })}
                        className={`h-11 px-2.5 rounded-md text-xs font-bold whitespace-nowrap ${
                          di.status === st ? (st === 'hadir' ? 'bg-emerald-700 text-white' : 'bg-amber-700 text-white') : 'text-slate-600'}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                  {/* Label & pengecek boleh berpisah baris di layar sempit; pengeceknya tetap utuh. */}
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-xs text-muted-foreground">Lembur</span>
                    <div className="flex items-center gap-2">
                      <button aria-label="Kurangi lembur" disabled={di.lembur <= 0}
                        onClick={() => onGanti(di.kunci, { lembur: Math.max(0, di.lembur - 1) })}
                        className="h-11 w-11 rounded-lg border border-border bg-white text-navy disabled:opacity-30">−</button>
                      <span className="w-9 text-center text-xs font-semibold text-navy tabular-nums">{di.lembur} j</span>
                      <button aria-label="Tambah lembur" disabled={di.lembur >= 12}
                        onClick={() => onGanti(di.kunci, { lembur: Math.min(12, di.lembur + 1) })}
                        className="h-11 w-11 rounded-lg border border-border bg-white text-navy disabled:opacity-30">+</button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )
        })}
        {!tampil.length && <p className="text-center text-xs text-muted-foreground py-4">Tidak ada yang cocok.</p>}
      </div>
    </div>
  )
}

function KartuAbsen({ tukang, baris, proyek, bolehTulis, onGanti, onProyekKedua, onHapusBaris }: {
  tukang: Tukang | undefined; baris: IsianHarian[]; proyek: ProyekAbsen[]; bolehTulis: boolean
  onGanti: (kunci: string, patch: Partial<IsianHarian>) => void
  onProyekKedua: (kunci: string) => void; onHapusBaris: (kunci: string) => void
}) {
  const terisi = baris.some(r => r.status)
  return (
    <div data-kartu-tukang className={`bg-white rounded-2xl border p-3 space-y-2 ${terisi ? 'border-emerald-200' : 'border-border'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-navy break-words">{tukang?.nama ?? 'Tukang'}</p>
          {tukang?.peran && <p className="text-xs text-muted-foreground break-words">{tukang.peran}</p>}
        </div>
        {baris.some(r => r.dariMandor) && (
          <span className="text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
            dari laporan mandor
          </span>
        )}
      </div>
      {baris.map((r, i) => (
        <div key={r.kunci} className={`space-y-1.5 ${i > 0 ? 'pt-2 border-t border-dashed border-border' : ''}`}>
          <div className="flex items-center gap-1.5">
            <select data-pilih-proyek aria-label={`Proyek ${tukang?.nama ?? 'tukang'}${i > 0 ? ' (kedua)' : ''}`} value={r.log_id} disabled={!bolehTulis}
              onChange={e => onGanti(r.kunci, { log_id: e.target.value })}
              className={`flex-1 min-w-0 h-11 rounded-xl border bg-white px-2 text-base font-semibold ${
                r.log_id ? 'text-navy border-border' : 'text-muted-foreground border-amber-300'}`}>
              <option value="">— Pilih proyek —</option>
              {proyek.map(p => <option key={p.id} value={p.id}>{p.nama}</option>)}
            </select>
            {i > 0 && bolehTulis && (
              <button aria-label="Hapus proyek kedua" onClick={() => onHapusBaris(r.kunci)}
                className="h-11 w-11 shrink-0 rounded-xl border border-border flex items-center justify-center text-muted-foreground">
                <X aria-hidden className="w-4 h-4" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-4 gap-2">
            {STATUS_HADIR.map(s => (
              <button key={s.key} data-status={s.key} disabled={!bolehTulis} aria-pressed={r.status === s.key}
                onClick={() => onGanti(r.kunci, { status: r.status === s.key ? '' : s.key, lembur: r.status === s.key ? 0 : r.lembur })}
                className={`h-11 rounded-lg border text-xs font-bold transition-colors ${
                  r.status === s.key ? s.tone : 'bg-white text-slate-600 border-border'}`}>
                {s.label}
              </button>
            ))}
          </div>
          {(r.status === 'hadir' || r.status === 'setengah') && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Lembur</span>
              <div className="flex items-center gap-2">
                <button aria-label="Kurangi lembur" disabled={!bolehTulis || r.lembur <= 0}
                  onClick={() => onGanti(r.kunci, { lembur: Math.max(0, r.lembur - 1) })}
                  className="h-11 w-11 rounded-lg border border-border text-navy disabled:opacity-30">−</button>
                <span className="w-12 text-center text-xs font-semibold text-navy">{r.lembur} jam</span>
                <button aria-label="Tambah lembur" disabled={!bolehTulis || r.lembur >= 12}
                  onClick={() => onGanti(r.kunci, { lembur: Math.min(12, r.lembur + 1) })}
                  className="h-11 w-11 rounded-lg border border-border text-navy disabled:opacity-30">+</button>
              </div>
            </div>
          )}
        </div>
      ))}
      {bolehTulis && baris.length === 1 && proyek.length > 1 && baris[0].status !== 'izin' && baris[0].status !== 'alpa' && (
        <button data-proyek-kedua onClick={() => onProyekKedua(baris[0].kunci)}
          className="min-h-11 text-xs font-semibold text-navy flex items-center gap-1">
          <Plus aria-hidden className="w-3 h-3" /> Hari ini juga di proyek lain (½ hari)
        </button>
      )}
    </div>
  )
}

// ── Rekap ───────────────────────────────────────────────────────────────────

function TabRekap({ tukang, proyek }: { tukang: Tukang[]; proyek: ProyekAbsen[] }) {
  const [jenis, setJenis] = useState<JenisPeriode>('minggu')
  const [dari, setDari] = useState(() => rentangPeriode('minggu', tanggalHariIni()).dari)
  const [catatan, setCatatan] = useState<CatatanAbsen[]>([])
  const [memuat, setMemuat] = useState(true)
  const [galat, setGalat] = useState('')
  const [filter, setFilter] = useState('')
  const [buka, setBuka] = useState<string | null>(null)

  const rentang = rentangPeriode(jenis, dari)
  useEffect(() => {
    let batal = false
    setMemuat(true); setGalat('')
    absensiTukangApi().catatan(rentang.dari, rentang.sampai)
      .then(c => { if (!batal) setCatatan(c) })
      .catch(e => { if (!batal) { setGalat(pesanGalat(e)); setCatatan([]) } })
      .finally(() => { if (!batal) setMemuat(false) })
    return () => { batal = true }
  }, [rentang.dari, rentang.sampai])

  const r = useMemo(() => rekapPeriode(catatan, tukang, rentang.dari, rentang.sampai),
    [catatan, tukang, rentang.dari, rentang.sampai])

  // Dengan filter proyek: yang tampil hanya bagian tukang di proyek itu —
  // dasar membebankan upahnya ke biaya proyek.
  const daftar = useMemo(() => r.tukang
    .map(t => {
      if (!filter) return { t, hok: t.hok, upah: t.upah }
      const p = t.perProyek.find(x => x.log_id === filter)
      return p ? { t, hok: p.hok, upah: p.upah } : null
    })
    .filter((x): x is { t: RekapTukang; hok: number; upah: number | null } => !!x && (x.hok > 0 || !filter)),
  [r, filter])
  const pf = filter ? r.proyek.find(p => p.log_id === filter) : null
  const totalHok = pf ? pf.hok : r.totalHok
  const totalUpah = pf ? pf.upah : r.totalUpah

  const unduh = async () => {
    const xlsx = await import('xlsx')
    const wb = xlsx.utils.book_new()
    xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(r.tukang.map(t => ({
      Nama: t.nama, Peran: t.peran, Jenis: t.jenis === 'borongan' ? 'Borongan' : 'Harian',
      'Upah harian': t.jenis === 'borongan' ? '' : t.upahHarian, 'Hari kerja': t.hok,
      Hadir: t.hadir, '½ hari': t.setengah, Izin: t.izin, Alpa: t.alpa, 'Lembur (jam)': t.jamLembur,
      Upah: t.upah ?? '', Proyek: t.perProyek.map(p => `${p.nama} ${bulat(p.hok)}`).join('; '),
      Catatan: [t.belumTerdaftar ? 'belum terdaftar' : '', t.hariGanda ? `${t.hariGanda} hari tercatat ganda` : ''].filter(Boolean).join(', '),
    }))), 'Per Tukang')
    xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(r.proyek.map(p => ({
      Proyek: p.nama, Tukang: p.tukang, 'Hari kerja': p.hok, Upah: p.upah,
    }))), 'Per Proyek')
    xlsx.utils.book_append_sheet(wb, xlsx.utils.json_to_sheet(r.tukang.flatMap(t => t.hari.flatMap(h =>
      h.proyek.map(p => ({
        Tanggal: h.tanggal, Nama: t.nama, Proyek: p.nama,
        Status: STATUS_HADIR.find(s => s.key === p.status)?.label ?? p.status, 'Hari kerja': p.hok,
        Catatan: h.ganda ? 'tercatat di lebih dari 1 hari kerja' : '',
      }))))
      .sort((a, b) => a.Tanggal.localeCompare(b.Tanggal) || a.Nama.localeCompare(b.Nama, 'id-ID'))), 'Harian')
    await simpanXlsx(xlsx.write(wb, { bookType: 'xlsx', type: 'array' }),
      `Absensi_Tukang_${rentang.dari}_sd_${rentang.sampai}.xlsx`)
  }

  return (
    <div className="space-y-3">
      <div className="bg-white rounded-2xl border border-border p-3 space-y-2.5">
        <div className="grid grid-cols-2 gap-1 bg-slate-100 rounded-xl p-1">
          {(['minggu', 'bulan'] as const).map(j => (
            <button key={j} data-periode={j} aria-pressed={jenis === j}
              onClick={() => { setJenis(j); setDari(rentangPeriode(j, rentang.dari).dari) }}
              className={`h-11 rounded-lg text-xs font-bold ${jenis === j ? 'bg-white text-navy shadow-sm' : 'text-muted-foreground'}`}>
              {j === 'minggu' ? 'Per Minggu' : 'Per Bulan'}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button aria-label="Periode sebelumnya" onClick={() => setDari(geserPeriode(jenis, rentang.dari, -1))}
            className="h-11 w-11 shrink-0 rounded-xl border border-border flex items-center justify-center text-navy">
            <ChevronLeft aria-hidden className="w-4 h-4" />
          </button>
          <p data-label-periode className="flex-1 text-center text-sm font-bold text-navy">{labelPeriode(jenis, rentang.dari, rentang.sampai)}</p>
          <button aria-label="Periode berikutnya" disabled={rentang.sampai >= tanggalHariIni()}
            onClick={() => setDari(geserPeriode(jenis, rentang.dari, 1))}
            className="h-11 w-11 shrink-0 rounded-xl border border-border flex items-center justify-center text-navy disabled:opacity-30">
            <ChevronRight aria-hidden className="w-4 h-4" />
          </button>
        </div>
        <select data-filter-proyek aria-label="Saring proyek" value={filter} onChange={e => setFilter(e.target.value)}
          className="w-full h-11 rounded-xl border border-border bg-white px-2 text-base font-semibold text-navy">
          <option value="">Semua proyek</option>
          {proyek.map(p => <option key={p.id} value={p.id}>{p.nama}</option>)}
        </select>
      </div>

      {memuat ? (
        <div className="p-8 flex justify-center text-muted-foreground"><Loader2 aria-hidden className="w-5 h-5 animate-spin" /></div>
      ) : galat ? (
        <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-3 break-words">{galat}</p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Angka label="Tukang" nilai={String(daftar.length)} />
            <Angka label="Hari kerja" nilai={bulat(totalHok)} />
            <Angka label="Upah" nilai={rpRingkas(totalUpah)} />
          </div>

          {r.hariGanda > 0 && (
            <p data-peringatan-ganda className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5 flex gap-1.5 leading-relaxed">
              <AlertTriangle aria-hidden className="w-3.5 h-3.5 shrink-0 mt-px" />
              <span>{r.hariGanda} hari tercatat lebih dari 1 hari kerja (biasanya mandor dan kantor sama-sama
                mencatat di proyek berbeda). Dihitung 1 hari, dibagi rata — periksa yang bertanda <b>ganda</b>.</span>
            </p>
          )}
          {r.upahBelumDiisi > 0 && (
            <p className="text-xs text-blue-900 bg-blue-50 border border-blue-200 rounded-xl p-2.5 leading-relaxed">
              {r.upahBelumDiisi} tukang belum ada upah hariannya, jadi upahnya belum ikut dihitung. Isi di tab <b>Data Tukang</b>.
            </p>
          )}

          {!filter && r.proyek.length > 0 && (
            <div className="bg-white rounded-2xl border border-border p-3 space-y-1.5">
              <p className="text-xs font-bold text-navy">Per proyek</p>
              {r.proyek.map(p => (
                <button key={p.log_id} onClick={() => setFilter(p.log_id)}
                  className="w-full min-h-11 flex items-center justify-between gap-2 py-1.5 border-b border-border last:border-0 text-left">
                  <span className="text-xs text-navy break-words">{p.nama}</span>
                  <span className="text-xs text-muted-foreground shrink-0">
                    {p.tukang} tukang · {bulat(p.hok)} hari · <b className="text-navy">{rp(p.upah)}</b>
                  </span>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-2">
            {daftar.map(({ t, hok, upah }) => (
              <div key={t.kunci} data-rekap-tukang className="bg-white rounded-2xl border border-border p-3 space-y-1.5">
                <button className="w-full min-h-11 flex items-start justify-between gap-2 text-left"
                  aria-expanded={buka === t.kunci}
                  onClick={() => setBuka(b => (b === t.kunci ? null : t.kunci))}>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-navy break-words">{t.nama}</p>
                    <p className="text-xs text-muted-foreground">
                      {[t.peran, t.jenis === 'borongan' ? 'borongan' : t.upahHarian ? `${rp(t.upahHarian)}/hari` : 'upah belum diisi']
                        .filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-bold text-navy tabular-nums">{bulat(hok)} hari</p>
                    <p className="text-xs text-muted-foreground">{t.jenis === 'borongan' ? 'borongan' : rp(upah)}</p>
                  </div>
                </button>
                <div className="flex flex-wrap gap-1">
                  {t.perProyek.map(p => (
                    <span key={p.log_id} className={`text-xs px-2 py-0.5 rounded-full border ${
                      filter && p.log_id !== filter ? 'bg-slate-50 text-slate-400 border-slate-200' : 'bg-emerald-50 text-emerald-800 border-emerald-200'}`}>
                      {p.nama} {bulat(p.hok)}
                    </span>
                  ))}
                  {t.belumTerdaftar && <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">belum terdaftar</span>}
                  {t.hariGanda > 0 && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300">ganda {t.hariGanda}×</span>}
                </div>
                <p className="text-xs text-muted-foreground">
                  {[t.hadir && `${t.hadir} hadir`, t.setengah && `${t.setengah} ½ hari`, t.izin && `${t.izin} izin`,
                    t.alpa && `${t.alpa} alpa`, t.jamLembur && `lembur ${bulat(t.jamLembur)} jam`].filter(Boolean).join(' · ')}
                </p>
                {buka === t.kunci && (
                  <div data-riwayat className="pt-1.5 border-t border-border space-y-1">
                    {t.hari.map(h => (
                      <div key={h.tanggal} className="flex items-start justify-between gap-2 text-xs">
                        <span className="text-muted-foreground shrink-0 w-24">{labelTanggal(h.tanggal)}</span>
                        <span className="flex-1 text-right text-navy">
                          {h.proyek.map(p => `${p.nama} (${STATUS_HADIR.find(s => s.key === p.status)?.label ?? p.status})`).join(' + ')}
                          {h.ganda && <b className="text-amber-700"> · ganda</b>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {!daftar.length && <p className="text-center text-xs text-muted-foreground py-6">Belum ada absensi di periode ini.</p>}
          </div>

          {r.tukang.length > 0 && (
            <Button variant="outline" className="w-full h-11 gap-1.5" onClick={() => void unduh()}>
              <FileSpreadsheet aria-hidden className="w-4 h-4" /> Unduh Excel
            </Button>
          )}
        </>
      )}
    </div>
  )
}

function Angka({ label, nilai }: { label: string; nilai: string }) {
  return (
    <div className="bg-white rounded-2xl border border-border p-2.5 text-center">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-sm font-bold text-navy tabular-nums">{nilai}</p>
    </div>
  )
}

// ── Data tukang ─────────────────────────────────────────────────────────────

function TabTukang({ tukang, bolehTulis, bolehGabung, onUbah, onTukangBaru }: {
  tukang: Tukang[]; bolehTulis: boolean; bolehGabung: boolean
  onUbah: () => Promise<void>; onTukangBaru: (t: Tukang) => void
}) {
  const [tambah, setTambah] = useState(false)
  const [sunting, setSunting] = useState<string | null>(null)
  const [cari, setCari] = useState('')
  const [lihatNonaktif, setLihatNonaktif] = useState(false)
  const [galat, setGalat] = useState('')
  const [sibuk, setSibuk] = useState('')

  const q = cari.trim().toLowerCase()
  const cocok = (t: Tukang) => !q || `${t.nama} ${t.peran} ${t.no_hp}`.toLowerCase().includes(q)
  const aktif = tukangAktif(tukang).filter(cocok)
  const nonaktif = tukang.filter(t => !t.aktif && !t.digabung_ke && cocok(t))
  const ganda = useMemo(() => calonGanda(tukang.filter(t => t.aktif)), [tukang])

  const jalankan = async (kunci: string, f: () => Promise<unknown>) => {
    setSibuk(kunci); setGalat('')
    try { await f(); await onUbah() } catch (e) { setGalat(pesanGalat(e)) } finally { setSibuk('') }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground px-1 leading-relaxed">
        Satu data per orang untuk seluruh perusahaan. Upah dan peran yang diubah di sini ikut berlaku di semua proyek.
      </p>

      {ganda.length > 0 && bolehGabung && (
        <div data-calon-ganda className="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-2">
          <p className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
            <Merge aria-hidden className="w-3.5 h-3.5" /> Mungkin orang yang sama
          </p>
          {ganda.map(g => (
            <div key={g.map(t => t.id).join()} className="bg-white rounded-xl border border-amber-200 p-2 space-y-1.5">
              <p className="text-xs text-navy">{g.map(t => t.nama).join(' · ')}</p>
              <div className="flex flex-wrap gap-1.5">
                {g.map(utama => (
                  <Button key={utama.id} size="sm" variant="outline" className="h-11 text-xs"
                    disabled={!!sibuk}
                    onClick={() => {
                      const lain = g.filter(t => t.id !== utama.id)
                      if (!window.confirm(`Gabungkan ${lain.map(t => t.nama).join(', ')} ke "${utama.nama}"?\n\nRiwayat absensinya tetap ada dan dihitung sebagai ${utama.nama}.`)) return
                      void jalankan(`g-${utama.id}`, () => absensiTukangApi().gabung(utama.id, lain.map(t => t.id)))
                    }}>
                    {sibuk === `g-${utama.id}` ? <Loader2 aria-hidden className="w-3 h-3 animate-spin" /> : `Pakai "${utama.nama}"`}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {galat && <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl p-2.5 break-words">{galat}</p>}

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search aria-hidden className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input value={cari} onChange={e => setCari(e.target.value)} placeholder="Cari nama, peran, no. HP…" aria-label="Cari tukang"
            className="w-full h-11 rounded-xl border border-border bg-white pl-8 pr-2 text-base" />
        </div>
        {bolehTulis && !tambah && (
          <Button size="sm" className="h-11 gap-1.5" onClick={() => setTambah(true)}><Plus aria-hidden className="w-3.5 h-3.5" /> Tambah</Button>
        )}
      </div>

      {tambah && (
        <FormTukang judul="Tukang baru" onBatal={() => setTambah(false)}
          onSimpan={async d => { const t = await absensiTukangApi().tambahTukang(d); onTukangBaru(t); setTambah(false) }} />
      )}

      <div className="space-y-2">
        {aktif.map(t => sunting === t.id ? (
          <FormTukang key={t.id} judul={`Ubah ${t.nama}`} awal={t} onBatal={() => setSunting(null)}
            onSimpan={async d => { await absensiTukangApi().ubahTukang(t.id, d); await onUbah(); setSunting(null) }} />
        ) : (
          <div key={t.id} data-baris-tukang className="bg-white rounded-2xl border border-border p-3 flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-navy break-words">{t.nama}</p>
              <p className="text-xs text-muted-foreground break-words">
                {[t.peran, t.jenis === 'borongan' ? 'Borongan' : t.upah_harian ? `${rp(t.upah_harian)}/hari` : 'Upah belum diisi', t.no_hp]
                  .filter(Boolean).join(' · ')}
              </p>
            </div>
            {bolehTulis && (
              <>
                <button aria-label={`Ubah ${t.nama}`} onClick={() => setSunting(t.id)}
                  className="h-11 w-11 rounded-lg border border-border flex items-center justify-center text-navy">
                  <Pencil aria-hidden className="w-3.5 h-3.5" />
                </button>
                <button disabled={!!sibuk}
                  onClick={() => {
                    if (!window.confirm(`Nonaktifkan ${t.nama}? Ia tidak muncul lagi di absen harian. Riwayatnya tetap tersimpan.`)) return
                    void jalankan(`n-${t.id}`, () => absensiTukangApi().ubahTukang(t.id, { aktif: false }))
                  }}
                  className="h-11 px-2 rounded-lg border border-border text-xs font-semibold text-muted-foreground">
                  {sibuk === `n-${t.id}` ? <Loader2 aria-hidden className="w-3 h-3 animate-spin" /> : 'Nonaktif'}
                </button>
              </>
            )}
          </div>
        ))}
        {!aktif.length && <p className="text-center text-xs text-muted-foreground py-4">{q ? 'Tidak ada yang cocok.' : 'Belum ada tukang.'}</p>}
      </div>

      {nonaktif.length > 0 && (
        <div className="space-y-2">
          <button onClick={() => setLihatNonaktif(v => !v)} aria-expanded={lihatNonaktif} className="min-h-11 text-xs font-semibold text-muted-foreground flex items-center gap-1">
            <ChevronDown aria-hidden className={`w-3.5 h-3.5 transition-transform ${lihatNonaktif ? 'rotate-180' : ''}`} />
            Tidak aktif ({nonaktif.length})
          </button>
          {lihatNonaktif && nonaktif.map(t => (
            <div key={t.id} className="bg-white/70 rounded-2xl border border-border p-3 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-slate-500 break-words">{t.nama}</p>
                {t.peran && <p className="text-xs text-muted-foreground break-words">{t.peran}</p>}
              </div>
              {bolehTulis && (
                <button disabled={!!sibuk}
                  onClick={() => void jalankan(`a-${t.id}`, () => absensiTukangApi().ubahTukang(t.id, { aktif: true }))}
                  className="h-11 px-2 rounded-lg border border-border text-xs font-semibold text-navy">
                  {sibuk === `a-${t.id}` ? <Loader2 aria-hidden className="w-3 h-3 animate-spin" /> : 'Aktifkan'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const PERAN_UMUM = ['Mandor', 'Tukang batu', 'Tukang kayu', 'Tukang besi', 'Tukang cat', 'Tukang las', 'Listrik', 'Plumbing', 'Kenek']

function FormTukang({ judul, awal, onSimpan, onBatal }: {
  judul: string; awal?: Tukang; onSimpan: (d: DataTukang) => Promise<void>; onBatal: () => void
}) {
  const [nama, setNama] = useState(awal?.nama ?? '')
  const [peran, setPeran] = useState(awal?.peran ?? '')
  const [noHp, setNoHp] = useState(awal?.no_hp ?? '')
  const [jenis, setJenis] = useState<'harian' | 'borongan'>(awal?.jenis ?? 'harian')
  const [upah, setUpah] = useState(awal?.upah_harian ?? 0)
  const [catatan, setCatatan] = useState(awal?.catatan ?? '')
  const [sibuk, setSibuk] = useState(false)
  const [galat, setGalat] = useState('')
  const [galatNama, setGalatNama] = useState('')
  const idForm = useId()

  const kirim = async () => {
    if (nama.trim().length < 2) { setGalatNama('Nama minimal 2 huruf.'); return }
    setSibuk(true); setGalat('')
    try {
      await onSimpan({
        nama: nama.trim(), peran: peran.trim(), no_hp: noHp.trim(), jenis,
        upah_harian: jenis === 'borongan' ? 0 : upah, catatan: catatan.trim(),
      })
    } catch (e) {
      setGalat(pesanGalat(e))
    } finally { setSibuk(false) }
  }

  return (
    <div data-form-tukang className="bg-white rounded-2xl border border-navy/30 p-3 space-y-2">
      <p className="text-xs font-bold text-navy">{judul}</p>
      <label className="block space-y-1">
        <span className="text-xs font-semibold text-navy">Nama tukang</span>
        <input data-isi-nama value={nama} onChange={e => { setNama(e.target.value); setGalatNama('') }}
          aria-invalid={!!galatNama} aria-describedby={galatNama ? `${idForm}-galat-nama` : undefined}
          className={`w-full h-11 rounded-xl border px-2.5 text-base ${galatNama ? 'border-rose-500' : 'border-border'}`} autoFocus />
        {galatNama && <span id={`${idForm}-galat-nama`} className="block text-xs text-rose-700">{galatNama}</span>}
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1 min-w-0">
          <span className="text-xs font-semibold text-navy">Peran</span>
          <input value={peran} onChange={e => setPeran(e.target.value)} list="peran-tukang"
            className="w-full h-11 rounded-xl border border-border px-2.5 text-base" />
        </label>
        <label className="block space-y-1 min-w-0">
          <span className="text-xs font-semibold text-navy">No. HP <span className="font-normal text-muted-foreground">(opsional)</span></span>
          <input value={noHp} onChange={e => setNoHp(e.target.value)} inputMode="tel" autoComplete="tel"
            className="w-full h-11 rounded-xl border border-border px-2.5 text-base" />
        </label>
      </div>
      <datalist id="peran-tukang">{PERAN_UMUM.map(p => <option key={p} value={p} />)}</datalist>
      <span id={`${idForm}-jenis`} className="block text-xs font-semibold text-navy">Cara dibayar</span>
      <div role="group" aria-labelledby={`${idForm}-jenis`} className="grid grid-cols-2 gap-1 bg-slate-100 rounded-xl p-1">
        {(['harian', 'borongan'] as const).map(j => (
          <button key={j} type="button" aria-pressed={jenis === j} onClick={() => setJenis(j)}
            className={`h-11 rounded-lg text-xs font-bold ${jenis === j ? 'bg-white text-navy shadow-sm' : 'text-muted-foreground'}`}>
            {j === 'harian' ? 'Harian' : 'Borongan'}
          </button>
        ))}
      </div>
      {jenis === 'harian' && (
        <label className="flex items-center gap-2">
          <span className="text-xs font-semibold text-navy shrink-0">Upah / hari Rp</span>
          <input data-isi-upah value={tampilRupiah(upah)} inputMode="numeric" placeholder="0"
            onChange={e => setUpah(Math.min(10_000_000, bacaAngkaRupiah(e.target.value)))}
            className="flex-1 min-w-0 h-11 rounded-xl border border-border px-2.5 text-base text-right" />
        </label>
      )}
      <label className="block space-y-1">
        <span className="text-xs font-semibold text-navy">Catatan <span className="font-normal text-muted-foreground">(opsional)</span></span>
        <input value={catatan} onChange={e => setCatatan(e.target.value)}
          className="w-full h-11 rounded-xl border border-border px-2.5 text-base" />
      </label>
      {galat && <p role="alert" className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg p-2 break-words">{galat}</p>}
      <div className="flex gap-2 justify-end">
        <Button size="sm" variant="outline" className="h-11 px-4" onClick={onBatal} disabled={sibuk}>Batal</Button>
        <Button data-simpan-tukang size="sm" onClick={() => void kirim()} disabled={sibuk} className="h-11 px-4 gap-1.5">
          {sibuk && <Loader2 aria-hidden className="w-3.5 h-3.5 animate-spin" />} Simpan
        </Button>
      </div>
    </div>
  )
}
