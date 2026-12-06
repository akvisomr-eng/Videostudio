"use client";

/**
 * Render satu halaman buku menjadi PNG tanpa memutar video.
 *
 * Dipakai untuk paket ajar, lembar kerja cetak, dan thumbnail rak buku.
 * Memakai renderer yang sama dengan video, dengan animasi diambil pada posisi
 * akhir halaman supaya gambar = keadaan terakhir yang dilihat siswa.
 */

import type { Book, BookPage } from "./types";
import { preloadPixarAvatar } from "../pixar";
import { preloadBookImages, animatedSlide } from "./compose";

export async function renderPagePng(
  book: Book,
  page: BookPage,
  index: number,
  total: number,
  opts: { width?: number; captions?: boolean; at?: number } = {}
): Promise<Blob> {
  const width = opts.width ?? 1600;
  const height = Math.round((width * 900) / 1600);

  const [{ SlideRenderer }, { animateState }] = await Promise.all([
    import("../renderer"),
    import("../avatar"),
  ]);
  await Promise.all([preloadPixarAvatar(book.avatar?.preset), preloadBookImages(book)]);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D tidak tersedia di peramban ini.");

  const at = opts.at ?? 0.92;
  const slide = page.slide.bookMotion
    ? animatedSlide(page.slide, page.slide.bookMotion, at, at * (page.durationSec || 10), index)
    : page.slide;

  new SlideRenderer().drawSlide(
    ctx,
    slide,
    {
      theme: book.theme,
      avatar: book.avatar,
      settings: { captions: opts.captions ?? false, narrator: true },
      time: at * (page.durationSec || 10),
      progress: at,
      state: animateState(at * (page.durationSec || 10), { talking: false }) as any,
      narration: page.narration,
      slideIndex: index,
      slideTotal: total,
      projectTitle: book.title,
    },
    width,
    height
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("Gambar halaman gagal dibuat."))), "image/png");
  });
}

/** Thumbnail kecil (untuk rak buku) — jauh lebih cepat dari 1600px. */
export function renderPageThumb(book: Book, page: BookPage, index: number): Promise<Blob> {
  return renderPagePng(book, page, index, book.pages.length, { width: 480 });
}
