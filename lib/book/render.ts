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
  opts: {
    width?: number;
    captions?: boolean;
    /** posisi 0..1 di dalam halaman (bawaan 0.92 — keadaan akhir) */
    at?: number;
    /** waktu berjalan (detik) untuk animasi hotspot otomatis */
    seconds?: number;
  } = {}
): Promise<Blob> {
  const width = opts.width ?? 1600;
  const height = Math.round((width * 900) / 1600);

  const [{ SlideRenderer, preloadSlideImages }, { animateState }, { preloadVideos }] = await Promise.all([
    import("../renderer"),
    import("../avatar"),
    import("../video"),
  ]);
  await Promise.all([
    preloadPixarAvatar(book.avatar?.preset),
    preloadBookImages(book),
    // gambar halaman harus termuat SEBELUM frame digambar; tanpanya ekspor PNG
    // menghasilkan panel gambar kosong pada instance renderer yang baru.
    preloadSlideImages(book.pages.map((p) => p.slide?.image_url)),
    // video halaman (bila ada) harus punya frame sebelum digambar
    preloadVideos(
      book.pages.map((p) => p.slide?.video?.url),
      book.pages.map((p) => p.slide?.video?.poster || p.slide?.image_url)
    ),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D tidak tersedia di peramban ini.");

  const at = opts.at ?? 0.92;
  const seconds = opts.seconds ?? at * (page.durationSec || 10);
  // Gambar buku interaktif: hotspot ikut dianimasikan, jadi PNG paket ajar
  // menampilkan keadaan yang sama dengan video (bukan hanya gambar statis).
  const base = page.slide.bookMotion || page.slide.hotspots?.length
    ? animatedSlide(page.slide, page.slide.bookMotion, at, seconds, index)
    : page.slide;

  new SlideRenderer().drawSlide(
    ctx,
    base,
    {
      theme: book.theme,
      avatar: book.avatar,
      settings: { captions: opts.captions ?? false, narrator: true },
      time: seconds,
      localTime: seconds,
      progress: at,
      state: animateState(seconds, { talking: false }) as any,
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
