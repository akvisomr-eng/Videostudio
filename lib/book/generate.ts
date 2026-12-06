"use client";

/**
 * Generator Buku Pelajaran Video.
 *
 * Masukan: teks materi (hasil ekstraksi PDF/URL/dokumen). Keluaran: `Book`
 * berisi halaman-halaman pelajaran + slide 16:9 untuk video tiap halaman.
 *
 * Aturan penyusunan (dipilih agar buku terasa seperti buku pelajaran, bukan
 * presentasi bisnis):
 *  - satu BAGIAN dokumen -> satu BAB, dipecah jadi beberapa halaman bila panjang;
 *  - tiap halaman dibatasi jumlah poin & kata agar siswa bisa membaca sambil
 *    mendengarkan video (maks 4 poin, narasi ≤ ±24 detik);
 *  - tiap bab diakhiri halaman LATIHAN berisi pertanyaan yang diambil dari
 *    kalimat materi (bukan pertanyaan acak);
 *  - setelah semua bab: RINGKASAN berisi poin kunci, lalu PENUTUP.
 *
 * Tidak ada panggilan jaringan: generator ini murni dan hasilnya bisa diuji.
 */

import { cleanText, paragraphs, sentenceCase, sentences, splitSections, titleCase, truncate } from "../engine";
import { normalizeForSpeech } from "../speech";
import { slideNarration } from "../narasi";
import { composeSlide } from "./compose";
import { suggestMotion } from "./motion";
import type { AvatarConfig, Slide, Theme } from "../types";
import type { Book, BookPage, BookPoint, BookQuestion, BookPageKind, BookSettings } from "./types";

export type BookOptions = {
  title?: string;
  subtitle?: string;
  subject?: string;
  level?: string;
  language?: "id" | "en";
  theme: Theme;
  avatar: AvatarConfig;
  sourceName?: string;
  /** maksimum halaman materi per bab (default 3) */
  pagesPerChapter?: number;
  /** sertakan halaman latihan di akhir tiap bab (default true) */
  exercises?: boolean;
  /** sertakan halaman daftar isi (default true) */
  toc?: boolean;
  /** identitas buku (instansi, penyusun, kode, tujuan pembelajaran) */
  settings?: BookSettings;
};

/** Batas praktis satu halaman buku: 4 poin, narasi ±24 detik. */
const MAX_POINTS = 4;
const MAX_BODY_WORDS = 120;
const MAX_NARRATION_WORDS = 62;

/**
 * Jenjang yang belum bisa membaca teks panjang: TK/PAUD dan kelas awal SD.
 * Buku untuk jenjang ini memakai halaman lebih ringkas (3 poin), narasi lebih
 * pendek (±40 kata), dan latihan yang menunjuk benda nyata — bukan istilah
 * abstrak.
 */
export function isEarlyLevel(level?: string): boolean {
  const l = (level || "").toLowerCase();
  if (!l) return false;
  if (/\btk\b|paud|playgroup|prasekolah|preschool|kindergarten|tk\s*\/|\/\s*tk/.test(l)) return true;
  if (/kelas\s*[123]\b|grade\s*[123]\b|tahun\s*[1-3]\b/.test(l) && /sd|sekolah dasar|elementary|primary/.test(l)) return true;
  return /^sd\s*kelas\s*1\s*[–-]\s*3/.test(l);
}

/**
 * Jenjang dalam bentuk yang enak diucapkan. `normalizeForSpeech` mengubah
 * "–" jadi koma, sehingga "SD kelas 1–3" terbaca "SD kelas 1, 3" — salah.
 * Di sini rentang diubah menjadi kata: "SD kelas 1 sampai 3", "TK atau PAUD".
 */
