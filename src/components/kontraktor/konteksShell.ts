// Penanda "sedang berada di dalam kerangka sistem kontraktor".
//
// Dipakai komponen lama yang tampil baik di dalam maupun di luar kerangka:
// mis. sidebar ruang kerja proyek disembunyikan di desktop bila kerangka sudah
// menyediakan sidebar yang sama menunya.
import { createContext, useContext } from 'react'

export interface KonteksShell {
  dalamShell: boolean
  /** Buka laci menu utama (HP). */
  bukaMenu: () => void
}

export const ShellKontraktor = createContext<KonteksShell>({ dalamShell: false, bukaMenu: () => {} })

export function useShellKontraktor(): KonteksShell {
  return useContext(ShellKontraktor)
}
