import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Fira Sans + Fira Code untuk tema sistem kontraktor (keluarga "One").
// Di-bundle, tanpa request ke Google Fonts; peramban baru mengunduh berkasnya
// bila ada teks yang memakainya.
import '@fontsource/fira-sans/400.css'
import '@fontsource/fira-sans/500.css'
import '@fontsource/fira-sans/600.css'
import '@fontsource/fira-sans/700.css'
import '@fontsource/fira-code/400.css'
import '@fontsource/fira-code/500.css'
import './index.css'
import App from './App'
import { siapkanNative } from './lib/jembatanNative'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Perilaku khusus APK Android: tombol kembali perangkat, warna bilah status,
// splash. Di web seluruhnya tidak berbuat apa-apa dan tidak menyeret satu
// paket pun ke dalam bundel. Dipanggil SETELAH render supaya kegagalan apa
// pun di dalamnya tidak pernah bisa menahan aplikasinya tampil.
void siapkanNative()