export function spokenLevel(level?: string): string | undefined {
  if (!level) return undefined;
  return level
    .replace(/\s*[–—]\s*/g, " sampai ")
    .replace(/\s*\/\s*/g, " atau ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Batas satu halaman untuk jenjang tertentu. */
export function pageLimits(level?: string) {
  const early = isEarlyLevel(level);
  return {
    early,
    maxPoints: early ? 3 : MAX_POINTS,
    maxNarrationWords: early ? 42 : MAX_NARRATION_WORDS,
    maxBodyWords: early ? 80 : MAX_BODY_WORDS,
  };
}

const COPY = {
  id: {
    toc: "Daftar Isi",
    tocLead: (n: number, ch: number) => `Buku ini terdiri dari ${ch} bab dan ${n} halaman. Mari kita pelajari bersama, halaman demi halaman.`,
    tocLeadMore: (n: number, ch: number, shown: number) =>
      `Buku ini terdiri dari ${ch} bab dan ${n} halaman. Di halaman ini kita lihat ${shown} bab pertama; sisanya menyusul di daftar isi lanjutan.`,
    chapter: (i: number) => `Bab ${i}`,
    exercise: (n: number) => `Latihan Bab ${n}`,
    exerciseLead: (n: number) => `Sekarang kita masuk ke latihan. Ada ${n} pertanyaan untuk menguji pemahaman kalian pada bab ini.`,
    exerciseItem: (i: number, q: string) => `Pertanyaan ${i}. ${q}`,
    exerciseHint: "Kerjakan di buku tulis, lalu bandingkan dengan penjelasan pada video bab ini.",
    summary: "Ringkasan",
    summaryLead: "Mari kita rangkum poin-poin penting dari seluruh bab.",
    closing: "Sampai Jumpa",
    closingLead: "Kita sudah menyelesaikan seluruh buku. Terima kasih sudah belajar bersama. Sampai jumpa di pelajaran berikutnya.",
    pageIntro: (title: string) => `Mari kita pelajari ${title}.`,
    pageIntroEarly: (title: string) => `Ayo belajar ${title}!`,
    pageNext: "Selanjutnya, ",
    coverLeadEarly: (t: string, l?: string) => `Halo teman-teman! Ini buku ${t}${l ? ` untuk ${l}` : ""}. Kita belajar sambil menonton, ya!`,
    closingLeadEarly: "Kita sudah selesai belajar hari ini. Hebat sekali! Sampai jumpa lagi, ya.",
    exerciseLeadEarly: (n: number) => `Ayo kita main tebak-tebakan. Ada ${n} pertanyaan seru untuk teman-teman.`,
    exerciseHintEarly: "Jawab sambil menunjuk benda yang ada di rumahmu, ya.",
    exerciseItemEarly: (i: number, q: string) => `Soal ${i}. ${q}`,
    coverLead: (t: string, l?: string) => `Selamat datang di buku pelajaran ${t}${l ? ` untuk ${l}` : ""}. Kita akan belajar langkah demi langkah.`,
  },
  en: {
    toc: "Table of Contents",
    tocLead: (n: number, ch: number) => `This book has ${ch} chapters and ${n} pages. Let's go through them page by page.`,
    tocLeadMore: (n: number, ch: number, shown: number) =>
      `This book has ${ch} chapters and ${n} pages. Here we see the first ${shown}; the rest continue on the next contents page.`,
    chapter: (i: number) => `Chapter ${i}`,
    exercise: (n: number) => `Chapter ${n} Practice`,
    exerciseLead: (n: number) => `Let's move to practice. There are ${n} questions to check your understanding of this chapter.`,
    exerciseItem: (i: number, q: string) => `Question ${i}. ${q}`,
    exerciseHint: "Work it out in your notebook, then compare with the video explanation.",
    summary: "Summary",
    summaryLead: "Let's summarise the key points from every chapter.",
    closing: "See You",
    closingLead: "We have finished the whole book. Thank you for learning with me. See you in the next lesson.",
    pageIntro: (title: string) => `Let's learn about ${title}.`,
    pageIntroEarly: (title: string) => `Let's learn ${title} together!`,
    pageNext: "Next, ",
    coverLeadEarly: (t: string, l?: string) => `Hello friends! This is our book about ${t}${l ? ` for ${l}` : ""}. Let's learn by watching together!`,
    closingLeadEarly: "We have finished learning today. Well done! See you next time.",
    exerciseLeadEarly: (n: number) => `Let's play a guessing game. There are ${n} fun questions for you.`,
    exerciseHintEarly: "Answer while pointing at something you can see at home.",
    exerciseItemEarly: (i: number, q: string) => `Question ${i}. ${q}`,
    coverLead: (t: string, l?: string) => `Welcome to the ${t} textbook${l ? ` for ${l}` : ""}. We will learn it step by step.`,
  },
};

/**
 * Buang label bab dari judul ("BAB 1", "Chapter 2.", "Unit 3 —", "1.2 ") supaya
 * nama bab tidak menjadi "Bab 1 — BAB 1 PENDAHULUAN".
 */
export function stripChapterLabel(heading: string): string {
  return heading
    .replace(/^(bab|chapter|unit|bagian|part)\s*[\dIVX]+\s*[.:\-–—]?\s*/i, "")
    .replace(/^\d+(\.\d+)*[).:\-–—]?\s*/, "")
    .trim();
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 28) || "halaman";

/** Pecah satu bagian dokumen menjadi beberapa halaman materi. */
function splitIntoPages(body: string, maxPages: number, maxWords = MAX_BODY_WORDS): string[] {
  const paras = paragraphs(body).filter((p) => p.trim().length > 30);
  if (!paras.length) return [body];
  // kelompokkan paragraf sampai kira-kira 110 kata per halaman
  const groups: string[] = [];
  let cur: string[] = [];
  let words = 0;
  for (const p of paras) {
    const w = p.split(/\s+/).length;
    if (words + w > maxWords && cur.length) {
      groups.push(cur.join("\n\n"));
      cur = [];
      words = 0;
    }
    cur.push(p);
    words += w;
    if (groups.length >= maxPages - 1) break;
  }
  if (cur.length) groups.push(cur.join("\n\n"));
  return groups.slice(0, Math.max(1, maxPages));
}

/** Ambil poin-poin penting: kalimat bermakna, utamakan yang punya angka/istilah. */
function pointsFrom(body: string, maxPoints = MAX_POINTS): BookPoint[] {
  const sents = sentences(body).filter((s) => s.trim().length > 28);
  const scored = sents.map((s, i) => {
    let score = 1;
    if (/\d/.test(s)) score += 1.4; // kalimat berangka biasanya fakta kunci
    if (/(adalah|merupakan|yaitu|disebut|berfungsi|terdiri|because|is a|are|consists)/i.test(s)) score += 1;
    if (i < 2) score += 0.5; // kalimat awal paragraf biasanya inti
    return { s: s.replace(/\s+/g, " ").trim(), score };
  });
  scored.sort((a, b) => b.score - a.score);

  const picked: BookPoint[] = [];
  for (const { s } of scored) {
    if (picked.length >= maxPoints) break;
    // hindari poin yang isinya mengulang poin sebelumnya
    if (picked.some((p) => p.text.slice(0, 32).toLowerCase() === s.slice(0, 32).toLowerCase())) continue;
    picked.push({ text: truncate(s, 150) });
  }
  if (!picked.length) {
    const first = sents[0] || paragraphs(body)[0] || "";
    if (first.trim()) picked.push({ text: truncate(first.replace(/\s+/g, " ").trim(), 150) });
  }
  return picked;
}

/** Susun pertanyaan latihan dari kalimat materi (menggantikan istilah kunci). */
/** Kata umum yang tidak layak jadi kata kunci soal. */
const KEY_STOP = new Set([
  "adalah","merupakan","sehingga","sedangkan","terhadap","setiap","sekitar","dalam","dengan","untuk",
  "tumbuhan","manusia","hewan","proses","secara","karena","tetapi","namun","apabila","seperti","antara",
  "their","there","these","those","which","while","about","would","could","should","because","where",
  // kata umum yang membuat soal terasa kosong: "Apa itu topik?" tidak membantu
  "bagian","topik","materi","contoh","siswa","murid","pembelajaran","halaman","bab","unit","pelajaran",
  "belajar","kalimat","jawaban","berikut","tersebut","bahwa","sesuai","penting","beberapa","banyak",
]);

/** Kata kerja/imbuhan yang hampir pasti bukan istilah kunci. */
const KEY_VERB = /^(ber|me|mem|men|meng|meny|di|ter|pe|per|ke)[a-z]{3,}$/;

function keyWordOf(sentence: string): string | undefined {
  // 0) definisi eksplisit: "Energi adalah ..." → istilahnya "Energi"
  const def = sentence.match(
    /^\s*([\p{Lu}][\p{L}\p{N}\- ]{2,38}?)\s+(?:adalah|merupakan|yaitu|ialah|is|are|refers to)\b/u
  );
  if (def) {
    const term = def[1].split(/\s+/).slice(-3).join(" ").trim();
    if (term.length >= 4 && !KEY_STOP.has(term.toLowerCase())) return term;
  }
  const words = sentence.split(/\s+/);
  // 1) istilah berhuruf besar di TENGAH kalimat hanya dipakai bila tidak ada
  // kata biasa yang layak — dulu "… konsumsi listrik Indonesia naik …" jadi
  // soal "Apa itu Indonesia?".
  const midCap = words.slice(1)
    .map((w) => w.replace(/[^\p{L}\p{N}-]/gu, ""))
    .find((w) => w.length >= 5 && /^[A-Z]/.test(w) && !KEY_STOP.has(w.toLowerCase()));
  // 2) kata terpanjang yang bukan kata umum
  // 3) kata biasa (huruf kecil) didahulukan daripada nama diri: soal seperti
  // "Apa itu Indonesia?" tidak masuk akal, sedangkan "Apa itu konsumsi?" masih.
  const clean = words.map((w) => w.replace(/[^\p{L}\p{N}-]/gu, "")).filter(Boolean);
  const candidates = clean
    .filter((w) => w.length >= 5 && !KEY_STOP.has(w.toLowerCase()) && !KEY_VERB.test(w.toLowerCase()))
    .sort((a, b) => {
      const aLower = /^[a-z]/.test(a) ? 0 : 1;
      const bLower = /^[a-z]/.test(b) ? 0 : 1;
      return aLower - bLower || b.length - a.length;
    });
  return candidates[0] || midCap || clean.find((w) => w.length >= 5);
}

function questionsFrom(points: BookPoint[], title: string, lang: "id" | "en", early = false): BookQuestion[] {
  // Jenjang TK/PAUD: pertanyaan harus bisa dijawab dengan menunjuk/menyebut
  // benda nyata. "Apa itu fotosintesis?" tidak masuk akal untuk usia 4 tahun,
  // jadi dipakai pola "Sebutkan benda ..." + ajakan mengamati.
  if (early) return earlyQuestions(points, title, lang);
  const out: BookQuestion[] = [];
  // Soal dengan kata kunci yang sama akan tampil identik ("Apa itu contoh?"
  // tiga kali) bila poin-poin memakai istilah serupa. Kata kunci yang sudah
  // dipakai dicatat, lalu dipilih kandidat berikutnya dari kalimat itu.
  const used = new Set<string>();
  for (const p of points.slice(0, 3)) {
    const s = p.text;
    // kata terpanjang biasanya istilah inti — dipakai sebagai kata kunci & sasaran soal
    let key = keyWordOf(s);
    if (key && used.has(key.toLowerCase())) {
      const alt = s
        .split(/\s+/)
        .map((w) => w.replace(/[^\p{L}\p{N}-]/gu, ""))
        .filter((w) => w.length >= 5 && !KEY_STOP.has(w.toLowerCase()) && !KEY_VERB.test(w.toLowerCase()) && !used.has(w.toLowerCase()))
        .sort((a, b) => b.length - a.length)[0];
      key = alt || key;
    }
    if (key) used.add(key.toLowerCase());
    const words = s
      .split(/\s+/)
      .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
      .filter((w) => w.length >= 5 && !KEY_STOP.has(w.toLowerCase()))
      .sort((a, b) => b.length - a.length);
    // Bila kalimat tidak punya istilah kunci yang layak, jangan bertanya
    // "Apa itu 'topik'?" — minta siswa menjelaskan kalimatnya sendiri.
    // Pertanyaan "Apa itu …?" hanya masuk akal bila kalimatnya memang
    // mendefinisikan istilah tersebut ("Energi adalah …"). Untuk kalimat biasa,
    // pemahaman diuji dengan "mengapa/bagaimana" atas kalimat itu sendiri.
    const defines = /\b(adalah|merupakan|ialah|yaitu|is|are|refers to)\b/i.test(s);
    const question = key && defines
      ? lang === "id"
        ? `Apa itu "${key}"? Jelaskan dengan kalimatmu sendiri.`
        : `What is "${key}"? Explain in your own words.`
      : lang === "id"
        ? `Jelaskan dengan bahasamu sendiri: "${truncate(s, 90)}"`
        : `Explain in your own words: "${truncate(s, 90)}"`;
    if (out.some((q) => q.question === question)) continue;
    out.push({
      question,
      hint: words.length > 1 ? (lang === "id" ? `Kata kunci: ${words.slice(0, 3).join(", ")}` : `Key words: ${words.slice(0, 3).join(", ")}`) : undefined,
    });
  }
  if (!out.length) {
    out.push({
      question:
        lang === "id"
          ? `Apa hal terpenting yang kamu pelajari dari bagian "${title}"?`
          : `What is the most important thing you learned from "${title}"?`,
    });
  }
  // satu pertanyaan penerapan supaya tidak hanya hafalan
  out.push({
    question:
      lang === "id"
        ? `Beri satu contoh penerapan materi "${truncate(title, 60)}" dalam kehidupan sehari-hari.`
        : `Give one real-life example of "${truncate(title, 60)}".`,
  });
  return out.slice(0, 4);
}

/** Soal jenjang TK/PAUD: singkat, konkret, bisa dijawab dengan mengamati. */
function earlyQuestions(points: BookPoint[], title: string, lang: "id" | "en"): BookQuestion[] {
  const topic = truncate(title, 40).toLowerCase();
  const picks: BookQuestion[] = [];
  for (const p of points.slice(0, 2)) {
    const key = keyWordOf(p.text);
    if (!key) continue;
    picks.push({
      question:
        lang === "id"
          ? `Coba sebutkan satu benda yang berhubungan dengan ${key.toLowerCase()}.`
          : `Can you name one thing that has to do with ${key.toLowerCase()}?`,
      hint: lang === "id" ? "Lihat sekelilingmu, lalu tunjuk bendanya." : "Look around you, then point at it.",
    });
  }
  picks.push({
    question:
      lang === "id"
        ? `Apa yang kamu lihat saat belajar tentang ${topic}?`
        : `What did you see while learning about ${topic}?`,
    hint: lang === "id" ? "Boleh dijawab dengan satu kata." : "One word is enough.",
  });
  picks.push({
    question:
      lang === "id"
        ? `Ayo tirukan suara atau gerakan yang ada di video tadi!`
        : `Let's copy a sound or movement from the video!`,
    hint: lang === "id" ? "Lakukan bersama orang tua atau guru." : "Do it with a grown-up.",
  });
  return picks.slice(0, 3);
}

/** Potong di batas kalimat terdekat agar kalimat tidak terbelah di tengah. */
function capWords(text: string, max: number): string {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= max) return text;
  const cut = words.slice(0, max).join(" ");
  const stop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("? "), cut.lastIndexOf("! "));
  return stop > 40 ? cut.slice(0, stop + 1) : cut;
}

