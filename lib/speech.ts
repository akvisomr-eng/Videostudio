"use client";

/**
 * Modul suara (TTS) — memakai Web Speech API bawaan perangkat.
 *
 * Dua masalah yang ditangani di sini:
 * 1. Teks narasi mengandung simbol (** # / & % dsb.) yang dibaca mentah oleh
 *    mesin TTS ("bintang dua", "tagar", "garis miring"). Semua simbol
 *    dinormalisasi menjadi kalimat manusia biasa.
 * 2. Pemilihan suara sebelumnya hanya melihat bahasa, sehingga avatar pria
 *    bisa mendapat suara wanita. Sekarang suara dipilih berdasarkan gender
 *    karakter + bahasa, dengan opsi override dari pengguna.
 */

export type Gender = "male" | "female" | "auto";
export type Lang = "id" | "en";

/* ------------------------------------------------------------------ */
/* 1. Normalisasi teks agar terbaca manusia                            */
/* ------------------------------------------------------------------ */

const UNIT_WORDS = new Set([
  "tahun",
  "bulan",
  "minggu",
  "hari",
  "jam",
  "menit",
  "detik",
  "orang",
  "klien",
  "proyek",
  "unit",
  "kg",
  "km",
  "meter",
  "m2",
  "m3",
  "liter",
  "ton",
  "kali",
  "bulan",
  "siswa",
  "karyawan",
  "pelanggan",
  "tampilan",
  "tayangan",
  "unduhan",
  "kunjungan",
]);

const ABBREVIATIONS_ID: Record<string, string> = {
  "dsb": "dan sebagainya",
  "dst": "dan seterusnya",
  "dll": "dan lain-lain",
  "dsb.": "dan sebagainya",
  "dst.": "dan seterusnya",
  "dll.": "dan lain-lain",
  "yth": "yang terhormat",
  "sda": "sama dengan di atas",
  "no": "nomor",
  "no.": "nomor",
  "hal": "hal",
  "hal.": "halaman",
  "hlm": "halaman",
  "hlm.": "halaman",
  "tlp": "telepon",
  "telp": "telepon",
  "telp.": "telepon",
  "hp": "handphone",
  "jl": "jalan",
  "jl.": "jalan",
  "kec": "kecamatan",
  "kab": "kabupaten",
  "prov": "provinsi",
  "th": "tahun",
  "th.": "tahun",
  "s/d": "sampai dengan",
  "s.d.": "sampai dengan",
  "vs": "versus",
  "vs.": "versus",
  "dgn": "dengan",
  "utk": "untuk",
  "krn": "karena",
  "tsb": "tersebut",
  "yg": "yang",
  "dr": "dari",
  "pd": "pada",
  "dlm": "dalam",
  "jd": "jadi",
  "sdh": "sudah",
  "blm": "belum",
  "tdk": "tidak",
  "bhs": "bahasa",
};

const ABBREVIATIONS_EN: Record<string, string> = {
  "etc": "etcetera",
  "etc.": "etcetera",
  "vs": "versus",
  "vs.": "versus",
  "e.g.": "for example",
  "i.e.": "that is",
  "no.": "number",
  "Mr.": "Mister",
  "Mrs.": "Missus",
  "Dr.": "Doctor",
};

/**
 * Ubah teks berformat (markdown/CSV/simbol) menjadi teks yang enak diucapkan.
 * Aman dipanggil berkali-kali (idempoten untuk sebagian besar kasus).
 */
