"use client";

/**
 * Multi-agent untuk BUKU PELAJARAN VIDEO.
 *
 * Bedanya dengan alur presentasi (lib/agents): di buku, satu halaman harus
 * utuh. Guru tidak boleh menemukan kalimat yang terputus, poin yang hilang, atau
 * narasi yang berhenti di tengah karena halaman berganti. Karena itu agen di
 * sini bekerja pada tingkat SCENE:
 *
 *  naskah-buku   → menulis naskah dari ISI halaman (judul + poin + soal)
 *  scene         → memecah halaman yang terlalu padat menjadi beberapa scene,
 *                  pada batas kalimat/poin — tidak pernah di tengah kalimat
 *  suara-buku    → menghitung durasi bicara nyata per naskah (+ jeda)
 *  sinkron       → menetapkan durasi halaman = durasi bicara + ekor, dan
 *                  menandai scene yang masih terlalu panjang untuk dipecah lagi
 *  penjaga-buku  → memeriksa potongan teks/suara/video, memberi temuan yang
 *                  bisa diterapkan pengguna (bukan mengubah diam-diam)
 *
 * Semua fungsi di sini murni terhadap input dan tidak menyentuh React/DOM, jadi
 * bisa diuji di Node (lihat scripts/check-book-agents.mjs).
 */

import type { Book, BookPage, BookPoint, BookPageKind, BookQuestion } from "../book/types";
import { BOOK_KIND_LABEL } from "../book/types";
import { narrationForPage, isEarlyLevel, capWords } from "../book/narrate";
import { estimateSpeechDuration, estimateExerciseDuration, speechSeconds } from "../book/timing";
import { composeSlide } from "../book/compose";
import { neededSlideSeconds } from "../playback";
import { sanitizeHotspots, spreadCues } from "../book/hotspot";

export type BookAgentId = "naskah-buku" | "scene" | "suara-buku" | "sinkron" | "interaktif" | "penjaga-buku";

export type BookFinding = {
  agent: BookAgentId;
  severity: "info" | "peringatan" | "masalah";
  pageId?: string;
  /** urutan tampil halaman (1-based) untuk UI manusia */
  pageNo?: number;
  message: string;
  fixLabel?: string;
  /** perbaikan dijalankan pada salinan buku; tidak pernah otomatis */
  fix?: (book: Book) => Book;
};

export type BookAgentOptions = {
  /** maksimum kata per scene (bawaan mengikuti jenjang) */
  maxWords?: number;
  /** maksimum detik per scene sebelum dipecah */
  maxSeconds?: number;
  /** target minimum detik per scene agar tidak terasa berkedip */
  minSeconds?: number;
  /** pecah scene otomatis (bawaan true) */
  autoSplit?: boolean;
  language?: "id" | "en";
  level?: string;
};

export type BookAgentResult = {
  book: Book;
  findings: BookFinding[];
  log: { agent: BookAgentId; message: string; detail?: string }[];
  stats: { pages: number; before: number; splits: number; totalSec: number; words: number };
};

/** satu sumber dengan editor & generator (lib/book/narrate.ts) */
const EARLY = (level?: string) => isEarlyLevel(level);

/* ------------------------------------------------------------------ */
/* util                                                               */
/* ------------------------------------------------------------------ */

const wordCount = (s: string) => (s || "").split(/\s+/).filter(Boolean).length;

function cloneBook(book: Book): Book {
  return {
    ...book,
    pages: book.pages.map((p) => ({ ...p, points: p.points.map((x) => ({ ...x })), body: [...p.body], questions: p.questions?.map((q) => ({ ...q })) })),
  };
}

/** Indeks halaman yang tampil (menghormati `hidden`). */
function shownIndexes(book: Book): number[] {
  return book.pages.map((p, i) => (!p.hidden ? i : -1)).filter((i) => i >= 0);
}

/**
 * Pecah daftar poin menjadi kelompok yang masing-masing ≤ `maxPoints` dan
 * tidak memutus satu poin. Poin dipertahankan urutannya.
 */
