"use client";

/**
 * Aturan kapan slide boleh berganti.
 *
 * Fungsi ini dipisah dari `autorun.ts` supaya bisa diuji tanpa DOM/audio —
 * dan karena inilah satu-satunya tempat yang menentukan apakah narasi
 * terpotong atau tidak. Bug yang pernah terjadi:
 *
 *  - `speechDone` diartikan "suara selesai", padahal mesin suara juga
 *    menandai selesai saat gagal bersuara (server mati, suara peramban
 *    menolak). Akibatnya slide berganti segera setelah gagal → narasi
 *    terpotong hilang tanpa jejak.
 *
 * Solusinya: bedakan `speechDone` (mesin selesai) dari `voiceDead` (mesin
 * selesai TANPA berbunyi). Slide hanya melompat cepat bila suaranya memang
 * tidak ada.
 */

export type AdvanceInput = {
  /** waktu berjalan di slide ini (ms) */
  elapsed: number;
  /** durasi slide yang dijadwalkan (ms) */
  slideDuration: number;
  /** mesin suara sudah menyelesaikan narasi */
  speechDone: boolean;
  /** narasi selesai tanpa benar-benar berbunyi */
  voiceDead: boolean;
  /** batas tambahan agar slide tidak macet selamanya (ms) */
  hardCap?: number;
};

export type AdvanceDecision = {
  next: boolean;
  /** alasan, dipakai untuk log/diagnosa */
  reason: "belum" | "suara-selesai" | "tanpa-suara" | "batas-keras";
};

export function shouldAdvance({ elapsed, slideDuration, speechDone, voiceDead, hardCap = 4000 }: AdvanceInput): AdvanceDecision {
  if (elapsed < slideDuration) return { next: false, reason: "belum" };
  if (speechDone && !voiceDead) return { next: true, reason: "suara-selesai" };
  if (voiceDead && elapsed >= slideDuration) return { next: true, reason: "tanpa-suara" };
  if (elapsed >= slideDuration + hardCap) return { next: true, reason: "batas-keras" };
  return { next: false, reason: "belum" };
}

/**
 * Deteksi suara yang "selesai" terlalu cepat sehingga pasti tidak berbunyi.
 * `expectedMs` dihitung dari panjang naskah; toleransi 50% agar pemutaran yang
 * lebih cepat dari perkiraan (karena rate suara) tidak salah dianggap mati.
 */
export function isVoiceDead(expectedMs: number, elapsedMs: number, minExpected = 1200): boolean {
  if (expectedMs < minExpected) return false;
  return elapsedMs < expectedMs * 0.5;
}
