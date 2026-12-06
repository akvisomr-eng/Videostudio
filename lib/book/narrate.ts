"use client";

/**
 * Naskah narasi untuk halaman yang disunting manusia.
 *
 * Generator punya versi internalnya sendiri; modul ini adalah versi publik yang
 * dipakai editor, supaya aturan kalimat pembuka/potong-akhir SELALU sama.
 * Kalau dua tempat punya aturan berbeda, video bisa menarasikan hal yang tidak
 * tertulis di halaman — kesalahan yang paling sulit ditemukan guru.
 */

import type { BookPage, BookQuestion, BookPoint } from "./types";
import { normalizeForSpeech } from "../speech";
import { estimateSpeechDuration } from "./timing";

const COPY = {
  id: {
    intro: (t: string) => `Mari kita pelajari ${t}.`,
    introEarly: (t: string) => `Ayo belajar ${t}!`,
    exerciseLead: (n: number) => `Sekarang kita masuk ke latihan. Ada ${n} pertanyaan untuk menguji pemahaman kalian pada bab ini.`,
    exerciseLeadEarly: (n: number) => `Ayo kita main tebak-tebakan. Ada ${n} pertanyaan seru untuk teman-teman.`,
    exerciseItem: (i: number, q: string) => `Pertanyaan ${i}. ${q}`,
    exerciseItemEarly: (i: number, q: string) => `Soal ${i}. ${q}`,
    exerciseHint: "Kerjakan di buku tulis, lalu bandingkan dengan penjelasan pada video bab ini.",
    exerciseHintEarly: "Jawab sambil menunjuk benda yang ada di rumahmu, ya.",
    summaryLead: "Mari kita rangkum poin-poin penting dari seluruh bab.",
  },
  en: {
    intro: (t: string) => `Let's learn about ${t}.`,
    introEarly: (t: string) => `Let's learn ${t} together!`,
    exerciseLead: (n: number) => `Let's move to practice. There are ${n} questions for this chapter.`,
    exerciseLeadEarly: (n: number) => `Let's play a guessing game. There are ${n} fun questions.`,
    exerciseItem: (i: number, q: string) => `Question ${i}. ${q}`,
    exerciseItemEarly: (i: number, q: string) => `Question ${i}. ${q}`,
    exerciseHint: "Work it out in your notebook, then watch the video again.",
    exerciseHintEarly: "Answer while pointing at something you can see at home.",
    summaryLead: "Let's summarise the key points.",
  },
} as const;

const isEarlyLevel = (level?: string) =>
  !!level && /tk|paud|kelas\s*[123]\b|grade\s*[123]\b/i.test(level);

const MAX_WORDS = 62;
const MAX_WORDS_EARLY = 42;

/** Potong di batas kalimat terdekat agar tidak berhenti di tengah kalimat. */
export function capWords(text: string, max: number): string {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= max) return text;
  const cut = words.slice(0, max).join(" ");
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return stop > 40 ? cut.slice(0, stop + 1) : cut;
}

/**
 * Bangun naskah dari ISI halaman (bukan dari naskah lama), sehingga poin yang
 * ditambah/dihapus selalu tercermin di video.
 */
export function narrationForPage(
  page: Pick<BookPage, "kind" | "title" | "points" | "questions" | "body">,
  lang: "id" | "en" = "id",
  early = false
): string {
  const L = COPY[lang];
  const maxWords = early ? MAX_WORDS_EARLY : MAX_WORDS;

  if (page.kind === "sampul") {
    return normalizeForSpeech(
      lang === "id"
        ? `Selamat datang di buku ${page.title}. Kita akan belajar langkah demi langkah.`
        : `Welcome to the book ${page.title}. We will learn it step by step.`,
      lang
    );
  }
  if (page.kind === "penutup") {
    return normalizeForSpeech(
      early
        ? lang === "id"
          ? "Kita sudah selesai belajar hari ini. Hebat sekali! Sampai jumpa lagi, ya."
          : "We have finished learning today. Well done! See you next time."
        : lang === "id"
          ? "Kita sudah menyelesaikan seluruh buku. Terima kasih sudah belajar bersama. Sampai jumpa di pelajaran berikutnya."
          : "We have finished the whole book. Thank you for learning with me. See you in the next lesson.",
      lang
    );
  }
  if (page.kind === "latihan") {
    const qs: BookQuestion[] = page.questions || [];
    const raw = [
      early ? L.exerciseLeadEarly(qs.length) : L.exerciseLead(qs.length),
      ...qs.map((q, i) => (early ? L.exerciseItemEarly(i + 1, q.question) : L.exerciseItem(i + 1, q.question))),
      early ? L.exerciseHintEarly : L.exerciseHint,
    ].join(" ");
    return normalizeForSpeech(capWords(raw, maxWords), lang);
  }

  const title = (page.title || "").replace(/\.$/, "").trim();
  const parts: string[] = [];
  if (title) parts.push(early ? L.introEarly(title) : L.intro(title));
  for (const p of (page.points || []) as BookPoint[]) {
    if (p.text?.trim()) parts.push(p.text.trim());
  }
  // halaman tanpa poin: pakai kalimat pertama paragraf agar tidak bisu
  if (parts.length <= 1 && page.body?.length) {
    const first = page.body[0].split(/(?<=[.!?])\s+/)[0];
    if (first) parts.push(first);
  }
  const text = parts.join(" ");
  return normalizeForSpeech(capWords(text, maxWords), lang);
}

/** Durasi yang dijamin cukup untuk narasi + jeda baca. */
export function durationForNarration(narration: string, lang: "id" | "en" = "id"): number {
  return estimateSpeechDuration(narration, lang);
}

export { isEarlyLevel };