export function chunkPoints(points: BookPoint[], maxPoints: number): BookPoint[][] {
  const out: BookPoint[][] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && last.length < maxPoints) last.push(p);
    else out.push([p]);
  }
  return out.length ? out : [[]];
}

/**
 * Pecah SATU halaman menjadi beberapa scene pada batas poin.
 *
 * Aturan penting (yang dulu dilanggar): kalimat tidak pernah dipotong di tengah.
 * Bila satu poin saja sudah lebih panjang dari batas, poin itu tetap utuh dan
 * dicatat sebagai temuan — lebih baik halaman agak lama daripada kalimat
 * kehilangan ekornya.
 */
export function splitPage(page: BookPage, opts: Required<Pick<BookAgentOptions, "maxWords" | "maxSeconds">> & { lang: "id" | "en" }, maxPoints: number): BookPage[] {
  // halaman latihan dipecah pada batas SOAL, bukan pada batas poin
  if (page.kind === "latihan") return splitExercise(page, opts);

  if (page.kind !== "materi" || page.points.length <= 1) return [page];

  const groups = packPoints(page.points, maxPoints, opts.maxWords, opts.maxSeconds, opts.lang);
  if (groups.length < 2) return [page];

  const baseId = page.id.replace(/-s\d+$/, "");
  // baris "Bagian 2" adalah label generik — dengan "(lanjutan)" judulnya jadi aneh.
  // Judul yang bermakna dari guru tetap dipakai apa adanya.
  const generic = /^(bagian|bab|chapter|part|halaman)\s*\d+$/i.test((page.title || "").trim());

  return groups.map((pts, gi) => {
    const title = gi === 0 ? page.title : generic ? page.title : `${page.title} (lanjutan ${gi})`;
    const draft: BookPage = {
      ...page,
      id: `${baseId}-s${gi + 1}`,
      title,
      subtitle: gi === 0 ? page.subtitle : undefined,
      points: pts,
      body: gi === 0 ? page.body : [],
    };
    const narration = narrationForPage(draft, opts.lang);
    return {
      ...draft,
      narration,
      durationSec: Math.max(8, estimateSpeechDuration(narration, opts.lang)),
    };
  });
}

/**
 * Pecah halaman latihan pada batas SOAL. Tiap soal tetap utuh (tidak ada
 * pertanyaan yang setengah terbaca), dan naskah dibangun ulang per bagian
 * sehingga pembuka "ada N pertanyaan" selalu cocok dengan jumlah soalnya.
 */
export function splitExercise(
  page: BookPage,
  opts: Required<Pick<BookAgentOptions, "maxWords" | "maxSeconds">> & { lang: "id" | "en" }
): BookPage[] {
  const qs = page.questions || [];
  // Latihan 3 soal untuk TK HARUS tetap satu halaman: pembuka + petunjuk
  // ("ada tiga pertanyaan seru") sudah memakan separuh naskah, memecahnya justru
  // membuat tiga halaman yang hampir sama. Pecah hanya bila soalnya banyak.
  if (qs.length < 4) return [page];

  // jenjang tidak tersimpan per halaman; pakai bahasa kasar: latihan pendek
  // tetap aman untuk jenjang awal karena batas kata sudah dipilih pemanggil
  const early = false;
  // Penting: ukur naskah TANPA pemotongan `capWords`. Kalau diukur dari hasil
  // `narrationForPage` yang sudah dipotong, latihan 8 soal selalu terlihat muat
  // (karena kalimatnya dibuang) — dan soal terakhir hilang dari audio.
  const rawLength = (list: BookQuestion[]) => {
    const lead = narrationForPage({ ...page, questions: [] }, opts.lang, early);
    const items = list.map((q, i) => (opts.lang === "id" ? `Pertanyaan ${i + 1}. ${q.question}` : `Question ${i + 1}. ${q.question}`));
    return `${lead} ${items.join(" ")}`.trim();
  };
  const groups: typeof qs[] = [];
  let cur: typeof qs = [];
  const minPerPart = Math.max(2, Math.ceil(qs.length / 3));
  for (const q of qs) {
    const candidate = [...cur, q];
    const raw = rawLength(candidate);
    const tooBig =
      cur.length >= minPerPart &&
      (wordCount(raw) > opts.maxWords || speechSeconds(raw, opts.lang) > opts.maxSeconds);
    if (tooBig) {
      groups.push(cur);
      cur = [q];
    } else cur = candidate;
  }
  if (cur.length) groups.push(cur);
  if (groups.length < 2) return [page];

  const baseId = page.id.replace(/-s\d+$/, "");
  return groups.map((part, gi) => {
    const draft: BookPage = {
      ...page,
      id: `${baseId}-s${gi + 1}`,
      title: gi === 0 ? page.title : `${page.title} (lanjutan ${gi})`,
      subtitle: gi === 0 ? page.subtitle : undefined,
      questions: part,
      body: gi === 0 ? page.body : [],
    };
    const narration = narrationForPage(draft, opts.lang, early);
    return {
      ...draft,
      narration,
      durationSec: Math.max(8, Math.ceil(estimateExerciseDuration(part.length)), estimateSpeechDuration(narration, opts.lang)),
    };
  });
}

