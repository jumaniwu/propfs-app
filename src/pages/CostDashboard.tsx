import { useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft, Calculator, LineChart, FileSpreadsheet, PackageOpen,
  ReceiptIcon, TrendingUp, Download, FolderPlus, Building2,
  RefreshCw, Trash2, ArrowUpRight, ArrowDownRight, Minus,
  Info, Target, AlertTriangle, CheckCircle2, Presentation, BarChart3, HardHat,
} from 'lucide-react'
import { useState, useMemo, useEffect } from 'react'
import ExcelJS from 'exceljs'
import { simpanXlsx } from '@/lib/unduhBerkas'
import KontraktorHeader from '@/components/cost/KontraktorHeader'
import IndikatorSimpan from '@/components/cost/IndikatorSimpan'
import PilihProyek from '@/components/cost/PilihProyek'
import { Button } from '@/components/ui/button'
import RABUploader from '@/components/cost/RABUploader'
import TrialExpiredGate from '@/components/trial/TrialExpiredGate'
import EditableRABTable from '@/components/cost/EditableRABTable'
import TabMaterialSchedule from '@/components/cost/TabMaterialSchedule'
import TabRealisasiBiaya from '@/components/cost/TabRealisasiBiaya'
import TabKurvaS from '@/components/cost/TabKurvaS'
import TabAkuntan from '@/components/cost/TabAkuntan'
import TabSPK from '@/components/cost/TabSPK'
import TabLaporanLapangan, { DriveSettingCard } from '@/components/cost/TabLaporanLapangan'
import ProfilPerusahaanCard from '@/components/cost/ProfilPerusahaanCard'
import { getBrandingCache, identitasLaporan } from '@/lib/branding'
import CreateProjectModal from '@/components/cost/CreateProjectModal'
import CostProjectCard from '@/components/cost/CostProjectCard'
import WorkspaceSidebar, { WorkspaceTab } from '@/components/cost/WorkspaceSidebar'
import { useCostStore } from '@/store/costStore'
import { useAuthStore } from '@/store/authStore'
import { useSubscription } from '@/hooks/useSubscription'
import { toast } from '@/hooks/use-toast'
import { useBuatProyek } from '@/hooks/useBuatProyek'
import { bacaPosisi, tulisPosisi, samaPosisi } from '@/lib/posisiKerja'

/** Judul yang tampil di header workspace, mengikuti menu yang sedang dibuka. */
const JUDUL_TAB: Record<WorkspaceTab, string> = {
  overview: 'Dashboard Proyek',
  rab: 'RAB Proyek',
  material: 'Material Schedule',
  realisasi: 'Realisasi Biaya',
  kurva_s: 'Kurva S & Progress',
  akuntan: 'Akuntan',
  spk: 'SPK Digital',
  lapangan: 'Laporan Lapangan',
  laporan: 'Laporan & Export',
  settings: 'Pengaturan Proyek',
}

