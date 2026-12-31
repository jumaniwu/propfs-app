import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { useFSStore } from './store/fsStore'
import { useAuthStore } from './store/authStore'
import { Toaster } from './components/ui/toaster'
import { toast } from './hooks/use-toast'
import { PrivateRoute, AuthRoute, OpenRoute, RuteAwal, AdminRoute, FeatureRoute, TambahanRoute } from './components/auth/RouteGuards'
import { supabase } from './lib/supabase'
import { Button } from './components/ui/button'
import BottomNav from './components/layout/BottomNav'
import { jalurTautan, type JenisTautan } from './lib/tautanPendek'
import { pasangPelaporUnduh } from './lib/unduhBerkas'
import { useRutaMasuk } from './hooks/useRutaMasuk'

// Code-split routes
const Dashboard   = lazy(() => import('./pages/Dashboard'))
const InputPage   = lazy(() => import('./pages/InputPage'))
const ResultPage  = lazy(() => import('./pages/ResultPage'))
const ReportPage  = lazy(() => import('./pages/ReportPage'))
const AuthPage    = lazy(() => import('./pages/AuthPage'))
const PricingPage = lazy(() => import('./pages/PricingPage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))
const AdminLayout     = lazy(() => import('./components/layout/AdminLayout'))
const AdminDashboard  = lazy(() => import('./pages/admin/AdminDashboard'))
const AdminUsers      = lazy(() => import('./pages/admin/AdminUsers'))
const AdminSettings   = lazy(() => import('./pages/admin/AdminSettings'))
const AdminLandingCMS = lazy(() => import('./pages/admin/AdminLandingCMS'))
const AdminAIBilling  = lazy(() => import('./pages/admin/AdminAIBilling'))
const AdminInvoices   = lazy(() => import('./pages/admin/AdminInvoices'))
const AdminPlans      = lazy(() => import('./pages/admin/AdminPlans'))
const AdminStaff      = lazy(() => import('./pages/admin/AdminEmployeeManager'))
const LandingPage = lazy(() => import('./pages/LandingPage'))
// `/home` bukan lagi dashboard akun — ia hanya menerbitkan tagihan yang
// tertunda lalu meneruskan pemakainya ke berandanya (lib/berandaMasuk.ts).
const PintuMasuk  = lazy(() => import('./pages/PintuMasuk'))
const CostDashboard = lazy(() => import('./pages/CostDashboard'))
const KontraktorHomePage = lazy(() => import('./pages/KontraktorHomePage'))
// Kerangka tampilan sistem kontraktor (keluarga "One"): sidebar + bilah atas.
const KontraktorShell = lazy(() => import('./components/kontraktor/KontraktorShell'))
const KonsolidasiPage = lazy(() => import('./pages/KonsolidasiPage'))
const MaterialLapanganPage = lazy(() => import('./pages/MaterialLapanganPage'))
const IsiLapanganPage = lazy(() => import('./pages/IsiLapanganPage'))
const AbsensiTukangPage = lazy(() => import('./pages/AbsensiTukangPage'))
const TimPage = lazy(() => import('./pages/TimPage'))
const TimLoginPage = lazy(() => import('./pages/TimLoginPage'))
const ProcurementPage = lazy(() => import('./pages/ProcurementPage'))
const ChatAiPage = lazy(() => import('./pages/ChatAiPage'))
const ChatTimPage = lazy(() => import('./pages/ChatTimPage'))
const LeadsPage = lazy(() => import('./pages/LeadsPage'))
const MarcomPage = lazy(() => import('./pages/MarcomPage'))
const GambarKerjaPage = lazy(() => import('./pages/GambarKerjaPage'))
const LeadFormPage = lazy(() => import('./pages/LeadFormPage'))
const VendorDaftarPage = lazy(() => import('./pages/VendorDaftarPage'))
const VendorItemPage = lazy(() => import('./pages/VendorItemPage'))
const PoViewPage = lazy(() => import('./pages/PoViewPage'))
const InvoiceKirimPage = lazy(() => import('./pages/InvoiceKirimPage'))
const KwitansiViewPage = lazy(() => import('./pages/KwitansiViewPage'))
const SiteplanPage = lazy(() => import('./pages/SiteplanPage'))
const CostReportPage = lazy(() => import('./pages/CostReportPage'))
const PaymentPage = lazy(() => import('./pages/PaymentPage'))
const LegalPage   = lazy(() => import('./pages/LegalPage'))
const ResetPasswordPage = lazy(() => import('./pages/ResetPasswordPage'))
const SpkSignPage = lazy(() => import('./pages/SpkSignPage'))
const OpnameFillPage = lazy(() => import('./pages/OpnameFillPage'))
const LaporHarianPage = lazy(() => import('./pages/LaporHarianPage'))
const ProgressKalenderPage = lazy(() => import('./pages/ProgressKalenderPage'))

function LoadingScreen() {
  return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="text-center space-y-4">
        <div className="w-16 h-16 mx-auto">
          <svg viewBox="0 0 64 64" className="w-full h-full animate-spin" fill="none">
            <circle cx="32" cy="32" r="28" stroke="#C9A84C" strokeWidth="4" strokeOpacity="0.2"/>
            <path d="M32 4 A28 28 0 0 1 60 32" stroke="#C9A84C" strokeWidth="4" strokeLinecap="round"/>
          </svg>
        </div>
        <p className="text-muted-foreground font-sans text-sm">Memuat PropFS…</p>
      </div>
    </div>
  )
}

/**
 * Daftarkan sebuah halaman publik pada seluruh jalurnya sekaligus — yang
 * pendek untuk tautan baru, yang panjang agar tautan lama tetap terbuka.
 */
function ruteToken(jenis: JenisTautan, halaman: JSX.Element) {
  return jalurTautan(jenis).map(jalur => (
    <Route key={jalur} path={`${jalur}/:token`} element={<OpenRoute>{halaman}</OpenRoute>} />
  ))
}

export default function App() {
  const isDarkMode = useFSStore(s => s.isDarkMode)
  const initialize = useAuthStore(s => s.initialize)
  const faviconUrl = useAuthStore(s => s.landingContent.branding.faviconUrl)

  const siteName = useAuthStore(s => s.landingContent.branding.siteName)

  // Apply dark mode
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [isDarkMode])

  // Apply custom favicon and site name
  useEffect(() => {
    if (siteName) document.title = siteName

    if (!faviconUrl) return
    const existingLinks = document.querySelectorAll("link[rel~='icon']")
    existingLinks.forEach(l => l.remove())

    const link = document.createElement('link')
    link.rel = 'icon'
    link.type = faviconUrl.includes('image/png') || faviconUrl.endsWith('.png') ? 'image/png' : 'image/x-icon'
    link.href = faviconUrl
    document.head.appendChild(link)
  }, [faviconUrl, siteName])

  // Setiap unduhan yang gagal bersuara — di mana pun di aplikasi ini.
  //
  // Sebelumnya seluruh kegagalan berakhir sebagai `false` yang dibuang dengan
  // `void` di 21 titik pemanggil: tombol ditekan, tidak terjadi apa-apa, dan
  // tidak ada satu pun pesan. Di dalam APK itu bukan kasus langka melainkan
  // keadaan sehari-hari, karena WebView memang tidak mengunduh dari `blob:`.
  //
  // Disuntikkan dari sini supaya lib/unduhBerkas.ts tetap bisa diuji di Node
  // tanpa React.
  useEffect(() => {
    pasangPelaporUnduh(pesan => toast({
      title: 'Berkas tidak tersimpan',
      description: pesan,
      variant: 'destructive',
    }))
    return () => pasangPelaporUnduh(null)
  }, [])

  // Initialize auth (check session, load profile, load feature flags)
  useEffect(() => {
    initialize()
  }, [initialize])

  // Tarik profil perusahaan sekali setelah login agar kop & logo sudah siap
  // di cache saat pengguna mencetak laporan.
  const userId = useAuthStore(s => s.user?.id)
  useEffect(() => {
    if (!userId) return
    void import('./lib/branding').then(m => m.brandingApi().load().catch(() => { /* opsional */ }))
  }, [userId])

  return (
    <BrowserRouter>
      <Suspense fallback={<LoadingScreen />}>
        <Routes>
          {/* ── Public Routes ── */}
          {/* Di peramban: halaman jualan. Di dalam APK: langsung ke pintu masuk,
              atau ke pekerjaannya bila sesinya masih hidup. Lihat lib/pintuAwal.ts. */}
          <Route path="/" element={<RuteAwal><LandingPage /></RuteAwal>} />
          <Route path="/auth" element={<AuthRoute><AuthPage /></AuthRoute>} />
          {/* Pintu masuk karyawan: Kode Perusahaan + User ID, terpisah dari akun utama */}
          <Route path="/tim/masuk" element={<AuthRoute><TimLoginPage /></AuthRoute>} />
          <Route path="/legal/:type" element={<OpenRoute><LegalPage /></OpenRoute>} />
          <Route path="/reset-password" element={<OpenRoute><ResetPasswordPage /></OpenRoute>} />
          {/* Halaman publik Kontraktor AI: vendor/tukang tanpa login.
              Tiap halaman punya DUA jalur — yang pendek dipakai tautan baru,
              yang panjang tetap dilayani agar tautan yang sudah tersebar di
              WhatsApp tidak mati. Pemetaannya ada di lib/tautanPendek.ts. */}
          {ruteToken('spk_sign', <SpkSignPage />)}
          {ruteToken('opname', <OpnameFillPage />)}
          {ruteToken('lapor', <LaporHarianPage />)}
          {ruteToken('progress', <ProgressKalenderPage />)}
          {/* Procurement: vendor mendaftar & membuka PO tanpa login */}
          {ruteToken('vendor_daftar', <VendorDaftarPage />)}
          {ruteToken('vendor_item', <VendorItemPage />)}
          {ruteToken('po', <PoViewPage />)}
          {ruteToken('invoice', <InvoiceKirimPage />)}
          {ruteToken('kwitansi', <KwitansiViewPage />)}
          {/* Cari Leads: form konsultasi calon konsumen, tanpa login */}
          {ruteToken('lead', <LeadFormPage />)}

          {/* ── Protected Routes ── */}
          <Route path="/home"       element={<PrivateRoute><PintuMasuk /></PrivateRoute>} />
          <Route path="/dashboard"  element={<PrivateRoute><Dashboard /></PrivateRoute>} />
          <Route path="/input/:id?" element={<PrivateRoute><InputPage /></PrivateRoute>} />
          <Route path="/result/:id" element={<PrivateRoute><ResultPage /></PrivateRoute>} />
          <Route path="/report/:id" element={<PrivateRoute><ReportPage /></PrivateRoute>} />
          <Route path="/pricing"    element={<PrivateRoute><PricingPage /></PrivateRoute>} />
          <Route path="/profile"    element={<PrivateRoute><ProfilePage /></PrivateRoute>} />
          <Route path="/siteplan"   element={<PrivateRoute><TambahanRoute kunci="ai_architect"><SiteplanPage /></TambahanRoute></PrivateRoute>} />
          <Route path="/payment/:id" element={<PrivateRoute><PaymentPage /></PrivateRoute>} />
          
          {/* Cost Control Module — blocked for free plan */}
          {/* Semua halaman sistem kontraktor memakai satu kerangka. Kerangkanya di
              dalam penjaga paket yang sama, jadi yang belum berhak tetap
              dialihkan seperti biasa sebelum kerangka sempat tampil. Rute
              halamannya sendiri tidak berubah. Laporan cetak (/cost-report)
              sengaja di luar kerangka. */}
          <Route element={<FeatureRoute feature="cost_control"><KontraktorShell /></FeatureRoute>}>
            <Route path="/kontraktor" element={<FeatureRoute feature="cost_control"><KontraktorHomePage /></FeatureRoute>} />
            <Route path="/kontraktor/konsolidasi" element={<FeatureRoute feature="cost_control"><KonsolidasiPage /></FeatureRoute>} />
            <Route path="/kontraktor/material" element={<FeatureRoute feature="cost_control"><MaterialLapanganPage /></FeatureRoute>} />
            <Route path="/kontraktor/isi-lapangan" element={<FeatureRoute feature="cost_control"><IsiLapanganPage /></FeatureRoute>} />
            <Route path="/kontraktor/absensi-tukang" element={<FeatureRoute feature="cost_control"><AbsensiTukangPage /></FeatureRoute>} />
            <Route path="/kontraktor/tim" element={<FeatureRoute feature="cost_control"><TimPage /></FeatureRoute>} />
            <Route path="/kontraktor/procurement" element={<FeatureRoute feature="cost_control"><ProcurementPage /></FeatureRoute>} />
            {/* Chat AI: menu kedua di navigasi bawah — satu pintu ke semua modul */}
            <Route path="/kontraktor/chat" element={<FeatureRoute feature="cost_control"><ChatAiPage /></FeatureRoute>} />
            {/* Chat Tim: menu ketiga — percakapan tim + kabar sistem, per workspace */}
            <Route path="/kontraktor/tim-chat" element={<FeatureRoute feature="cost_control"><ChatTimPage /></FeatureRoute>} />
            <Route path="/kontraktor/leads" element={<FeatureRoute feature="cost_control"><LeadsPage /></FeatureRoute>} />
            {/* Marcom: foto proyek → materi promosi media sosial */}
            <Route path="/kontraktor/marcom" element={<FeatureRoute feature="cost_control"><TambahanRoute kunci="marcom"><MarcomPage /></TambahanRoute></FeatureRoute>} />
            <Route path="/kontraktor/gambar" element={<FeatureRoute feature="cost_control"><GambarKerjaPage /></FeatureRoute>} />
            <Route path="/cost-control" element={<FeatureRoute feature="cost_control"><CostDashboard /></FeatureRoute>} />
          </Route>
          <Route path="/cost-report/:id" element={<FeatureRoute feature="cost_control"><CostReportPage /></FeatureRoute>} />

          {/* ── Super Admin Only ── */}
          <Route path="/admin" element={<AdminRoute><AdminLayout /></AdminRoute>}>
             <Route index element={<AdminDashboard />} />
             <Route path="billing" element={<AdminAIBilling />} />
             <Route path="plans" element={<AdminPlans />} />
             <Route path="invoices" element={<AdminInvoices />} />
             <Route path="users" element={<AdminUsers />} />
             <Route path="settings" element={<AdminSettings />} />
             <Route path="cms" element={<AdminLandingCMS />} />
             <Route path="staff" element={<AdminStaff />} />
          </Route>

          {/* ── Fallback ── */}
          <Route path="*" element={<KeBeranda />} />
        </Routes>
      </Suspense>
      <BottomNav />
      <Toaster />
      <PasswordRecoveryModal />
    </BrowserRouter>
  )
}