/** Naskah video satu halaman: pembuka + judul + poin (diencerkan agar enak didengar). */
function narrationFor(page: {
  kind: BookPageKind;
  title: string;
  points: BookPoint[];
  body: string[];
  lang: "id" | "en";
  chapterNo?: number;
  questions?: BookQuestion[];
  early?: boolean;
  maxWords?: number;
}): string {
  const L = COPY[page.lang];
  const early = !!page.early;
  const maxWords = page.maxWords ?? MAX_NARRATION_WORDS;
  if (page.kind === "sampul") return "";
  if (page.kind === "latihan") {
    const qs = page.questions || [];
    const raw = [
      early ? L.exerciseLeadEarly(qs.length) : L.exerciseLead(qs.length),
      ...qs.map((q, i) => (early ? L.exerciseItemEarly(i + 1, q.question) : L.exerciseItem(i + 1, q.question))),
      early ? L.exerciseHintEarly : L.exerciseHint,
    ].join(" ");
    return normalizeForSpeech(capWords(raw, maxWords), page.lang);
  }
  const parts: string[] = [];
  const title = page.title.replace(/\.$/, "");
  parts.push(early ? L.pageIntroEarly(title) : L.pageIntro(title));
  for (const p of page.points) parts.push(p.text.replace(/\s+/g, " ").trim());
  const text = parts.join(" ");
  // jaga agar narasi tidak melebihi batas kata: potong di batas kalimat
  return normalizeForSpeech(capWords(text, maxWords), page.lang);
}