/**
 * Kelompokkan poin dengan mempertimbangkan JUMLAH KATA dan PERKIRAAN DETIK,
 * bukan hanya jumlah poin. Dulu 4 poin panjang tetap dianggap satu scene karena
 * batasnya hanya hitungan poin — hasilnya naskah 30 detik di halaman 28 detik.
 *
 * Satu poin yang sendirian sudah melebihi batas TIDAK dipotong di tengah
 * kalimat; ia menjadi scene sendiri dan penjaga akan menandainya.
 */
export function packPoints(points: BookPoint[], maxPoints: number, maxWords: number, maxSeconds: number, lang: "id" | "en"): BookPoint[][] {
  const out: BookPoint[][] = [];
  let cur: BookPoint[] = [];
  const cost = (list: BookPoint[]) => {
    const text = list.map((p) => p.text).join(" ");
    return { words: wordCount(text), secs: speechSeconds(text, lang) };
  };
  for (const pt of points) {
    const candidate = [...cur, pt];
    const c = cost(candidate);
    const tooBig = cur.length > 0 && (candidate.length > maxPoints || c.words > maxWords || c.secs > maxSeconds);
    if (tooBig) {
      out.push(cur);
      cur = [pt];
    } else {
      cur = candidate;
    }
  }
  if (cur.length) out.push(cur);
  return out.length ? out : [[]];
}

/* ------------------------------------------------------------------ */
/* agen                                                               */
/* ------------------------------------------------------------------ */

/** 1. Naskah: tulis ulang naskah dari isi halaman bila kosong/tidak sinkron. */
export function naskahBuku(book: Book, level?: string): { book: Book; log: string[] } {
  const log: string[] = [];
  const early = EARLY(level || book.level);
  let rewritten = 0;

  const pages = book.pages.map((p) => {
    if (p.hidden) return p;
    const needNarration = wordCount(p.narration) < 6;
    // naskah dianggap usang bila poin yang tertulis tidak muncul di naskah
    const stalePoint = p.points.some((pt) => {
      const key = pt.text.slice(0, 24).toLowerCase().trim();
      return key.length > 12 && !p.narration.toLowerCase().includes(key);
    });
    if (!needNarration && !stalePoint) return p;
    const narration = narrationForPage(p, book.language, early);
    if (!narration) return p;
    rewritten += 1;
    return { ...p, narration, durationSec: Math.max(8, estimateSpeechDuration(narration, book.language)) };
  });

  log.push(`${rewritten} naskah ditulis ulang dari isi halaman`);
  return { book: { ...book, pages }, log };
}

