import type { Slide } from "./types";
import { truncate } from "./engine";

/**
 * Generator narasi (script voice-over) lokal tanpa API berbayar.
 * Menyusun kalimat pembuka–isi–penutup yang enak dibaca TTS.
 * Ketika nanti beralih ke layanan pihak ketiga berbayar, cukup ganti
 * pemanggilan modul ini.
 */

type Lang = "id" | "en";

const T = {
  id: {
    cover: (t: string) => `Halo, selamat datang. Hari ini saya akan membahas ${t}.`,
    agenda: (n: number) => `Ada ${n} bagian yang akan kita bahas bersama.`,
    bullets: () => ``,
    stats: () => `Mari kita lihat angka-angka pentingnya.`,
    chart: () => `Data ini memperlihatkan pola yang cukup jelas.`,
    quote: () => `Ini poin yang ingin saya tekankan.`,
    compare: () => `Mari kita bandingkan kedua sisi ini.`,
    timeline: () => `Berikut tahapan pelaksanaannya.`,
    image: () => ``,
    closing: (t: string) => `Demikian pemaparan ${t}. Terima kasih, dan mari kita lanjutkan ke sesi diskusi.`,
    next: () => `Selanjutnya,`,
    transition: ["Poin berikutnya,", "Yang tidak kalah penting,", "Perlu dicatat juga,", "Selain itu,"],
  },
  en: {
    cover: (t: string) => `Hello and welcome. Today I will walk you through ${t}.`,
    agenda: (n: number) => `There are ${n} parts we will go through together.`,
    bullets: () => ``,
    stats: () => `Let's look at the key numbers.`,
    chart: () => `The data shows a clear pattern.`,
    quote: () => `Here is the point I want to emphasize.`,
    compare: () => `Let's compare these two sides.`,
    timeline: () => `Here are the milestones.`,
    image: () => ``,
    closing: (t: string) => `That concludes our walkthrough of ${t}. Thank you, and let's move to discussion.`,
    next: () => `Next,`,
    transition: ["Next,", "Just as important,", "Worth noting,", "In addition,"],
  },
};

export function slideNarration(slide: Slide, index: number, total: number, lang: Lang = "id"): string {
  const L = T[lang];
  const title = (slide.title || "").replace(/\s+/g, " ").trim();
  const bullets = (slide.bullets || []).map((b) => b.text).filter(Boolean);
  const parts: string[] = [];

  switch (slide.layout) {
    case "cover":
      parts.push(L.cover(title.replace(/\.$/, "")));
      if (slide.subtitle) parts.push(truncate(slide.subtitle, 160));
      break;
    case "agenda":
      parts.push(L.agenda(bullets.length));
      parts.push(
        lang === "id"
          ? `Kita mulai dari ${bullets.slice(0, 3).join(", ")}.`
          : `We start with ${bullets.slice(0, 3).join(", ")}.`
      );
      break;
    case "stats":
      parts.push(L.stats());
      parts.push(
        bullets.length
          ? (lang === "id"
              ? `Antara lain ${slide.bullets
                  .slice(0, 3)
                  .map((b) => `${b.metric} untuk ${b.text}`)
                  .join("; ")}.`
              : slide.bullets
                  .slice(0, 3)
                  .map((b) => `${b.metric} for ${b.text}`)
                  .join("; ") + ".")
          : ""
      );
      break;
    case "chart":
      parts.push(L.chart());
      if (slide.chart) {
        const top = [...slide.chart.values]
          .map((v, i) => ({ v, l: slide.chart!.labels[i] }))
          .sort((a, b) => b.v - a.v)[0];
        if (top) {
          parts.push(
            lang === "id"
              ? `Nilai tertinggi ada pada ${top.l} dengan ${top.v}${slide.chart.unit || ""}.`
              : `The highest value is ${top.l} at ${top.v}${slide.chart.unit || ""}.`
          );
        }
      }
      break;
    case "quote":
      parts.push(L.quote());
      parts.push(`"${truncate(title, 200)}"`);
      break;
    case "compare":
      parts.push(L.compare());
      if (bullets[0]) parts.push(lang === "id" ? `Di satu sisi, ${bullets[0]}` : `On one hand, ${bullets[0]}`);
      if (bullets[1]) parts.push(lang === "id" ? `Di sisi lain, ${bullets[1]}` : `On the other hand, ${bullets[1]}`);
      break;
    case "timeline":
      parts.push(L.timeline());
      parts.push(bullets.map((b, i) => `${i + 1}. ${b}`).join(". "));
      break;
    case "closing":
      parts.push(L.closing(title.toLowerCase()));
      break;
    default: {
      if (title) parts.push(`${title}.`);
      bullets.slice(0, 4).forEach((b, i) => {
        const pref = i === 0 ? "" : L.transition[i % L.transition.length] + " ";
        parts.push(pref + b.replace(/\.$/, "") + ".");
      });
    }
  }

  if (!parts.filter(Boolean).length && slide.notes) parts.push(slide.notes);
  return parts.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
}

export function fullScript(slides: Slide[], lang: Lang = "id") {
  return slides
    .map((s, i) => slideNarration(s, i, slides.length, lang))
    .filter(Boolean)
    .join("\n\n");
}

/** Estimasi durasi baca berdasarkan jumlah kata (≈150 kata/menit) */
export function speechDuration(text: string, wpm = 150) {
  const clean = (text || "")
    .replace(/[*_#`>|~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = clean.split(" ").filter(Boolean).length;
  return Math.max(3, (words / wpm) * 60);
}

/** Bagi narasi jadi potongan caption (maks 2 baris) */
export function captionChunks(text: string, max = 130): string[] {
  // beri toleransi: fungsi ini dipakai untuk caption, bukan untuk TTS
  max = Math.max(80, max);
  const sents = (text || "").match(/[^.!?]+[.!?]*/g) || [];
  const out: string[] = [];
  let cur = "";
  for (const s of sents) {
    const t = s.trim();
    if (!t) continue;
    if ((cur + " " + t).trim().length > max && cur) {
      out.push(cur.trim());
      cur = t;
    } else {
      cur = (cur + " " + t).trim();
    }
  }
  if (cur) out.push(cur.trim());
  return out;
}
