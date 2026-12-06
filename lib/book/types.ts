"use client";

/**
 * Model Buku Pelajaran Video.
 *
 * Satu buku = kumpulan HALAMAN. Tiap halaman punya dua wajah:
 *
 *  1. `content` — teks yang dibaca siswa (judul, penjelasan, poin, latihan),
 *     dirender oleh `<BookPage>` dan bisa dicetak/diunduh sebagai PDF.
 *  2. `slide`   — versi 16:9 dari halaman yang sama, dirender `SlideRenderer`
 *     dan dinarasikan TTS. Inilah "video pembelajaran" per halaman.
 *
 * Keduanya berasal dari satu sumber (`narration` + `content`), jadi tidak
 * mungkin teks buku dan suara video saling bertentangan — kesalahan yang paling
 * sering terjadi kalau buku dan video dibuat terpisah.
 */

import type { AvatarConfig, Slide, Theme } from "../types";
import type { BookImage } from "./media";
import type { Hotspot } from "./hotspot";

/**
 * Gerakan yang diberikan ke halaman (dipakai renderer untuk animasi panel
 * gambar/potongan teks). Semua opsi punya efek nyata di canvas — tidak ada
 * tombol yang tidak melakukan apa-apa.
 *
 *  none      halaman tenang, cocok untuk teks padat
 *  kenburns  gambar diperbesar perlahan (zoom-in sinematik)
 *  pan       gambar bergeser mendatar
 *  rise      potongan teks/kartu masuk satu per satu
 *  pop       kartu poin muncul membesar
 */
export type BookMotion = "none" | "kenburns" | "pan" | "rise" | "pop";

export const BOOK_MOTION_LABEL: Record<BookMotion, string> = {
  none: "Tenang",
  kenburns: "Zoom halus (Ken Burns)",
  pan: "Geser mendatar",
  rise: "Teks masuk berurutan",
  pop: "Kartu muncul membesar",
};

export type BookPageKind =
  | "sampul"
  | "daftar-isi"
  | "materi"
  | "latihan"
  | "ringkasan"
  | "penutup";

export type BookPoint = {
  text: string;
  /** penjelasan tambahan di bawah poin (opsional) */
  detail?: string;
};

export type BookQuestion = {
  question: string;
  /** petunjuk pengerjaan / kata kunci jawaban */
  hint?: string;
};

export type BookPage = {
  id: string;
  position: number;
  kind: BookPageKind;
  /** nama bab/unit, mis. "Bab 2 — Akar dan Fungsinya" */
  chapter?: string;
  title: string;
  subtitle?: string;
  /** paragraf pengantar (1–3 kalimat) */
  body: string[];
  points: BookPoint[];
  /** naskah video halaman ini (juga dipakai caption) */
  narration: string;
  /**
   * Naskah disunting manual oleh guru.
   *
   * Tanpa penanda ini, setiap perubahan judul/poin akan menghasilkan ulang
   * naskah dan menghapus kalimat yang sudah ditulis guru — keluhan yang mahal.
   */
  narrationEdited?: boolean;
  durationSec: number;
  /** versi 16:9 halaman ini untuk video */
  slide: Slide;
  questions?: BookQuestion[];
  /** rujukan ke bagian dokumen sumber */
  source?: string;
  /** gambar halaman (editorial) */
  image?: BookImage;
  /** gerakan halaman saat video diputar */
  motion?: BookMotion;
  /**
   * Titik sentuh pada gambar halaman (buku interaktif). Saat siswa menyentuh
   * area ini, potongan gambar di sekitarnya beranimasi (lihat lib/book/hotspot.ts).
   */
  hotspots?: Hotspot[];
  /**
   * Waktu (detik, dihitung dari awal halaman) saat hotspot ke-`n` beranimasi
   * otomatis di video. Kunci = indeks hotspot. Tanpa ini, animasi hanya jalan
   * saat disentuh — video tetap sama seperti sebelumnya.
   */
  hotspotCues?: number[];
  /** halaman disembunyikan dari pembaca & video (mis. belum siap) */
  hidden?: boolean;
  /** catatan guru/editor — tidak tampil di halaman siswa */
  note?: string;
};

export type Book = {
  id: string;
  title: string;
  subtitle?: string;
  subject?: string;
  /** jenjang, mis. "SD kelas 4" atau "SMA kelas 11" */
  level?: string;
  language: "id" | "en";
  theme: Theme;
  avatar: AvatarConfig;
  pages: BookPage[];
  createdAt: string;
  /** versi skema; dinaikkan bila bentuk data berubah tak kompatibel */
  version: 1 | 2;
  /** nama dokumen sumber (untuk jejak) */
  sourceName?: string;
  /** pengaturan editorial tingkat buku */
  settings?: BookSettings;
  /** riwayat perubahan ringkas (untuk jejak audit sederhana) */
  revisions?: BookRevision[];
};

export type BookSettings = {
  /** ringkasan singkat untuk rak/Locker ("tentang") */
  about?: string;
  /** brand/instansi di footer halaman & sampul */
  organization?: string;
  /** kode mata pelajaran / kode buku, mis. "BIO-11-A" */
  code?: string;
  /** penulis/penyusun yang tampil di sampul */
  author?: string;
  /** tahun ajaran / edisi */
  edition?: string;
  /** tujuan pembelajaran (ditampilkan di ringkasan guru) */
  outcomes?: string[];
  /** catatan kaki yang dicetak di tiap halaman */
  footerNote?: string;
};

export type BookRevision = {
  at: string;
  /** apa yang berubah, dalam bahasa manusia */
  what: string;
};

export const BOOK_KIND_LABEL: Record<BookPageKind, string> = {
  sampul: "Sampul",
  "daftar-isi": "Daftar Isi",
  materi: "Materi",
  latihan: "Latihan",
  ringkasan: "Ringkasan",
  penutup: "Penutup",
};

/** Total durasi video seluruh halaman (detik). */
/**
 * @deprecated termasuk halaman yang disembunyikan — pakai `visibleDuration`.
 * Dipertahankan agar impor lama tidak rusak.
 */
export function bookDuration(book: Book): number {
  return book.pages.reduce((sum, p) => sum + (p.durationSec || 0), 0);
}

/**
 * Ubah buku menjadi deck agar bisa diputar/diekspor dengan mesin yang sudah ada
 * (autoplay, perekaman WebM, PDF). Tidak ada jalur render kedua.
 */
export function bookToDeck(book: Book): Slide[] {
  return book.pages.map((p, i) => ({ ...p.slide, position: i, duration_sec: p.durationSec }));
}

/** Naskah narasi seluruh buku, sejajar dengan urutan halaman. */
export function bookNarration(book: Book): string[] {
  return book.pages.map((p) => p.narration);
}

/** Halaman yang benar-benar tampil (menghormati `hidden`). */
export function visiblePages(book: Book): BookPage[] {
  return book.pages.filter((p) => !p.hidden);
}

/** Durasi video hanya untuk halaman yang tampil. */
export function visibleDuration(book: Book): number {
  return visiblePages(book).reduce((sum, p) => sum + (p.durationSec || 0), 0);
}

/** Daftar bab unik (untuk daftar isi & navigasi). */
export function bookChapters(book: Book): { name: string; firstPage: number; count: number }[] {
  const out: { name: string; firstPage: number; count: number }[] = [];
  book.pages.forEach((p, i) => {
    const name = p.chapter || BOOK_KIND_LABEL[p.kind];
    const found = out.find((c) => c.name === name);
    if (found) found.count += 1;
    else out.push({ name, firstPage: i, count: 1 });
  });
  return out;
}