/** 2. Scene: pecah halaman padat pada batas poin. */
export function sceneSplit(book: Book, opts: Required<Pick<BookAgentOptions, "maxWords" | "maxSeconds">> & { lang: "id" | "en" }): { book: Book; splits: number; log: string[] } {
  const maxPoints = EARLY(book.level) ? 3 : 4;
  const pages: BookPage[] = [];
  let splits = 0;

  for (const p of book.pages) {
    if (p.hidden) {
      pages.push(p);
      continue;
    }
    const words = wordCount(p.narration);
    const secs = speechSeconds(p.narration, book.language);
    const tooDense =
      (p.kind === "materi" && (p.points.length > maxPoints || words > opts.maxWords || secs > opts.maxSeconds)) ||
      (p.kind === "latihan" && ((p.questions || []).length > 4 || words > opts.maxWords));

    if (!tooDense) {
      pages.push(p);
      continue;
    }
    const parts = splitPage(p, opts, maxPoints);
    if (parts.length > 1) splits += parts.length - 1;
    pages.push(...parts);
  }

  // nomor urut & slide harus dibangun ulang setelah pemecahan
  const renumbered = pages.map((p, i) => ({ ...p, position: i }));
  const composed = renumbered.map((p, i) => ({ ...p, slide: composeSlide(p, i) }));
  return {
    book: { ...book, pages: composed },
    splits,
    log: [`${splits} scene baru dari pemecahan halaman padat (maks ${maxPoints} poin/scene)`],
  };
}

/** 3. Suara: durasi bicara per halaman (bukan menebak dari durasi slide). */
export function suaraBuku(book: Book): { seconds: number[]; log: string[] } {
  const seconds = book.pages.map((p) => {
    if (p.hidden) return 0;
    if (p.kind === "latihan") {
      return Math.max(estimateExerciseDuration((p.questions || []).length), estimateSpeechDuration(p.narration, book.language));
    }
    return estimateSpeechDuration(p.narration, book.language);
  });
  const total = seconds.reduce((a, b) => a + b, 0);
  const silent = seconds.filter((s) => s === 0).length;
  return {
    seconds,
    log: [
      `total ${Math.round(total)}s bicara, rata-rata ${(total / Math.max(1, book.pages.length)).toFixed(1)}s/halaman`,
      silent ? `${silent} halaman tanpa suara` : "",
    ].filter(Boolean),
  };
}

/** 4. Sinkron: durasi halaman = durasi bicara + ekor, tidak pernah lebih pendek. */
export function sinkronDurasi(book: Book, seconds: number[], tail = 1.4, minSec = 6): { book: Book; adjusted: number; log: string[] } {
  let adjusted = 0;
  const pages = book.pages.map((p, i) => {
    if (p.hidden) return p;
    // satu aturan dengan pemutaran: bicara + jeda antar kalimat + ekor
    const need = neededSlideSeconds(p.narration, minSec);
    const final = Math.max(minSec, need, Math.ceil((seconds[i] || 0) + tail));
    if (final > (p.durationSec || 0)) {
      adjusted += 1;
      return { ...p, durationSec: final };
    }
    return p;
  });
  const composed = pages.map((p, i) => ({ ...p, position: i, slide: { ...p.slide, duration_sec: p.durationSec } }));
  return {
    book: { ...book, pages: composed },
    adjusted,
    log: [`${adjusted} halaman diperpanjang agar narasi tidak terpotong`],
  };
}

