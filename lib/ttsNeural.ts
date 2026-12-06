"use client";

/**
 * TTS neural (server) — suara dewasa sungguhan.
 *
 * Suara bawaan perangkat sering hanya punya satu karakter; menaikkan atau
 * menurunkan pitch tidak mengubah usia/karakter suara sehingga pria dan wanita
 * terdengar hampir sama. Modul ini memakai suara neural (Microsoft Edge
 * Read Aloud) lewat edge function `tts-neural`:
 *
 *  - id-ID-ArdiNeural     pria dewasa Indonesia
 *  - id-ID-GadisNeural    wanita dewasa Indonesia
 *  - ms-MY-OsmanNeural    pria dewasa Melayu
 *  - ms-MY-YasminNeural   wanita dewasa Melayu
 *  - en-US-GuyNeural / en-GB-RyanNeural  pria dewasa Inggris
 *
 * Semua gratis dan tanpa API key. Audio dihasilkan per frasa sehingga lipsync
 * tahu kata mana yang sedang diucapkan.
 */

import { SUPABASE_URL } from "./supabase/client";
import { calibrateRate } from "./viseme";

export type NeuralVoice = {
  id: string;
  lang: string;
  gender: "male" | "female";
  name: string;
  tone: string;
};

export const NEURAL_VOICES: NeuralVoice[] = [
  { id: "id-ID-ArdiNeural", lang: "id-ID", gender: "male", name: "Ardi", tone: "pria dewasa · hangat" },
  { id: "id-ID-GadisNeural", lang: "id-ID", gender: "female", name: "Gadis", tone: "wanita dewasa · ramah" },
  { id: "ms-MY-OsmanNeural", lang: "ms-MY", gender: "male", name: "Osman", tone: "pria dewasa · tenang" },
  { id: "ms-MY-YasminNeural", lang: "ms-MY", gender: "female", name: "Yasmin", tone: "wanita dewasa · jelas" },
  { id: "en-US-GuyNeural", lang: "en-US", gender: "male", name: "Guy", tone: "adult male · warm" },
  { id: "en-US-BrianNeural", lang: "en-US", gender: "male", name: "Brian", tone: "adult male · narration" },
  { id: "en-GB-RyanNeural", lang: "en-GB", gender: "male", name: "Ryan", tone: "adult male · British" },
  { id: "en-US-AriaNeural", lang: "en-US", gender: "female", name: "Aria", tone: "adult female" },
  { id: "en-GB-SoniaNeural", lang: "en-GB", gender: "female", name: "Sonia", tone: "adult female · British" },
];

export function neuralVoiceById(id?: string | null) {
  return NEURAL_VOICES.find((v) => v.id === id) || null;
}

/** Suara neural terbaik untuk bahasa + gender. */
export function pickNeuralVoice(lang: "id" | "en", gender: "male" | "female" | "auto") {
  const pool = NEURAL_VOICES.filter((v) =>
    lang === "en" ? v.lang.startsWith("en") : v.lang.startsWith("id") || v.lang.startsWith("ms")
  );
  const byGender = gender === "auto" ? pool : pool.filter((v) => v.gender === gender);
  const list = byGender.length ? byGender : pool;
  // utamakan bahasa Indonesia, lalu Melayu
  return [...list].sort((a, b) => Number(b.lang.startsWith("id")) - Number(a.lang.startsWith("id")))[0] || NEURAL_VOICES[0];
}

const endpoint = () => `${SUPABASE_URL}/functions/v1/tts-neural`;
const anonKey = () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

let statusCache: { at: number; ready: boolean } | null = null;

/** Cek ketersediaan layanan suara neural (di-cache 10 menit). */
export async function neuralStatus(force = false): Promise<boolean> {
  if (!force && statusCache && Date.now() - statusCache.at < 600_000) return statusCache.ready;
  try {
    const res = await fetch(endpoint(), { headers: { apikey: anonKey() } });
    const json = await res.json().catch(() => null);
    const ready = !!(res.ok && json?.voices?.length);
    statusCache = { at: Date.now(), ready };
    return ready;
  } catch {
    statusCache = { at: Date.now(), ready: false };
    return false;
  }
}

