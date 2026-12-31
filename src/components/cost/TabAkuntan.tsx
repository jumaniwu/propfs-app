// ============================================================
// Tab AKUNTAN — Kontraktor AI
// Laba Rugi, Neraca, Pemasukan, Inventori, dan Opname lapangan
// (form opname bisa dibagikan via link untuk diisi tukang/mandor).
// ============================================================
import { useEffect, useMemo, useState } from 'react'
import { simpanXlsx } from '@/lib/unduhBerkas'
import {
  Scale, TrendingUp, PackageOpen, ClipboardList, Download,
  Plus, Trash2, Link2, Loader2, CheckCircle2, RefreshCw, RotateCcw, Send, Wallet, Wrench,
  Upload, ShieldCheck,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import DialogKwitansi from './DialogKwitansi'
import PanelDaftarKwitansi from './PanelDaftarKwitansi'
import SubNonProyek from './SubNonProyek'
import DaftarBulanan from './DaftarBulanan'
import { asetApi } from '@/lib/asetApi'
import { totalAsetTetap, type AsetAlat } from '@/lib/asetAlat'
import { perluMaterai, namaProyekEntri } from '@/lib/kwitansi'
import { kwitansiApi } from '@/lib/kwitansiApi'
import { rencanaPulih, kalimatPulih } from '@/lib/pulihPemasukan'
import {
  buatCadangan, namaBerkasCadangan, ringkasCadangan, bacaCadangan,
  rencanaMasuk, kalimatMasuk,
} from '@/lib/cadanganAkuntan'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import NumInput from '@/components/siteplan/NumInput'
import { useCostStore } from '@/store/costStore'
import { useAkuntanStore } from '@/store/akuntanStore'
import { useToast } from '@/hooks/use-toast'
import {
  hitungLabaRugi, hitungInventori, hitungNeraca, progresOpname, saringLingkup,
  penerimaanInventori, fmtJutaRingkas, labelBulan, PROYEK_UMUM, LABEL_PROYEK_UMUM,
  type PemasukanEntry, type OpnameItem, type LingkupAkuntan,
} from '@/lib/akuntan'
import { materialApi, type MaterialUsage, type MaterialRequest } from '@/lib/materialApi'
import { spkApi, opnameFillLink, type OpnameDoc, type SpkDoc } from '@/lib/spkApi'
import { buildReportSheet, reportXlsx } from '@/utils/excel'
import { getBrandingCache, kopLaporan } from '@/lib/branding'
import { useAuthStore } from '@/store/authStore'
import TabHutangPo from '@/components/cost/TabHutangPo'
import PanelOpnameKeRab from '@/components/cost/PanelOpnameKeRab'
import { procurementApi } from '@/lib/procurementApi'
import { penerimaanApi } from '@/lib/penerimaanApi'
import { roleSaatIni, teamApi, type Workspace } from '@/lib/teamApi'
import { can } from '@/lib/teamRoles'
import type { DeliveryOrder, PoPayment } from '@/lib/penerimaan'
import type { PurchaseOrder } from '@/lib/procurement'

const fmt = (n: number) => `Rp ${Math.round(n).toLocaleString('id-ID')}`
// Koma sebagai pemisah desimal, sama seperti `fmtJutaRingkas`. Titik di
// antara angka-angka yang ribuannya juga bertitik membuat `325.94` terbaca
// sebagai tiga ratus dua puluh lima ribu — pada neraca, itu salah baca yang
// tidak menyisakan jejak.
const fmtJt = (n: number) =>
  `Rp ${((Number(n) || 0) / 1_000_000).toFixed(2).replace('.', ',')} Jt`

type SubTab = 'labarugi' | 'pemasukan' | 'inventori' | 'opname' | 'hutang' | 'nonproyek'

const SUB_TABS: SubTab[] = ['labarugi', 'pemasukan', 'inventori', 'opname', 'hutang', 'nonproyek']
/** Nilai dropdown lingkup untuk "semua proyek". */
const KONSOLIDASI = '__konsolidasi__'

/**
 * `initialSub` dipakai deep-link dari Home Kontraktor AI (?tab=akuntan&sub=…).
 * `onSubChange` mengembalikan sub-tab yang sedang dibuka ke halaman induk,
 * yang mencatatnya di alamat — supaya muat ulang tidak melompat kembali ke
 * Laba Rugi setiap kali.
 */
export default function TabAkuntan(
  { initialSub, onSubChange }: { initialSub?: string; onSubChange?: (s: string) => void } = {},
) {
  const { toast } = useToast()
  const { realisasiEntries, projectInfo } = useCostStore()
  const {
    pemasukanEntries, inventoryAdjustments, biayaUmumEntries, hapusan,
    addPemasukan, deletePemasukan, addAdjustment, deleteAdjustment,
    setPemasukanProject, pulihkanPemasukan,
  } = useAkuntanStore()

  const [sub, setSub] = useState<SubTab>(
    () => (SUB_TABS as string[]).includes(initialSub ?? '') ? initialSub as SubTab : 'labarugi',
  )

  // tarik data akuntan dari cloud sekali saat tab dibuka (sinkron antar perangkat)
  useEffect(() => { void useAkuntanStore.getState().loadFromCloud() }, [])
  const [opnames, setOpnames] = useState<OpnameDoc[]>([])
  // PO + penerimaan barang + pembayaran. Dipakai dua sub-tab: Hutang untuk
  // menagih, Inventori untuk mengisi stok dari barang yang sudah datang.
  // Dimuat hanya saat salah satunya dibuka supaya sub-tab lain tidak ikut
  // menunggu jaringan.
  const [pos, setPos] = useState<PurchaseOrder[]>([])
  const [dos, setDos] = useState<DeliveryOrder[]>([])
  const [bayarPo, setBayarPo] = useState<PoPayment[]>([])
  const [pemakaian, setPemakaian] = useState<MaterialUsage[]>([])
  // Dipakai memulihkan proyek asal DO ketika project_name PO-nya kosong.
  const [reqMaterial, setReqMaterial] = useState<MaterialRequest[]>([])
  const [hutangMuat, setHutangMuat] = useState(false)
  const [workspaces, setWorkspaces] = useState<Workspace[]>([])
  const bolehBayar = can(roleSaatIni(workspaces), 'akuntan', 'tulis')

  async function muatHutang() {
    setHutangMuat(true)
    try {
      const [p, d, b, u, r] = await Promise.all([
        procurementApi().listPo().catch(() => [] as PurchaseOrder[]),
        penerimaanApi().listDo().catch(() => [] as DeliveryOrder[]),
        penerimaanApi().listBayar().catch(() => [] as PoPayment[]),
        materialApi().listUsage().catch(() => [] as MaterialUsage[]),
        materialApi().listRequests().catch(() => [] as MaterialRequest[]),
      ])
      setPos(p); setDos(d); setBayarPo(b); setPemakaian(u); setReqMaterial(r)
    } finally { setHutangMuat(false) }
  }
  useEffect(() => {
    if (sub !== 'hutang' && sub !== 'inventori' && sub !== 'nonproyek') return
    void muatHutang()
    teamApi().myWorkspaces().then(setWorkspaces).catch(() => setWorkspaces([]))
  }, [sub]) // eslint-disable-line react-hooks/exhaustive-deps
  const [opnameLoading, setOpnameLoading] = useState(false)
  const [opnameError, setOpnameError] = useState('')

  // ── Lingkup laporan: KONSOLIDASI dulu, proyek tunggal bila dipilih ────────
  //
  // Dibuka dengan gabungan seluruh proyek, bukan dengan proyek yang kebetulan
  // terakhir dibuka. Laba rugi dan neraca perusahaan adalah angka perusahaan;
  // membukanya pada satu proyek membuat orang membaca angka sebagian sebagai
  // angka keseluruhan — dan tidak ada yang menandai bahwa itu terjadi.
  //
  // Tidak ada lagi efek yang memaksanya mengikuti proyek aktif: pilihan yang
  // sudah dibuat orang tidak boleh dibatalkan diam-diam dari tempat lain.
  const [lingkupId, setLingkupId] = useState<string>(KONSOLIDASI)

  const daftarProyek = useCostStore(s => s.savedProjects)
  const semuaRealisasi = useCostStore(s => s.getAllRealisasi)

  const lingkup: LingkupAkuntan = lingkupId === KONSOLIDASI
    ? { jenis: 'konsolidasi' }
    : { jenis: 'proyek', projectId: lingkupId }
  const konsolidasi = lingkupId === KONSOLIDASI

  /**
   * Pengeluaran sesuai lingkup.
   *
   * Biaya umum (kantor, alat, sewa) tidak dimiliki proyek mana pun, jadi ia
   * ikut pada dua lingkup saja: Konsolidasi — karena itu memang uang
   * perusahaan yang keluar — dan "Umum (Non-Proyek)". Ia TIDAK PERNAH ikut ke
   * lingkup sebuah proyek; kalau ikut, laba proyek akan berkurang oleh biaya
   * yang bukan miliknya, dan tidak akan ada yang tahu dari mana asalnya.
   *
   * `getAllRealisasi()` selalu menempelkan projectId dari proyek pemiliknya,
   * jadi tidak ada satu pun entri proyek yang bisa jatuh ke Umum. Kedua daftar
   * ini tidak akan pernah tumpang-tindih.
   */
  const pengeluaran = useMemo(() => {
    if (konsolidasi) return [...saringLingkup(semuaRealisasi(), lingkup), ...biayaUmumEntries]
    if (lingkupId === PROYEK_UMUM) return biayaUmumEntries
    if (lingkupId === projectInfo?.id) return realisasiEntries
    return saringLingkup(semuaRealisasi(), lingkup)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [konsolidasi, lingkupId, projectInfo?.id, realisasiEntries, daftarProyek, biayaUmumEntries])

  // Biaya SEMUA proyek + biaya umum, tanpa saringan lingkup: nota sebuah PO
  // bisa dicatat di buku proyek mana pun (dipakai Hutang PO).
  const entriSemua = useMemo(
    () => [...semuaRealisasi(), ...biayaUmumEntries],
  // eslint-disable-next-line react-hooks/exhaustive-deps
    [realisasiEntries, daftarProyek, biayaUmumEntries],
  )

  const pemasukanLingkup = useMemo(
    () => saringLingkup(pemasukanEntries, lingkup),
    [pemasukanEntries, lingkupId], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const adjustmentsLingkup = useMemo(
    () => saringLingkup(inventoryAdjustments, lingkup),
    [inventoryAdjustments, lingkupId], // eslint-disable-line react-hooks/exhaustive-deps
  )

  const labaRugi = useMemo(() => hitungLabaRugi(pemasukanLingkup, pengeluaran), [pemasukanLingkup, pengeluaran])
  /**
   * Nama proyek yang sedang dilihat. PO, surat jalan, dan pemakaian lapangan
   * dikenali lewat NAMA proyek, bukan id-nya — ketiganya lahir dari sisi
   * lapangan yang tidak mengenal id proyek di cost store. Konsolidasi memakai
   * string kosong, yang berarti "semua proyek".
   */
  const namaProyekLingkup = useMemo(() => {
    if (konsolidasi) return ''
    if (lingkupId === projectInfo?.id) return projectInfo?.projectName ?? ''
    return daftarProyek.find(p => p.info.id === lingkupId)?.info.projectName ?? ''
  }, [konsolidasi, lingkupId, projectInfo?.id, projectInfo?.projectName, daftarProyek])

  // Barang yang surat jalannya sudah dikonfirmasi langsung menjadi stok, dan
  // pemakaian yang dicatat tukang langsung menguranginya.
  const penerimaanLingkup = useMemo(
    () => penerimaanInventori(dos, pos, namaProyekLingkup, reqMaterial),
    [dos, pos, namaProyekLingkup, reqMaterial],
  )
  const pemakaianLingkup = useMemo(() => {
    const cocok = (a: string) => a.trim().toLowerCase() === namaProyekLingkup.trim().toLowerCase()
    return pemakaian
      .filter(u => !namaProyekLingkup || cocok(u.project_name ?? ''))
      .map(u => ({ nama: u.nama, satuan: u.satuan, qty: u.qty }))
  }, [pemakaian, namaProyekLingkup])

  const inventori = useMemo(
    () => hitungInventori(pengeluaran, adjustmentsLingkup, penerimaanLingkup, pemakaianLingkup),
    [pengeluaran, adjustmentsLingkup, penerimaanLingkup, pemakaianLingkup],
  )
  /**
   * Alat kerja perusahaan. Dimuat sekali di sini, bukan di dalam sub-tabnya,
   * karena nilainya ikut ke NERACA — dan neraca tercetak di sub-tab Laba Rugi,
   * yang bisa dibuka tanpa pernah menyentuh sub-tab Aset.
   */
  const [asetAlat, setAsetAlat] = useState<AsetAlat[]>([])
  /** Dinaikkan tiap sub-tab Aset mengubah sesuatu, supaya neracanya ikut segar. */
  const [muatAset, setMuatAset] = useState(0)
  useEffect(() => {
    // Gagal memuat bukan kesalahan: tabelnya baru ada setelah migrasi
    // dijalankan, dan seluruh laporan lain tetap benar tanpanya.
    asetApi().list().then(setAsetAlat).catch(() => setAsetAlat([]))
  }, [muatAset])

  /**
   * Aset tetap hanya masuk lingkup KONSOLIDASI. Alat kerja milik perusahaan,
   * bukan milik satu proyek — menambahkannya ke neraca sebuah proyek berarti
   * mengaku proyek itu memiliki gensetnya.
   */
  const asetTetap = useMemo(
    () => (konsolidasi ? totalAsetTetap(asetAlat) : 0),
    [konsolidasi, asetAlat],
  )
  const neraca = useMemo(
    () => hitungNeraca(pemasukanLingkup, pengeluaran, inventori, asetTetap),
    [pemasukanLingkup, pengeluaran, inventori, asetTetap],
  )

  const loadOpnames = () => {
    setOpnameLoading(true)
    setOpnameError('')
    spkApi().listOpname()
      .then(setOpnames)
      .catch(e => setOpnameError(e instanceof Error ? e.message : String(e)))
      .finally(() => setOpnameLoading(false))
  }
  useEffect(() => { if (sub === 'opname') loadOpnames() }, [sub]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Export Excel: Laporan Akuntan lengkap ─────────────────────────────
  const exportAkuntan = () => {
    const wb = reportXlsx.utils.book_new()
    // kop perusahaan + watermark (watermark hanya untuk paket gratis)
    const kop = kopLaporan(getBrandingCache())
    const projectName = konsolidasi
      ? 'Konsolidasi Semua Proyek'
      : lingkupId === PROYEK_UMUM
        ? LABEL_PROYEK_UMUM
        : (daftarProyek.find(p => p.info.id === lingkupId)?.info.projectName
          ?? projectInfo?.projectName ?? 'Proyek').trim()
    const printed = new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' })
    const subtitle = `${konsolidasi ? 'Lingkup' : 'Proyek'}: ${projectName} · Dicetak: ${printed}`

    reportXlsx.utils.book_append_sheet(wb, buildReportSheet({
      ...kop,
      title: 'NERACA (SEDERHANA)',
      subtitle,
      headers: ['Pos', 'Jumlah (Rp)'],
      rows: [
        ['ASET — Kas & Bank', neraca.kas],
        ['ASET — Persediaan Material', neraca.persediaan],
        ['PASIVA — Modal Disetor', neraca.modalDisetor],
        ['PASIVA — Laba Berjalan', neraca.labaBerjalan],
      ],
      sumCols: [],
    }), 'Neraca')

    reportXlsx.utils.book_append_sheet(wb, buildReportSheet({
      ...kop,
      title: 'LAPORAN LABA RUGI',
      subtitle,
      headers: ['Uraian', 'Jumlah (Rp)'],
      rows: [
        ...labaRugi.pemasukanPerKategori.map(p => [`PEMASUKAN — ${p.kategori}`, p.jumlah] as [string, number]),
        ['TOTAL PEMASUKAN', labaRugi.totalPemasukan],
        ...labaRugi.pengeluaranPerKategori.map(p => [`PENGELUARAN — ${p.kategori}`, -p.jumlah] as [string, number]),
        ['TOTAL PENGELUARAN', -labaRugi.totalPengeluaran],
        ['LABA / (RUGI)', labaRugi.laba],
      ],
      sumCols: [],
    }), 'Laba Rugi')

    reportXlsx.utils.book_append_sheet(wb, buildReportSheet({
      ...kop,
      title: 'DAFTAR PEMASUKAN',
      subtitle,
      headers: ['No', 'Tanggal', 'Sumber', 'Kategori', 'Jumlah (Rp)', 'Keterangan'],
      rows: pemasukanLingkup.map((p, i) => [i + 1, p.tanggal, p.sumber, p.kategori, p.jumlah, p.keterangan ?? '']),
      sumCols: [4],
    }), 'Pemasukan')

    reportXlsx.utils.book_append_sheet(wb, buildReportSheet({
      ...kop,
      title: 'DAFTAR PENGELUARAN',
      subtitle,
      headers: ['No', 'Tanggal', 'Tipe', 'Keterangan', 'Kategori', 'Jumlah (Rp)'],
      rows: pengeluaran.map((e, i) => [i + 1, e.tanggal, e.tipe, e.keterangan, e.kategori, e.jumlah]),
      sumCols: [5],
    }), 'Pengeluaran')

    reportXlsx.utils.book_append_sheet(wb, buildReportSheet({
      ...kop,
      title: 'DATA INVENTORI MATERIAL',
      subtitle,
      headers: ['No', 'Material', 'Satuan', 'Masuk', 'Keluar/Terpakai', 'Stok', 'Harga Rata (Rp)', 'Nilai Stok (Rp)'],
      rows: inventori.map((r, i) => [i + 1, r.nama, r.satuan, r.masuk, r.keluar, r.stok, Math.round(r.hargaRata), Math.round(r.nilai)]),
      sumCols: [7],
    }), 'Inventori')

    reportXlsx.utils.book_append_sheet(wb, buildReportSheet({
      ...kop,
      title: 'LAPORAN OPNAME LAPANGAN',
      subtitle,
      headers: ['No', 'Tanggal', 'Judul', 'Status', 'Diisi Oleh', 'Progres (%)'],
      rows: opnames.map((o, i) => [i + 1, o.tanggal, o.judul, o.status, o.filled_by ?? '-', Number(progresOpname(o.items).toFixed(1))]),
      sumCols: [],
    }), 'Opname')

    const dateStr = new Date().toLocaleDateString('id-ID').replace(/\//g, '')
    const safeName = projectName.replace(/[^\p{L}\p{N} _-]/gu, '').trim().replace(/\s+/g, '_') || 'Proyek'
    void simpanXlsx(reportXlsx.write(wb, { bookType: 'xlsx', type: 'array' }), `Laporan_Akuntan_${safeName}_${dateStr}.xlsx`)
    toast({ title: '✅ Laporan Akuntan diunduh!', description: '6 sheet: Neraca, Laba Rugi, Pemasukan, Pengeluaran, Inventori, Opname.' })
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h2 className="text-xl md:text-2xl font-serif font-bold text-navy flex items-center gap-2">
          <Scale className="w-6 h-6" /> Akuntan
        </h2>
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto">
          {/* Lingkup laporan: konsolidasi semua proyek atau satu proyek */}
          {/* Selebar induknya di ponsel, dibatasi mulai dari sm.
              `max-w-[230px]` memotong pilihannya sendiri — "Konsolidasi (Semua
              Proyek)" terbaca "Konsolidasi (Semua Proy" dengan panah menimpa
              huruf terakhirnya. Pemilih yang tidak bisa dibaca isinya adalah
              pemilih yang ditebak. */}
          <select value={lingkupId} onChange={e => setLingkupId(e.target.value)}
            aria-label="Lingkup laporan"
            className="h-10 w-full sm:w-auto sm:max-w-[280px] rounded-xl border border-input
              bg-white pl-3 pr-8 text-xs font-semibold text-navy">
            <option value={KONSOLIDASI}>📊 Konsolidasi (Semua Proyek)</option>
            {daftarProyek.map(p => (
              <option key={p.info.id} value={p.info.id}>🏗️ {p.info.projectName}</option>
            ))}
            <option value={PROYEK_UMUM}>{LABEL_PROYEK_UMUM}</option>
          </select>
          <Button onClick={exportAkuntan} variant="outline"
            className="gap-2 font-bold text-navy border-navy/20 hover:bg-navy hover:text-white">
            <Download className="w-4 h-4" /> Laporan Akuntan (Excel)
          </Button>
        </div>
      </div>

      {konsolidasi && (
        <p className="text-xs bg-gold-lt/40 border border-gold/30 rounded-xl p-3 text-slate-700">
          Menampilkan <b>gabungan seluruh proyek</b>. Pilih nama proyek pada dropdown di atas untuk melihat
          laporan satu proyek saja, atau buka{' '}
          <a href="/kontraktor/konsolidasi" className="font-bold text-navy underline">Laporan Konsolidasi</a>{' '}
          untuk perbandingan antar proyek.
        </p>
      )}

      {/* Sub-tab */}
      <div className="flex gap-1.5 flex-wrap">
        {([
          ['labarugi', 'Laba Rugi & Neraca', <Scale key="i" className="w-3.5 h-3.5" />],
          ['pemasukan', 'Pemasukan', <TrendingUp key="i" className="w-3.5 h-3.5" />],
          ['inventori', 'Inventori', <PackageOpen key="i" className="w-3.5 h-3.5" />],
          ['opname', 'Opname', <ClipboardList key="i" className="w-3.5 h-3.5" />],
          ['hutang', 'Hutang Vendor (PO)', <Wallet key="i" className="w-3.5 h-3.5" />],
          ['nonproyek', 'Aset & Biaya Kantor', <Wrench key="i" className="w-3.5 h-3.5" />],
        ] as Array<[SubTab, string, JSX.Element]>).map(([key, label, icon]) => (
          <button key={key} onClick={() => { setSub(key); onSubChange?.(key) }}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-bold transition-all ${
              sub === key ? 'bg-navy text-white shadow' : 'bg-muted text-muted-foreground hover:bg-muted/70'}`}>
            {icon} {label}
          </button>
        ))}
      </div>

      {sub === 'nonproyek' && (
        hutangMuat
          ? <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
          : (
          <SubNonProyek
            pos={pos} dos={dos} bayar={bayarPo}
            daftarProyek={daftarProyek.map(p => ({ id: p.info.id, nama: p.info.projectName }))}
            bolehUbah={bolehBayar}
            onUbah={() => { setMuatAset(n => n + 1); void muatHutang() }}
          />
        )
      )}

      {sub === 'hutang' && (
        hutangMuat
          ? <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
          : <TabHutangPo pos={pos} dos={dos} bayar={bayarPo} bolehUbah={bolehBayar} onUbah={muatHutang}
              entriSemua={entriSemua} />
      )}
      {sub === 'labarugi' && <SubLabaRugi labaRugi={labaRugi} neraca={neraca} />}
      {sub === 'pemasukan' && (
        <SubPemasukan
          entries={pemasukanLingkup}
          // Entri baru ikut lingkup yang sedang dilihat. Saat lingkupnya
          // Konsolidasi, dipakai proyek yang sedang dibuka — bila tidak ada
          // pun, entri masuk "Umum" dan bisa dipindahkan lewat pilihan proyek
          // di tiap baris.
          projectIdBaru={konsolidasi ? projectInfo?.id : lingkupId}
          daftarProyek={daftarProyek.map(p => ({ id: p.info.id, nama: p.info.projectName }))}
          namaSaya={useAuthStore.getState().profile?.full_name ?? ''}
          semuaEntri={pemasukanEntries}
          nisan={hapusan}
          onAdd={addPemasukan}
          onDelete={deletePemasukan}
          onPindah={setPemasukanProject}
          onPulih={pulihkanPemasukan}
        />
      )}
      {sub === 'inventori' && (
        <SubInventori inventori={inventori} adjustments={adjustmentsLingkup}
          onAdd={addAdjustment} onDelete={deleteAdjustment} memuat={hutangMuat} />
      )}
      {sub === 'opname' && (
        <SubOpname opnames={opnames} loading={opnameLoading} error={opnameError}
          onReload={loadOpnames} projectName={projectInfo?.projectName ?? ''}
          bolehUbahRab={can(roleSaatIni(workspaces), 'rab', 'tulis')} />
      )}
    </div>
  )
}

// ── Sub: Laba Rugi & Neraca ─────────────────────────────────────────────────
function SubLabaRugi({ labaRugi, neraca }: {
  labaRugi: ReturnType<typeof hitungLabaRugi>
  neraca: ReturnType<typeof hitungNeraca>
}) {
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      {/* Laba Rugi */}
      <div className="bg-white rounded-3xl border border-border p-5 space-y-3">
        <h3 className="font-bold text-navy text-sm">Laporan Laba Rugi</h3>
        <div className="space-y-1.5 text-sm">
          {/* `gap-3` + `shrink-0` pada angkanya, `min-w-0 truncate` pada
              labelnya. Tanpa jarak itu, `justify-between` merapatkan kedua sisi
              sampai bersentuhan — "Total" dan nominalnya terbaca sebagai satu
              kata. Dan tanpa `shrink-0`, nama kategori yang panjang memaksa
              angkanya patah menjadi dua baris; yang boleh menyusut adalah
              labelnya, bukan nilainya. */}
          {labaRugi.pemasukanPerKategori.map(p => (
            <div key={p.kategori} className="flex justify-between gap-3 text-emerald-700">
              <span className="min-w-0 truncate">+ {p.kategori}</span>
              <span className="shrink-0 tabular-nums whitespace-nowrap">{fmt(p.jumlah)}</span>
            </div>
          ))}
          <div className="flex justify-between gap-3 font-bold border-t border-border pt-1.5">
            <span className="min-w-0 truncate">Total Pemasukan</span>
            <span className="shrink-0 tabular-nums whitespace-nowrap text-emerald-700">
              {fmt(labaRugi.totalPemasukan)}
            </span>
          </div>
          {labaRugi.pengeluaranPerKategori.map(p => (
            <div key={p.kategori} className="flex justify-between gap-3 text-red-600">
              <span className="min-w-0 truncate">− {p.kategori}</span>
              <span className="shrink-0 tabular-nums whitespace-nowrap">({fmt(p.jumlah)})</span>
            </div>
          ))}
          <div className="flex justify-between gap-3 font-bold border-t border-border pt-1.5">
            <span className="min-w-0 truncate">Total Pengeluaran</span>
            <span className="shrink-0 tabular-nums whitespace-nowrap text-red-600">
              ({fmt(labaRugi.totalPengeluaran)})
            </span>
          </div>
          <div className={`flex items-center justify-between gap-3 font-black text-sm sm:text-base
            rounded-xl px-3 py-2 mt-2 ${
            labaRugi.laba >= 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'}`}>
            <span className="min-w-0 truncate">LABA / (RUGI)</span>
            <span className="shrink-0 tabular-nums whitespace-nowrap">{fmt(labaRugi.laba)}</span>
          </div>
        </div>
        {labaRugi.perBulan.length > 0 && (
          <div className="pt-2">
            <p className="text-xs font-bold text-navy mb-1.5">Per Bulan</p>
            {/* Satuan "juta" disebut SEKALI di kepala kolom, tidak diulang pada
                tiap sel. Bentuk lama `Rp 250.00 Jt` memakan lebih dari separuh
                lebar kolomnya di ponsel, sehingga tiap angka patah menjadi dua
                baris dan tabelnya jadi setinggi tiga kali lipat. */}
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-navy/5 text-navy">
                  <tr>
                    <th className="px-2 py-1.5 text-left font-bold whitespace-nowrap">Bulan</th>
                    <th className="px-2 py-1.5 text-right font-bold whitespace-nowrap">Masuk (jt)</th>
                    <th className="px-2 py-1.5 text-right font-bold whitespace-nowrap">Keluar (jt)</th>
                    <th className="px-2 py-1.5 text-right font-bold whitespace-nowrap">Laba (jt)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {labaRugi.perBulan.map(b => (
                    <tr key={b.bulan}>
                      <td className="px-2 py-1.5 whitespace-nowrap">{labelBulan(b.bulan)}</td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap text-emerald-700">
                        {fmtJutaRingkas(b.pemasukan)}
                      </td>
                      <td className="px-2 py-1.5 text-right whitespace-nowrap text-red-600">
                        {fmtJutaRingkas(b.pengeluaran)}
                      </td>
                      <td className={`px-2 py-1.5 text-right font-bold whitespace-nowrap ${
                        b.laba >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>
                        {fmtJutaRingkas(b.laba)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Neraca */}
      <div className="bg-white rounded-3xl border border-border p-5 space-y-3">
        <h3 className="font-bold text-navy text-sm">Neraca (Sederhana)</h3>
        {/* Bertumpuk di ponsel, berdampingan mulai dari sm.
            Dua kolom pada layar 390px menyisakan ~140px untuk sepasang
            label + nominal — keduanya patah, dan "Total" menempel pada
            angkanya sehingga terbaca "TotalRp 394.58 Jt". Neraca yang harus
            digulung ke samping lebih buruk daripada neraca yang bertumpuk. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
          <div className="rounded-2xl bg-blue-lt/60 p-3 space-y-1.5">
            <p className="text-xs font-bold text-blue-dk uppercase">Aset</p>
            <BarisNeraca label="Kas & Bank" nilai={neraca.kas} />
            <BarisNeraca label="Persediaan" nilai={neraca.persediaan} />
            {/* Baris ini hanya muncul bila memang ada alatnya. Baris "Rp 0,00"
                yang selalu tercetak melatih orang melewatinya, sehingga saat
                angkanya benar-benar terisi pun ia tidak terbaca. */}
            {neraca.asetTetap > 0 && (
              <BarisNeraca label="Alat & Aset" nilai={neraca.asetTetap} />
            )}
            <BarisNeraca label="Total" nilai={neraca.totalAset}
              kelas="border-t border-blue-200 pt-1 font-black" />
          </div>
          <div className="rounded-2xl bg-gold-lt/50 p-3 space-y-1.5">
            <p className="text-xs font-bold text-navy uppercase">Pasiva</p>
            <BarisNeraca label="Modal Disetor" nilai={neraca.modalDisetor} />
            <BarisNeraca label="Laba Berjalan" nilai={neraca.labaBerjalan} />
            <BarisNeraca label="Total" nilai={neraca.totalPasiva}
              kelas="border-t border-gold/40 pt-1 font-black" />
          </div>
        </div>
        <p className={`text-xs rounded-xl px-3 py-2 ${neraca.seimbang ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
          {neraca.seimbang ? '✅ Neraca seimbang (Aset = Pasiva).' : '⚠️ Selisih pembulatan neraca — periksa data pemasukan/pengeluaran.'}
        </p>
        <p className="text-[11px] text-muted-foreground leading-relaxed">
          Catatan: pemasukan berkategori <b>Modal Disetor</b> masuk ke pasiva modal; material
          yang masih menjadi stok dihitung sebagai aset persediaan
          {neraca.asetTetap > 0
            ? '; alat kerja dihitung sebesar nilai bukunya, dan yang membebani laba hanya penyusutannya.'
            : '.'}
        </p>
      </div>
    </div>
  )
}

// ── Sub: Pemasukan ──────────────────────────────────────────────────────────
/**
 * Satu baris neraca: label boleh menyusut, nominalnya tidak pernah patah.
 *
 * Dijadikan komponen karena enam barisnya harus berperilaku persis sama —
 * enam salinan `flex justify-between` adalah enam kesempatan bagi salah
 * satunya untuk luput ketika aturannya diperbaiki.
 */
function BarisNeraca({ label, nilai, kelas = '' }: {
  label: string; nilai: number; kelas?: string
}) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${kelas}`}>
      <span className="min-w-0 truncate">{label}</span>
      <span className="shrink-0 whitespace-nowrap tabular-nums font-bold">{fmtJt(nilai)}</span>
    </div>
  )
}

function SubPemasukan({ entries, semuaEntri, nisan, projectIdBaru, daftarProyek, namaSaya,
  onAdd, onDelete, onPindah, onPulih }: {
  entries: PemasukanEntry[]
  /**
   * SELURUH pemasukan, bukan hanya yang tampil di lingkup ini.
   *
   * Pemulihan harus tahu entri mana yang benar-benar sudah tidak ada di mana
   * pun. Memakai `entries` yang sudah disaring per proyek akan mengira entri
   * proyek lain hilang, lalu membuatnya lagi — uang yang sama tercatat dua
   * kali, dan itu lebih buruk daripada kehilangan.
   */
  semuaEntri: PemasukanEntry[]
  /** Id yang memang sengaja dihapus; tidak boleh dihidupkan lagi. */
  nisan: Array<{ id: string }>
  /** Proyek yang akan ditempeli entri baru; undefined = Umum (Non Proyek). */
  projectIdBaru?: string
  daftarProyek: Array<{ id: string; nama: string }>
  namaSaya: string
  onAdd: (p: Omit<PemasukanEntry, 'id'>) => void
  onDelete: (id: string) => void
  onPindah: (id: string, projectId?: string) => void
  onPulih: (entri: PemasukanEntry[]) => number
}) {
  const [tanggal, setTanggal] = useState(() => new Date().toISOString().slice(0, 10))
  const [sumber, setSumber] = useState('')
  const [kategori, setKategori] = useState<PemasukanEntry['kategori']>('termin')
  const [jumlah, setJumlah] = useState(0)
  const [kwitansiUntuk, setKwitansiUntuk] = useState<PemasukanEntry | null>(null)
  /** Dinaikkan setiap dialog ditutup, supaya daftarnya ikut memuat ulang. */
  const [kwitansiBerubah, setKwitansiBerubah] = useState(0)

  const total = entries.reduce((s, p) => s + p.jumlah, 0)

  // ── Pemasukan yang hilang, ditarik kembali dari kwitansinya ──────────
  //
  // Pemasukan hidup di `akuntan_data` sebagai SATU dokumen JSON per pemakai:
  // seluruh daftarnya dalam satu baris, ditulis ulang utuh tiap ada
  // perubahan. Satu penulisan yang keliru menghapus semuanya sekaligus.
  //
  // Kwitansi tidak begitu — tiap kwitansi baris tersendiri, dan menyimpan
  // `pemasukan_id`. Jadi kwitansi yang sudah terbit adalah bukti tahan lama
  // bahwa entrinya pernah ada, dan dari situlah ia dikembalikan.
  const [pulih, setPulih] = useState<ReturnType<typeof rencanaPulih> | null>(null)
  const [pulihJalan, setPulihJalan] = useState(false)
  const [rincianPulih, setRincianPulih] = useState(false)
  const { toast } = useToast()

  useEffect(() => {
    let batal = false
    kwitansiApi().list()
      .then(k => { if (!batal) setPulih(rencanaPulih(k, semuaEntri, nisan)) })
      // Kegagalan memuat kwitansi tidak boleh mengganggu daftar pemasukan
      // itu sendiri: panel ini tambahan, bukan syarat.
      .catch(() => { if (!batal) setPulih(null) })
    return () => { batal = true }
  }, [semuaEntri, nisan, kwitansiBerubah])

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl border border-border p-5 space-y-3">
        <h3 className="font-bold text-navy text-sm">Catat Pemasukan</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="space-y-1">
            <Label className="text-xs">Tanggal</Label>
            <Input type="date" value={tanggal} onChange={e => setTanggal(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Sumber</Label>
            <Input value={sumber} onChange={e => setSumber(e.target.value)} placeholder="mis. Termin 1 Ruko A" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Kategori</Label>
            <Select value={kategori} onValueChange={v => setKategori(v as PemasukanEntry['kategori'])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="termin">Termin Proyek</SelectItem>
                <SelectItem value="penjualan">Penjualan Unit</SelectItem>
                <SelectItem value="modal">Modal Disetor</SelectItem>
                <SelectItem value="lainnya">Lainnya</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Jumlah (Rp)</Label>
            <NumInput value={jumlah} onValue={setJumlah} min={0} placeholder="0" />
          </div>
        </div>
        <Button
          className="gap-2 bg-navy hover:bg-navy/90 font-bold"
          disabled={!sumber.trim() || jumlah <= 0}
          onClick={() => {
            onAdd({ tanggal, sumber: sumber.trim(), kategori, jumlah, projectId: projectIdBaru })
            setSumber(''); setJumlah(0)
          }}
        >
          <Plus className="w-4 h-4" /> Tambah Pemasukan
        </Button>
        <p className="text-[11px] text-muted-foreground">
          Akan dicatat untuk{' '}
          <b>{daftarProyek.find(p => p.id === projectIdBaru)?.nama ?? LABEL_PROYEK_UMUM}</b>.
          Tersimpan otomatis, tidak perlu menekan tombol simpan.
        </p>
      </div>

      <div className="bg-white rounded-3xl border border-border p-5 space-y-2">
        {/* Cadangan yang dipegang sendiri.
            Pemasukan Rp 250 juta hilang tanpa meninggalkan satu baris pun di
            database — yang selamat hanya yang kebetulan sudah berkwitansi,
            karena kwitansi adalah baris tersendiri. Berkas cadangan adalah
            jaring terakhir yang tidak bergantung pada apakah aplikasi ini
            berperilaku benar: bisa disimpan di HP, dikirim lewat WhatsApp,
            atau ditaruh di Drive. */}
        <div className="rounded-2xl border border-border bg-slate-50 p-3 space-y-2">
          <p className="text-[11px] font-bold text-navy flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" /> Cadangan data akuntan
          </p>
          <p className="text-[10px] text-muted-foreground leading-relaxed">
            Simpan salinannya sendiri. Berkas ini berisi seluruh pemasukan, biaya umum, dan
            penyesuaian stok — dan bisa dimasukkan kembali kapan saja tanpa menimpa yang ada.
          </p>
          <div className="flex gap-1.5 flex-wrap">
            <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1"
              onClick={() => {
                const c = buatCadangan(useAkuntanStore.getState())
                const r = ringkasCadangan(c)
                const a = document.createElement('a')
                a.href = URL.createObjectURL(
                  new Blob([JSON.stringify(c, null, 2)], { type: 'application/json' }))
                a.download = namaBerkasCadangan()
                a.click()
                URL.revokeObjectURL(a.href)
                toast({
                  title: 'Cadangan diunduh',
                  description: `${r.pemasukan} pemasukan (Rp ${Math.round(r.totalRupiah).toLocaleString('id-ID')}),`
                    + ` ${r.biayaUmum} biaya umum, ${r.inventori} penyesuaian stok.`,
                })
              }}>
              <Download className="w-3 h-3" /> Unduh cadangan
            </Button>
            <label className="inline-flex">
              <input type="file" accept="application/json,.json" className="hidden"
                onChange={async e => {
                  const berkas = e.target.files?.[0]
                  e.target.value = ''            // supaya berkas yang sama bisa dipilih lagi
                  if (!berkas) return
                  const { isi: cad, galat } = bacaCadangan(await berkas.text())
                  if (!cad) {
                    // Ditolak DENGAN SEBAB. "Tidak terjadi apa-apa" setelah
                    // memilih berkas terbaca sebagai aplikasi yang rusak,
                    // bukan sebagai berkas yang keliru.
                    toast({ title: 'Berkas tidak bisa dipakai', description: galat, variant: 'destructive' })
                    return
                  }
                  const st = useAkuntanStore.getState()
                  const rn = rencanaMasuk(cad, st.pemasukanEntries, st.hapusan)
                  if (rn.pemasukan.length === 0) {
                    toast({ title: 'Tidak ada yang perlu dimasukkan', description: kalimatMasuk(rn) })
                    return
                  }
                  if (!window.confirm(`${kalimatMasuk(rn)}\n\nMasukkan sekarang?`)) return
                  const n = onPulih(rn.pemasukan)
                  toast({
                    title: `✅ ${n} pemasukan dimasukkan dari cadangan`,
                    description: 'Yang sudah ada tidak diubah, dan yang pernah dihapus tidak dihidupkan lagi.',
                  })
                }} />
              <span className="h-7 px-2.5 text-[11px] gap-1 inline-flex items-center rounded-md border
                border-input bg-background hover:bg-accent cursor-pointer font-medium">
                <Upload className="w-3 h-3" /> Masukkan cadangan
              </span>
            </label>
          </div>
        </div>

        {/* Pemasukan yang hilang bisa ditarik kembali dari kwitansinya.
            Panel ini hanya muncul kalau memang ada yang bisa dipulihkan —
            bukan tombol permanen yang menggoda ditekan tanpa sebab. */}
        {pulih && pulih.entri.length > 0 && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
            <p className="text-xs font-bold text-amber-900">
              {pulih.entri.length} pemasukan hilang, tapi kwitansinya masih ada
            </p>
            <p className="text-[11px] text-amber-900/80 leading-relaxed">{kalimatPulih(pulih)}</p>
            <div className="rounded-xl bg-white/70 border border-amber-200 divide-y divide-amber-100">
              {pulih.entri.map(e => (
                <div key={e.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                  <span className="text-[11px] text-amber-900 truncate">{e.tanggal} · {e.sumber}</span>
                  <span className="text-[11px] font-bold text-amber-900 tabular-nums shrink-0">
                    Rp {e.jumlah.toLocaleString('id-ID')}
                  </span>
                </div>
              ))}
            </div>
            <Button size="sm" className="h-8 text-[11px] gap-1.5 bg-amber-700 hover:bg-amber-800 font-bold"
              disabled={pulihJalan}
              onClick={() => {
                if (!window.confirm(`${kalimatPulih(pulih)}\n\nPulihkan sekarang?`)) return
                setPulihJalan(true)
                const n = onPulih(pulih.entri)
                setPulihJalan(false)
                toast({
                  title: n > 0 ? `✅ ${n} pemasukan dipulihkan` : 'Tidak ada yang perlu dipulihkan',
                  description: n > 0
                    ? 'Diambil dari kwitansi yang sudah terbit, dengan id aslinya — jadi tidak akan tercatat dua kali.'
                    : 'Entrinya sudah ada atau memang sengaja dihapus.',
                })
                setPulih(null)
              }}>
              {pulihJalan ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              Pulihkan dari kwitansi
            </Button>
            {pulih.dilewati.length > 0 && (
              <div className="text-[10px] text-amber-900/70">
                <button type="button" className="underline decoration-dotted"
                  onClick={() => setRincianPulih(v => !v)}>
                  {pulih.dilewati.length} kwitansi dilewati — {rincianPulih ? 'sembunyikan' : 'lihat sebabnya'}
                </button>
                {rincianPulih && (
                  <ul className="list-disc pl-4 mt-1 space-y-0.5">
                    {pulih.dilewati.map((d, i) => <li key={i}>{d.nomor}: {d.sebab}</li>)}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between">
          <h3 className="font-bold text-navy text-sm">Daftar Pemasukan ({entries.length})</h3>
          <span className="text-sm font-black text-emerald-700">{fmt(total)}</span>
        </div>
        {entries.length === 0 ? (
          <p className="text-xs text-muted-foreground py-6 text-center">Belum ada pemasukan tercatat.</p>
        ) : (
          <div className="space-y-2 max-h-[50vh] overflow-y-auto overscroll-contain">
            <DaftarBulanan
              baris={[...entries].reverse()}
              tanggalDari={p => p.tanggal}
              nilaiDari={p => p.jumlah}
              kunci={p => p.id}
              satuan="pemasukan"
              render={p => (
            <div className="border border-border rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-navy truncate">{p.sumber}</p>
                  <p className="text-[11px] text-muted-foreground">📅 {p.tanggal} · {p.kategori}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-sm font-bold text-emerald-700">{fmt(p.jumlah)}</span>
                  <button onClick={() => onDelete(p.id)} className="p-1.5 text-muted-foreground hover:text-red-600">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              {/* Pemindahan proyek langsung di sini — entri lama yang masuk
                  "Umum" tidak perlu dihapus lalu diketik ulang. */}
              <select
                value={p.projectId ?? ''}
                onChange={e => onPindah(p.id, e.target.value || undefined)}
                aria-label={`Proyek untuk ${p.sumber}`}
                className={`w-full h-8 rounded-lg border px-2 text-[11px] font-semibold ${
                  p.projectId ? 'border-border text-navy' : 'border-amber-300 bg-amber-50 text-amber-800'}`}>
                <option value="">{LABEL_PROYEK_UMUM}</option>
                {daftarProyek.map(pr => (
                  <option key={pr.id} value={pr.id}>{pr.nama}</option>
                ))}
              </select>

              {/* Kwitansi dibuat DARI entri ini, bukan diketik ulang.
                  Mengetik ulang adalah tempat lahirnya kwitansi yang
                  angkanya berbeda dari pembukuan — dan bedanya baru
                  ketahuan kalau ada yang membandingkan. */}
              <div className="flex items-center justify-between gap-2">
                <button
                  data-buat-kwitansi
                  onClick={() => setKwitansiUntuk(p)}
                  className="text-[11px] font-bold text-navy underline">
                  Buat kwitansi
                </button>
                {perluMaterai(p.jumlah) && (
                  <span className="text-[10px] font-bold text-amber-800 bg-amber-50
                    border border-amber-200 rounded-full px-2 py-0.5">
                    wajib e-Meterai
                  </span>
                )}
              </div>
            </div>
              )}
            />
          </div>
        )}
      </div>

      {/* Riwayat kwitansi yang sudah terbit — nomornya, statusnya, dan
          tautannya. Tanpa ini, kwitansi hanya ada sebagai berkas unduhan di
          perangkat yang membuatnya. */}
      <PanelDaftarKwitansi muatUlang={kwitansiBerubah} />

      {kwitansiUntuk && (
        <DialogKwitansi
          awal={{
            pemasukanId: kwitansiUntuk.id, tanggal: kwitansiUntuk.tanggal,
            sumber: kwitansiUntuk.sumber, jumlah: kwitansiUntuk.jumlah,
          }}
          // Nama proyek diambil dari ENTRI yang diklik, bukan dari proyek yang
          // kebetulan sedang terbuka. `namaProyek` dulu berisi
          // `projectInfo.projectName` — proyek terakhir yang dibuka — sehingga
          // termin Noble Cove tercetak atas nama Ruko Pak Soni.
          projectName={namaProyekEntri(kwitansiUntuk, daftarProyek)}
          namaSaya={namaSaya}
          onTutup={() => { setKwitansiUntuk(null); setKwitansiBerubah(n => n + 1) }}
        />
      )}
    </div>
  )
}

// ── Sub: Inventori ──────────────────────────────────────────────────────────
function SubInventori({ inventori, adjustments, onAdd, onDelete, memuat }: {
  inventori: ReturnType<typeof hitungInventori>
  adjustments: ReturnType<typeof useAkuntanStore.getState>['inventoryAdjustments']
  onAdd: (a: Omit<(typeof adjustments)[number], 'id'>) => void
  onDelete: (id: string) => void
  memuat: boolean
}) {
  const [nama, setNama] = useState('')
  const [satuan, setSatuan] = useState('pcs')
  const [qty, setQty] = useState(0)
  const [arah, setArah] = useState<'keluar' | 'masuk'>('keluar')
  const totalNilai = inventori.reduce((s, r) => s + r.nilai, 0)
  const dobel = inventori.filter(r => r.mungkinDobel)

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-3xl border border-border p-5 space-y-3">
        <h3 className="font-bold text-navy text-sm">Penyesuaian Stok (pemakaian / koreksi)</h3>
        <p className="text-[11px] text-muted-foreground">
          Stok <b>masuk</b> otomatis dari penerimaan barang (surat jalan yang sudah
          dikonfirmasi di Procurement) dan dari pembelian material di Realisasi Biaya.
          Stok <b>keluar</b> otomatis dari pemakaian yang dicatat tukang lewat link
          laporan. Formulir ini hanya untuk koreksi manual.
        </p>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
          <div className="space-y-1 lg:col-span-2">
            <Label className="text-xs">Nama Material</Label>
            <Input value={nama} onChange={e => setNama(e.target.value)} placeholder="mis. Semen 50kg" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Arah</Label>
            <Select value={arah} onValueChange={v => setArah(v as 'keluar' | 'masuk')}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="keluar">Keluar / Terpakai</SelectItem>
                <SelectItem value="masuk">Masuk (koreksi)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Qty</Label>
            <NumInput value={qty} onValue={setQty} min={0} placeholder="0" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Satuan</Label>
            <Input value={satuan} onChange={e => setSatuan(e.target.value)} />
          </div>
        </div>
        <Button
          className="gap-2 bg-navy hover:bg-navy/90 font-bold"
          disabled={!nama.trim() || qty <= 0}
          onClick={() => {
            onAdd({
              tanggal: new Date().toISOString().slice(0, 10),
              nama: nama.trim(), satuan,
              qty: arah === 'keluar' ? -qty : qty,
            })
            setNama(''); setQty(0)
          }}
        >
          <Plus className="w-4 h-4" /> Catat Penyesuaian
        </Button>
        {adjustments.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {adjustments.slice(-8).map(a => (
              <span key={a.id} className="inline-flex items-center gap-1 text-[10px] bg-muted rounded-full px-2 py-1">
                {a.nama}: {a.qty > 0 ? '+' : ''}{a.qty} {a.satuan}
                <button onClick={() => onDelete(a.id)} className="text-muted-foreground hover:text-red-600">✕</button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white rounded-3xl border border-border p-5 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-navy text-sm">Data Inventori ({inventori.length} material)</h3>
          <span className="text-sm font-black text-navy">Nilai stok: {fmt(totalNilai)}</span>
        </div>
        {dobel.length > 0 && (
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 leading-relaxed">
            <b>Periksa {dobel.length} material berikut:</b> {dobel.map(r => r.nama).join(', ')}. Barangnya
            tercatat dua kali — dari nota pembelian <i>dan</i> dari surat jalan. Kalau itu
            pembelian yang sama, hapus salah satunya supaya stok tidak dihitung ganda.
          </p>
        )}

        {inventori.length === 0 ? (
          <p className="text-xs text-muted-foreground py-6 text-center">
            {memuat
              ? 'Memuat penerimaan barang & pemakaian lapangan…'
              : 'Belum ada data. Stok terisi dari penerimaan barang di Procurement atau pembelian material di Realisasi Biaya.'}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border max-h-[55vh] overflow-y-auto overscroll-contain">
            <table className="w-full text-xs">
              <thead className="bg-navy text-white sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left">Material</th>
                  <th className="px-3 py-2 text-left">Sumber</th>
                  <th className="px-3 py-2 text-right">Masuk</th>
                  <th className="px-3 py-2 text-right">Keluar</th>
                  <th className="px-3 py-2 text-right">Stok</th>
                  <th className="px-3 py-2 text-right">Nilai (Rp)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {inventori.map((r, i) => (
                  <tr key={r.nama} className={i % 2 ? 'bg-slate-50' : ''}>
                    <td className="px-3 py-2 font-semibold text-navy">{r.nama} <span className="text-muted-foreground">({r.satuan})</span></td>
                    {/* Asal angkanya ditunjukkan supaya selisih bisa ditelusuri
                        tanpa harus membuka Procurement satu per satu. */}
                    <td className="px-3 py-2">
                      <span className="inline-flex flex-wrap gap-1">
                        {r.dariPenerimaan > 0 && (
                          <span className="rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap">
                            Surat jalan {r.dariPenerimaan.toLocaleString('id-ID')}
                          </span>
                        )}
                        {r.dariPembelian > 0 && (
                          <span className="rounded-full bg-blue-50 text-blue-800 border border-blue-200 px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap">
                            Nota {r.dariPembelian.toLocaleString('id-ID')}
                          </span>
                        )}
                        {r.dariLapangan > 0 && (
                          <span className="rounded-full bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap">
                            Dipakai {r.dariLapangan.toLocaleString('id-ID')}
                          </span>
                        )}
                        {r.dariPenyesuaian !== 0 && (
                          <span className="rounded-full bg-slate-100 text-slate-700 border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap">
                            Koreksi {r.dariPenyesuaian > 0 ? '+' : ''}{r.dariPenyesuaian.toLocaleString('id-ID')}
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">{r.masuk.toLocaleString('id-ID')}</td>
                    <td className="px-3 py-2 text-right">{r.keluar.toLocaleString('id-ID')}</td>
                    <td className={`px-3 py-2 text-right font-bold ${r.stok < 0 ? 'text-red-600' : ''}`}>{r.stok.toLocaleString('id-ID')}</td>
                    <td className="px-3 py-2 text-right">{Math.round(r.nilai).toLocaleString('id-ID')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Sub: Opname ─────────────────────────────────────────────────────────────
function SubOpname({ opnames, loading, error, onReload, projectName, bolehUbahRab }: {
  opnames: OpnameDoc[]
  loading: boolean
  error: string
  onReload: () => void
  projectName: string
  /** Peran ini boleh mengubah progres item RAB. */
  bolehUbahRab: boolean
}) {
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [judul, setJudul] = useState('')
  const [petugas, setPetugas] = useState('')
  const [items, setItems] = useState<OpnameItem[]>([
    { uraian: '', satuan: 'm2', vol_rencana: 0, vol_realisasi: 0 },
  ])
  const [saving, setSaving] = useState(false)
  const [detail, setDetail] = useState<OpnameDoc | null>(null)
  const [spkList, setSpkList] = useState<SpkDoc[]>([])
  const [fromSpk, setFromSpk] = useState<string>('')

  // muat daftar SPK vendor untuk sumber item opname saat dialog dibuka
  useEffect(() => {
    if (!open) return
    spkApi().listSpk()
      .then(list => setSpkList(list.filter(s => (s.pihak_kedua_peran || 'Pelaksana') !== 'Konsumen')))
      .catch(() => setSpkList([]))
  }, [open])

  const setItem = (idx: number, patch: Partial<OpnameItem>) =>
    setItems(prev => prev.map((it, i) => i === idx ? { ...it, ...patch } : it))

  /** Ambil item opname dari rincian pekerjaan sebuah SPK vendor. */
  function pakaiSpk(id: string) {
    setFromSpk(id)
    const spk = spkList.find(s => s.id === id)
    if (!spk) return
    if (!judul.trim()) setJudul(`Opname — ${spk.vendor_name}${spk.nomor ? ` (${spk.nomor})` : ''}`)
    const its = spk.lingkup.map(l => ({
      uraian: l.uraian, satuan: l.satuan || 'ls',
      vol_rencana: l.volume || 0, vol_realisasi: 0,
    }))
    if (its.length) setItems(its)
  }

  async function handleCreate() {
    const valid = items.filter(i => i.uraian.trim() && i.vol_rencana > 0)
    if (!judul.trim() || valid.length === 0) return
    setSaving(true)
    try {
      const doc = await spkApi().createOpname({
        judul: judul.trim(),
        project_name: projectName,
        tanggal: new Date().toISOString().slice(0, 10),
        petugas: petugas.trim(),
        items: valid,
      })
      setOpen(false)
      setJudul(''); setPetugas(''); setFromSpk('')
      setItems([{ uraian: '', satuan: 'm2', vol_rencana: 0, vol_realisasi: 0 }])
      onReload()
      const link = opnameFillLink(doc.fill_token)
      navigator.clipboard?.writeText(link).catch(() => undefined)
      toast({ title: '✅ Form opname dibuat!', description: 'Link pengisian sudah disalin — bagikan ke tukang/mandor.' })
    } catch (e) {
      toast({ title: 'Gagal membuat form', description: e instanceof Error ? e.message : String(e), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const shareWa = (o: OpnameDoc) => {
    const link = opnameFillLink(o.fill_token)
    const msg = `Selamat siang.\n\nMohon isi *Form Opname* pekerjaan berikut dari HP:\n${o.judul}${o.project_name ? ` — ${o.project_name}` : ''}\n\n👉 ${link}\n\nTerima kasih.`
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank')
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <p className="text-xs text-muted-foreground max-w-md">
          Buat form opname → bagikan link ke tukang/mandor → mereka isi progres dari HP tanpa login → hasil masuk otomatis ke sini.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" className="gap-1.5" onClick={onReload}>
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Muat Ulang
          </Button>
          <Button size="sm" className="gap-1.5 bg-navy hover:bg-navy/90 font-bold" onClick={() => setOpen(true)}>
            <Plus className="w-4 h-4" /> Buat Form Opname
          </Button>
        </div>
      </div>

      {error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl p-3">
          {error} — pastikan migrasi SQL <code>migration_kontraktor_spk_opname.sql</code> sudah dijalankan di Supabase.
        </p>
      )}

      {loading ? (
        <div className="py-10 flex justify-center text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin" /></div>
      ) : opnames.length === 0 && !error ? (
        <p className="text-xs text-muted-foreground py-8 text-center bg-white rounded-3xl border border-border">
          Belum ada form opname.
        </p>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {opnames.map(o => {
            const pct = progresOpname(o.items)
            return (
              <div key={o.id} className="bg-white rounded-2xl border border-border p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-navy text-sm">{o.judul}</p>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase shrink-0 ${
                    o.status === 'terbuka' ? 'bg-amber-100 text-amber-700'
                      : o.status === 'terisi' ? 'bg-blue-100 text-blue-700'
                        : 'bg-emerald-100 text-emerald-700'}`}>
                    {o.status}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  📅 {o.tanggal} · {o.items.length} item{o.filled_by && <> · diisi {o.filled_by}</>}
                </p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 bg-muted rounded-full h-1.5">
                    <div className="bg-emerald-500 h-1.5 rounded-full" style={{ width: `${Math.min(100, pct)}%` }} />
                  </div>
                  <span className="text-[11px] font-bold text-navy">{pct.toFixed(0)}%</span>
                </div>
                <div className="flex gap-1.5 flex-wrap pt-1">
                  <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1"
                    onClick={() => {
                      navigator.clipboard?.writeText(opnameFillLink(o.fill_token))
                      toast({ title: 'Link disalin!', description: 'Tempel di WhatsApp/SMS ke tukang.' })
                    }}>
                    <Link2 className="w-3 h-3" /> Salin Link
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => shareWa(o)}>
                    <Send className="w-3 h-3" /> WhatsApp
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setDetail(o)}>
                    Detail
                  </Button>
                  {o.status === 'terisi' && (
                    <Button size="sm" className="h-7 text-[11px] gap-1 bg-emerald-600 hover:bg-emerald-700"
                      onClick={async () => { await spkApi().approveOpname(o.id); onReload() }}>
                      <CheckCircle2 className="w-3 h-3" /> Setujui
                    </Button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Dialog buat form */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Buat Form Opname untuk Tukang</DialogTitle>
            <DialogDescription>
              Daftarkan item pekerjaan dan volume rencananya. Tukang/mandor mengisi realisasi lewat link.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {/* Ambil item dari SPK vendor */}
            <div className="rounded-xl border border-gold/40 bg-gold-lt/20 p-3 space-y-1.5">
              <Label className="text-xs font-bold text-navy">Ambil dari SPK Vendor</Label>
              {spkList.length === 0 ? (
                <p className="text-[11px] text-muted-foreground italic">
                  Belum ada SPK vendor. Buat SPK di tab SPK dulu, item pekerjaannya bisa ditarik ke sini otomatis.
                </p>
              ) : (
                <>
                  <Select value={fromSpk} onValueChange={pakaiSpk}>
                    <SelectTrigger><SelectValue placeholder="Pilih SPK — item pekerjaan terisi otomatis" /></SelectTrigger>
                    <SelectContent>
                      {spkList.map(s => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.nomor} · {s.vendor_name} ({s.lingkup.length} item)
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-muted-foreground">
                    Rincian pekerjaan dari SPK menjadi item opname; tinggal isi volume realisasi di lapangan.
                  </p>
                </>
              )}
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Judul Opname <span className="text-red-600">*</span></Label>
                <Input value={judul} onChange={e => setJudul(e.target.value)} placeholder="mis. Opname Minggu ke-3 Blok A" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Petugas / Mandor (opsional)</Label>
                <Input value={petugas} onChange={e => setPetugas(e.target.value)} placeholder="mis. Pak Yono" />
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Item Pekerjaan <span className="text-red-600">*</span></Label>
              {items.map((it, i) => (
                <div key={i} className="grid grid-cols-[1fr_72px_88px_32px] gap-2 items-center">
                  <Input value={it.uraian} onChange={e => setItem(i, { uraian: e.target.value })}
                    placeholder={`Uraian pekerjaan ${i + 1}`} className="text-sm" />
                  <Input value={it.satuan} onChange={e => setItem(i, { satuan: e.target.value })}
                    placeholder="satuan" className="text-sm" />
                  <NumInput value={it.vol_rencana} onValue={n => setItem(i, { vol_rencana: n })} min={0} placeholder="vol" />
                  <button onClick={() => setItems(prev => prev.filter((_, j) => j !== i))}
                    className="text-muted-foreground hover:text-red-600 disabled:opacity-30"
                    disabled={items.length <= 1}>
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <Button variant="outline" size="sm" className="gap-1.5 text-xs"
                onClick={() => setItems(prev => [...prev, { uraian: '', satuan: 'm2', vol_rencana: 0, vol_realisasi: 0 }])}>
                <Plus className="w-3.5 h-3.5" /> Tambah Item
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Batal</Button>
            <Button className="bg-navy hover:bg-navy/90 font-bold gap-2"
              disabled={saving || !judul.trim() || !items.some(i => i.uraian.trim() && i.vol_rencana > 0)}
              onClick={handleCreate}>
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Plus className="w-4 h-4" /> Buat & Salin Link</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog detail / laporan opname */}
      <Dialog open={!!detail} onOpenChange={o => { if (!o) setDetail(null) }}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle>Laporan Opname — {detail.judul}</DialogTitle>
                <DialogDescription>
                  📅 {detail.tanggal} · Status: {detail.status}
                  {detail.filled_by && <> · Diisi oleh {detail.filled_by}{detail.filled_at && ` (${new Date(detail.filled_at).toLocaleString('id-ID')})`}</>}
                </DialogDescription>
              </DialogHeader>
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full text-xs">
                  <thead className="bg-navy text-white">
                    <tr>
                      <th className="px-3 py-2 text-left">Uraian</th>
                      <th className="px-3 py-2 text-right">Rencana</th>
                      <th className="px-3 py-2 text-right">Realisasi</th>
                      <th className="px-3 py-2 text-right">%</th>
                      <th className="px-3 py-2 text-left">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {detail.items.map((it, i) => (
                      <tr key={i} className={i % 2 ? 'bg-slate-50' : ''}>
                        <td className="px-3 py-2">{it.uraian}</td>
                        <td className="px-3 py-2 text-right">{it.vol_rencana.toLocaleString('id-ID')} {it.satuan}</td>
                        <td className="px-3 py-2 text-right">{it.vol_realisasi.toLocaleString('id-ID')} {it.satuan}</td>
                        <td className="px-3 py-2 text-right font-bold">
                          {it.vol_rencana > 0 ? ((it.vol_realisasi / it.vol_rencana) * 100).toFixed(0) : 0}%
                        </td>
                        <td className="px-3 py-2">{it.catatan ?? ''}</td>
                      </tr>
                    ))}
                    <tr className="bg-gold-lt/50 font-bold">
                      <td className="px-3 py-2">PROGRES TOTAL</td>
                      <td colSpan={4} className="px-3 py-2 text-right">{progresOpname(detail.items).toFixed(1)}%</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <PanelOpnameKeRab key={detail.id} opname={detail} boleh={bolehUbahRab} />
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" className="gap-1.5 text-xs" onClick={() => {
                  navigator.clipboard?.writeText(opnameFillLink(detail.fill_token))
                  toast({ title: 'Link disalin!' })
                }}>
                  <Link2 className="w-3.5 h-3.5" /> Salin Link Form
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