/** 5. Penjaga: periksa potongan teks/suara/video dan beri temuan. */
export function penjagaBuku(
  book: Book,
  seconds: number[],
  limits: { maxWords?: number; maxSeconds?: number; maxPoints?: number } = {}
): BookFinding[] {
  const out: BookFinding[] = [];
  const shown = shownIndexes(book);
  const early = EARLY(book.level);
  const maxWords = limits.maxWords ?? (early ? 42 : 65);
  const maxSeconds = limits.maxSeconds ?? (early ? 20 : 28);
  const maxPoints = limits.maxPoints ?? (early ? 3 : 4);

  /** pecah halaman ini bila memungkinkan, lalu sinkronkan ulang durasinya */
  const canSplit = (page: BookPage) =>
    splitPage(page, { maxWords, maxSeconds, lang: book.language }, maxPoints).length > 1;
  const splitFix = (page: BookPage) => (b: Book) => {
    const target = b.pages.find((x) => x.id === page.id);
    if (!target) return b;
    const parts = splitPage(target, { maxWords, maxSeconds, lang: b.language }, maxPoints);
    if (parts.length < 2) return b;
    const idx = b.pages.findIndex((x) => x.id === page.id);
    const pages = [...b.pages.slice(0, idx), ...parts, ...b.pages.slice(idx + 1)];
    return {
      ...b,
      pages: pages.map((x, k) => {
        const need = Math.ceil(estimateSpeechDuration(x.narration, b.language) + 1.4);
        const durationSec = Math.max(6, x.durationSec || 0, need);
        return { ...x, position: k, durationSec, slide: composeSlide({ ...x, durationSec }, k) };
      }),
    };
  };

  for (const i of shown) {
    const p = book.pages[i];
    const no = shown.indexOf(i) + 1;
    const words = wordCount(p.narration);
    const sec = seconds[i] || 0;

    if (!p.title.trim()) {
      out.push({ agent: "penjaga-buku", severity: "masalah", pageId: p.id, pageNo: no, message: `Halaman ${no}: judul kosong.` });
    }
    if (words === 0) {
      out.push({
        agent: "penjaga-buku",
        severity: "masalah",
        pageId: p.id,
        pageNo: no,
        message: `Halaman ${no}: tidak ada naskah — videonya bisu.`,
        fixLabel: `Tulis naskah halaman ${no} dari isi halaman`,
        fix: (b) => ({
          ...b,
          pages: b.pages.map((x) => {
            if (x.id !== p.id) return x;
            const narration = narrationForPage(x, b.language, EARLY(b.level));
            const durationSec = Math.max(6, Math.ceil(estimateSpeechDuration(narration, b.language) + 1.4));
            return { ...x, narration, durationSec, slide: composeSlide({ ...x, narration, durationSec }, x.position) };
          }),
        }),
      });
    }
    // durasi lebih pendek dari bicara = narasi terpotong (ini keluhan utama)
    if (sec > 0 && (p.durationSec || 0) + 0.2 < sec) {
      const need = Math.ceil(sec + 1.4);
      out.push({
        agent: "penjaga-buku",
        severity: "masalah",
        pageId: p.id,
        pageNo: no,
        message: `Halaman ${no}: durasi ${p.durationSec}s < bicara ${Math.round(sec)}s — narasi akan terpotong.`,
        fixLabel: `Panjangkan halaman ${no} ke ${need}s`,
        fix: (b) => ({
          ...b,
          pages: b.pages.map((x) =>
            x.id === p.id ? { ...x, durationSec: need, slide: { ...x.slide, duration_sec: need } } : x
          ),
        }),
      });
    }
    // terlalu padat untuk satu scene
    if (words > maxWords || (p.kind === "materi" && p.points.length > maxPoints)) {
      const label = `Pecah halaman ${no} jadi beberapa scene`;
      out.push({
        agent: "penjaga-buku",
        severity: "peringatan",
        pageId: p.id,
        pageNo: no,
        message: `Halaman ${no}: ${words} kata / ${p.points.length} poin melebihi batas ${maxWords} kata / ${maxPoints} poin — siswa akan tertinggal.`,
        ...(canSplit(p) ? { fixLabel: label, fix: splitFix(p) } : {}),
      });
    } else if (words > maxWords * 0.85 || (sec > 0 && sec > maxSeconds * 0.9)) {
      out.push({
        agent: "penjaga-buku",
        severity: "info",
        pageId: p.id,
        pageNo: no,
        message: `Halaman ${no}: mendekati batas (${words}/${maxWords} kata, ${Math.round(sec)}/${maxSeconds}s). Pertimbangkan memecahnya.`,
        ...(canSplit(p) ? { fixLabel: `Pecah halaman ${no}`, fix: splitFix(p) } : {}),
      });
    }
    // Poin yang terpotong di kartu: renderer hanya memuat 3 baris per kartu,
    // jadi poin >26 kata akan berakhir dengan "…" di video.
    const long = p.points.filter((pt) => wordCount(pt.text) > 26);
    if (long.length) {
      const hasSentenceBreak = long.some((pt) => (pt.text.match(/[.!?](\s|$)/g) || []).length > 1);
      out.push({
        agent: "penjaga-buku",
        severity: "peringatan",
        pageId: p.id,
        pageNo: no,
        message: `Halaman ${no}: ${long.length} poin lebih dari 26 kata — berisiko terpotong di kartu video.`,
        ...(hasSentenceBreak
          ? {
              fixLabel: `Pecah ${long.length} poin panjang di batas kalimat`,
              fix: (b: Book) => ({
                ...b,
                pages: b.pages.map((x) => {
                  if (x.id !== p.id) return x;
                  const points = x.points.flatMap((pt) => {
                    if (wordCount(pt.text) <= 26) return [pt];
                    // pecah per kalimat; potongan tetap utuh, hanya dipisah kartu
                    const parts = pt.text.split(/(?<=[.!?])\s+/).map((t) => t.trim()).filter(Boolean);
                    return parts.length > 1 ? parts.map((t) => ({ ...pt, text: t })) : [pt];
                  });
                  const narration = narrationForPage({ ...x, points }, b.language, EARLY(b.level));
                  const durationSec = Math.max(x.durationSec || 0, neededSlideSeconds(narration, 6));
                  return { ...x, points, narration, durationSec };
                }),
              }),
            }
          : {}),
      });
    }
    if (p.kind === "latihan" && !(p.questions || []).length) {
      out.push({
        agent: "penjaga-buku",
        severity: "masalah",
        pageId: p.id,
        pageNo: no,
        message: `Halaman ${no}: halaman latihan tanpa soal.`,
        fixLabel: `Pindahkan halaman ${no} ke akhir bab (atau isi soal)`,
        fix: (b) => ({ ...b, pages: b.pages.map((x) => (x.id === p.id ? { ...x, hidden: true } : x)) }),
      });
    }
    // buku interaktif: hotspot harus punya gambar dan waktu animasi yang valid
    const hs = p.hotspots || [];
    if (hs.length && !p.image?.url) {
      out.push({
        agent: "interaktif",
        severity: "masalah",
        pageId: p.id,
        pageNo: no,
        message: `Halaman ${no}: ada ${hs.length} titik sentuh tetapi gambarnya belum ada — titik tidak akan tampil.`,
      });
    }
    if (hs.length && p.image?.url) {
      const dur = Math.max(6, p.durationSec || 8);
      const badCue = hs.filter((_, i) => {
        const cue = p.hotspotCues?.[i];
        return !Number.isFinite(cue) || (cue as number) > dur - 0.4;
      }).length;
      if (badCue) {
        out.push({
          agent: "interaktif",
          severity: "peringatan",
          pageId: p.id,
          pageNo: no,
          message: `Halaman ${no}: ${badCue} titik sentuh beranimasi di luar durasi halaman (${dur}s).`,
          fixLabel: `Sebar animasi halaman ${no}`,
          fix: (b) => ({
            ...b,
            pages: b.pages.map((x) =>
              x.id === p.id ? { ...x, hotspotCues: spreadCues(sanitizeHotspots(x.hotspots), dur) } : x
            ),
          }),
        });
      }
    }
    if (p.kind === "materi" && !p.points.length) {
      out.push({
        agent: "penjaga-buku",
        severity: "info",
        pageId: p.id,
        pageNo: no,
        message: `Halaman ${no}: belum ada poin kunci — kartu video akan kosong.`,
      });
    }
  }

  // halaman ganda berurutan dengan judul sama (sisa pemecahan yang salah)
  for (let k = 1; k < shown.length; k++) {
    const a = book.pages[shown[k - 1]];
    const b = book.pages[shown[k]];
    if (a.title.trim() && a.title.trim() === b.title.trim() && a.kind === b.kind) {
      out.push({
        agent: "penjaga-buku",
        severity: "peringatan",
        pageId: b.id,
        pageNo: k + 1,
        message: `Halaman ${k + 1} memiliki judul yang sama dengan halaman sebelumnya.`,
        fixLabel: `Beri judul lanjutan pada halaman ${k + 1}`,
        fix: (bk) => ({
          ...bk,
          pages: bk.pages.map((x) => (x.id === b.id ? { ...x, title: `${x.title} (lanjutan)` } : x)),
        }),
      });
    }
  }

  return out;
}