export type SynthSegment = { text: string; rate?: number; pitch?: number };

/** Sintesis satu blok teks (atau beberapa segmen prosodi) → blob audio. */
export async function synthesizeSpeech(opts: {
  text?: string;
  segments?: SynthSegment[];
  voice?: string;
  lang?: "id" | "en";
  gender?: "male" | "female" | "auto";
  rate?: number;
  signal?: AbortSignal;
}): Promise<{ blob: Blob; url: string; voice: string; provider: string }> {
  const res = await fetch(endpoint(), {
    method: "POST",
    headers: { "content-type": "application/json", apikey: anonKey() },
    body: JSON.stringify({
      text: opts.text,
      segments: opts.segments,
      voice: opts.voice,
      lang: opts.lang || "id",
      gender: opts.gender || "auto",
      rate: opts.rate ?? 1,
    }),
    signal: opts.signal,
  });

  if (!res.ok) {
    let message = `Suara neural gagal (${res.status})`;
    try {
      const j = await res.json();
      if (j?.error) message = j.error;
    } catch {
      /* body bukan JSON */
    }
    throw new Error(message);
  }

  const blob = await res.blob();
  if (!blob.size) throw new Error("Audio kosong dari layanan suara");
  return {
    blob,
    url: URL.createObjectURL(blob),
    voice: res.headers.get("x-voice") || "",
    provider: res.headers.get("x-provider") || "",
  };
}

/* ------------------------------------------------------------------ */
/* Pemutar per frasa                                                   */
/* ------------------------------------------------------------------ */

export type NeuralCallbacks = {
  onStart?: () => void;
  onEnd?: () => void;
  /** frasa yang sedang diucapkan (untuk lipsync) */
  onChunk?: (text: string, index: number, total: number) => void;
  onError?: (e: Error) => void;
  /** info teknis: provider & suara yang benar-benar dipakai server */
  onMeta?: (m: { provider: string; voice: string }) => void;
  /**
   * Frasa mulai benar-benar berbunyi, beserta durasi audio aslinya (detik)
   * dan `rate` yang sudah dikalibrasi agar bibir pas dengan suara.
   */
  onSpeak?: (info: { text: string; duration: number; rate: number; index: number }) => void;
  /** Detik berjalan di dalam audio frasa saat ini (dipanggil tiap frame). */
  onProgress?: (seconds: number) => void;
};

/**
 * Memutar narasi dengan suara neural, satu frasa per permintaan server.
 * Frasa berikutnya disintesis sambil frasa sekarang diputar (prefetch),
 * sehingga tidak ada jeda yang terasa.
 */
export class NeuralNarrator {
  private audio: HTMLAudioElement | null = null;
  private urls: string[] = [];
  private cancelled = false;
  private speaking = false;
  private pausedAt = 0;
  private opts: {
    voice?: string;
    lang: "id" | "en";
    gender: "male" | "female" | "auto";
    rate: number;
  };

  constructor(opts: { voice?: string; lang?: "id" | "en"; gender?: "male" | "female" | "auto"; rate?: number } = {}) {
    this.opts = {
      voice: opts.voice,
      lang: opts.lang || "id",
      gender: opts.gender || "auto",
      rate: opts.rate ?? 1,
    };
  }

  setOptions(opts: Partial<{ voice: string; lang: "id" | "en"; gender: "male" | "female" | "auto"; rate: number }>) {
    this.opts = { ...this.opts, ...(opts as any) };
  }

  get voiceId() {
    return this.opts.voice || pickNeuralVoice(this.opts.lang, this.opts.gender).id;
  }

