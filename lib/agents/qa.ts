"use client";

/**
 * Penjaga Kualitas — agen terakhir yang memeriksa hasil kerja agen lain.
 *
 * Batas tugas: MEMERIKSA, tidak memperbaiki sendiri. Temuan bisa membawa
 * `fix` (fungsi perbaikan) yang dijalankan pengguna secara sadar dari UI.
 * Dengan begitu tidak ada agen yang diam-diam menimpa pekerjaan agen lain.
 */

import { speechDuration } from "../narasi";
import { buildSyllableTimeline } from "../viseme";
import type { Agent, AgentData, Finding } from "./types";

/** Batas aman durasi slide agar presentasi tidak terasa berhenti. */
const MAX_SLIDE_SECONDS = 45;

export function review(data: AgentData): Finding[] {
  const out: Finding[] = [];
  const { slides, narration, narrationSeconds, durations, lipsync, settings } = data;

  if (!slides.length) {
    out.push({ agent: "penjaga", severity: "masalah", message: "Belum ada slide untuk diproses." });
    return out;
  }

  // 1. judul kosong / ganda
  const emptyTitle = slides.filter((s) => !(s.title || "").trim()).length;
  if (emptyTitle) {
    out.push({
      agent: "penjaga",
      severity: "masalah",
      message: `${emptyTitle} slide belum punya judul.`,
      fix: {
        label: "Isi judul otomatis",
        apply: (d) => {
          d.slides = d.slides.map((s, i) => (s.title?.trim() ? s : { ...s, title: `Bagian ${i + 1}` }));
        },
      },
    });
  }

  // 2. narasi hilang
  const noNarration = narration.filter((t) => !t.trim()).length;
  if (settings.narrator && noNarration) {
    out.push({
      agent: "penjaga",
      severity: "peringatan",
      message: `${noNarration} slide tanpa narasi — slide itu akan tampil tanpa suara.`,
    });
  }

  // 3. durasi vs narasi
  const shortSlides = slides.filter((s, i) => (narrationSeconds[i] || 0) + 0.9 > (durations[i] || 0));
  if (shortSlides.length) {
    out.push({
      agent: "penjaga",
      severity: "masalah",
      message: `${shortSlides.length} slide berganti sebelum narasinya selesai.`,
      fix: {
        label: "Panjangkan durasi",
        apply: (d) => {
          d.durations = d.slides.map((s, i) => Math.max(s.duration_sec, Math.ceil((d.narrationSeconds[i] || 0) + 1.2)));
          d.slides = d.slides.map((s, i) => ({ ...s, duration_sec: d.durations[i] }));
        },
      },
    });
  }

  const tooLong = slides.filter((s, i) => (durations[i] || 0) > MAX_SLIDE_SECONDS);
  if (tooLong.length) {
    out.push({
      agent: "penjaga",
      severity: "peringatan",
      message: `${tooLong.length} slide lebih dari ${MAX_SLIDE_SECONDS} detik — pertimbangkan memecah materinya.`,
    });
  }

  // 4. tempo bibir
  if (settings.narrator) {
    if (!lipsync.calibrated) {
      out.push({
        agent: "penjaga",
        severity: "peringatan",
        message: "Tempo bibir belum dikalibrasi (tidak ada narasi bernilai).",
      });
    } else if (lipsync.rate >= 1.85 || lipsync.rate <= 0.6) {
      out.push({
        agent: "penjaga",
        severity: "peringatan",
        message: `Tempo bibir ${lipsync.rate.toFixed(2)}× terlalu ekstrem — mulut akan terlihat tidak wajar.`,
      });
    }
  }

  // 5. kepadatan teks per slide
  const dense = slides
    .map((s, i) => ({ i, n: buildSyllableTimeline(narration[i] || "", 1).events.length }))
    .filter((x) => x.n > 200);
  if (dense.length) {
    out.push({
      agent: "penjaga",
      severity: "info",
      message: `${dense.length} slide punya narasi sangat panjang (lebih dari 200 suku kata).`,
    });
  }

  // 6. konsistensi yang mudah terlewat
  if (settings.narrator && !settings.neuralVoice && settings.ttsEngine !== "device") {
    out.push({
      agent: "penjaga",
      severity: "info",
      message: "Suara neural memakai pilihan otomatis sesuai gender avatar.",
    });
  }

  // 7. estimasi runtime vs jumlah slide
  const total = durations.reduce((a, b) => a + b, 0);
  const totalNarration = narrationSeconds.reduce((a, b) => a + b, 0);
  if (totalNarration > 0 && Math.abs(total - totalNarration) > 60) {
    out.push({
      agent: "penjaga",
      severity: "info",
      message: `Total video ${Math.round(total)} detik, sedangkan total bicara ${Math.round(totalNarration)} detik.`,
    });
  }

  void speechDuration;
  return out;
}

export const penjagaAgent: Agent = {
  id: "penjaga",
  name: "Penjaga Kualitas",
  role: "Memeriksa hasil semua agen (durasi, narasi, tempo bibir) tanpa mengubah apa pun.",
  needs: ["naskah", "suara", "animasi", "tata-letak"],
  reads: ["slides", "narration", "narrationSeconds", "durations", "lipsync", "settings"],
  produces: ["findings"],

  run({ data, log }) {
    data.findings = review(data);
    const masalah = data.findings.filter((f) => f.severity === "masalah").length;
    const peringatan = data.findings.filter((f) => f.severity === "peringatan").length;
    log(
      masalah ? `${masalah} masalah, ${peringatan} peringatan` : `lolos pemeriksaan${peringatan ? `, ${peringatan} peringatan` : ""}`,
      `${data.findings.filter((f) => f.fix).length} temuan punya perbaikan otomatis`
    );
  },
};