/**
 * 6. Interaktif: pastikan titik sentuh punya waktu animasi yang masuk akal.
 *
 * Tanpa agen ini, hotspot yang dibuat lewat editor bisa tidak pernah beranimasi
 * di video (cue kosong) atau beranimasi setelah halaman selesai (cue > durasi) —
 * fitur terlihat ada tetapi tidak bekerja.
 */
export function interaktifBuku(book: Book): { book: Book; fixed: number; log: string[] } {
  let fixed = 0;
  let added = 0;
  const pages = book.pages.map((p) => {
    // titik sentuh hanya bermakna bila ada gambar; tanpa gambar data ini
    // dibersihkan supaya tidak tersimpan sebagai fitur yang tidak bekerja
    const hotspots = p.image?.url ? sanitizeHotspots(p.hotspots) : [];
    if (!hotspots.length) {
      if (p.hotspots?.length || p.hotspotCues?.length) {
        // hotspot tanpa gambar tidak bisa digambar — bersihkan agar tidak
        // tersimpan sebagai data mati
        fixed += 1;
        return { ...p, hotspots: undefined, hotspotCues: undefined };
      }
      return p;
    }
    const dur = Math.max(6, p.durationSec || 8);
    const raw = p.hotspotCues || [];
    const needsCue = hotspots.some((_, i) => !Number.isFinite(raw[i]) || raw[i] < 0 || raw[i] > dur - 0.4);
    let cues: number[];
    if (needsCue) {
      cues = hotspots.map((_, i) => {
        const existing = raw[i];
        if (Number.isFinite(existing) && existing >= 0 && existing <= dur - 0.4) return existing;
        added += 1;
        return spreadCues(hotspots, dur)[i];
      });
      fixed += 1;
    } else {
      cues = raw.slice(0, hotspots.length);
    }
    const changed =
      hotspots.length !== (p.hotspots?.length || 0) ||
      cues.length !== (p.hotspotCues?.length || 0) ||
      cues.some((c, i) => c !== p.hotspotCues?.[i]);
    return changed ? { ...p, hotspots, hotspotCues: cues } : p;
  });
  const total = pages.reduce((n, p) => n + (p.hotspots?.length || 0), 0);
  return {
    book: { ...book, pages },
    fixed,
    log: [
      total
        ? `${total} titik sentuh siap; ${added} waktu animasi diisi otomatis`
        : "belum ada titik sentuh (buku tetap seperti biasa)",
    ],
  };
}

