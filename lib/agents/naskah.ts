"use client";

/**
 * Agen Naskah — pemilik naskah narasi.
 *
 * Batas tugas: hanya menyusun teks voice-over per slide (`narration`).
 * Agen ini TIDAK mengubah judul, tata letak, durasi, atau suara; kalau naskah
 * terasa terlalu panjang, yang menyesuaikan adalah Agen Tata Letak.
 */

import { fullScript, slideNarration, speechDuration } from "../narasi";
import { normalizeForSpeech } from "../speech";
import { buildSyllableTimeline } from "../viseme";
import type { Agent } from "./types";

/** Narasi terlalu panjang membuat slide terasa lambat; ini batas praktisnya. */
const MAX_SECONDS = 26;

export const naskahAgent: Agent = {
  id: "naskah",
  name: "Agen Naskah",
  role: "Menyusun voice-over tiap slide dari isi slide (pembuka, isi, penutup).",
  needs: [],
  reads: ["slides", "language", "title"],
  produces: ["narration"],

  run({ data, log }) {
    const lang = data.language;
    const total = data.slides.length;
    if (!total) {
      data.narration = [];
      log("tidak ada slide", "naskah dilewati");
      return;
    }

    data.narration = data.slides.map((slide, i) => {
      // pakai catatan pembicara bila ada — itu naskah yang disiapkan pengguna
      const notes = (slide.notes || "").trim();
      const generated = slideNarration(slide, i, total, lang);
      const text = notes.length >= 40 ? notes : generated;
      return normalizeForSpeech(text, lang);
    });

    const words = data.narration.join(" ").split(/\s+/).filter(Boolean).length;
    const long = data.narration.filter((t) => speechDuration(t) > MAX_SECONDS).length;
    log(
      `${total} naskah, ${words} kata`,
      long ? `${long} slide lebih dari ${MAX_SECONDS} detik` : undefined
    );

    // catatan edukatif: jumlah buka-tutup mulut mengikuti suku kata naskah ini
    const syllables = data.narration.reduce(
      (sum, t) => sum + buildSyllableTimeline(t, 1).events.length,
      0
    );
    log(`${syllables} suku kata total`, `skrip lengkap: ${fullScript(data.slides, lang).length} karakter`);
  },
};