/**
 * Alamat tak dikenal: antarkan ke beranda pemakainya, bukan ke satu alamat
 * tetap. Yang belum login memang tidak punya beranda — ia dikembalikan ke
 * landing page, bukan dilempar ke halaman yang akan menolaknya.
 */
function KeBeranda() {
  const user = useAuthStore(s => s.user)
  const isLoading = useAuthStore(s => s.isLoading)
  const beranda = useRutaMasuk()
  if (isLoading) return null
  return <Navigate to={user ? beranda : '/'} replace />
}

function PasswordRecoveryModal() {
  const { isPasswordRecovery, user } = useAuthStore()
  const [newPassword, setNewPassword] = useState('')
  const [loading, setLoading] = useState(false)

  if (!isPasswordRecovery || !user) return null

  async function handleUpdate() {
    if (newPassword.length < 8) {
      toast({ title: 'Password minimal 8 karakter', variant: 'destructive' })
      return
    }
    setLoading(true)
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword })
      if (error) throw error
      toast({ title: 'Password berhasil diubah!' })
      // Muat ulang untuk membersihkan hash & menyetel ulang keadaan. Ke `/home`
      // supaya pintu masuk yang memutuskan berandanya — bukan alamat tetap.
      window.location.href = '/home'
    } catch (e: any) {
      toast({ title: 'Gagal mengubah password', description: e.message, variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm px-4">
      <div className="bg-white rounded-3xl p-8 max-w-sm w-full shadow-2xl">
        <h3 className="text-2xl font-serif font-black text-navy mb-2">Set Password Baru</h3>
        <p className="text-sm text-slate-500 mb-6">Silakan masukkan password baru untuk akun Anda.</p>
        <div className="space-y-4">
          <div>
             <input type="password" placeholder="Min. 8 karakter" className="w-full h-14 bg-slate-50 border-none rounded-2xl px-5 font-medium text-navy focus:ring-4 focus:ring-gold/10 outline-none" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
          </div>
          <Button onClick={handleUpdate} disabled={loading} className="w-full h-14 bg-gold text-navy font-bold rounded-2xl hover:scale-[1.02] active:scale-95 transition-transform">
            {loading ? 'Memproses...' : 'Simpan Password'}
          </Button>
        </div>
      </div>
    </div>
  )
}