/* ------------------------------------------------------------------ */
/* orkestrasi                                                         */
/* ------------------------------------------------------------------ */

/**
 * Jalankan alur agen buku. Mengembalikan buku BARU — pemanggil yang memutuskan
 * memakainya (UI menampilkan "Terapkan" dulu, sesuai aturan proyek).
 */
export function runBookAgents(book: Book, opts: BookAgentOptions = {}): BookAgentResult {
  const lang = opts.language || book.language;
  const early = EARLY(opts.level || book.level);
  const maxWords = opts.maxWords ?? (early ? 42 : 65);
  const maxSeconds = opts.maxSeconds ?? (early ? 20 : 28);
  const log: BookAgentResult["log"] = [];
  const before = book.pages.length;

  // tahap 1 — naskah
  const n1 = naskahBuku(book, opts.level || book.level);
  n1.log.forEach((m) => log.push({ agent: "naskah-buku", message: m }));
  let work = n1.book;

  // tahap 2 — scene
  let splits = 0;
  if (opts.autoSplit !== false) {
    const n2 = sceneSplit(work, { maxWords, maxSeconds, lang });
    n2.log.forEach((m) => log.push({ agent: "scene", message: m }));
    work = n2.book;
    splits = n2.splits;
  } else {
    log.push({ agent: "scene", message: "pemecahan scene dilewati (dimatikan pengguna)" });
  }

  // tahap 3 — suara
  const n3 = suaraBuku(work);
  n3.log.forEach((m) => log.push({ agent: "suara-buku", message: m }));
  const seconds = n3.seconds;

  // tahap 4 — sinkron
  const n4 = sinkronDurasi(work, seconds);
  n4.log.forEach((m) => log.push({ agent: "sinkron", message: m }));
  work = n4.book;

  // tahap 5 — interaktif (titik sentuh & waktu animasinya)
  const n5 = interaktifBuku(work);
  n5.log.forEach((m) => log.push({ agent: "interaktif", message: m }));
  work = n5.book;
  if (n5.fixed) work = { ...work, pages: work.pages.map((p, i) => ({ ...p, position: i, slide: composeSlide(p, i) })) };

  // hitung ulang durasi bicara setelah final (halaman bisa berubah durasinya)
  const finalSeconds = suaraBuku(work).seconds;

  // tahap 5 — penjaga
  const findings = penjagaBuku(work, finalSeconds, { maxWords, maxSeconds, maxPoints: early ? 3 : 4 });
  const masalah = findings.filter((f) => f.severity === "masalah").length;
  log.push({
    agent: "penjaga-buku",
    message: masalah ? `${masalah} masalah ditemukan` : "semua halaman utuh",
    detail: `${findings.length} temuan, ${findings.filter((f) => f.fix).length} bisa diterapkan`,
  });

  const totalSec = work.pages.filter((p) => !p.hidden).reduce((n, p) => n + (p.durationSec || 0), 0);
  const words = work.pages.filter((p) => !p.hidden).reduce((n, p) => n + wordCount(p.narration), 0);

  // catat revisi hanya bila ada yang berubah — kalau tidak, riwayat penuh
  // entri "5 → 5 halaman" setiap kali panel agen dibuka.
  const changed = work.pages.length !== before || n4.adjusted > 0 || splits > 0;
  return {
    book: {
      ...work,
      revisions: changed
        ? [
            ...(book.revisions || []),
            {
              at: new Date().toISOString(),
              what: `agen buku: ${before} → ${work.pages.length} halaman, ${splits} scene baru, ${n4.adjusted} durasi diselaraskan`,
            },
          ]
        : book.revisions || [],
    },
    findings,
    log,
    stats: { pages: work.pages.filter((p) => !p.hidden).length, before, splits, totalSec, words },
  };
}

