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
/* 2. Pemilihan suara: gender + bahasa                                 */
/* ------------------------------------------------------------------ */

const FEMALE_HINTS = [
  "female",
  "wanita",
  "perempuan",
  "putri",
  "dewi",
  "sari",
  "ayu",
  "indah",
  "siti",
  "gadis",
  "zira",
  "aria",
  "jenny",
  "samantha",
  "victoria",
  "karen",
  "moira",
  "tessa",
  "fiona",
  "emma",
  "michelle",
  "catherine",
  "grace",
  "olivia",
  "sofia",
  "ava",
  "allison",
  "susan",
  "google bahasa indonesia",
];

const MALE_HINTS = [
  "male",
  "pria",
  "laki",
  "ardi",
  "agus",
  "bagus",
  "dimas",
  "arief",
  "budi",
  "joko",
  "rizky",
  "david",
  "mark",
  "george",
  "daniel",
  "alex",
  "fred",
  "tom",
  "guy",
  "ryan",
  "james",
  "eric",
  "brian",
  "christopher",
  "arthur",
];

const FEMALE_BLOCK = ["male", "pria", "laki"];
const MALE_BLOCK = ["female", "wanita", "perempuan"];

export type VoicePickOptions = {
  lang?: Lang;
  gender?: Gender;
  voiceURI?: string;
};

export function guessVoiceGender(voice: SpeechSynthesisVoice): "male" | "female" | "unknown" {
  const name = `${voice.name} ${(voice as any).voiceURI || ""}`.toLowerCase();
  const has = (list: string[]) => list.some((h) => name.includes(h));
  if (has(MALE_BLOCK)) return "male";
  if (has(FEMALE_BLOCK)) return "female";
  if (has(FEMALE_HINTS)) return "female";
  if (has(MALE_HINTS)) return "male";
  return "unknown";
}

function langScore(voiceLang: string, want: Lang) {
  const v = (voiceLang || "").toLowerCase().replace("_", "-");
  if (want === "id") {
    if (v === "id-id") return 60;
    if (v.startsWith("id")) return 55;
    if (v.startsWith("ms")) return 8; // Melayu masih terdengar dekat
    if (v.startsWith("en")) return 4;
    return 0;
  }
  if (v === "en-us" || v === "en-us") return 60;
  if (v.startsWith("en-gb")) return 58;
  if (v.startsWith("en")) return 52;
  return 0;
}

export function pickVoice(
  voices: SpeechSynthesisVoice[],
  opts: VoicePickOptions = {}
): SpeechSynthesisVoice | null {
  const lang = opts.lang || "id";
  const gender = opts.gender || "auto";
  if (!voices?.length) return null;

  if (opts.voiceURI) {
    const exact = voices.find((v) => v.voiceURI === opts.voiceURI || v.name === opts.voiceURI);
    if (exact) return exact;
  }

  let best: { v: SpeechSynthesisVoice; score: number } | null = null;
  for (const v of voices) {
    let score = langScore(v.lang, lang);
    if (score <= 0) continue;

    if (gender !== "auto") {
      const g = guessVoiceGender(v);
      if (g === gender) score += 40;
      else if (g === "unknown") score += 8;
      else score -= 25; // jelas beda gender -> hindari
    }
    if (v.localService) score += 3;
    if (v.default) score += 2;
    // suara yang biasanya paling natural di Chrome/Edge
    if (/natural|neural|premium|enhanced|google/i.test(v.name)) score += 6;

    if (!best || score > best.score) best = { v, score };
  }

  if (best) return best.v;
  return voices.find((v) => v.default) || voices[0] || null;
}

/** Daftar suara yang relevan untuk bahasa tertentu (untuk dropdown UI). */
export function voicesForLang(voices: SpeechSynthesisVoice[], lang: Lang) {
  return voices
    .filter((v) => langScore(v.lang, lang) > 0)
    .map((v) => ({
      voice: v,
      gender: guessVoiceGender(v),
      label: `${v.name} — ${v.lang}${v.localService ? "" : " (jaringan)"}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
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
  male: 0.92,
  female: 1.04,
  unknown: 1,
};

export class Narrator {
  private voices: SpeechSynthesisVoice[] = [];
  private ready = false;
  private cancelled = false;
  private watchdog: any = null;
  private opts: { lang: Lang; gender: Gender; voiceURI?: string; rate?: number };

  constructor(opts: { lang?: Lang; gender?: Gender; voiceURI?: string; rate?: number } = {}) {
    this.opts = {
      lang: opts.lang || "id",
      gender: opts.gender || "auto",
      voiceURI: opts.voiceURI,
      rate: opts.rate ?? 1,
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

  setOptions(opts: { lang?: Lang; gender?: Gender; voiceURI?: string }) {
    this.opts = { ...this.opts, ...opts };
  }

  getVoice(): SpeechSynthesisVoice | null {
    return pickVoice(this.voices, {
      lang: this.opts.lang,
      gender: this.opts.gender,
      voiceURI: this.opts.voiceURI,
    });
  }

  /** Ucapkan teks (sudah dinormalisasi) per kalimat agar tidak terpotong. */
  async speak(text: string, cbs: NarratorCallbacks = {}) {
    this.cancelled = false;
    if (!Narrator.isSupported()) {
      const ms = estimateSpeechMs(text);
      cbs.onStart?.();
      setTimeout(() => !this.cancelled && cbs.onEnd?.(), ms);
      return;
    }
    await this.init();
    const chunks = splitForSpeech(normalizeForSpeech(text, this.opts.lang));
    if (!chunks.length) {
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
      if (index >= chunks.length) {
        this.stopWatchdog();
        cbs.onEnd?.();
        return;
      }
      const chunk = chunks[index];
      cbs.onChunk?.(chunk, index, chunks.length);
      index += 1;

      const u = new SpeechSynthesisUtterance(chunk);
      if (voice) {
        u.voice = voice;
        u.lang = voice.lang;
      } else {
        u.lang = this.opts.lang === "id" ? "id-ID" : "en-US";
      }
      const g = voice ? guessVoiceGender(voice) : "unknown";
      const wantPitch = this.opts.gender === "auto" ? g : (this.opts.gender as "male" | "female");
      u.pitch = PITCH_DEFAULT[wantPitch === "unknown" ? "unknown" : wantPitch] ?? 1;
      u.rate = this.opts.rate ?? 1;
      u.onstart = () => {
        if (index === 1) cbs.onStart?.();
        this.startWatchdog();
      };
      u.onend = () => setTimeout(speakNext, 90);
      u.onerror = () => setTimeout(speakNext, 90);
      try {
        synth.speak(u);
      } catch {
        setTimeout(speakNext, 50);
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
