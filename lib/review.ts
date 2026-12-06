"use client";

/**
 * Tinjauan kualitas pra-ekspor.
 *
 * Pemeriksaan ini sengaja deterministik dan lokal: sekolah dengan koneksi
 * terbatas tetap mendapat pemeriksaan yang sama, dan hasilnya bisa diuji.
 * Yang diperiksa adalah hal-hal yang benar-benar membuat video gagal dinilai
 * baik — bukan sekadar skor kosmetik:
 *
 *  - halaman tanpa narasi (videonya bisu),
 *  - narasi terlalu panjang untuk satu slide (penonton tertinggal),
 *  - slide tanpa poin/tanpa judul,
 *  - teks poin terlalu panjang (terpotong di kartu),
 *  - durasi lebih pendek daripada narasi (narasi terpotong saat tayang),
 *  - berapa slide memakai gambar, dan berapa yang tanpa visual pendukung,
 *  - estimasi durasi total (untuk perencanaan tayang).
 */

import type { Slide } from "./types";

export type ReviewFinding = {
  slide: number;
  severity: "error" | "warn" | "info";
  code: string;
  message: string;
  /** saran singkat yang bisa langsung dikerjakan */
  fix?: string;
};

export type ReviewReport = {
  findings: ReviewFinding[];
  score: number;
  counts: { error: number; warn: number; info: number };
  totalSec: number;
  withImage: number;
  words: number;
};

const words = (s: string) => (s || "").split(/\s+/).filter(Boolean).length;

export function reviewSlides(slides: Slide[], narrations: string[]): ReviewReport {
  const findings: ReviewFinding[] = [];
  let withImage = 0;
  let totalSec = 0;
  let totalWords = 0;

  slides.forEach((s, i) => {
    const n = narrations[i] || s.notes || "";
    const w = words(n);
    totalWords += w;
    totalSec += Number(s.duration_sec || 0);
    if (s.image_url) withImage++;

    const cover = s.layout === "cover" || s.layout === "closing";
    if (!s.title?.trim()) {
      findings.push({ slide: i, severity: "error", code: "judul-kosong", message: "Slide tanpa judul.", fix: "Isi judul singkat (3–7 kata)." });
    }
    if (!w) {
      findings.push({ slide: i, severity: "error", code: "narasi-kosong", message: "Slide tidak punya narasi — video akan hening.", fix: "Tulis narasi atau pakai saran mesin." });
    } else if (w > 110) {
      findings.push({ slide: i, severity: "warn", code: "narasi-panjang", message: `Narasi ${w} kata (±${Math.round((w / 150) * 60)}s) — terlalu padat untuk satu slide.`, fix: "Pecah menjadi dua slide." });
    } else if (w < 12 && !cover) {
      findings.push({ slide: i, severity: "warn", code: "narasi-pendek", message: `Narasi hanya ${w} kata.`, fix: "Tambahkan satu kalimat penjelas." });
    }

    if (!cover) {
      const longBullets = (s.bullets || []).filter((b) => words(b.text) > 22);
      if (longBullets.length) {
        findings.push({ slide: i, severity: "warn", code: "poin-panjang", message: `${longBullets.length} poin lebih dari 22 kata — berisiko terpotong di kartu.`, fix: "Ringkas poin menjadi satu gagasan." });
      }
      if (!(s.bullets || []).length && s.layout !== "image" && s.layout !== "quote") {
        findings.push({ slide: i, severity: "info", code: "tanpa-poin", message: "Slide tanpa poin pendukung.", fix: "Tambahkan 2–3 poin kunci." });
      }
    }

    // durasi < durasi bicara = narasi terpotong; ini keluhan yang paling sering
    if (w > 0) {
      const needSec = Math.max(3, (w / 150) * 60) + 1.4;
      if (Number(s.duration_sec || 0) + 0.2 < needSec) {
        findings.push({
          slide: i,
          severity: "error",
          code: "narasi-terpotong",
          message: `Durasi ${s.duration_sec}s < bicara ±${Math.round(needSec)}s — narasi akan terpotong.`,
          fix: `Naikkan durasi ke ${Math.ceil(needSec)} detik.`,
        });
      }
    }
    if (Number(s.duration_sec || 0) < 4) {
      findings.push({ slide: i, severity: "warn", code: "durasi-pendek", message: `Durasi ${s.duration_sec}s terlalu singkat untuk dibaca.`, fix: "Naikkan ke minimal 6 detik." });
    }
  });

  if (slides.length > 3 && withImage === 0) {
    findings.push({ slide: 0, severity: "info", code: "tanpa-gambar", message: "Belum ada slide bergambar — presentasi terasa monoton.", fix: "Tambahkan gambar pada 1–2 slide kunci." });
  }

  const counts = {
    error: findings.filter((f) => f.severity === "error").length,
    warn: findings.filter((f) => f.severity === "warn").length,
    info: findings.filter((f) => f.severity === "info").length,
  };
  // skor: error −20, warn −6, info −2, minimal 0
  const score = Math.max(0, 100 - counts.error * 20 - counts.warn * 6 - counts.info * 2);

  return { findings, score, counts, totalSec, withImage, words: totalWords };
}