export function normalizeForSpeech(input: string, lang: Lang = "id"): string {
  if (!input) return "";
  let t = String(input);

  // ---- buang elemen yang tidak perlu diucapkan ----
  t = t.replace(/```[\s\S]*?```/g, " "); // blok kode
  t = t.replace(/`([^`]+)`/g, "$1"); // inline code
  t = t.replace(/!\[[^\]]*\]\([^)]*\)/g, " "); // gambar markdown
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"); // link markdown -> teksnya
  t = t.replace(/<\/?[a-zA-Z][^>]*>/g, " "); // tag html
  t = t.replace(/https?:\/\/\S+/gi, lang === "id" ? " tautan " : " link ");
  t = t.replace(/www\.\S+/gi, lang === "id" ? " tautan " : " link ");
  t = t.replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, " "); // email
  // emoji & pictographs
  t = t.replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{2B00}-\u{2BFF}]/gu, " ");

  // ---- markdown ----
  t = t.replace(/^\s{0,3}#{1,6}\s*/gm, ""); // heading
  t = t.replace(/^\s*>\s?/gm, ""); // blockquote
  t = t.replace(/^\s*[-*+•·]\s+/gm, ""); // bullet list
  t = t.replace(/^\s*\d+[.)]\s+/gm, ""); // numbered list (penomoran diucapkan manual)
  t = t.replace(/\*\*\*|\*\*|__|~~/g, ""); // bold/italic/strike
  t = t.replace(/(^|[\s(])\*(?=\S)/g, "$1"); // italic tunggal
  t = t.replace(/(\S)\*($|[\s.,;:!?)])/g, "$1$2");
  t = t.replace(/(^|[\s(])_(?=\S)/g, "$1");
  t = t.replace(/(\S)_($|[\s.,;:!?)])/g, "$1$2");
  t = t.replace(/^\s*[-–—_=]{3,}\s*$/gm, " "); // garis pemisah
  t = t.replace(/^\s*\|.*\|\s*$/gm, (row) =>
    // tabel: ambil sel, buang baris pemisah
    /^\s*\|?[\s:|-]+\|?\s*$/.test(row)
      ? "\n"
      : row.replace(/\|/g, ", ").replace(/^\s*,\s*|\s*,\s*$/g, " ")
  );

  // ---- simbol & satuan ----
  t = t.replace(/\bRp\.?\s?/gi, "rupiah ");
  t = t.replace(/\bUSD\s?/gi, "dolar ");
  t = t.replace(/\bIDR\s?/gi, "rupiah ");
  t = t.replace(/%/g, " persen ");
  t = t.replace(/\bper\s?cent\b/gi, " persen ");
  t = t.replace(/×/g, " kali ");
  t = t.replace(/(\d)\s*[xX]\s*(?=\d)/g, "$1 kali "); // 3x4
  t = t.replace(/(\d)\s*[xX]\b/g, "$1 kali");
  t = t.replace(/&/g, lang === "id" ? " dan " : " and ");
  t = t.replace(/\+/g, " plus ");
  t = t.replace(/[=]/g, lang === "id" ? " sama dengan " : " equals ");
  t = t.replace(/[→➔➜➝⇒]/g, lang === "id" ? " menjadi " : " to ");
  t = t.replace(/[↑⤴]/g, lang === "id" ? " naik " : " up ");
  t = t.replace(/[↓⤵]/g, lang === "id" ? " turun " : " down ");
  t = t.replace(/[≈~]/g, lang === "id" ? " sekitar " : " about ");
  t = t.replace(/±/g, lang === "id" ? " sekitar " : " about ");
  t = t.replace(/[—–]/g, ", ");
  t = t.replace(/["'`´]/g, " ");
  t = t.replace(/[≥]/g, lang === "id" ? " minimal " : " at least ");
  t = t.replace(/[≤]/g, lang === "id" ? " maksimal " : " at most ");
  t = t.replace(/\bRp\b/gi, "rupiah");

  // "#" di depan angka = nomor, selain itu dibuang
  t = t.replace(/#\s?(\d+)/g, lang === "id" ? "nomor $1" : "number $1");
  t = t.replace(/#/g, " ");
  t = t.replace(/@/g, lang === "id" ? " di " : " at ");

  // garis miring: "dan/atau" -> "dan atau"; "Rp 4 juta/tahun" -> "per tahun"
  t = t.replace(/\s*\/\s*/g, (m, offset: number, whole: string) => {
    const after = whole.slice(offset + m.length).match(/^([A-Za-zÀ-ÿ]+)/);
    if (!after) return " atau ";
    const w = after[1].toLowerCase();
    if (UNIT_WORDS.has(w)) return " per ";
    if (w === "atau" || w === "dan" || w === "per") return " ";
    return " atau ";
  });

  // tanda kutip, kurung, dan pemisah lain -> jeda alami
  t = t.replace(/["“”„«»]/g, " ");
  t = t.replace(/[‘’']/g, "'");
  t = t.replace(/[•·▪◦●○]/g, ", ");
  t = t.replace(/\s*\|\s*/g, ", ");
  t = t.replace(/[\[\]{}()<>]/g, " ");
  t = t.replace(/[\\^$^*_]/g, " ");
  t = t.replace(/[;]+/g, ". ");
  t = t.replace(/…/g, ", ");
  t = t.replace(/\.{2,}/g, ", ");

  // ---- singkatan umum ----
  const ABBR = lang === "id" ? ABBREVIATIONS_ID : ABBREVIATIONS_EN;
  t = t.replace(/\b[\w./]{1,5}\b/g, (word) => {
    const key = word.toLowerCase();
    return ABBR[key] ?? ABBR[word] ?? word;
  });

  // ---- penomoran daftar: "1. poin" sudah dibuang; tapi "2026." tetap ----
  t = t.replace(/\s+([.,!?;:])/g, "$1"); // spasi sebelum tanda baca
  t = t.replace(/([.,!?;:])\1+/g, "$1"); // tanda baca ganda
  t = t.replace(/\s{2,}/g, " ");
  t = t.replace(/\n{2,}/g, ". ");
  t = t.replace(/\n/g, ", ");
  t = t.replace(/([,.]\s*){2,}/g, ". ");
  t = t.replace(/^[\s,.;:–-]+/, "");
  t = t.replace(/[\s,;:–-]+$/, "");

  // kapitalisasi awal kalimat agar intonasi TTS benar
  t = t.replace(/(^|[.!?]\s+)([a-zà-ÿ])/g, (_m, p1, p2) => p1 + p2.toUpperCase());

  if (t && !/[.!?…]$/.test(t)) t += ".";
  return t.trim();
}

/** Potong narasi menjadi kalimat utuh untuk TTS (hindari jeda di tengah kata). */
export function splitForSpeech(text: string, maxChars = 180): string[] {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?…]+[.!?…]*/g) || [clean];
  const out: string[] = [];
  let buf = "";
  for (const s of sentences) {
    const t = s.trim();
    if (!t) continue;
    if (t.length > maxChars) {
      if (buf) {
        out.push(buf);
        buf = "";
      }
      // pecah kalimat panjang di koma
      let rest = t;
      while (rest.length > maxChars) {
        const cut = rest.lastIndexOf(",", maxChars);
        const at = cut > 60 ? cut + 1 : maxChars;
        out.push(rest.slice(0, at).trim());
        rest = rest.slice(at).trim();
      }
      if (rest) buf = rest;
    } else if ((buf + " " + t).trim().length > maxChars && buf) {
      out.push(buf);
      buf = t;
    } else {
      buf = (buf + " " + t).trim();
    }
  }
  if (buf) out.push(buf);
  return out.map((s) => s.replace(/^[,.\s]+/, "")).filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* 1b. Prosodi: jeda, tinggi-rendah, penekanan                          */
/* ------------------------------------------------------------------ */

export type ProsodySegment = {
  text: string;
  /** faktor kecepatan relatif (0.85 = lebih lambat) */
  rate: number;
  /** tinggi nada relatif */
  pitch: number;
  /** volume relatif */
  volume: number;
  /** jenis jeda setelah segmen (ms) */
  pauseAfter: number;
  /** segmen ini penekanan (angka, persen, rupiah, kata kunci) */
  emphasis: boolean;
};

const PAUSE = {
  sentence: 420,
  comma: 190,
  colon: 230,
  ellipsis: 520,
  semicolon: 260,
  question: 480,
};

const EMPHASIS_WORDS = [
  "penting",
  "terutama",
  "kunci",
  "utama",
  "signifikan",
  "catat",
  "perhatikan",
  "kesimpulan",
  "rekomendasi",
  "pentingnya",
];

/**
 * Pecah narasi menjadi segmen dengan intonasi manusia:
 * - kalimat tanya naik di akhir, pertanyaan retoris lebih pelan,
 * - koma/ titik dua/ titik -> jeda alami,
 * - angka, persen, dan mata uang sedikit lebih lambat & ditekan,
 * - kata kunci diberi penekanan ringan,
 * - variasi nada antarkalimat supaya tidak monoton.
 */
export function prosodySegments(text: string, lang: Lang = "id"): ProsodySegment[] {
  const clean = normalizeForSpeech(text, lang);
  if (!clean) return [];

  // pecah per kalimat, simpan tanda akhirnya
  const sentences = clean.match(/[^.!?]+[.!?]*/g) || [clean];
  const out: ProsodySegment[] = [];

  sentences.forEach((raw, sIdx) => {
    const sentence = raw.trim();
    if (!sentence) return;
    const isQuestion = /[?]$/.test(sentence);
    const isExclaim = /[!]$/.test(sentence);
    const isEllipsis = /…|\.\.\./.test(sentence);

    // pecah lagi di koma / titik dua / titik koma
    const parts = sentence.split(/(?<=[,;:—–])\s+/g).filter(Boolean);

    parts.forEach((part, pIdx) => {
      const isLast = pIdx === parts.length - 1;
      const body = part.replace(/[,.!?;:—–]+$/, "").trim();
      if (!body) return;

      const numbers = (body.match(/\d[\d.,]*\s*(persen|juta|miliar|triliun|ribu|rupiah|tahun|orang|klien)?/gi) || []).length;
      const hasRupiah = /rupiah/i.test(body);
      const hasEmphasisWord = EMPHASIS_WORDS.some((w) => body.toLowerCase().includes(w));
      const isShort = body.split(/\s+/).length <= 4;
      const emphasis = numbers > 0 || hasRupiah || hasEmphasisWord;

      // intonasi: variasi nada per kalimat agar tidak monoton
      const wave = Math.sin(sIdx * 1.7 + 0.6) * 0.05;
      let pitch = 1 + wave;
      let rate = 1;

      if (isQuestion) {
        pitch += isLast ? 0.12 : 0.02;
        rate = isLast ? 0.97 : 1;
      }
      if (isExclaim) pitch += 0.06;
      if (emphasis) {
        rate *= 0.94; // lebih pelan saat menyebut angka
        pitch += 0.03;
      }
      if (body.split(/\s+/).length > 26) rate *= 1.03; // kalimat panjang sedikit dipercepat
      if (isShort && isLast) rate *= 0.98;

      let pauseAfter = 0;
      if (!isLast) {
        if (/,$/.test(part)) pauseAfter = PAUSE.comma;
        else if (/[;]$/.test(part)) pauseAfter = PAUSE.semicolon;
        else if (/[:]$/.test(part)) pauseAfter = PAUSE.colon;
        else pauseAfter = PAUSE.comma;
      } else {
        pauseAfter = isQuestion ? PAUSE.question : isEllipsis ? PAUSE.ellipsis : PAUSE.sentence;
      }
      // beri jeda lebih panjang di pergantian paragraf / kalimat panjang
      if (pIdx === 0 && sIdx > 0) pauseAfter += 60;

      out.push({
        text: /[.!?]$/.test(body) ? body : body + (isQuestion ? "?" : isExclaim ? "!" : "."),
        rate: Math.max(0.8, Math.min(1.18, rate)),
        pitch: Math.max(0.82, Math.min(1.2, pitch)),
        volume: emphasis ? 1 : 0.96,
        pauseAfter,
        emphasis,
      });
    });
  });

  return out;
}

/* ------------------------------------------------------------------ */
/* 2. Pemilihan suara: gender + bahasa                                 */
/* ------------------------------------------------------------------ */

/* Nama suara yang beredar di Windows / macOS / Android / Chrome / Edge.
   Daftar eksplisit per gender — jangan menebak dari substring umum, karena
   kata "female" mengandung "male". */

const FEMALE_NAMES = [
  // Indonesia / Melayu
  "damayanti", "gadis", "siti", "dewi", "ayu", "putri", "sari", "indah",
  // Windows (SAPI)
  "zira", "susan", "hazel", "eva", "linda", "heera", "kalpana", "ayumi", "haruka",
  "huihui", "yaoyao", "xiaoxiao", "tracy", "hanhan", "jenny",
  // macOS / iOS
  "samantha", "victoria", "karen", "moira", "tessa", "fiona", "serena", "allison",
  "ava", "kathy", "veena", "lekha", "nora", "amelie", "anna", "ellen", "ioana",
  "laura", "melina", "milena", "paulina", "yelda", "zosia", "daria",
  // Chrome
  "google uk english female", "google us english female", "google australian english",
];

const MALE_NAMES = [
  // Indonesia / Melayu
  "ardi", "agus", "bambang", "dimas", "arief", "budi", "joko", "rizky", "bagus",
  "andika", "male", "pria", "laki",
  // Windows (SAPI)
  "david", "mark", "george", "james", "ryan", "guy", "eric", "brian", "christopher",
  "arthur", "ravi", "hemant", "sean", "andrew", "victor", "alex", "fred", "bruce",
  "junwei", "kangkang", "yunjian", "zhiyu", "liang", "danny",
  // macOS / iOS
  "daniel", "oliver", "tom", "aaron", "gordon", "lee", "rishi", "albert", "ralph",
  "reed", "rocko", "eddy", "grandpa", "jacques", "thomas", "diego", "jorge",
  // Chrome
  "google uk english male", "google us english male", "google indonesian",
];

const normName = (v: string) =>
  (v || "").toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

export type VoicePickOptions = {
  lang?: Lang;
  gender?: Gender;
  voiceURI?: string;
};

export function guessVoiceGender(voice: SpeechSynthesisVoice): "male" | "female" | "unknown" {
  const name = normName(`${voice?.name || ""} ${(voice as any)?.voiceURI || ""}`);
  if (!name) return "unknown";

  // 1. penanda eksplisit paling dapat dipercaya
  if (/\bfemale\b|\bwoman\b|\bwanita\b|\bperempuan\b/.test(name)) return "female";
  if (/\bmale\b|\bman\b|\bpria\b|\blaki\b/.test(name)) return "male";

  // 2. nama diri — cocokkan per kata agar tidak salah substring
  const words = name.split(" ");
  const hasName = (list: string[]) =>
    list.some((entry) => (entry.includes(" ") ? name.includes(entry) : words.includes(entry)));

  if (hasName(FEMALE_NAMES)) return "female";
  if (hasName(MALE_NAMES)) return "male";
  return "unknown";
}

function langScore(voiceLang: string, want: Lang) {
  const v = (voiceLang || "").toLowerCase().replace("_", "-");
  if (want === "id") {
    if (v === "id-id") return 100;
    if (v.startsWith("id")) return 92;
    if (v.startsWith("ms")) return 46; // Melayu: pelafalan paling dekat
    return 0;
  }
  if (v === "en-us") return 100;
  if (v.startsWith("en-gb")) return 96;
  if (v.startsWith("en")) return 90;
  return 0;
}

/**
 * Pilihan suara untuk bahasa yang diminta. Bila tidak ada suara asli bahasa
 * tersebut (mis. perangkat tanpa suara Indonesia), JANGAN jatuh ke bahasa asing
 * secara acak — pakai rantai fallback yang pelafalannya paling dekat.
 */
export function voiceChain(voices: SpeechSynthesisVoice[], lang: Lang): SpeechSynthesisVoice[] {
  const exact = voices.filter((v) => langScore(v.lang, lang) > 0);
  if (exact.length) return exact;
  const fallbacks: Record<Lang, RegExp> = {
    id: /^(ms|jv|su|en)/i, // Melayu, Jawa, Sunda, lalu Inggris
    en: /^en/i,
  };
  const near = voices.filter((v) => fallbacks[lang].test((v.lang || "").toLowerCase()));
  if (near.length) return near;
  return voices;
}

export function pickVoice(
  voices: SpeechSynthesisVoice[],
  opts: VoicePickOptions = {}
): SpeechSynthesisVoice | null {
  const lang = opts.lang || "id";
  const gender = opts.gender || "auto";
  if (!voices?.length) return null;

  // pilihan eksplisit pengguna dihormati apa adanya
  if (opts.voiceURI) {
    const exact = voices.find((v) => v.voiceURI === opts.voiceURI || v.name === opts.voiceURI);
    if (exact) return exact;
  }

  const pool = voiceChain(voices, lang);
  const gendered = gender !== "auto";

  let best: { v: SpeechSynthesisVoice; score: number } | null = null;
  for (const v of pool) {
    const exact = langScore(v.lang, lang);
    // suara bahasa lain hanya diberi skor kecil sebagai upaya terakhir
    let score = exact > 0 ? exact : 6;
    if (exact > 0 && /^(ms)/i.test(v.lang)) score = 40;

    if (gendered) {
      const g = guessVoiceGender(v);
      // suara lawan jenis tidak boleh menang
      if (g === gender) score += 55;
      else if (g === "unknown") score += 6;
      else score -= 120;
    }

    if (v.localService) score += 3;
    if (v.default) score += 2;
    if (/natural|neural|premium|enhanced|google/i.test(v.name)) score += 6;

    if (!best || score > best.score) best = { v, score };
  }

  if (!best) return voices.find((v) => v.default) || voices[0] || null;

  // pengaman: bila yang terpilih tetap lawan jenis, pakai suara netral
  if (gendered) {
    const g = guessVoiceGender(best.v);
    if (g !== gender && g !== "unknown") {
      const neutral = pool.find((v) => guessVoiceGender(v) === "unknown");
      if (neutral) return neutral;
    }
  }
  return best.v;
}

/** Apakah tersedia suara sesuai gender yang diminta (untuk pesan di UI). */
export function hasGenderVoice(voices: SpeechSynthesisVoice[], lang: Lang, gender: Gender) {
  if (gender === "auto") return true;
  return voices.some((v) => langScore(v.lang, lang) > 0 && guessVoiceGender(v) === gender);
}

/** Daftar suara yang relevan untuk bahasa tertentu (untuk dropdown UI). */
export function voicesForLang(voices: SpeechSynthesisVoice[], lang: Lang) {
  return voiceChain(voices, lang)
    .map((v) => ({
      voice: v,
      gender: guessVoiceGender(v),
      exact: langScore(v.lang, lang) > 0,
      label: `${v.name} — ${v.lang}${v.localService ? "" : " (jaringan)"}`,
    }))
    .sort((a, b) => Number(b.exact) - Number(a.exact) || a.label.localeCompare(b.label));
}

/** getVoices() pada Chrome terisi asinkron. Tunggu hingga tersedia. */
export function loadVoices(timeoutMs = 2000): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve([]);
  const synth = window.speechSynthesis;
  const now = synth.getVoices();
  if (now && now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      synth.removeEventListener("voiceschanged", onChange);
      resolve(synth.getVoices() || []);
    };
    const onChange = () => {
      if ((synth.getVoices() || []).length) finish();
    };
    synth.addEventListener("voiceschanged", onChange);
    // beberapa peramban tidak pernah memicu event
    setTimeout(finish, timeoutMs);
    // pancing inisialisasi
    try {
      synth.getVoices();
    } catch {}
  });
}

/* ------------------------------------------------------------------ */
/* 3. Narrator                                                          */
/* ------------------------------------------------------------------ */

export type NarratorCallbacks = {
  onStart?: () => void;
  onEnd?: () => void;
  onChunk?: (text: string, index: number, total: number) => void;
};

const PITCH_DEFAULT: Record<"male" | "female" | "unknown", number> = {
  male: 0.78,
  female: 1.08,
  unknown: 1,
};

/**
 * Kompensasi nada bila perangkat tidak punya suara sesuai gender.
 * Contoh: diminta pria tetapi hanya ada suara wanita -> nada diturunkan
 * cukup jauh supaya terdengar seperti suara pria, bukan wanita.
 */
export function pitchForGender(
  want: Gender,
  voiceGender: "male" | "female" | "unknown",
  userPitch = 1
) {
  if (want === "auto") return PITCH_DEFAULT[voiceGender] * userPitch;
  if (voiceGender === "unknown") return (want === "male" ? 0.8 : 1.06) * userPitch;
  if (voiceGender === want) return PITCH_DEFAULT[want] * userPitch;

  // suara lawan jenis: dorong nada melewati batas gender
  const base = want === "male" ? 0.62 : 1.32;
  return Math.max(0.5, Math.min(1.7, base * userPitch));
}

export class Narrator {
  private voices: SpeechSynthesisVoice[] = [];
  private ready = false;
  private cancelled = false;
  private watchdog: any = null;
  private opts: { lang: Lang; gender: Gender; voiceURI?: string; rate?: number; pitch?: number };

  constructor(opts: { lang?: Lang; gender?: Gender; voiceURI?: string; rate?: number; pitch?: number } = {}) {
    this.opts = {
      lang: opts.lang || "id",
      gender: opts.gender || "auto",
      voiceURI: opts.voiceURI,
      rate: opts.rate ?? 1,
      pitch: opts.pitch ?? 1,
    };
  }

  static isSupported() {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  async init() {
    if (this.ready) return;
    this.voices = await loadVoices();
    this.ready = true;
  }

  setOptions(opts: { lang?: Lang; gender?: Gender; voiceURI?: string; rate?: number; pitch?: number }) {
    this.opts = { ...this.opts, ...opts };
  }

  getVoice(): SpeechSynthesisVoice | null {
    return pickVoice(this.voices, {
      lang: this.opts.lang,
      gender: this.opts.gender,
      voiceURI: this.opts.voiceURI,
    });
  }

  /**
   * Ucapkan teks dengan prosodi manusia: jeda sesuai tanda baca,
   * tinggi-rendah nada, dan penekanan pada angka/kata kunci.
   */
  async speak(text: string, cbs: NarratorCallbacks = {}) {
    this.cancelled = false;
    const baseRate = this.opts.rate ?? 1;

    if (!Narrator.isSupported()) {
      const ms = estimateSpeechMs(text);
      cbs.onStart?.();
      setTimeout(() => !this.cancelled && cbs.onEnd?.(), ms);
      return;
    }
    await this.init();
    const segments = prosodySegments(text, this.opts.lang);
    if (!segments.length) {
      cbs.onStart?.();
      cbs.onEnd?.();
      return;
    }

    const voice = this.getVoice();
    const synth = window.speechSynthesis;
    synth.cancel();

    let index = 0;
    const speakNext = () => {
      if (this.cancelled) return;
      if (index >= segments.length) {
        this.stopWatchdog();
        cbs.onEnd?.();
        return;
      }
      const seg = segments[index];
      const isFirst = index === 0;
      cbs.onChunk?.(seg.text, index, segments.length);
      index += 1;

      const u = new SpeechSynthesisUtterance(seg.text);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else {
        u.lang = this.opts.lang === "id" ? "id-ID" : "en-US";
      }
      const g = voice ? guessVoiceGender(voice) : "unknown";
      const pitchBase = pitchForGender(this.opts.gender, g, this.opts.pitch ?? 1);
      u.pitch = Math.max(0.4, Math.min(1.8, pitchBase * seg.pitch));
      u.rate = Math.max(0.6, Math.min(1.6, baseRate * seg.rate));
      u.volume = seg.volume;

      let advanced = false;
      const advance = () => {
        if (advanced) return;
        advanced = true;
        const wait = seg.pauseAfter;
        setTimeout(() => {
          if (!this.cancelled) speakNext();
        }, wait);
      };

      u.onstart = () => {
        if (isFirst) cbs.onStart?.();
        this.startWatchdog();
      };
      u.onend = advance;
      u.onerror = () => {
        // sebagian peramban menolak pitch ekstrem -> ulangi dengan nilai normal
        try {
          const retry = new SpeechSynthesisUtterance(seg.text);
          if (voice) {
            retry.voice = voice;
            retry.lang = voice.lang;
          }
          retry.rate = baseRate;
          retry.pitch = 1;
          retry.onend = advance;
          retry.onerror = advance;
          synth.speak(retry);
        } catch {
          advance();
        }
      };
      try {
        synth.speak(u);
      } catch {
        advance();
      }
    };

    cbs.onStart?.();
    speakNext();
  }

  /** Chrome kadang "diam" setelah tab tidak aktif; dorong lagi. */
  private startWatchdog() {
    this.stopWatchdog();
    this.watchdog = setInterval(() => {
      const synth = window.speechSynthesis;
      if (this.cancelled) return this.stopWatchdog();
      if (synth.paused) synth.resume();
      if (!synth.speaking && !synth.pending) return this.stopWatchdog();
    }, 2500);
  }

  private stopWatchdog() {
    if (this.watchdog) clearInterval(this.watchdog);
    this.watchdog = null;
  }

  /** Apakah suara yang dipakai benar-benar bahasa yang diminta? */
  voiceMatchesLanguage(): boolean {
    const v = this.getVoice();
    if (!v) return false;
    return langScore(v.lang, this.opts.lang) > 0;
  }

  cancel() {
    this.cancelled = true;
    this.stopWatchdog();
    if (Narrator.isSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {}
    }
  }
}

/**
 * Ringkasan kesiapan suara di perangkat, dipakai UI untuk memberi tahu
 * pengguna (mis. "belum ada suara Indonesia, memakai Melayu").
 */
export function voiceSupportInfo(voices: SpeechSynthesisVoice[], lang: Lang) {
  const exact = voices.filter((v) => langScore(v.lang, lang) > 0);
  if (exact.length) return { ok: true as const, exact: exact.length, message: null };
  const near = voices.filter((v) => /^(ms|jv|su)/i.test(v.lang || ""));
  if (lang === "id" && near.length) {
    return {
      ok: true as const,
      exact: 0,
      message: "Belum ada suara Bahasa Indonesia di perangkat ini — dipakai suara Melayu yang paling dekat.",
    };
  }
  return {
    ok: false as const,
    exact: 0,
    message:
      lang === "id"
        ? "Belum ada suara Bahasa Indonesia di perangkat. Pasang paket suara Indonesia (Pengaturan → Bahasa & Suara) agar narasi tidak terbaca dengan logat asing."
        : "Belum ada suara Bahasa Inggris di perangkat ini.",
  };
}

export function estimateSpeechMs(text: string, wpm = 150) {
  const words = normalizeForSpeech(text).split(/\s+/).filter(Boolean).length;
  return Math.max(1500, (words / wpm) * 60 * 1000);
}

import { getPixarAvatar } from "./pixar";

/** Label gender dari preset avatar (dipakai untuk memilih suara). */
export function genderFromPreset(preset?: string | null): "male" | "female" | "auto" {
  if (!preset) return "auto";
  const pixar = getPixarAvatar(preset);
  if (pixar) return pixar.gender;
  // avatar kustom (dari foto) menyimpan gendernya sendiri
  if (preset.startsWith("custom:")) {
    if (typeof window !== "undefined") {
      try {
        const id = preset.slice(7);
        const all = JSON.parse(localStorage.getItem("vs_custom_avatars") || "[]");
        const found = all.find((a: any) => a.id === id);
        if (found?.gender === "male" || found?.gender === "female") return found.gender;
      } catch {
        /* abaikan */
      }
    }
    return "auto";
  }
  const key = preset.includes(":") ? preset.split(":")[1] : preset;
  const map: Record<string, "male" | "female"> = {
    // ilustrasi canvas
    narrator: "female",
    presenter: "male",
    analyst: "female",
    host: "male",
    formal: "female",
    studio: "male",
  };
  return map[key] || "auto";
}

/**
 * Daftar suara untuk ditampilkan di UI, sudah ditandai gender dan
 * ketersediaan suara sejenis. Dipakai panel Suara di Studio.
 */
export function voiceOptions(voices: SpeechSynthesisVoice[], lang: Lang, want: Gender) {
  const list = voicesForLang(voices, lang);
  const hasWanted = want !== "auto" && list.some((v) => v.gender === want);
  return {
    list,
    hasWanted,
    /** true bila suara lawan jenis akan dipakai sebagai kompromi */
    compensate: want !== "auto" && !hasWanted && list.some((v) => v.gender !== "unknown"),
  };
}
