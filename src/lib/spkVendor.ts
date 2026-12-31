// ============================================================
// SPK Digital ← daftar vendor Procurement
//
// Nama, WA, dan email vendor di SPK dulu diketik bebas, terpisah dari daftar
// vendor yang sama di Procurement. Di sini vendornya cukup dipilih; isiannya
// tetap teks biasa di SPK (cara penyimpanan SPK tidak berubah), dan masih
// boleh diubah sesudahnya.
// ============================================================
import type { Vendor } from './procurement.ts'

type VendorRingkas = Pick<Vendor, 'id' | 'nama' | 'no_wa' | 'email' | 'status'> & { pic?: string }

/** Vendor yang ditawarkan: bukan nonaktif, bernama, urut abjad. */
export function pilihanVendorSpk<T extends VendorRingkas>(daftar: T[] | null | undefined): T[] {
  return (daftar ?? [])
    .filter(v => v && v.status !== 'nonaktif' && String(v.nama ?? '').trim())
    .sort((a, b) => a.nama.localeCompare(b.nama, 'id-ID'))
}

/**
 * Isian SPK dari vendor terpilih. WA/email yang kosong di daftar vendor TIDAK
 * menghapus yang sudah diketik di formulir.
 */
export function isiDariVendor(
  v: VendorRingkas, sekarang: { vendor: string; wa: string; email: string },
): { vendor: string; wa: string; email: string } {
  return {
    vendor: v.nama.trim(),
    wa: String(v.no_wa ?? '').trim() || sekarang.wa,
    email: String(v.email ?? '').trim() || sekarang.email,
  }
}