/** Buat slide 16:9 untuk satu halaman. */
function slideFor(page: Omit<BookPage, "slide">, index: number, total: number): Slide {
  const bullets = page.points.map((p) => ({ text: p.text }));
  const base = {
    id: `bk_${page.id}`,
    position: index,
    title: page.title,
    subtitle: page.subtitle ?? null,
    bullets,
    notes: page.narration,
    duration_sec: page.durationSec,
    chart: null,
    image_url: null,
    image_prompt: null,
  };

  switch (page.kind) {
    case "sampul":
      return { ...base, layout: "cover", bullets: [] };
    case "daftar-isi":
      // badge agenda sudah bernomor; jangan beri nomor lagi di teks
      return { ...base, layout: "agenda", bullets: page.points.map((p) => ({ text: p.text })) };
    case "latihan":
      // badge kartu sudah menampilkan nomor, jadi teks soal tidak diberi nomor lagi
      return { ...base, layout: "bullets", bullets: (page.questions || []).map((q) => ({ text: q.question })) };
    case "ringkasan":
      return { ...base, layout: "bullets" };
    case "penutup":
      return { ...base, layout: "closing", bullets: [] };
    default:
      return { ...base, layout: "bullets" };
  }
}

export function generateBook(text: string, opts: BookOptions): Book {
  const lang = opts.language || "id";
  const L = COPY[lang];
  const lim = pageLimits(opts.level);
  const maxPages = Math.max(1, opts.pagesPerChapter ?? (lim.early ? 2 : 3));
  const clean = cleanText(text);
  // "BAB 1 ..." pada satu baris dengan isinya: tanpa ini judul raksasa seperti
  // "BAB 1 KONSEP DASAR 1 Subbab 1.1 menjelaskan ..." lolos jadi judul bab.
  // Hanya pecah bila judulnya HURUF BESAR ("BAB" bukan "Bab") lalu langsung
  // disambung kalimat; judul huruf campur dibiarkan utuh agar tidak terpotong.
  // Hanya pecah bila judul ditulis HURUF BESAR lalu langsung disambung kalimat
  // ("BAB 1 KONSEP DASAR 1 Subbab 1.1 ..." → judul + isi). Judul huruf campur
  // dibiarkan utuh supaya tidak terpotong di tengah.
  const chapterWord = "(?:BAB|Bab|bab|CHAPTER|Chapter|chapter|UNIT|Unit|unit|BAGIAN|Bagian|bagian|PART|Part|part)";
  const normalized = clean.replace(
    new RegExp(
      `^(\\s*)(${chapterWord}\\s*[\\dIVX]+(?:\\s+[A-Z][A-Z0-9&'\\u2019\\-]*){0,6}(?:\\s+\\d+)?)\\s+(?=[A-Z][a-z])`,
      "gm"
    ),
    "$1$2\n"
  );
  const sections = splitSections(normalized).filter(
    (s) => s.body.trim().length > 60 || (s.heading && s.heading.trim().split(/\s+/).length <= 12)
  );

  const firstHeading = stripChapterLabel(sections.find((s) => s.heading && s.heading.length > 3)?.heading || "");
  const docTitle =
    opts.title?.trim() ||
    (firstHeading.length > 3 ? titleCase(truncate(firstHeading, 70), lang) : "") ||
    softTitle(sentences(clean)[0] || "") ||
    // kalimat pertama terlalu panjang untuk jadi judul: tetap dipakai, tapi
    // dirapikan hurufnya supaya sampul tidak berteriak HURUF BESAR
    truncate(titleCase(sentences(clean)[0] || ""), 70) ||
    (lang === "id" ? "Buku Pelajaran" : "Textbook");

  const pages: Omit<BookPage, "slide">[] = [];
  let position = 0;
  const push = (p: Omit<BookPage, "slide" | "position" | "id">) => {
    const id = `${String(position + 1).padStart(2, "0")}-${slug(p.title)}`;
    pages.push({ ...p, id, position: position++ });
  };

  // ---------- sampul ----------
  const firstSent = sentences(clean)[0] || "";
  push({
    kind: "sampul",
    title: docTitle,
    subtitle: opts.subtitle || (lang === "id" ? "Buku Pelajaran Video" : "Video Textbook"),
    body: [],
    points: [],
    narration: normalizeForSpeech(
      lim.early
        ? L.coverLeadEarly(docTitle, spokenLevel(opts.level))
        : L.coverLead(docTitle, spokenLevel(opts.level)),
      lang
    ),
    durationSec: 8,
    source: opts.sourceName,
  });

  // ---------- daftar isi ----------
  const chapters = sections.map((s, i) => ({
    no: i + 1,
    heading:
      titleCase(stripChapterLabel(s.heading), lang) ||
      (lang === "id" ? `Bagian ${i + 1}` : `Part ${i + 1}`),
    body: s.body,
  }));
  // hitung lebih dulu banyak halaman bab, supaya narasi daftar isi tidak
  // menyebut angka salah ("2 bab dan 1 halaman")
  const chunkPlan = chapters.map((ch) => splitIntoPages(ch.body, maxPages, lim.maxBodyWords));
  const chapterPages = chunkPlan.reduce(
    (n, chunks) => n + chunks.length + (opts.exercises !== false ? 1 : 0),
    0
  );
  const tocPages = opts.toc !== false && chapters.length > 1 ? Math.ceil(chapters.length / MAX_POINTS) : 0;
  const plannedTotal = 1 + tocPages + chapterPages + 2; // sampul + daftar isi + bab + ringkasan + penutup

  if (opts.toc !== false && chapters.length > 1) {
    push({
      kind: "daftar-isi",
      title: L.toc,
      body: [],
      // maksimal MAX_POINTS baris: lebih dari itu tidak terbaca di satu halaman/slide
      points: tocPoints(chapters.slice(0, MAX_POINTS), lang),
      narration: normalizeForSpeech(
        chapters.length > MAX_POINTS
          ? L.tocLeadMore(plannedTotal, chapters.length, MAX_POINTS)
          : L.tocLead(plannedTotal, chapters.length),
        lang
      ),
      durationSec: 8,
    });
  }

  // Sisa bab yang tidak muat di halaman pertama daftar isi.
  // Dulu hanya SATU halaman lanjutan yang dibuat, sehingga buku dengan lebih
  // dari 8 bab kehilangan daftar isi untuk bab-bab terakhir. Sekarang diulang
  // sampai semua bab tercantum.
  if (opts.toc !== false && chapters.length > MAX_POINTS) {
    for (let start = MAX_POINTS; start < chapters.length; start += MAX_POINTS) {
      const rest = chapters.slice(start, start + MAX_POINTS);
      const contNo = Math.floor(start / MAX_POINTS) + 1;
      push({
        kind: "daftar-isi",
        title: `${L.toc}${lang === "id" ? ` (lanjutan ${contNo - 1})` : ` (continued ${contNo - 1})`}`,
        body: [],
        points: tocPoints(rest, lang),
        narration: normalizeForSpeech(L.tocLeadMore(plannedTotal, chapters.length, rest.length), lang),
        durationSec: 8,
      });
    }
  }

  // ---------- bab (materi + latihan) ----------
  for (const [ci, ch] of chapters.entries()) {
    const chunkPages = chunkPlan[ci];
    chunkPages.forEach((chunk, pi) => {
      const chapterName = `${L.chapter(ch.no)} — ${truncate(ch.heading, 48)}`;
      const pageTitle = pi === 0 ? truncate(ch.heading, 70) : `${truncate(ch.heading, 48)} (lanjutan ${pi})`;
      const points = pointsFrom(chunk, lim.maxPoints);
      const paras = paragraphs(chunk).slice(0, 2).map((p) => truncate(p.replace(/\s+/g, " ").trim(), 420));
      // subjudul hanya dipakai bila tidak mengulang poin pertama (dulu teks yang
      // sama muncul dua kali: sekali sebagai subjudul, sekali sebagai kartu poin)
      const lead = pi === 0 ? truncate(firstSentOf(chunk), 110) : undefined;
      const subtitle = lead && !points.some((p) => sameish(p.text, lead)) ? lead : undefined;
      const narration = narrationFor({
        kind: "materi",
        title: pageTitle,
        points,
        body: paras,
        lang,
        early: lim.early,
        maxWords: lim.maxNarrationWords,
      });
      push({
        kind: "materi",
        chapter: chapterName,
        title: pageTitle,
        subtitle,
        body: paras,
        points,
        narration,
        durationSec: Math.max(10, Math.ceil((narration.split(/\s+/).length / 150) * 60) + 5),
      });
    });

    if (opts.exercises !== false) {
      const all = chunkPages.flatMap((c) => pointsFrom(c, lim.maxPoints));
      const questions = questionsFrom(all, ch.heading, lang, lim.early);
      const title = `${L.exercise(ch.no)}`;
      push({
        kind: "latihan",
        chapter: `${L.chapter(ch.no)} — ${truncate(ch.heading, 48)}`,
        title,
        body: [],
        points: [],
        questions,
        narration: narrationFor({
          kind: "latihan",
          title,
          points: [],
          body: [],
          lang,
          questions,
          early: lim.early,
          maxWords: lim.maxNarrationWords,
        }),
        durationSec: Math.max(12, Math.ceil((questions.length * 4.2) + 6)),
      });
    }
  }

  // ---------- ringkasan ----------
  const keyPoints = allPoints(pages).slice(0, lim.maxPoints);
  if (keyPoints.length) {
    const narration = normalizeForSpeech(
      capWords(`${L.summaryLead} ${keyPoints.map((p) => p.text).join(" ")}`, lim.maxNarrationWords),
      lang
    );
    push({
      kind: "ringkasan",
      title: L.summary,
      body: [],
      points: keyPoints,
      narration,
      durationSec: Math.max(10, Math.ceil((narration.split(/\s+/).length / 150) * 60) + 5),
    });
  }

  // ---------- penutup ----------
  push({
    kind: "penutup",
    title: L.closing,
    subtitle: docTitle,
    body: [],
    points: [],
    narration: normalizeForSpeech(lim.early ? L.closingLeadEarly : L.closingLead, lang),
    durationSec: 7,
  });

  const complete: BookPage[] = pages.map((p, i) => ({
    ...p,
    // setiap halaman langsung punya gerakan yang masuk akal; editor boleh
    // mengganti atau mematikannya per halaman.
    motion: p.motion || suggestMotion(p.kind, !!p.image?.url),
    slide: composeSlide({ ...(p as BookPage), motion: p.motion || suggestMotion(p.kind, !!p.image?.url) }, i),
  }));

  return {
    id: `book_${Date.now().toString(36)}`,
    title: docTitle,
    subtitle: opts.subtitle,
    subject: opts.subject,
    level: opts.level,
    language: lang,
    theme: opts.theme,
    avatar: opts.avatar,
    pages: complete,
    createdAt: new Date().toISOString(),
    version: 2,
    sourceName: opts.sourceName,
    settings: opts.settings,
    revisions: [{ at: new Date().toISOString(), what: "dibuat dari materi sumber" }],
  };
}

