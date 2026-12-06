"use client";

/**
 * Estimasi durasi baca/narasi.
 *
 * Dipakai editor untuk menyarankan durasi halaman dan oleh generator untuk
 * menghitung `durationSec`. Angka dasarnya sengaja sama dengan yang dipakai
 * generator (150 kata/menit untuk Indonesia, 165 untuk Inggris) supaya tombol
 * "samakan durasi" tidak menghasilkan angka yang berbeda dari hasil generate.
 */

/**
 * `extraSec` adalah jeda baca di akhir narasi (bawaan 2 s). DULU 3 s, sehingga
 * halaman 41 kata dihitung butuh 20 detik — itu bukan durasi bicara, melainkan
 * durasi bicara + jeda. Akibatnya agen memecah halaman yang sebenarnya masih
 * nyaman dan memunculkan peringatan palsu "mendekati batas".
 *
 * Untuk keputusan "apakah narasi muat", pakai `speechSeconds` (tanpa jeda).
 */
export function estimateSpeechDuration(text: string, lang: "id" | "en" = "id", extraSec = 2): number {
  const words = (text || "").split(/\s+/).filter(Boolean).length;
  const wpm = lang === "en" ? 165 : 150;
  return Math.max(6, Math.ceil((words / wpm) * 60) + extraSec);
}

/**
 * Perkiraan durasi BICARA saja (tanpa jeda), dipakai agen buku untuk memutuskan
 * pemecahan scene. Dibulatkan ke atas 0,5 detik.
 */
export function speechSeconds(text: string, lang: "id" | "en" = "id"): number {
  const words = (text || "").split(/\s+/).filter(Boolean).length;
  if (!words) return 0;
  const wpm = lang === "en" ? 165 : 150;
  return Math.ceil(((words / wpm) * 60) / 0.5) * 0.5;
}

/** Estimasi durasi untuk halaman latihan (ada jeda menjawab). */
export function estimateExerciseDuration(questions: number): number {
  return Math.max(12, Math.ceil(questions * 4.2) + 6);
}
