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

// Catatan: jeda antar kalimat SUDAH dihitung oleh Agen Suara di
// `narrationSeconds`. Menambahkannya lagi di sini membuat durasi slide
// membengkak dua kali (video terasa berhenti). Cukup tambahkan ekor saja.
/** Jeda setelah narasi selesai sebelum slide berganti (detik). */
const TAIL = 1.4;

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
      const need = (data.narrationSeconds[i] || 0) + TAIL;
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