/**
 * Berapa halaman yang benar-benar berubah (naskah/durasi/judul/urutan) bila
 * hasil agen dipakai. Panel UI memakai ini untuk menampilkan tombol "pakai hasil
 * agen" hanya saat ada yang berubah, dan menyebut jumlahnya dengan jujur.
 */
export function bookChanges(before: Book, after: Book): { changed: number; detail: string[] } {
  const detail: string[] = [];
  if (before.pages.length !== after.pages.length) {
    detail.push(`jumlah halaman ${before.pages.length} → ${after.pages.length}`);
  }
  let changed = 0;
  for (const p of after.pages) {
    const old = before.pages.find((x) => x.id === p.id);
    if (!old) continue;
    const diffs: string[] = [];
    if (old.narration !== p.narration) diffs.push("naskah");
    if (old.durationSec !== p.durationSec) diffs.push("durasi");
    if (old.title !== p.title) diffs.push("judul");
    if (diffs.length) {
      changed += 1;
      if (detail.length < 8) detail.push(`halaman ${p.position + 1}: ${diffs.join(", ")}`);
    }
  }
  return { changed, detail };
}

/** Ringkasan untuk panel UI: berapa temuan per agen. */
export function findingCounts(findings: BookFinding[]) {
  return {
    masalah: findings.filter((f) => f.severity === "masalah").length,
    peringatan: findings.filter((f) => f.severity === "peringatan").length,
    info: findings.filter((f) => f.severity === "info").length,
    fixable: findings.filter((f) => f.fix).length,
  };
}

export type { BookPageKind };
