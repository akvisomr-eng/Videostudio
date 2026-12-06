"use client";

/**
 * Satu sumber untuk dua hal yang gampang berbeda di tiap layar:
 *
 *  1. `slideNeedsVoice` — apakah slide punya naskah yang harus diucapkan.
 *     Dulu pengecekan ini ditulis terpisah di tiga tempat (studio, buku,
 *     penjaga), sehingga slide bergambar tanpa teks dianggap "tanpa narasi"
 *     padahal narasinya ada di `notes`.
 *
 *  2. `expectedSpeechMs` — perkiraan berapa lama narasi DIUCAPKAN (tanpa jeda).
 *     Dipakai untuk mendeteksi suara yang "selesai" terlalu cepat, yang jadi
 *     tanda mesin suara mati. Tanpa ini slide bisa berganti di tengah kalimat.
 */

import { speechDuration } from "../narasi";

export function narrationOf(slide?: { notes?: string | null } | null): string {
  return (slide?.notes || "").trim();
}

export function slideNeedsVoice(slide?: { notes?: string | null } | null): boolean {
  return narrationOf(slide).length > 0;
}

/** Perkiraan durasi bicara dalam milidetik (150 wpm Indonesia). */
export function expectedSpeechMs(text: string, wpm = 150): number {
  if (!text.trim()) return 0;
  return Math.round(speechDuration(text, wpm) * 1000);
}

/** Toleransi: suara dianggap mati bila selesai < 50% perkiraan. */
export const VOICE_DEAD_RATIO = 0.5;