export default function CostDashboard() {
  const navigate = useNavigate()
  const { isFeatureEnabled } = useAuthStore()
  const { savedProjects, activePlan, projectInfo, realisasiEntries,
    updateActivePlanComponents, clearProject, loadProject,
    deleteProject, clearActivePlan, loadProjects
  } = useCostStore()
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [search, setSearch] = useState('')

  // ── Posisi kerja disimpan di ALAMAT, bukan hanya di state ────────────────
  //
  // Sebelumnya query `?tab=…&sub=…&project=…` dibaca sekali lalu SENGAJA
  // dihapus, dan berpindah menu tidak pernah menyentuh alamat. Akibatnya satu:
  // memuat ulang halaman selalu melempar pemakainya kembali ke daftar proyek —
  // proyek yang sedang dibuka hilang, menu yang sedang dibuka hilang.
  //
  // Alamat adalah satu-satunya tempat yang bertahan melewati muat ulang, dan
  // sekaligus membuat tautannya bisa dikirim ke rekan kerja apa adanya.
  const [searchParams, setSearchParams] = useSearchParams()
  const posisiAwal = useState(() => bacaPosisi(searchParams))[0]
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(posisiAwal.tab ?? 'rab')
  const [subAkuntan, setSubAkuntan] = useState<string | undefined>(posisiAwal.sub)

  // Buka kembali proyek yang disebut alamat.
  //
  // TIDAK bisa dilakukan sekali saat halaman dibuka: `loadProject` mencari di
  // daftar proyek yang saat itu MASIH KOSONG. Daftarnya baru terisi setelah
  // sesi pulih dan penyimpanan lokal dibaca — dan bila proyeknya dibuat di
  // perangkat lain, setelah tarikan dari server selesai pula. Memanggilnya
  // terlalu dini berarti ia diam saja, dan pemakainya tetap mendarat di daftar
  // proyek — persis keluhan yang mau diperbaiki.
  //
  // Jadi ditunggu sampai proyeknya muncul, lalu berhenti menunggu. Berhenti
  // itu penting: tanpa penanda `sudahPulih`, menekan "Daftar Proyek" akan
  // langsung dibatalkan oleh pemulihan berikutnya.
  const [sudahPulih, setSudahPulih] = useState(!posisiAwal.proyek)
  useEffect(() => {
    if (sudahPulih) return
    if (projectInfo?.id === posisiAwal.proyek) { setSudahPulih(true); return }
    if (savedProjects.some(p => p.info.id === posisiAwal.proyek)) {
      loadProject(posisiAwal.proyek!)
      setSudahPulih(true)
    }
  }, [savedProjects, projectInfo?.id, sudahPulih]) // eslint-disable-line react-hooks/exhaustive-deps

  // Proyeknya mungkin memang sudah tidak ada — dihapus, atau tautannya dikirim
  // orang lain yang proyeknya bukan milik pemakai ini. Menunggu selamanya akan
  // membuat alamatnya tidak pernah diperbarui, jadi penantiannya dibatasi.
  useEffect(() => {
    if (sudahPulih) return
    const jam = setTimeout(() => setSudahPulih(true), 10000)
    return () => clearTimeout(jam)
  }, [sudahPulih])

  // Alamat diubah dari LUAR halaman ini — sidebar kerangka sistem kontraktor
  // membuka /cost-control?tab=… selagi ruang kerja sudah terbuka. Tanpa ini
  // alamatnya berganti tetapi isinya tetap tab yang lama. Perubahan yang
  // ditulis halaman ini sendiri (efek di bawah) sudah sama dengan statusnya,
  // jadi tidak memantul.
  const tabDiAlamat = searchParams.get('tab')
  const subDiAlamat = searchParams.get('sub')
  useEffect(() => {
    const p = bacaPosisi(searchParams)
    if (!p.tab) return
    if (p.tab !== activeTab) setActiveTab(p.tab)
    const subBaru = p.tab === 'akuntan' ? p.sub : undefined
    if (subBaru !== subAkuntan) setSubAkuntan(subBaru)
  }, [tabDiAlamat, subDiAlamat]) // eslint-disable-line react-hooks/exhaustive-deps

  // Catat posisi ke alamat setiap kali berpindah. `replace` disengaja: tombol
  // kembali peramban harus membawa pemakainya keluar dari workspace, bukan
  // menyusuri ulang setiap ketukan menu yang pernah ia lakukan.
  //
  // Ditahan sampai pemulihan selesai. Kalau tidak, alamat akan ditulis ulang
  // tanpa `project=` selagi proyeknya masih dicari — menghapus satu-satunya
  // keterangan yang sedang dipakai untuk mencarinya.
  useEffect(() => {
    if (!sudahPulih) return
    const posisi = { proyek: projectInfo?.id, tab: activeTab, sub: subAkuntan }
    if (samaPosisi(searchParams, posisi)) return
    setSearchParams(tulisPosisi(posisi), { replace: true })
  }, [projectInfo?.id, activeTab, subAkuntan, sudahPulih]) // eslint-disable-line react-hooks/exhaustive-deps

  const { user } = useAuthStore()
  const { isSubscriptionEnabled } = useSubscription()

  // SECURITY: Reload projects whenever user changes so data is always user-scoped
  useEffect(() => {
    if (user) loadProjects()
  }, [user?.id])

  // Gerbang kuota dipakai bersama dengan kartu "Buat Proyek Baru" di Home,
  // supaya keduanya tidak pernah berbeda jawaban.
  const {
    bisaTambah: canAdd, maksProyek: maxCostProjects,
    mulai: handleCreateNew, terbuka: showCreateModal, tutup: tutupCreateModal,
  } = useBuatProyek()

  const filteredProjects = savedProjects.filter(p =>
    p.info.projectName.toLowerCase().includes(search.toLowerCase()) ||
    (p.info.location || '').toLowerCase().includes(search.toLowerCase())
  )

  const handleOpenProject = (id: string) => {
    loadProject(id)
    setActiveTab('rab')
  }

  // ── KPI Computations — reads raw state slices so Zustand triggers re-renders ─
  const totalRAB = activePlan?.totalBaselineBudget ?? 0

  const totalRealisasi = useMemo(
    () => realisasiEntries.reduce((s, e) => s + e.jumlah, 0),
    [realisasiEntries]
  )

  const actualProgressPct = useMemo(() => {
    const components = activePlan?.components ?? []
    if (components.length === 0) return 0
    const totalBudget = components.reduce((s, c) => s + c.totalPlannedCost, 0)
    if (totalBudget === 0) return 0
    return components.reduce((s, c) => s + ((c.progressPercentage ?? 0) * c.totalPlannedCost), 0) / totalBudget
  }, [activePlan])

  const deviasiPct = useMemo(() => {
    if (totalRAB === 0) return 0
    const costPct = (totalRealisasi / totalRAB) * 100
    return parseFloat((costPct - actualProgressPct).toFixed(1))
  }, [totalRAB, totalRealisasi, actualProgressPct])

  const isOverBudget = deviasiPct > 0

  // ── EVM Analytics ─────────────────────────────────────────
  const evmMetrics = useMemo(() => {
    const EV = (actualProgressPct / 100) * totalRAB
    const AC = totalRealisasi
    const SPI = EV > 0 && totalRAB > 0 ? EV / Math.max(AC, 1) : null
    const CPI = AC > 0 ? EV / AC : null
    const EAC = CPI && CPI > 0 ? totalRAB / CPI : null
    const sisaAnggaran = totalRAB - AC
    const spiStatus = !SPI ? 'no_data' : SPI >= 1.05 ? 'ahead' : SPI >= 0.95 ? 'on_track' : 'behind'
    const cpiStatus = !CPI ? 'no_data' : CPI >= 1.05 ? 'under' : CPI >= 0.95 ? 'on_track' : 'over'
    return { EV, AC, SPI, CPI, EAC, sisaAnggaran, spiStatus, cpiStatus }
  }, [actualProgressPct, totalRAB, totalRealisasi])

  // ── Export Helpers ─────────────────────────────────────────
  const dateStr = () => new Date().toLocaleDateString('id-ID').replace(/\//g, '')
  const projName = projectInfo?.projectName ?? 'Proyek'

  // ── Global Header Helper ─────────────────────────────────────────
  const addGlobalHeader = (ws: ExcelJS.Worksheet, reportName: string, colCount: number) => {
    // Kop mengikuti profil perusahaan; PropFS hanya dipakai bila belum diisi.
    const merek = identitasLaporan(getBrandingCache())

    ws.mergeCells(1, 1, 1, colCount)
    const titleCell = ws.getCell(1, 1)
    titleCell.value = `${merek.nama.toUpperCase()} — ${reportName.toUpperCase()}`
    titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF1a2744' } }

    if (!merek.bawaan && merek.kontak) {
      ws.mergeCells(2, 1, 2, colCount)
      ws.getCell(2, 1).value = merek.kontak
      ws.getCell(2, 1).font = { name: 'Calibri', size: 9, color: { argb: 'FF5A6673' } }
    }
    const off = !merek.bawaan && merek.kontak ? 1 : 0

    ws.mergeCells(2 + off, 1, 2 + off, colCount)
    ws.getCell(2 + off, 1).value = `Nama Proyek  : ${projectInfo?.projectName || '-'}`
    ws.getCell(2 + off, 1).font = { name: 'Calibri', size: 10 }

    ws.mergeCells(3 + off, 1, 3 + off, colCount)
    ws.getCell(3 + off, 1).value = `Lokasi       : ${projectInfo?.location || '-'}`
    ws.getCell(3 + off, 1).font = { name: 'Calibri', size: 10 }

    ws.mergeCells(4 + off, 1, 4 + off, colCount)
    ws.getCell(4 + off, 1).value = `Dicetak      : ${new Date().toLocaleString('id-ID')}`
    ws.getCell(4 + off, 1).font = { name: 'Calibri', size: 10 }
  }

  const formatHeaderRow = (row: ExcelJS.Row) => {
    row.eachCell(cell => {
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1a2744' } }
      cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
      cell.alignment = { vertical: 'middle', horizontal: 'center' }
      cell.border = { top: {style:'thin'}, left: {style:'thin'}, bottom: {style:'thin'}, right: {style:'thin'} }
    })
  }

  const exportRAB = async () => {
    if (!activePlan) return
    const wb = new ExcelJS.Workbook()
    
    // ── Sheet 1: RAB Proyek ──
    const ws1 = wb.addWorksheet('RAB Proyek')
    addGlobalHeader(ws1, 'Laporan Rencana Anggaran Biaya (RAB)', 7)
    
    ws1.columns = [
      { key: 'no', width: 5 },
      { key: 'code', width: 12 },
      { key: 'name', width: 40 },
      { key: 'unit', width: 10 },
      { key: 'vol', width: 12 },
      { key: 'price', width: 18 },
      { key: 'total', width: 20 },
    ]

    const headerRow = ws1.addRow(['No', 'Kode Item', 'Uraian Pekerjaan', 'Satuan', 'Volume', 'Harga Satuan', 'Total Harga'])
    formatHeaderRow(headerRow)

    const grouped = activePlan.components.reduce((acc, c) => {
      const g = c.groupName || 'Lainnya'; if (!acc[g]) acc[g] = []; acc[g].push(c); return acc
    }, {} as Record<string, typeof activePlan.components>)

    let no = 1
    Object.entries(grouped).forEach(([grp, items]) => {
      // Category Header
      const catRow = ws1.addRow(['', '', grp.toUpperCase(), '', '', '', ''])
      ws1.mergeCells(`A${catRow.number}:G${catRow.number}`)
      const catCell = ws1.getCell(`A${catRow.number}`)
      catCell.value = grp.toUpperCase()
      catCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFc9a84c' } }
      catCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1a2744' } }
      catCell.border = { bottom: { style: 'medium' } }

      // Items
      items.forEach(c => {
        const r = ws1.addRow([no++, '-', c.name, c.unit, c.plannedVolume, c.unitPrice, c.totalPlannedCost])
        r.font = { name: 'Calibri', size: 10 }
        r.getCell(5).numFmt = '#,##0.00'
        r.getCell(6).numFmt = '"Rp "#,##0'
        r.getCell(7).numFmt = '"Rp "#,##0'
        r.getCell(1).alignment = { horizontal: 'center' }
        r.getCell(4).alignment = { horizontal: 'center' }
      })

      // Subtotal
      const sub = items.reduce((s, c) => s + c.totalPlannedCost, 0)
      const subRow = ws1.addRow(['', '', `Subtotal ${grp}`, '', '', '', sub])
      subRow.getCell(3).font = { name: 'Calibri', size: 10, bold: true }
      subRow.getCell(7).font = { name: 'Calibri', size: 10, bold: true }
      subRow.getCell(7).numFmt = '"Rp "#,##0'
      subRow.eachCell(c => {
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF3DE' } }
        c.border = { top: { style: 'medium', color: { argb: 'FF3B6D11' } } }
      })
      ws1.addRow([]) // empty row
    })

    // Grand Total
    const gtRow = ws1.addRow(['', '', 'GRAND TOTAL ANGGARAN', '', '', '', totalRAB])
    gtRow.eachCell(c => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1a2744' } }
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
      c.border = { top: { style: 'double' } }
    })
    gtRow.getCell(7).numFmt = '"Rp "#,##0'

    // ── Sheet 2: Summary RAB ──
    const ws2 = wb.addWorksheet('Summary RAB')
    addGlobalHeader(ws2, 'Ringkasan Anggaran Biaya', 4)
    ws2.columns = [
      { key: 'cat', width: 35 },
      { key: 'count', width: 12 },
      { key: 'total', width: 20 },
      { key: 'pct', width: 25 },
    ]
    const sumHeader = ws2.addRow(['Nama Kategori', 'Jumlah Item', 'Total Nilai (Rp)', 'Persentase dari Total RAB (%)'])
    formatHeaderRow(sumHeader)

    Object.entries(grouped).forEach(([g, items]) => {
      const total = items.reduce((s, c) => s + c.totalPlannedCost, 0)
      const pct = totalRAB > 0 ? total / totalRAB : 0
      const r = ws2.addRow([g, items.length, total, pct])
      r.font = { name: 'Calibri', size: 10 }
      r.getCell(2).alignment = { horizontal: 'center' }
      r.getCell(3).numFmt = '"Rp "#,##0'
      r.getCell(4).numFmt = '0.00"%"'
      // Add data bar simulation
      r.getCell(4).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F7FA' } }
    })

    const gtSumRow = ws2.addRow(['GRAND TOTAL', activePlan.components.length, totalRAB, 1])
    gtSumRow.eachCell(c => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1a2744' } }
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
    })
    gtSumRow.getCell(3).numFmt = '"Rp "#,##0'
    gtSumRow.getCell(4).numFmt = '0.00"%"'

    const buffer = await wb.xlsx.writeBuffer()
    void simpanXlsx(buffer, `RAB_${projName}_${dateStr()}.xlsx`)
  }

  const exportRealisasi = async () => {
    if (realisasiEntries.length === 0) return alert('Belum ada data realisasi biaya.')
    const wb = new ExcelJS.Workbook()
    
    // ── Sheet 1: Realisasi Biaya ──
    const ws1 = wb.addWorksheet('Realisasi Biaya')
    addGlobalHeader(ws1, 'Laporan Realisasi Biaya', 7)
    
    ws1.columns = [
      { key: 'no', width: 5 },
      { key: 'date', width: 14 },
      { key: 'desc', width: 35 },
      { key: 'cat', width: 15 },
      { key: 'amount', width: 18 },
      { key: 'method', width: 16 },
      { key: 'notes', width: 30 },
    ]

    const header = ws1.addRow(['No', 'Tanggal', 'Uraian', 'Kategori', 'Jumlah (Rp)', 'Metode Bayar', 'Keterangan'])
    formatHeaderRow(header)

    realisasiEntries.forEach((e, i) => {
      const r = ws1.addRow([
        i + 1,
        e.tanggal ? new Date(e.tanggal) : '-',
        e.tipe === 'material' ? (e.namaMaterial || e.keterangan) : (e.jenisKerja || e.keterangan),
        e.tipe.toUpperCase(),
        e.jumlah,
        e.metodePembayaran?.toUpperCase() || '-',
        e.keterangan || '-'
      ])
      r.font = { name: 'Calibri', size: 10 }
      r.getCell(1).alignment = { horizontal: 'center' }
      r.getCell(2).numFmt = 'DD MMM YYYY'
      r.getCell(2).alignment = { horizontal: 'center' }
      r.getCell(4).alignment = { horizontal: 'center' }
      r.getCell(5).numFmt = '"Rp "#,##0'
      r.getCell(6).alignment = { horizontal: 'center' }
      
      if (i % 2 === 1) {
        r.eachCell(c => c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F7FA' } })
      }
    })

    const totRow = ws1.addRow(['', '', 'TOTAL REALISASI BIAYA', '', totalRealisasi, '', ''])
    totRow.eachCell(c => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF3DE' } }
      c.font = { name: 'Calibri', size: 10, bold: true }
      c.border = { top: { style: 'medium', color: { argb: 'FF3B6D11' } } }
    })
    totRow.getCell(5).numFmt = '"Rp "#,##0'

    // ── Sheet 2: Summary ──
    const ws2 = wb.addWorksheet('Summary')
    addGlobalHeader(ws2, 'Executive Summary - Cost Control', 2)
    ws2.columns = [{ width: 35 }, { width: 25 }]

    const sHead = ws2.addRow(['Keterangan', 'Nilai'])
    formatHeaderRow(sHead)

    const sisa = totalRAB - totalRealisasi
    const pct = totalRAB > 0 ? totalRealisasi / totalRAB : 0
    const deviasi = pct * 100 - actualProgressPct
    
    // SPI/CPI placeholder values (since they require month elapsed logic from Kurva S)
    const spi = actualProgressPct > 0 ? (actualProgressPct / Math.max(1, pct*100)) : 1 
    const cpi = totalRealisasi > 0 ? ((actualProgressPct/100 * totalRAB) / totalRealisasi) : 1
    const eac = cpi > 0 ? totalRAB / cpi : totalRAB

    const addSumRow = (label: string, val: any, isRp: boolean, color?: string, bg?: string) => {
      const r = ws2.addRow([label, val])
      r.font = { name: 'Calibri', size: 10, bold: !!color, color: { argb: color || 'FF000000' } }
      if (bg) r.eachCell(c => c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } })
      if (isRp) r.getCell(2).numFmt = '"Rp "#,##0'
      else if (typeof val === 'number' && label.includes('%')) r.getCell(2).numFmt = '0.00"%"'
    }

    addSumRow('Total Anggaran (RAB)', totalRAB, true)
    addSumRow('Total Realisasi', totalRealisasi, true)
    addSumRow('Sisa Anggaran', sisa, true, sisa >= 0 ? 'FF3B6D11' : 'FFA32D2D', sisa < 0 ? 'FFFCEBEB' : undefined)
    addSumRow('% Terpakai', pct, false)
    addSumRow('Progress Fisik Aktual', actualProgressPct / 100, false)
    addSumRow('Deviasi Cost vs Progress', deviasi / 100, false, deviasi <= 0 ? 'FF3B6D11' : 'FFA32D2D', deviasi > 0 ? 'FFFCEBEB' : undefined)
    
    const statusText = deviasi > 5 ? '⚠ Perlu Perhatian' : deviasi < -5 ? '✓ Sangat Efisien' : '✓ On Track'
    addSumRow('Status', statusText, false, deviasi > 5 ? 'FFA32D2D' : 'FF3B6D11', deviasi > 5 ? 'FFFCEBEB' : undefined)
    
    addSumRow('SPI', `${spi.toFixed(2)} — ${spi < 1 ? 'Behind Sched.' : 'On Track'}`, false, spi < 1 ? 'FFA32D2D' : 'FF3B6D11')
    addSumRow('CPI', `${cpi.toFixed(2)} — ${cpi < 1 ? 'Over Budget' : 'Under Budget'}`, false, cpi < 1 ? 'FFA32D2D' : 'FF3B6D11')
    addSumRow('EAC (Forecast Akhir)', eac, true)

    const buffer = await wb.xlsx.writeBuffer()
    void simpanXlsx(buffer, `Realisasi_${projName}_${dateStr()}.xlsx`)
  }

  const exportMaterial = async () => {
    const mat = useCostStore.getState().materialSchedule
    if (mat.length === 0) return alert('Belum ada data Material Schedule. Generate terlebih dahulu di tab Material.')
    const wb = new ExcelJS.Workbook()

    // ── Sheet 1: Material Schedule ──
    const ws1 = wb.addWorksheet('Material Schedule')
    addGlobalHeader(ws1, 'Laporan Material Schedule', 9)

    ws1.columns = [
      { key: 'no', width: 5 },
      { key: 'name', width: 30 },
      { key: 'spec', width: 20 },
      { key: 'unit', width: 10 },
      { key: 'vol', width: 14 },
      { key: 'price', width: 18 },
      { key: 'total', width: 20 },
      { key: 'lead', width: 12 },
      { key: 'status', width: 18 },
    ]

    const header = ws1.addRow(['No', 'Nama Material', 'Spesifikasi', 'Satuan', 'Volume Total', 'Harga Satuan', 'Total Nilai', 'Lead Time', 'Status'])
    formatHeaderRow(header)

    let matTotal = 0
    mat.forEach((m, i) => {
      matTotal += m.estimatedTotalCost
      const r = ws1.addRow([
        i + 1, m.materialName, m.supplier || '-', m.unit, m.estimatedVolume, m.estimatedUnitPrice, m.estimatedTotalCost, m.leadTimeDays || '-', m.status || 'belum_order'
      ])
      r.font = { name: 'Calibri', size: 10 }
      r.getCell(1).alignment = { horizontal: 'center' }
      r.getCell(4).alignment = { horizontal: 'center' }
      r.getCell(5).numFmt = '#,##0.00'
      r.getCell(6).numFmt = '"Rp "#,##0'
      r.getCell(7).numFmt = '"Rp "#,##0'
      r.getCell(8).alignment = { horizontal: 'center' }
      r.getCell(9).alignment = { horizontal: 'center' }

      // Conditional formatting for status
      const statCell = r.getCell(9)
      const st = m.status || 'belum_order'
      if (st === 'belum_order') { statCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF3CD' } }; statCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF854F0B' } } }
      else if (st === 'sudah_order') { statCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F1FB' } }; statCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF185FA5' } } }
      else if (st === 'sudah_datang') { statCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEAF3DE' } }; statCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF3B6D11' } } }
      else if (st === 'terpakai') { statCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1EFE8' } }; statCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF5F5E5A' } } }
      statCell.value = st.replace('_', ' ').toUpperCase()
    })

    const totRow = ws1.addRow(['', '', 'TOTAL NILAI MATERIAL', '', '', '', matTotal, '', ''])
    totRow.eachCell(c => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1a2744' } }
      c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }
    })
    totRow.getCell(7).numFmt = '"Rp "#,##0'

    // ── Sheet 2: Top 10 Material ──
    const ws2 = wb.addWorksheet('Top 10 Material')
    addGlobalHeader(ws2, 'Top 10 Material Termahal', 4)
    ws2.columns = [{ width: 12 }, { width: 35 }, { width: 20 }, { width: 15 }]
    const tHead = ws2.addRow(['Ranking', 'Nama Material', 'Total Nilai (Rp)', '% dari Total RAB'])
    formatHeaderRow(tHead)

    const top10 = [...mat].sort((a,b) => b.estimatedTotalCost - a.estimatedTotalCost).slice(0, 10)
    top10.forEach((m, i) => {
      const rank = i + 1
      const pct = totalRAB > 0 ? m.estimatedTotalCost / totalRAB : 0
      const r = ws2.addRow([rank, m.materialName, m.estimatedTotalCost, pct])
      r.font = { name: 'Calibri', size: 10 }
      r.getCell(1).alignment = { horizontal: 'center' }
      r.getCell(3).numFmt = '"Rp "#,##0'
      r.getCell(4).numFmt = '0.00"%"'

      if (rank === 1) {
        r.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFc9a84c' } }; c.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF1a2744' } } })
      } else if (rank <= 3) {
        r.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F0E0' } }; c.font = { name: 'Calibri', size: 10, color: { argb: 'FF1a2744' } } })
      } else if (i % 2 === 1) {
        r.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF5F7FA' } } })
      }
    })

    const buffer = await wb.xlsx.writeBuffer()
    void simpanXlsx(buffer, `MaterialSchedule_${projName}_${dateStr()}.xlsx`)
  }

  const exportKurvaS = () => {
    navigate(`/cost-report/${projectInfo?.id}?print=true`)
  }

  return (
    <div className="min-h-screen bg-muted/30">
      {/* Header Kontraktor AI — sama dengan halaman Home agar satu konsep.
          Di workspace, judulnya mengikuti menu yang sedang dibuka. */}
      {projectInfo && activePlan ? (
        <KontraktorHeader
          onMenu={() => setDrawerOpen(true)}
          judul={JUDUL_TAB[activeTab]}
          // Akuntan punya pemilih lingkupnya SENDIRI tepat di bawah header —
          // Konsolidasi atau satu proyek. Dua pemilih proyek dalam satu layar,
          // dengan jawaban yang bisa berbeda, adalah cara paling cepat membuat
          // orang salah membaca laporan siapa yang sedang dilihatnya.
          subjudul={activeTab === 'akuntan' ? undefined : <PilihProyek />}
          kembaliKe="/kontraktor"
          aksi={
            <div className="flex items-center gap-2 w-full sm:w-auto">
              {/* Pintasan kembali ke daftar proyek — dulu ada di bawah header,
                  dipindah ke sini saat header disatukan agar tidak hilang.
                  Ikut disembunyikan di Akuntan: di sana proyek bukan lagi
                  keadaan halamannya, jadi "keluar dari proyek" tidak berarti
                  apa-apa. */}
              {activeTab !== 'akuntan' && (
                <button onClick={() => clearProject()}
                  className="inline-flex items-center gap-1.5 h-11 px-3.5 rounded-lg bg-white border border-border text-navy text-sm font-medium hover:bg-slate-50 transition-colors shrink-0">
                  <FolderPlus className="h-3.5 w-3.5" /> Daftar Proyek
                </button>
              )}
              {/* Tidak ada lagi tombol "Simpan Data": setiap perubahan sudah
                  langsung ditulis ke localStorage dan disinkronkan ke Supabase.
                  Yang ditampilkan sekarang adalah keadaan penyimpanan itu. */}
              <IndikatorSimpan />
            </div>
          }
        />
      ) : (
        <KontraktorHeader
          judul={projectInfo ? 'Workspace Proyek' : 'Dashboard Kontraktor AI'}
          subjudul={projectInfo
            ? <><Building2 className="inline h-3 w-3 mr-1" />{projectInfo.projectName}</>
            : `${savedProjects.length} proyek tersimpan`}
          kembaliKe="/kontraktor"
        />
      )}

      {/* ── STATE 1: No project → Dashboard Mode ── */}
      {!projectInfo && (
        <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 md:mb-8">
            <div>
              {isSubscriptionEnabled ? (
                <div className="flex items-center gap-2 mt-1">
                  <span className={`text-sm font-bold ${canAdd ? 'text-muted-foreground' : 'text-red-500'}`}>
                    {savedProjects.length}
                    {maxCostProjects < 9999 ? ` / ${maxCostProjects} proyek` : ' proyek tersimpan'}
                  </span>
                  {!canAdd && (
                    <span className="text-[10px] font-black uppercase tracking-wider bg-red-100 text-red-600 px-2 py-0.5 rounded-full">
                      Kuota Penuh
                    </span>
                  )}
                  {canAdd && maxCostProjects < 9999 && (
                    <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-100 text-emerald-600 px-2 py-0.5 rounded-full">
                      Sisa {maxCostProjects - savedProjects.length} slot
                    </span>
                  )}
                </div>
              ) : (
                <p className="text-muted-foreground mt-1 text-sm">{savedProjects.length} proyek tersimpan</p>
              )}
            </div>
            <Button
              className={`font-bold gap-2 w-full sm:w-auto ${canAdd ? 'bg-navy text-white hover:bg-navy/90' : 'bg-slate-200 text-slate-400 cursor-not-allowed'}`}
              onClick={handleCreateNew}
            >
              <FolderPlus className="h-4 w-4" /> {canAdd ? 'Buat Proyek Baru' : 'Kuota Penuh'}
            </Button>
          </div>

          {savedProjects.length === 0 ? (
            <div className="bg-white border border-border rounded-3xl p-16 text-center shadow-sm">
              <div className="w-20 h-20 bg-navy/10 rounded-full flex items-center justify-center mx-auto mb-6">
                <FolderPlus className="h-10 w-10 text-navy" />
              </div>
              <h2 className="font-serif text-2xl font-bold mb-3">Mulai dengan Proyek Baru</h2>
              <p className="text-muted-foreground max-w-md mx-auto mb-8 text-sm leading-relaxed">
                Buat proyek konstruksi terlebih dahulu untuk mulai mengelola RAB, Material Schedule, Realisasi Biaya, dan Kurva S.
              </p>
              <Button className="bg-navy hover:bg-navy/90 text-white font-bold gap-2 px-8 py-6 text-base shadow-xl shadow-navy/20"
                onClick={handleCreateNew}>
                <FolderPlus className="h-5 w-5" /> Buat Proyek Baru
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredProjects.map(proj => (
                <CostProjectCard key={proj.info.id} project={proj} onOpen={handleOpenProject}
                  onDelete={id => {
                    if (window.confirm('Yakin ingin menghapus proyek ini?')) deleteProject(id)
                  }}
                />
              ))}
            </div>
          )}
        </main>
      )}

      {/* ── STATE 2: Project open, no RAB yet ── */}
      {projectInfo && !activePlan && (
        <main className="max-w-7xl mx-auto px-4 py-8 md:py-12">
          {/* Judul & nama proyek sudah tampil di KontraktorHeader di atas. */}
          <button onClick={() => clearProject()}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-muted-foreground text-xs font-bold hover:text-navy hover:bg-muted transition-colors mb-5">
            <FolderPlus className="h-3.5 w-3.5" /> Daftar Proyek
          </button>
          {/* KPI bar */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <KpiCard title="Total Anggaran (RAB)" value="Rp 0" icon={<Calculator className="h-5 w-5 text-blue-600" />} />
            <KpiCard title="Realisasi Biaya" value="Rp 0" icon={<ReceiptIcon className="h-5 w-5 text-orange-600" />} />
            <KpiCard title="Deviasi Progress" value="0%" icon={<LineChart className="h-5 w-5 text-emerald-600" />} />
          </div>
          <TrialExpiredGate feature="AI RAB Parser">
            <RABUploader />
          </TrialExpiredGate>
        </main>
      )}

      {/* ── STATE 3: Project + RAB loaded → Sidebar layout ── */}
      {projectInfo && activePlan && (
        <div className="flex relative">
          {/* Sidebar */}
          <WorkspaceSidebar activeTab={activeTab}
            onTabChange={t => { setActiveTab(t); if (t !== 'akuntan') setSubAkuntan(undefined) }}
            mobileOpen={drawerOpen} onMobileOpenChange={setDrawerOpen} />

          {/* Main Content */}
          <main className="flex-1 min-w-0 px-3 md:px-8 py-4 md:py-6 pb-24 md:pb-6">
            {/* ── KPI Cards — hanya di Dashboard Proyek ── */}
            {activeTab === 'overview' && (
              <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 gap-3 md:gap-4 mb-5">
                <KpiCard
                  title="Total Anggaran (RAB)"
                  value={`Rp ${totalRAB.toLocaleString('id-ID')}`}
                  icon={<Calculator className="h-5 w-5 text-blue-600" />}
                />
                <KpiCard
                  title="Realisasi Biaya"
                  value={`Rp ${totalRealisasi.toLocaleString('id-ID')}`}
                  icon={<ReceiptIcon className="h-5 w-5 text-orange-600" />}
                  sub={totalRAB > 0 ? `${((totalRealisasi / totalRAB) * 100).toFixed(1)}% dari RAB` : undefined}
                />
                {/* Enhanced Deviasi Card */}
                <div className={`border rounded-2xl p-5 shadow-sm ${
                  deviasiPct > 0 ? 'bg-red-50 border-red-200' :
                  deviasiPct < 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-card border-border'
                }`}>
                  <div className="flex items-center gap-3 mb-2">
                    <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center">
                      {deviasiPct > 0 ? <ArrowUpRight className="h-5 w-5 text-red-500" /> :
                       deviasiPct < 0 ? <ArrowDownRight className="h-5 w-5 text-emerald-600" /> :
                       <Minus className="h-5 w-5 text-muted-foreground" />}
                    </div>
                    <span className="text-sm font-medium text-muted-foreground">Deviasi Progress</span>
                  </div>
                  <div className={`text-2xl font-bold mb-2 ${
                    deviasiPct > 0 ? 'text-red-700' : deviasiPct < 0 ? 'text-emerald-700' : ''
                  }`}>{deviasiPct >= 0 ? '+' : ''}{deviasiPct}%</div>
                  {/* Progress bar */}
                  <div className="w-full bg-muted rounded-full h-1.5 mb-2">
                    <div className={`h-1.5 rounded-full transition-all ${
                      deviasiPct > 0 ? 'bg-red-500' : 'bg-emerald-500'
                    }`} style={{ width: `${Math.min(Math.abs(deviasiPct) * 5, 100)}%` }} />
                  </div>
                  <div className="space-y-0.5 text-xs text-muted-foreground">
                    <p className="flex items-center gap-1.5"><BarChart3 aria-hidden className="w-3.5 h-3.5 shrink-0" /> Biaya terpakai: {totalRAB > 0 ? ((totalRealisasi/totalRAB)*100).toFixed(1) : 0}% RAB</p>
                    <p className="flex items-center gap-1.5"><HardHat aria-hidden className="w-3.5 h-3.5 shrink-0" /> Fisik selesai: {actualProgressPct.toFixed(1)}% RAB</p>
                    <p className={deviasiPct > 0 ? 'text-red-600 font-semibold' : 'text-emerald-600 font-semibold'}>
                      {deviasiPct > 0 ? 'Perlu perhatian' : deviasiPct < 0 ? 'Efisien' : 'On Track'}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ── Tab Content ── */}
            <div className="bg-white border border-border rounded-2xl md:rounded-3xl shadow-sm overflow-hidden">
              <div className="p-4 md:p-6 lg:p-8">
                {/* Overview Tab */}
                {activeTab === 'overview' && (
                  <div className="space-y-5">
                                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                      <div className="bg-muted/30 rounded-2xl p-5 space-y-2">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Info Proyek</p>
                        <table className="w-full text-sm">
                          <tbody className="divide-y divide-border/40">
                            {[
                              ['Nama Proyek', projectInfo.projectName],
                              ['Lokasi', projectInfo.location || '-'],
                              ['Pemilik', projectInfo.owner || '-'],
                              ['Tipe', projectInfo.type || '-'],
                              ['Mulai', projectInfo.startDate || '-'],
                              ['Target Durasi', `${projectInfo.targetDurationMonths} Bulan`],
                            ].map(([k, v]) => (
                              <tr key={k}>
                                <td className="py-1.5 text-muted-foreground w-32">{k}</td>
                                <td className="py-1.5 font-medium">{v}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="bg-muted/30 rounded-2xl p-5 space-y-3">
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ringkasan Anggaran</p>
                        {[
                          { label: 'Total RAB', val: totalRAB, pct: 100, color: 'bg-navy' },
                          { label: 'Realisasi Biaya', val: totalRealisasi, pct: totalRAB > 0 ? (totalRealisasi / totalRAB) * 100 : 0, color: 'bg-orange-400' },
                        ].map(r => (
                          <div key={r.label}>
                            <div className="flex justify-between text-sm mb-1">
                              <span className="text-muted-foreground">{r.label}</span>
                              <span className="font-bold">Rp {r.val.toLocaleString('id-ID')}</span>
                            </div>
                            <div className="w-full bg-muted rounded-full h-2">
                              <div className={`h-2 rounded-full transition-all ${r.color}`} style={{ width: `${Math.min(r.pct, 100)}%` }} />
                            </div>
                          </div>
                        ))}
                        <div className="pt-2 border-t border-border">
                          <p className="text-xs text-muted-foreground">Progress Fisik Aktual</p>
                          <p className="text-2xl font-bold text-navy mt-1">{actualProgressPct.toFixed(1)}%</p>
                          <div className="w-full bg-muted rounded-full h-2 mt-2">
                            <div className="h-2 rounded-full bg-blue-500 transition-all" style={{ width: `${actualProgressPct}%` }} />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* EVM KPI Cards */}
                    <div>
                      <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Target className="w-3.5 h-3.5" /> Key Performance Indicators (EVM)
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        {[
                          { label: 'Schedule Performance Index (SPI)', val: evmMetrics.SPI !== null ? evmMetrics.SPI.toFixed(2) : '—', sub: evmMetrics.spiStatus === 'ahead' ? 'Lebih Cepat' : evmMetrics.spiStatus === 'on_track' ? 'Sesuai Jadwal' : evmMetrics.spiStatus === 'behind' ? 'Terlambat' : 'Input progress dulu', good: evmMetrics.SPI === null ? null : evmMetrics.SPI >= 1 },
                          { label: 'Cost Performance Index (CPI)', val: evmMetrics.CPI !== null ? evmMetrics.CPI.toFixed(2) : '—', sub: evmMetrics.cpiStatus === 'under' ? 'Hemat Anggaran' : evmMetrics.cpiStatus === 'on_track' ? 'Sesuai Anggaran' : evmMetrics.cpiStatus === 'over' ? 'Over Budget' : 'Input realisasi dulu', good: evmMetrics.CPI === null ? null : evmMetrics.CPI >= 1 },
                          { label: 'Estimasi Biaya Akhir (EAC)', val: evmMetrics.EAC ? `Rp ${evmMetrics.EAC.toLocaleString('id-ID')}` : '—', sub: 'Estimasi total biaya akhir', good: evmMetrics.EAC !== null ? evmMetrics.EAC <= totalRAB : null },
                          { label: 'Sisa Anggaran', val: `Rp ${evmMetrics.sisaAnggaran.toLocaleString('id-ID')}`, sub: 'RAB − Realisasi', good: evmMetrics.sisaAnggaran >= 0 },
                        ].map(m => (
                          <div key={m.label} className={`rounded-xl p-3 border ${
                            m.good === null ? 'bg-muted/30 border-border' :
                            m.good ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'
                          }`}>
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{m.label}</p>
                            <p className={`text-lg font-bold mt-0.5 ${
                              m.good === null ? '' : m.good ? 'text-emerald-700' : 'text-red-700'
                            }`}>{m.val}</p>
                            <p className="text-[10px] text-muted-foreground mt-0.5">{m.sub}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}


                {/* RAB Tab */}
                {activeTab === 'rab' && isFeatureEnabled('cost_rab') && (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div>
                        <h2 className="text-base font-bold text-navy">Data RAB Proyek</h2>
                        <p className="text-muted-foreground text-sm mt-1">
                          {activePlan.components.length} item pekerjaan · Klik ✏️ untuk edit.
                        </p>
                      </div>
                      <div className="flex gap-2 w-full sm:w-auto">
                        <Button variant="outline" onClick={() => clearActivePlan()} className="gap-1.5 text-orange-600 border-orange-200 hover:bg-orange-50 flex-1 sm:flex-none text-sm">
                          <RefreshCw className="w-3.5 h-3.5" /> Upload Ulang
                        </Button>
                        <Button variant="outline" onClick={exportRAB} className="gap-1.5 flex-1 sm:flex-none text-sm">
                          <Download className="w-3.5 h-3.5" /> Export Excel
                        </Button>
                      </div>
                    </div>
                    <EditableRABTable data={activePlan.components} onDataChange={updateActivePlanComponents} />
                  </div>
                )}

                {activeTab === 'material' && <TabMaterialSchedule />}
                {activeTab === 'realisasi' && <TabRealisasiBiaya />}
                {activeTab === 'kurva_s' && <TabKurvaS />}
                {activeTab === 'akuntan' && (
                  <TabAkuntan initialSub={subAkuntan} onSubChange={setSubAkuntan} />
                )}
                {activeTab === 'spk' && <TabSPK />}
                {activeTab === 'lapangan' && <TabLaporanLapangan />}

                {/* Laporan & Export */}
                {activeTab === 'laporan' && (
                  <div className="space-y-5">
                                        <div className="grid grid-cols-1 gap-3">
                      {[
                        { label: 'Export RAB ke Excel', desc: `RAB_${projName}_${dateStr()}.xlsx · Grouping per kategori + Summary`, icon: <FileSpreadsheet className="w-6 h-6" />, action: exportRAB, color: 'bg-blue-50 border-blue-200 hover:bg-blue-100' },
                        { label: 'Export Realisasi Biaya', desc: `Realisasi_${projName}_${dateStr()}.xlsx · Material + Upah + Deviasi`, icon: <ReceiptIcon className="w-6 h-6" />, action: exportRealisasi, color: 'bg-orange-50 border-orange-200 hover:bg-orange-100' },
                        { label: 'Export Material Schedule', desc: `MaterialSchedule_${projName}_${dateStr()}.xlsx · Kebutuhan + Realisasi`, icon: <PackageOpen className="w-6 h-6" />, action: exportMaterial, color: 'bg-emerald-50 border-emerald-200 hover:bg-emerald-100' },
                        { label: 'Export Kurva S (PDF)', desc: 'Print / Save as PDF via browser · Dual curve Rencana vs Aktual', icon: <TrendingUp className="w-6 h-6" />, action: exportKurvaS, color: 'bg-purple-50 border-purple-200 hover:bg-purple-100' },
                        { label: 'Presentasi Laporan', desc: 'Lihat Laporan Eksekutif Cost Control di browser (Web View / PDF)', icon: <Presentation className="w-6 h-6" />, action: () => navigate(`/cost-report/${projectInfo?.id}`), color: 'bg-gold/10 border-gold/30 hover:bg-gold/20' },
                      ].map(r => (
                        <button key={r.label} onClick={r.action}
                          className={`w-full text-left border rounded-2xl p-5 flex items-center gap-4 transition-colors cursor-pointer ${r.color}`}>
                          <div className="w-12 h-12 bg-white rounded-xl flex items-center justify-center text-navy shadow-sm shrink-0">{r.icon}</div>
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-navy">{r.label}</p>
                            <p className="text-xs text-muted-foreground mt-0.5 truncate">{r.desc}</p>
                          </div>
                          <Download className="w-4 h-4 text-muted-foreground ml-auto shrink-0" />
                        </button>
                      ))}
                    </div>

                    {/* EVM Analytics Section */}
                    <div className="border border-border rounded-2xl p-5 bg-white">
                      <h3 className="font-bold text-navy mb-4 flex items-center gap-2"><Target className="w-4 h-4" /> Key Performance Indicators (EVM)</h3>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="bg-muted/30 rounded-xl p-4">
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Schedule Performance Index (SPI)</p>
                          <p className={`text-xl font-bold ${evmMetrics.SPI === null ? 'text-muted-foreground' : evmMetrics.SPI >= 1 ? 'text-emerald-600' : 'text-red-500'}`}>
                            {evmMetrics.SPI !== null ? evmMetrics.SPI.toFixed(2) : '—'}
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-1">
                            {evmMetrics.spiStatus === 'ahead' ? 'Lebih Cepat dari Jadwal' : evmMetrics.spiStatus === 'on_track' ? 'Sesuai Jadwal' : evmMetrics.spiStatus === 'behind' ? 'Terlambat dari Jadwal' : 'Input progress dulu'}
                          </p>
                        </div>
                        <div className="bg-muted/30 rounded-xl p-4">
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Cost Performance Index (CPI)</p>
                          <p className={`text-xl font-bold ${evmMetrics.CPI === null ? 'text-muted-foreground' : evmMetrics.CPI >= 1 ? 'text-emerald-600' : 'text-red-500'}`}>
                            {evmMetrics.CPI !== null ? evmMetrics.CPI.toFixed(2) : '—'}
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-1">
                            {evmMetrics.cpiStatus === 'under' ? 'Hemat Anggaran' : evmMetrics.cpiStatus === 'on_track' ? 'Sesuai Anggaran' : evmMetrics.cpiStatus === 'over' ? 'Melebihi Anggaran' : 'Input realisasi dulu'}
                          </p>
                        </div>
                        <div className="bg-muted/30 rounded-xl p-4">
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Estimasi Biaya Akhir (EAC)</p>
                          <p className="text-xl font-bold text-navy">
                            {evmMetrics.EAC ? `Rp ${evmMetrics.EAC.toLocaleString('id-ID')}` : '—'}
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-1">Estimasi total biaya akhir</p>
                        </div>
                        <div className="bg-muted/30 rounded-xl p-4">
                          <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">Sisa Anggaran</p>
                          <p className={`text-xl font-bold ${evmMetrics.sisaAnggaran >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
                            Rp {evmMetrics.sisaAnggaran.toLocaleString('id-ID')}
                          </p>
                          <p className="text-[10px] text-muted-foreground mt-1">RAB − Realisasi</p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Pengaturan */}
                {activeTab === 'settings' && (
                  <div className="space-y-5">
                                        <div className="max-w-2xl"><ProfilPerusahaanCard /></div>
                    <div className="max-w-md"><DriveSettingCard /></div>
                    <div className="bg-muted/30 rounded-2xl p-5 space-y-2 max-w-md">
                      <p className="text-sm font-semibold mb-3">Info Proyek</p>
                      {[
                        ['Nama', projectInfo.projectName],
                        ['Lokasi', projectInfo.location || '-'],
                        ['Pemilik', projectInfo.owner || '-'],
                        ['Tipe', projectInfo.type],
                        ['Mulai', projectInfo.startDate],
                        ['Durasi Target', `${projectInfo.targetDurationMonths} Bulan`],
                      ].map(([k, v]) => (
                        <div key={k} className="flex justify-between py-1.5 border-b border-border/40 text-sm">
                          <span className="text-muted-foreground">{k}</span>
                          <span className="font-medium">{v}</span>
                        </div>
                      ))}
                    </div>
                    <div className="pt-4 border-t border-border">
                      <p className="text-sm font-semibold text-red-600 mb-2">Zona Berbahaya</p>
                      <Button variant="outline" className="gap-2 text-red-600 border-red-200 hover:bg-red-50"
                        onClick={() => { if (window.confirm('Hapus proyek ini?')) deleteProject(projectInfo.id) }}>
                        <Trash2 className="w-4 h-4" /> Hapus Proyek Ini
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </main>
        </div>
      )}

      {showCreateModal && (
        <CreateProjectModal onClose={tutupCreateModal} onCreated={tutupCreateModal} />
      )}
    </div>
  )
}

// ── KPI Card ────────────────────────────────────────────────────────────────
interface KpiCardProps {
  title: string
  value: string
  icon: React.ReactNode
  sub?: string
  highlight?: 'red' | 'green'
}

function KpiCard({ title, value, icon, sub, highlight }: KpiCardProps) {
  return (
    <div className={`border rounded-2xl p-5 shadow-sm transition-colors ${
      highlight === 'red' ? 'bg-red-50 border-red-200' :
      highlight === 'green' ? 'bg-emerald-50 border-emerald-200' :
      'bg-card border-border'
    }`}>
      <div className="flex items-center gap-3 mb-2">
        <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center">{icon}</div>
        <span className="text-sm font-medium text-muted-foreground">{title}</span>
      </div>
      <div className={`text-2xl font-bold ${
        highlight === 'red' ? 'text-red-700' :
        highlight === 'green' ? 'text-emerald-700' :
        ''
      }`}>{value}</div>
      {sub && <p className="text-xs text-muted-foreground mt-1">{sub}</p>}
    </div>
  )
}