  /** Ucapkan sekumpulan frasa berurutan. */
  async speakChunks(chunks: string[], cbs: NeuralCallbacks = {}) {
    this.cancel();
    this.cancelled = false;
    this.speaking = true;
    const total = chunks.length;
    if (!total) {
      cbs.onEnd?.();
      return;
    }

    cbs.onStart?.();
    let i = 0;
    let metaSent = false;
    let next: Promise<{ url: string } | null> | null = null;

    const fetchChunk = (idx: number) =>
      synthesizeSpeech({
        text: chunks[idx],
        voice: this.opts.voice,
        lang: this.opts.lang,
        gender: this.opts.gender,
        rate: this.opts.rate,
      })
        .then((r) => {
          this.urls.push(r.url);
          if (!metaSent) {
            metaSent = true;
            cbs.onMeta?.({ provider: r.provider || "?", voice: r.voice || "" });
          }
          return { url: r.url };
        })
        .catch(() => null);

    next = fetchChunk(0);

    while (i < total && !this.cancelled) {
      const current = next ? await next : null;
      next = i + 1 < total ? fetchChunk(i + 1) : null;
      if (this.cancelled) break;
      if (!current) {
        // gagal sintesis -> laporkan agar pemanggil bisa beralih mesin suara
        this.speaking = false;
        cbs.onError?.(new Error("Suara neural tidak dapat dimuat"));
        return;
      }

      cbs.onChunk?.(chunks[i], i, total);

      // durasi asli audio -> kalibrasi bibir supaya tepat sampai kalimat habis
      const dur = await audioDuration(current.url);
      const rate = dur > 0.15 ? calibrateRate(chunks[i], dur, this.opts.rate) : this.opts.rate;
      cbs.onSpeak?.({ text: chunks[i], duration: dur, rate, index: i });

      const ok = await this.play(current.url, cbs);
      if (!ok || this.cancelled) break;
      i += 1;
    }

    this.speaking = false;
    if (!this.cancelled) cbs.onEnd?.();
    this.revoke();
  }

  /** Ucapkan satu teks panjang: dipecah otomatis per kalimat. */
  async speak(text: string, cbs: NeuralCallbacks = {}) {
    const chunks = text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    await this.speakChunks(chunks.length ? chunks : [text], cbs);
  }

  private play(url: string, cbs: NeuralCallbacks = {}): Promise<boolean> {
    return new Promise((resolve) => {
      const el = new Audio(url);
      el.preload = "auto";
      el.playbackRate = 1; // kecepatan sudah diatur di server
      this.audio = el;

      let done = false;
      let raf = 0;
      const stopProgress = () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      };
      // progres audio dipakai untuk sinkronisasi bibir per frame
      const tick = () => {
        if (done) return;
        cbs.onProgress?.(el.currentTime || 0);
        raf = requestAnimationFrame(tick);
      };

      const finish = (ok: boolean) => {
        if (done) return;
        done = true;
        stopProgress();
        el.onended = null;
        el.onerror = null;
        resolve(ok);
      };
      el.onended = () => finish(true);
      el.onerror = () => finish(false);
      el.onplay = () => {
        stopProgress();
        raf = requestAnimationFrame(tick);
      };
      el.play().catch(() => finish(false));
    });
  }

  pause() {
    if (this.audio && !this.audio.paused) {
      this.pausedAt = this.audio.currentTime;
      this.audio.pause();
    }
  }

  resume() {
    if (this.audio && this.audio.paused && this.pausedAt > 0) {
      this.audio.currentTime = this.pausedAt;
      this.audio.play().catch(() => {});
    }
  }

  get isSpeaking() {
    return this.speaking;
  }

  cancel() {
    this.cancelled = true;
    this.speaking = false;
    if (this.audio) {
      try {
        this.audio.pause();
      } catch {
        /* ignore */
      }
      this.audio = null;
    }
    this.revoke();
  }

  private revoke() {
    setTimeout(() => {
      for (const u of this.urls) URL.revokeObjectURL(u);
      this.urls = [];
    }, 500);
  }
}

/** Estimasi durasi audio (detik) dari blob MP3 — tanpa memutar. */
export function audioDuration(url: string): Promise<number> {
  return new Promise((resolve) => {
    const a = new Audio();
    a.preload = "metadata";
    const done = (v: number) => resolve(Number.isFinite(v) && v > 0 ? v : 0);
    a.onloadedmetadata = () => done(a.duration);
    a.onerror = () => done(0);
    a.src = url;
    setTimeout(() => done(a.duration), 4000);
  });
}
