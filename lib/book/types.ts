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
  durationSec: number;
  /** versi 16:9 halaman ini untuk video */
  slide: Slide;
  questions?: BookQuestion[];
  /** rujukan ke bagian dokumen sumber */
  source?: string;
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
  version: 1;
  /** nama dokumen sumber (untuk jejak) */
  sourceName?: string;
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
