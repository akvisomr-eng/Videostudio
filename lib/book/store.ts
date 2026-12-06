"use client";

/**
 * Penyimpanan buku di perangkat.
 *
 * Satu buku aktif (`vs_book_v1`) + rak buku (`vs_books_v1`). Lampiran
 * (PDF brifing, foto kelas) sengaja disimpan di localStorage yang sama supaya
 * paket ajar bisa diekspor utuh tanpa server — cocok untuk sekolah dengan
 * koneksi terbatas.
 *
 * Semua fungsi tahan kegagalan: kuota penuh, data rusak, atau mode privat tidak
 * boleh membuat halaman putih.
 */

import type { Book } from "./types";

const ACTIVE = "vs_book_v1";
const SHELF = "vs_books_v1";
const ATTACH = "vs_book_files_v1";

export type ShelfEntry = {
  id: string;
  title: string;
  subject?: string;
  level?: string;
  pages: number;
  updatedAt: string;
  /** ringkasan singkat buku ("tentang") — dari subjudul/ringkasan guru */
  about?: string;
  /** kapan pertama dibuat (untuk kolom "dibuat") */
  createdAt?: string;
  /** nama berkas sumber (PDF/DOCX) bila buku dibuat dari unggahan */
  sourceName?: string;
  /** durasi video total (detik) */
  durationSec?: number;
  /** jumlah kata naskah */
  words?: number;
  /** jumlah halaman yang disembunyikan */
  hiddenPages?: number;
};

export function readActiveBook(): Book | null {
  try {
    const raw = localStorage.getItem(ACTIVE);
    if (!raw) return null;
    const b = JSON.parse(raw) as Book;
    return b?.pages?.length ? b : null;
  } catch {
    return null;
  }
}

export function saveActiveBook(book: Book): { ok: boolean; error?: string } {
  try {
    localStorage.setItem(ACTIVE, JSON.stringify(book));
    // salinan per-id supaya rak buku bisa membuka buku lama (dulu hanya entri
    // rak yang tersimpan tanpa datanya, sehingga klik rak tidak menemukan apa pun)
    localStorage.setItem(`${ACTIVE}_${book.id}`, JSON.stringify(book));
    saveToShelf(book);
    return { ok: true };
  } catch (e: any) {
    return {
      ok: false,
      error:
        e?.name === "QuotaExceededError"
          ? "Penyimpanan perangkat penuh. Hapus gambar besar atau ekspor buku lalu mulai dari berkas."
          : "Buku gagal disimpan di perangkat ini.",
    };
  }
}

/** Ringkasan satu kalimat untuk kolom "tentang" di rak buku. */
export function aboutOf(book: Book): string {
  const raw =
    (book.settings as any)?.about ||
    book.subtitle ||
    book.pages.find((p) => p.kind === "materi" && p.subtitle)?.subtitle ||
    book.pages.find((p) => p.kind === "materi")?.body[0] ||
    "";
  const text = String(raw).replace(/\s+/g, " ").trim();
  if (!text) {
    const topics = book.pages
      .filter((p) => p.kind === "materi")
      .map((p) => p.title)
      .filter(Boolean)
      .slice(0, 3);
    return topics.length ? `Membahas ${topics.join(", ")}.` : "Belum ada ringkasan.";
  }
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

export function listShelf(): ShelfEntry[] {
  try {
    const raw = localStorage.getItem(SHELF);
    const list = raw ? (JSON.parse(raw) as ShelfEntry[]) : [];
    return Array.isArray(list) ? list.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)) : [];
  } catch {
    return [];
  }
}

export function saveToShelf(book: Book) {
  try {
    const shown = book.pages.filter((p) => !p.hidden);
    const entry: ShelfEntry = {
      id: book.id,
      title: book.title,
      subject: book.subject,
      level: book.level,
      pages: book.pages.length,
      updatedAt: new Date().toISOString(),
      createdAt: book.createdAt,
      about: aboutOf(book),
      sourceName: book.sourceName,
      durationSec: Math.round(shown.reduce((n, p) => n + (p.durationSec || 0), 0)),
      words: shown.reduce((n, p) => n + p.narration.split(/\s+/).filter(Boolean).length, 0),
      hiddenPages: book.pages.length - shown.length,
    };
    const rest = listShelf().filter((b) => b.id !== book.id);
    const prev = listShelf().find((b) => b.id === book.id);
    // tanggal dibuat dipertahankan: tanpa ini, "dibuat" berubah jadi terakhir
    // disimpan setiap kali guru menekan Simpan.
    if (prev?.createdAt && !entry.createdAt) entry.createdAt = prev.createdAt;
    localStorage.setItem(SHELF, JSON.stringify([entry, ...rest].slice(0, 40)));
  } catch {
    /* rak buku bersifat tambahan — jangan gagalkan penyimpanan utama */
  }
}

export function removeFromShelf(id: string) {
  try {
    localStorage.setItem(SHELF, JSON.stringify(listShelf().filter((b) => b.id !== id)));
    localStorage.removeItem(`${ACTIVE}_${id}`);
    localStorage.removeItem(`${ATTACH}_${id}`);
  } catch {
    /* abaikan */
  }
}

/** Simpan salinan bernama (dipanggil saat "simpan sebagai versi"). */
export function saveBookCopy(book: Book) {
  try {
    localStorage.setItem(`${ACTIVE}_${book.id}`, JSON.stringify(book));
    saveToShelf(book);
  } catch {
    /* kapasitas */
  }
}

export function loadBookById(id: string): Book | null {
  try {
    const raw = localStorage.getItem(`${ACTIVE}_${id}`);
    if (!raw) return null;
    const b = JSON.parse(raw) as Book;
    return b?.pages?.length ? b : null;
  } catch {
    return null;
  }
}

/* ------------------------------ lampiran ------------------------------ */

export type BookAttachment = {
  id: string;
  name: string;
  kind: "pdf" | "link" | "catatan";
  /** data URL untuk PDF kecil, URL untuk tautan, teks untuk catatan */
  value: string;
  addedAt: string;
};

export function readAttachments(bookId: string): BookAttachment[] {
  try {
    const raw = localStorage.getItem(`${ATTACH}_${bookId}`);
    const list = raw ? (JSON.parse(raw) as BookAttachment[]) : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function writeAttachments(bookId: string, list: BookAttachment[]) {
  try {
    // batas 4 MB: lampiran besar membuat kuota habis tanpa peringatan
    const total = list.reduce((n, a) => n + a.value.length, 0);
    if (total > 4_000_000) return { ok: false, error: "Lampiran melebihi 4 MB. Tautkan berkasnya saja." };
    localStorage.setItem(`${ATTACH}_${bookId}`, JSON.stringify(list));
    return { ok: true };
  } catch {
    return { ok: false, error: "Lampiran gagal disimpan (penyimpanan penuh)." };
  }
}
