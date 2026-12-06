"use client";

/**
 * Jembatan halaman buku → slide video.
 *
 * Prinsip yang dijaga modul ini: teks yang dibaca siswa dan teks yang
 * dinarasikan tidak boleh berbeda. Karena itu slide TIDAK disunting langsung
 * oleh editor; editor mengubah `BookPage`, lalu `composeSlide()` membangun ulang
 * slide-nya. Dengan begitu:
 *
 *  - mengubah judul/poin otomatis mengubah video, caption, dan PDF;
 *  - menghapus satu poin tidak meninggalkan kalimat yatim di narasi;
 *  - durasi dihitung ulang dari panjang narasi.
 *
 * `applyBookPage()` dipakai oleh semua jalur render (SlideCanvas, autoplay,
 * recordPresentation, PNG) sehingga pratinjau = hasil ekspor.
 */

import type { BookPage, BookMotion, Book } from "./types";
import type { Slide } from "../types";
import { canvasSafeImageUrl } from "./media";
import { motionFrame, motionSeed, enterStyle } from "./motion";
import { cueLive, sanitizeHotspots, type Hotspot } from "./hotspot";

/** Bagian halaman yang dibutuhkan untuk menyusun slide (tanpa `slide` itu sendiri). */
export type PageContent = Omit<BookPage, "slide">;

/**
 * Bersihkan titik sentuh halaman supaya data rusak tidak membuat renderer
 * menggambar di luar batas. Hotspot hanya berarti bila ada gambar.
 */
function pageHotspots(page: PageContent): Hotspot[] | undefined {
  if (!page.image?.url) return undefined;
  const list = sanitizeHotspots(page.hotspots);
  return list.length ? list : undefined;
}

/** Cue animasi otomatis: dibatasi jumlah hotspot & tidak melewati durasi halaman. */
function pageCues(page: PageContent, count: number): number[] | undefined {
  const raw = (page.hotspotCues || []).slice(0, count);
  if (!raw.length) return undefined;
  const dur = Math.max(1, page.durationSec || 8);
  return raw.map((t) => (Number.isFinite(t) && t >= 0 ? Math.min(t, Math.max(0, dur - 0.4)) : 0));
}

/** Versi slide dari sebuah halaman buku. */
export function composeSlide(page: PageContent, index: number): Slide {
  const img = canvasSafeImageUrl(page.image?.url);
  // gerakan disimpan di slide (bukan di halaman) agar jalur render generik —
  // autoplay, recordPresentation, PNG — ikut beranimasi tanpa perubahan API.
  const caption = page.image?.caption?.trim();
  const bullets = page.points.map((p) => ({ text: p.text }));

  const base: Slide = {
    id: `bk_${page.id}`,
    position: index,
    layout: "bullets",
    title: page.title,
    subtitle: page.subtitle ?? null,
    bullets,
    notes: page.narration,
    duration_sec: page.durationSec,
    chart: null,
    image_url: img ?? null,
    image_prompt: page.image?.fallbackText || caption || null,
    pageKind: page.kind,
    bookMotion: page.motion && page.motion !== "none" ? page.motion : undefined,
    // Titik sentuh ikut ke slide supaya renderer (pratinjau, PNG, rekaman)
    // menggambar animasinya — bukan hanya pembaca HTML.
    hotspots: pageHotspots(page),
    hotspotCues: pageCues(page, sanitizeHotspots(page.hotspots).length),
  };
  switch (page.kind) {
    case "sampul":
      // gambar sampul penuh lebih kuat daripada kolom gambar di samping
      return img
        ? { ...base, layout: "image", bullets: [] }
        : { ...base, layout: "cover", bullets: [] };
    case "daftar-isi":
      return { ...base, layout: "agenda", bullets: page.points.map((p) => ({ text: p.text })) };
    case "latihan":
      return {
        ...base,
        layout: img ? "image" : "bullets",
        bullets: (page.questions || []).map((q) => ({ text: q.question })),
      };
    case "ringkasan":
      return { ...base, layout: img ? "image" : "bullets" };
    case "penutup":
      return img ? { ...base, layout: "image", bullets: [] } : { ...base, layout: "closing", bullets: [] };
    default:
      return { ...base, layout: img ? "image" : "bullets" };
  }
}

