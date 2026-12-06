"use client";

/**
 * Animasi untuk halaman buku.
 *
 * Modul ini TIDAK memakai model AI berbayar. Yang dihasilkan adalah gerak
 * kamera dan gerak masuk elemen dari satu gambar diam — teknik yang dipakai
 * editor video untuk membuat foto statis terasa hidup:
 *
 *  - Ken Burns (zoom + geser perlahan) dengan arah yang bisa divariasikan;
 *  - parallax: gambar depan bergerak lebih cepat daripada panel latar;
 *  - reveal: panel gambar "terbuka" dengan tepi lembut di awal halaman;
 *  - entrance: kartu teks masuk berurutan (dipakai layout bullets/agenda).
 *
 * Semua fungsi murni terhadap waktu (deterministik), sehingga pratinjau dan
 * hasil ekspor identik — syarat agar tombol "pratinjau" tidak membohongi guru.
 */

import type { BookMotion } from "./types";

export type MotionFrame = {
  /** skala gambar (1 = pas) */
  scale: number;
  /** geseran dalam piksel pada kanvas 1600×900 */
  dx: number;
  dy: number;
  /** 0..1 — seberapa "terbuka" panel gambar */
  reveal: number;
  /** 0..1 — kemajuan halaman, untuk entrance elemen teks */
  progress: number;
  /** sudut rotasi kecil (derajat) untuk kesan handheld; 0 bila tenang */
  rotate: number;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

/**
 * Hitung frame animasi.
 * @param motion gerakan yang dipilih
 * @param progress 0..1 posisi waktu di dalam halaman
 * @param seconds waktu berjalan (detik) — dipakai untuk gerak kontinu seperti pan
 * @param seed angka tetap per halaman supaya arah gerak tidak berubah tiap render
 */
export function motionFrame(
  motion: BookMotion | undefined,
  progress: number,
  seconds: number,
  seed = 0
): MotionFrame {
  const p = clamp01(progress);
  const base: MotionFrame = { scale: 1, dx: 0, dy: 0, reveal: 1, progress: p, rotate: 0 };
  const dir = seed % 4; // 0..3 → arah berbeda per halaman

  switch (motion) {
    case "kenburns": {
      // zoom 1.00 → 1.08, geser menyusur sesuai arah halaman
      const s = 1 + 0.08 * p;
      const travel = 18 * p;
      const dx = dir === 0 ? -travel : dir === 1 ? travel : dir === 2 ? travel * 0.4 : -travel * 0.4;
      const dy = dir === 0 ? travel * 0.4 : dir === 1 ? -travel * 0.4 : dir === 2 ? -travel : travel;
      return { ...base, scale: s, dx, dy };
    }
    case "pan": {
      // geseran linier bolak-balik halus, tanpa zoom
      const phase = Math.sin((seconds / 18) * Math.PI * 2 + (seed % 7));
      return { ...base, scale: 1.06, dx: phase * 22, dy: 0 };
    }
    case "rise": {
      return { ...base, reveal: easeOut(clamp01(p * 3)) };
    }
    case "pop": {
      return { ...base, reveal: easeOut(clamp01(p * 4)), scale: 1 + 0.01 * Math.sin(p * Math.PI) };
    }
    case "none":
    default:
      return base;
  }
}

/** Gaya masuk elemen ke-`i` (kartu poin) pada layout bullets/agenda. */
export function enterStyle(progress: number, index: number, motion?: BookMotion) {
  const stagger = motion === "rise" ? 0.12 : motion === "pop" ? 0.1 : 0.08;
  const t = clamp01(progress * 2.2 - index * stagger);
  const e = easeOut(t);
  return {
    /** 0..1 opacity */
    alpha: e,
    /** piksel geser vertikal saat masuk */
    offsetY: (1 - e) * (motion === "rise" ? 26 : 14),
    /** skala kartu saat masuk */
    scale: motion === "pop" ? 0.96 + 0.04 * e : 1,
  };
}

/**
 * Indeks arah untuk sebuah halaman: memberi variasi deterministik supaya
 * halaman berurutan tidak bergerak persis sama (terasa seperti template).
 */
export function motionSeed(index: number, motion?: BookMotion): number {
  if (motion !== "kenburns" && motion !== "pan") return index;
  // pola 0,1,2,3,2,1 → variasi tanpa acak
  const pattern = [0, 1, 2, 3, 2, 1];
  return pattern[index % pattern.length];
}

/** Saran gerakan berdasarkan jenis halaman (dipakai generator). */
export function suggestMotion(kind: string, hasImage: boolean): BookMotion {
  if (kind === "sampul" || kind === "penutup") return hasImage ? "kenburns" : "rise";
  if (kind === "materi") return hasImage ? "kenburns" : "rise";
  if (kind === "latihan") return "pop";
  if (kind === "daftar-isi") return "rise";
  return "none";
}
