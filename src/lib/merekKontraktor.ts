// ============================================================
// Nama yang tampil di kerangka sistem kontraktor — SATU tempat.
//
// Keluarga "One": PropFS One (ERP developer properti), PMS One (hotel), dan
// sistem kontraktor ini. Mengganti nama cukup di sini.
//
// Sengaja TERPISAH dari lib/produk.ts: berkas itu mengatur langganan &
// paket ("Kontraktor AI" di halaman harga), dan mengganti nama tampilan tidak
// boleh ikut mengubah apa pun di tagihan.
// ============================================================
export const MEREK_KONTRAKTOR = {
  nama: 'Bangun One',
  deskripsi: 'Manajemen Proyek Kontraktor',
  /** Baris kecil di bawah nama: asal produknya. */
  keluarga: 'bagian dari PropFS',
} as const