/** Bangun ulang SELURUH slide buku (dipakai setelah penyuntingan). */
export function composeBook(book: Book): Book {
  return {
    ...book,
    pages: book.pages.map((p, i) => ({ ...p, position: i, slide: composeSlide(p, i) })),
  };
}

/**
 * Apakah halaman ini boleh dihapus?
 *
 * Aturan: buku minimal punya **satu** halaman. Sampul/penutup boleh dihapus —
 * dulu keduanya dikunci keras ("minimal harus punya dua halaman"), sehingga
 * guru yang ingin membuang halaman kosong tidak bisa melakukannya dan
 * mengira tombol hapus rusak.
 */
export function canDeletePage(book: Book, index: number): { ok: boolean; reason?: string } {
  if (index < 0 || index >= book.pages.length) return { ok: false, reason: "Halaman tidak ditemukan." };
  if (book.pages.length <= 1)
    return { ok: false, reason: "Buku harus punya minimal satu halaman. Tambahkan halaman lain dulu." };
  return { ok: true };
}

/** Hapus satu halaman tanpa menyentuh halaman lain (dipakai UI & uji). */
export function removePage(book: Book, index: number): Book {
  if (!canDeletePage(book, index).ok) return book;
  return composeBook({ ...book, pages: book.pages.filter((_, i) => i !== index) });
}

/** Muat gambar sekali per URL, dengan cache; resolve selalu (tidak pernah throw). */
const imgCache = new Map<string, HTMLImageElement>();
export function loadImage(url: string): Promise<HTMLImageElement | null> {
  if (!url || typeof window === "undefined") return Promise.resolve(null);
  const cached = imgCache.get(url);
  if (cached && cached.complete && cached.naturalWidth) return Promise.resolve(cached);
  const existing = cached;
  if (existing) {
    return new Promise((resolve) => {
      if (existing.complete) return resolve(existing.naturalWidth ? existing : null);
      existing.addEventListener("load", () => resolve(existing), { once: true });
      existing.addEventListener("error", () => resolve(null), { once: true });
    });
  }
  const img = new Image();
  try {
    img.crossOrigin = "anonymous";
  } catch {
    /* sebagian peramban menolak; biarkan */
  }
  imgCache.set(url, img);
  return new Promise((resolve) => {
    img.addEventListener("load", () => resolve(img), { once: true });
    img.addEventListener("error", () => resolve(null), { once: true });
    img.src = url;
  });
}

/** Muat semua gambar buku lebih dulu supaya frame pertama tidak kosong. */
export async function preloadBookImages(book: Book): Promise<void> {
  const urls = new Set<string>();
  for (const p of book.pages) {
    const u = canvasSafeImageUrl(p.image?.url);
    if (u) urls.add(u);
  }
  await Promise.all([...urls].map((u) => loadImage(u)));
}

/**
 * Terapkan animasi halaman ke slide sebelum digambar.
 * Mengembalikan slide dengan `motion` terisi; renderer yang menggambar.
 */
export function animatedSlide(slide: Slide, motion: BookMotion | undefined, progress: number, seconds: number, index: number): Slide {
  const seed = motionSeed(index, motion);
  const f = motionFrame(motion, progress, seconds, seed);
  // hotspot otomatis (video): animasi berjalan pada detik yang ditentukan
  const live = cueLive(
    (slide as Slide & { hotspots?: any }).hotspots,
    (slide as Slide & { hotspotCues?: number[] }).hotspotCues,
    seconds
  );
  return {
    ...slide,
    motion: {
      scale: f.scale,
      dx: f.dx,
      dy: f.dy,
      rotate: f.rotate,
      reveal: f.reveal,
      entrance: motion === "pop" ? "pop" : motion === "rise" ? "rise" : "fade",
      ...(live
        ? {
            hotspot: {
              x: live.x,
              y: live.y,
              size: live.size,
              scale: live.frame.scale,
              rotate: live.frame.rotate,
              dx: live.frame.dx,
              dy: live.frame.dy,
              glow: live.frame.glow,
              label: live.label,
            },
          }
        : {}),
    },
  };
}

export { enterStyle };
