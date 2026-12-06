"use client";

/**
 * Estimasi durasi baca/narasi.
 *
 * Dipakai editor untuk menyarankan durasi halaman dan oleh generator untuk
 * menghitung `durationSec`. Angka dasarnya sengaja sama dengan yang dipakai
 * generator (150 kata/menit untuk Indonesia, 165 untuk Inggris) supaya tombol
 * "samakan durasi" tidak menghasilkan angka yang berbeda dari hasil generate.
 */

export function estimateSpeechDuration(text: string, lang: "id" | "en" = "id", extraSec = 3): number {
  const words = (text || "").split(/\s+/).filter(Boolean).length;
  const wpm = lang === "en" ? 165 : 150;
  return Math.max(6, Math.ceil((words / wpm) * 60) + extraSec);
}

/** Estimasi durasi untuk halaman latihan (ada jeda menjawab). */
export function estimateExerciseDuration(questions: number): number {
  return Math.max(12, Math.ceil(questions * 4.2) + 6);
}
