"use client";

/**
 * Agen Suara — pemilik durasi bicara.
 *
 * Batas tugas: mengubah naskah menjadi perkiraan durasi audio per slide.
 * Agen ini TIDAK memilih suara, tidak memutar audio, dan tidak menyentuh
 * lipsync; itu tugas Agen Animasi. Dengan pemisahan ini, "panjang bicara"
 * hanya dihitung di satu tempat sehingga slideshow dan ekspor memakai angka
 * yang sama.
 */

import { speechDuration } from "../narasi";
import { splitForSpeech } from "../speech";
import type { Agent } from "./types";

export const suaraAgent: Agent = {
  id: "suara",
  name: "Agen Suara",
  role: "Menghitung durasi audio tiap narasi dan memastikan naskah bisa dibagi per kalimat.",
  needs: ["naskah"],
  reads: ["narration", "settings", "language"],
  produces: ["narrationSeconds"],

  run({ data, log }) {
    const rate = Math.max(0.7, Math.min(1.3, data.settings.voiceRate ?? 1));
    // durasi bicara berbanding terbalik dengan kecepatan, ditambah jeda kecil
    // antar kalimat seperti pada pemutaran sungguhan
    data.narrationSeconds = data.narration.map((text) => {
      if (!text.trim()) return 0;
      const parts = splitForSpeech(text);
      const pauses = Math.max(0, parts.length - 1) * 0.18;
      return Math.round((speechDuration(text, 150 * rate) + pauses) * 100) / 100;
    });

    const total = data.narrationSeconds.reduce((a, b) => a + b, 0);
    const empty = data.narrationSeconds.filter((s) => s === 0).length;
    log(
      `total ${total.toFixed(1)} detik, rata-rata ${(total / Math.max(1, data.narration.length) || 0).toFixed(1)} detik/slide`,
      empty ? `${empty} slide tanpa narasi` : undefined
    );
    log(`kecepatan bicara ${rate.toFixed(2)}×`, data.settings.ttsEngine === "device" ? "mesin: perangkat" : "mesin: neural");
  },
};
