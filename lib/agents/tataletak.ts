"use client";

/**
 * Agen Tata Letak — pemilik durasi slide.
 *
 * Batas tugas: menyamakan lama tiap slide dengan lama narasinya (+ jeda baca).
 * Agen ini TIDAK menulis naskah dan tidak menyentuh lipsync.
 *
 * Dulu durasi slide diambil dari `slide.duration_sec` saja, sehingga slide
 * dengan narasi panjang berganti sebelum narasi selesai. Sekarang durasi final
 * selalu = max(durasi minimum, narasi + jeda), dan nilai itu ditulis kembali
 * ke naskah slide supaya pratinjau, ekspor, dan editor melihat angka yang sama.
 */

import type { Agent } from "./types";

/** pemisah kalimat sederhana: jeda TTS mengikuti jumlah kalimat, bukan potongan 180 karakter */
const splitSentences = (text: string): string[] => (text.match(/[^.!?…]+[.!?…]*/g) || []).map((s) => s.trim()).filter(Boolean);
/** Jeda setelah narasi selesai sebelum slide berganti (detik). */
const TAIL = 1.4;
/** Jeda antar kalimat yang ikut diucapkan mesin suara (detik). */
const SENTENCE_PAUSE = 0.18;

export const tataletakAgent: Agent = {
  id: "tata-letak",
  name: "Agen Tata Letak",
  role: "Menyamakan durasi slide dengan panjang narasi + jeda, tanpa mengubah isi slide.",
  needs: ["naskah", "suara"],
  reads: ["slides", "narrationSeconds"],
  produces: ["durations", "slides"],

  run({ data, log }) {
    let adjusted = 0;
    data.durations = data.slides.map((slide, i) => {
      const min = Number(slide.duration_sec || 12);
      // jeda antar kalimat ikut terpakai saat pemutaran — dulu tidak dihitung,
      // sehingga slide dengan banyak kalimat pendek berganti tepat saat kalimat
      // terakhir sedang diucapkan.
      const pauses = Math.max(0, splitSentences(data.narration[i] || "").length - 1) * SENTENCE_PAUSE;
      const need = (data.narrationSeconds[i] || 0) + pauses + TAIL;
      const final = Math.max(min, Math.ceil(need));
      if (final !== min) adjusted += 1;
      return final;
    });

    // tulis balik supaya semua bagian aplikasi memakai angka yang sama
    data.slides = data.slides.map((slide, i) => ({ ...slide, duration_sec: data.durations[i] }));

    const total = data.durations.reduce((a, b) => a + b, 0);
    log(
      `${data.slides.length} slide, total ${Math.floor(total / 60)}m ${Math.round(total % 60)}d`,
      adjusted ? `${adjusted} slide diperpanjang agar narasi tidak terpotong` : "semua durasi sudah cukup"
    );
  },
};