/**
 * Judul cadangan dari kalimat pertama. Kalimat panjang bukan judul yang baik,
 * jadi hanya dipakai bila pendek; kalimat HURUF BESAR dirapikan dulu.
 */
function softTitle(raw: string, max = 72): string {
  const s = (raw || "").replace(/\s+/g, " ").replace(/[.!?]+$/, "").trim();
  if (!s || s.length > max + 20) return "";
  const letters = s.replace(/[^A-Za-z]/g, "");
  const loud = letters.length > 8 && s.replace(/[^A-Z]/g, "").length / letters.length > 0.7;
  const tidy = loud ? titleCase(s) : sentenceCase(s);
  return truncate(tidy, max);
}

/** Dua teks dianggap sama bila 40 karakter pertamanya identik (abaikan tanda baca). */
function sameish(a: string, b: string): boolean {
  const norm = (t: string) =>
    t
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 40);
  const na = norm(a);
  return na.length > 12 && na === norm(b);
}

/** Satu baris daftar isi per bab, maksimum `MAX_POINTS` baris (batas keterbacaan). */
function tocPoints(chapters: { no: number; heading: string }[], lang: "id" | "en"): BookPoint[] {
  return chapters.slice(0, MAX_POINTS).map((c) => ({
    text: `${COPY[lang].chapter(c.no)} — ${truncate(c.heading, 60)}`,
  }));
}

function firstSentOf(text: string) {
  return (sentences(text)[0] || "").replace(/\s+/g, " ").trim();
}

function allPoints(pages: Omit<BookPage, "slide">[]): BookPoint[] {
  const out: BookPoint[] = [];
  for (const p of pages) {
    if (p.kind !== "materi") continue;
    for (const pt of p.points) {
      const t = pt.text.slice(0, 32).toLowerCase();
      if (out.some((o) => o.text.slice(0, 32).toLowerCase() === t)) continue;
      out.push(pt);
    }
  }
  return out;
}

/** Narasi versi `slideNarration` — dipakai bila pengguna ingin gaya presentasi. */
export function pageNarrationAsSlide(page: BookPage, index: number, total: number, lang: "id" | "en") {
  return slideNarration(page.slide, index, total, lang);
}
