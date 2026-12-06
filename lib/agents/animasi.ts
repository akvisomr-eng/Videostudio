"use client";

/**
 * Agen Animasi — pemilik tempo lipsync.
 *
 * Batas tugas: menetapkan kecepatan bibir yang dipakai renderer (`lipsync.rate`)
 * dari hasil Agen Suara. Agen ini TIDAK mengubah naskah dan tidak mengubah
 * durasi slide; ia hanya memastikan gerak mulut sepadan dengan lama bicara.
 *
 * Angka yang dipakai sama dengan yang dipakai `lib/autorun.ts` saat memutar
 * (calibrateRate), jadi pratinjau dan ekspor bergerak identik.
 */

import { calibrateRate, buildSyllableTimeline } from "../viseme";
import type { Agent } from "./types";

export const animasiAgent: Agent = {
  id: "animasi",
  name: "Agen Animasi",
  role: "Mengkalibrasi tempo buka-tutup mulut agar sepadan dengan durasi bicara.",
  needs: ["naskah", "suara"],
  reads: ["narration", "narrationSeconds", "settings"],
  produces: ["lipsync"],

  run({ data, log }) {
    const nominal = Math.max(0.7, Math.min(1.3, data.settings.voiceRate ?? 1));
    const rates: number[] = [];
    let syllables = 0;
    let spoken = 0;

    data.narration.forEach((text, i) => {
      const seconds = data.narrationSeconds[i] || 0;
      if (!text.trim() || seconds <= 0.15) return;
      rates.push(calibrateRate(text, seconds, nominal));
      syllables += buildSyllableTimeline(text, 1).events.length;
      spoken += seconds;
    });

    // median lebih stabil daripada rata-rata: satu slide pendek tidak boleh
    // membuat seluruh video bergerak terlalu cepat
    rates.sort((a, b) => a - b);
    const median = rates.length
      ? rates[Math.floor(rates.length / 2)]
      : nominal;

    data.lipsync = {
      rate: Math.round(median * 100) / 100,
      calibrated: rates.length > 0,
    };

    if (!data.settings.narrator) {
      // mode bisu: tidak ada audio, jadi tempo bibir tetap memakai nominal
      data.lipsync.rate = nominal;
      log("narasi dimatikan", "tempo bibir memakai kecepatan nominal");
      return;
    }

    log(
      `tempo bibir ${data.lipsync.rate.toFixed(2)}×`,
      `${syllables} suku kata dalam ${spoken.toFixed(1)} detik`
    );
    log(
      data.lipsync.rate > 1.15 ? "bicara terasa cepat" : data.lipsync.rate < 0.85 ? "bicara terasa lambat" : "tempo wajar",
      `rentang kalibrasi ${rates.length ? `${Math.min(...rates).toFixed(2)}–${Math.max(...rates).toFixed(2)}` : "-"}`
    );
  },
};
