"use client";

/**
 * Gambar halaman buku.
 *
 * `image` di `BookPage` sudah ada sejak mesin slide mendukung `layout: "image"`.
 * Modul ini mengubah pilihan manusia (URL / berkas lokal / catatan teks) menjadi
 * nilai yang bisa dipakai renderer, plus metadata untuk galat yang jujur:
 * gambar eksternal yang gagal dimuat tidak boleh terlihat seperti gambar kosong
 * tanpa penjelasan.
 */

export type BookImage = {
  /** URL gambar (http(s), data:, atau blob:) */
  url?: string;
  /** teks alternatif / keterangan gambar */
  caption?: string;
  /** nama berkas asal, untuk ditampilkan di editor */
  name?: string;
  /** manifestasi visual bila tidak ada gambar: teks besar di panel gambar */
  fallbackText?: string;
};

/**
 * URL aman untuk renderer canvas: `blob:` boleh, tapi gambar lintas-origin
 * membuat canvas "tainted" sehingga `toDataURL` (unduh PNG / rekam video)
 * gagal. Gambar eksternal karena itu dimuat lewat proxy `/api/image` supaya
 * same-origin.
 */
export function canvasSafeImageUrl(url?: string): string | undefined {
  if (!url) return undefined;
  if (url.startsWith("data:") || url.startsWith("blob:") || url.startsWith("/")) return url;
  if (/^https?:\/\//i.test(url)) return `/api/image?u=${encodeURIComponent(url)}`;
  return undefined;
}

/** Validasi ringan sebelum disimpan: hanya skema yang bisa digambar. */
export function isUsableImageUrl(url: string): boolean {
  const u = url.trim();
  if (!u) return false;
  return /^(https?:\/\/|data:image\/|blob:|\/)/i.test(u);
}

export function imageSummary(img?: BookImage): string | null {
  if (!img) return null;
  if (img.url) return img.name || (img.url.startsWith("data:") ? "gambar tempel" : img.url);
  if (img.fallbackText) return `kartu teks: “${img.fallbackText.slice(0, 40)}”`;
  return null;
}
