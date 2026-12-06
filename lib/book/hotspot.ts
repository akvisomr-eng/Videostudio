"use client";

/**
 * Titik sentuh (hotspot) pada gambar halaman buku.
 *
 * Guru menandai satu area pada gambar — misalnya gambar apel pada halaman
 * "Huruf A" — lalu memilih animasi yang berjalan saat siswa menyentuhnya.
 * Animasi dihitung dari gambar diam itu sendiri (deterministik), sehingga
 * pratinjau di peramban dan hasil rekaman video tidak pernah berbeda.
 *
 * Tidak ada model AI berbayar di sini: yang dipakai adalah teknik editor video
 * — zoom, putar, goyang, denyut, kilau — diterapkan pada potongan gambar di
 * sekitar titik sentuh. Prompt guru dipakai untuk MEMILIH dan MENGATUR gerakan
 * (lihat `promptToEffect`), bukan untuk menghasilkan gambar baru.
 */

export type HotspotEffect =
  | "none"
  | "pop" // membesar lalu kembali
  | "bounce" // memantul ke atas
  | "pulse" // berdenyut berulang
  | "spin" // berputar
  | "swing" // bergoyang seperti digantung
  | "float" // naik-turun perlahan
  | "wiggle" // bergoyang cepat (perhatian)
  | "shrink" // mengecil lalu kembali
  | "glow" // berkilau (denyut terang, tanpa gerak)
  | "zoom-bold" // perbesar + tahan, untuk istilah kunci
;

export type Hotspot = {
  id: string;
  /** label singkat untuk pembaca layar & daftar di editor */
  label: string;
  /**
   * Area dalam persen terhadap gambar (0..100). Bentuk bulat/tekanan
   * dipakai supaya cocok untuk objek apa pun (apel, angka, alat peraga).
   */
  x: number;
  y: number;
  /** diameter area sentuh, persen dari lebar gambar */
  size: number;
  effect: HotspotEffect;
  /** durasi animasi (ms) saat disentuh */
  ms?: number;
  /** kalimat yang diucapkan saat disentuh (opsional) */
  say?: string;
};

export const HOTSPOT_EFFECTS: { id: HotspotEffect; label: string; hint: string }[] = [
  { id: "pop", label: "Membesar", hint: "objek membesar lalu kembali — paling aman" },
  { id: "bounce", label: "Memantul", hint: "melompat kecil ke atas" },
  { id: "pulse", label: "Berdenyut", hint: "berulang 3× untuk menarik perhatian" },
  { id: "spin", label: "Berputar", hint: "satu putaran penuh" },
  { id: "swing", label: "Bergoyang", hint: "seperti tergantung" },
  { id: "float", label: "Mengapung", hint: "naik-turun halus, cocok untuk benda langit/air" },
  { id: "wiggle", label: "Menggigil", hint: "goyang cepat, untuk menandakan bahaya/salah" },
  { id: "shrink", label: "Mengecil", hint: "mengecil lalu kembali" },
  { id: "glow", label: "Berkilau", hint: "denyut terang tanpa bergerak — untuk istilah kunci" },
  { id: "zoom-bold", label: "Perbesar & tahan", hint: "zoom ke objek lalu bertahan" },
  { id: "none", label: "Tanpa animasi", hint: "hanya sorotan saat disentuh" },
];

export const HOTSPOT_EFFECT_LABEL: Record<HotspotEffect, string> = HOTSPOT_EFFECTS.reduce(
  (acc, e) => ({ ...acc, [e.id]: e.label }),
  {} as Record<HotspotEffect, string>
);

export const DEFAULT_HOTSPOT_MS = 900;

/* ------------------------------------------------------------------ */
/* prompt → efek                                                      */
/* ------------------------------------------------------------------ */

/** Kata kunci bahasa Indonesia & Inggris → efek. Urut dari paling spesifik. */
const PROMPT_RULES: { effect: HotspotEffect; words: string[] }[] = [
  { effect: "spin", words: ["putar", "berputar", "rotasi", "spin", "rotate", "beredar"] },
  { effect: "swing", words: ["goyang", "bergoyang", "ayun", "swing", "oleng"] },
  { effect: "wiggle", words: ["gigil", "menggigil", "getar", "bergetar", "shake", "wiggle", "guncang"] },
  { effect: "bounce", words: ["mantul", "memantul", "pantul", "lompat", "bounce", "hop"] },
  { effect: "pulse", words: ["denyut", "berdenyut", "kedip", "pulse", "beat", "jantung"] },
  { effect: "float", words: ["apung", "mengapung", "melayang", "terbang", "float", "fly", "naik turun"] },
  { effect: "shrink", words: ["mengecil", "kecil", "menyusut", "shrink", "susut"] },
  { effect: "glow", words: ["kilau", "berkilau", "bersinar", "menyala", "glow", "shine", "sorot", "cahaya"] },
  { effect: "zoom-bold", words: ["perbesar", "zoom", "dekatkan", "fokus", "close up", "closeup"] },
  { effect: "pop", words: ["membesar", "besar", "pop", "tumbuh", "muncul", "grow"] },
];

/**
 * Ubah prompt bebas guru menjadi efek + durasi.
 *
 * Contoh: "apelnya memantul pelan tiga kali" → bounce, 1200 ms.
 * Bila tidak ada kata kunci yang cocok, dipakai `pop` (paling aman) dan
 * hasilnya ditandai `matched: false` supaya UI bisa menyarankan template.
 */
export function promptToEffect(prompt: string): { effect: HotspotEffect; ms: number; matched: boolean } {
  const p = (prompt || "").toLowerCase();
  if (!p.trim()) return { effect: "pop", ms: DEFAULT_HOTSPOT_MS, matched: false };

  const hit = PROMPT_RULES.find((r) => r.words.some((w) => p.includes(w)));
  const effect = hit?.effect ?? "pop";

  // durasi: "pelan" memperpanjang, "cepat" memperpendek, angka detik dipakai apa adanya
  let ms = DEFAULT_HOTSPOT_MS;
  const secs = p.match(/(\d+(?:[.,]\d+)?)\s*(detik|second|s\b|dtk)/);
  if (secs) {
    const v = Number(secs[1].replace(",", "."));
    if (v > 0.2 && v < 8) ms = Math.round(v * 1000);
  } else if (/pelan|lambat|slow|halus|lembut/.test(p)) ms = 1500;
  else if (/cepat|kilat|quick|fast|sekilas/.test(p)) ms = 520;

  if (/sekali|one time|1x/.test(p)) ms = Math.min(ms, 900);
  if (/dua kali|tiga kali|berulang|ulang|repeat|terus/.test(p)) ms = Math.max(ms, 1400);

  return { effect, ms, matched: !!hit };
}

/** Saran prompt dari label & jenis halaman — mengisi kotak prompt, bukan mengunci. */
export function suggestPrompt(label: string, effect: HotspotEffect = "pop"): string {
  const name = effect === "pop" ? "membesar" : HOTSPOT_EFFECT_LABEL[effect]?.toLowerCase() || "bergerak";
  return `${label || "gambar"} ${name} pelan selama 1 detik`;
}

/* ------------------------------------------------------------------ */
/* matematika animasi (murni, dipakai pratinjau & render)              */
/* ------------------------------------------------------------------ */

export type HotspotFrame = {
  /** 0..1 kemajuan animasi pada titik sentuh */
  t: number;
  scale: number;
  rotate: number; // derajat
  dx: number; // piksel pada kanvas 1280×720
  dy: number;
  /** 0..1 tambahan cahaya/kilau */
  glow: number;
  /** 0..1 seberapa aktif hotspot (untuk cincin sorotan) */
  active: number;
};

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/**
 * Hitung frame animasi satu hotspot.
 *
 * @param effect efek yang dipilih
 * @param elapsedMs waktu sejak disentuh (ms)
 * @param durationMs durasi animasi (ms)
 */
export function hotspotFrame(effect: HotspotEffect, elapsedMs: number, durationMs = DEFAULT_HOTSPOT_MS): HotspotFrame {
  const dur = Math.max(120, durationMs);
  const raw = Math.max(0, elapsedMs);
  const t = clamp01(raw / dur);
  // setelah animasi selesai, hotspot tetap "aktif" sebentar untuk cincin sorotan
  const active = raw < dur + 600 ? 1 : 0;
  const base: HotspotFrame = { t, scale: 1, rotate: 0, dx: 0, dy: 0, glow: 0, active };

  switch (effect) {
    case "pop": {
      // naik cepat ke 1.18 lalu kembali (0 → 1 → 0)
      const k = Math.sin(Math.PI * t);
      return { ...base, scale: 1 + 0.18 * k, dy: -6 * k };
    }
    case "bounce": {
      // dua pantulan mengecil
      const k = Math.abs(Math.sin(Math.PI * t * 2)) * (1 - t * 0.45);
      return { ...base, dy: -26 * k, scale: 1 + 0.05 * k };
    }
    case "pulse": {
      // tiga denyut
      const k = Math.sin(Math.PI * t * 3);
      return { ...base, scale: 1 + 0.1 * Math.abs(k) };
    }
    case "spin": {
      return { ...base, rotate: 360 * easeInOut(t), scale: 1 + 0.04 * Math.sin(Math.PI * t) };
    }
    case "swing": {
      const damp = 1 - t * 0.4;
      return { ...base, rotate: 18 * Math.sin(Math.PI * 4 * t) * damp };
    }
    case "wiggle": {
      const damp = 1 - t;
      return { ...base, rotate: 6 * Math.sin(Math.PI * 12 * t) * damp, dx: 4 * Math.sin(Math.PI * 14 * t) * damp };
    }
    case "float": {
      const k = Math.sin(Math.PI * 2 * t);
      return { ...base, dy: -14 * k, dx: 3 * Math.sin(Math.PI * 3 * t), scale: 1 + 0.02 * Math.abs(k) };
    }
    case "shrink": {
      const k = Math.sin(Math.PI * t);
      return { ...base, scale: 1 - 0.22 * k };
    }
    case "glow": {
      return { ...base, glow: Math.abs(Math.sin(Math.PI * t * 2)) };
    }
    case "zoom-bold": {
      // naik lalu bertahan sampai akhir
      const k = easeOut(clamp01(t * 2.4));
      return { ...base, scale: 1 + 0.32 * k, dy: -8 * k };
    }
    case "none": {
      return { ...base, glow: 0.35 * Math.sin(Math.PI * t) };
    }
    default:
      return base;
  }
}

/**
 * Titik sentuh yang sedang berjalan pada waktu `seconds` di dalam halaman.
 * Dipakai pemutar buku (klik) dan juga video: hotspot boleh punya `atSec`
 * agar animasi otomatis berjalan pada detik tertentu.
 */
export type HotspotTrigger = { hotspot: Hotspot; startedAtMs: number };

export function activeHotspot(
  hotspots: Hotspot[] | undefined,
  triggers: HotspotTrigger[],
  nowMs: number
): { hotspot: Hotspot; frame: HotspotFrame } | null {
  if (!hotspots?.length || !triggers.length) return null;
  // trigger terakhir yang masih berjalan menang
  for (let i = triggers.length - 1; i >= 0; i--) {
    const tr = triggers[i];
    const dur = tr.hotspot.ms || DEFAULT_HOTSPOT_MS;
    const elapsed = nowMs - tr.startedAtMs;
    if (elapsed >= 0 && elapsed <= dur + 600) {
      return { hotspot: tr.hotspot, frame: hotspotFrame(tr.hotspot.effect, elapsed, dur) };
    }
  }
  return null;
}

/** Validasi ringan supaya data rusak tidak membuat halaman tidak bisa dibuka. */
export function sanitizeHotspots(list: unknown): Hotspot[] {
  if (!Array.isArray(list)) return [];
  const clamp = (v: unknown, lo: number, hi: number, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fallback;
  };
  return list
    .filter((h): h is Hotspot => !!h && typeof h === "object" && typeof (h as Hotspot).id === "string")
    .map((h) => ({
      id: h.id,
      label: typeof h.label === "string" && h.label.trim() ? h.label.trim().slice(0, 60) : "bagian gambar",
      x: clamp(h.x, 0, 100, 50),
      y: clamp(h.y, 0, 100, 50),
      size: clamp(h.size, 6, 100, 24),
      effect: (HOTSPOT_EFFECT_LABEL[h.effect] ? h.effect : "pop") as HotspotEffect,
      ms: clamp(h.ms, 200, 6000, DEFAULT_HOTSPOT_MS),
      say: typeof h.say === "string" ? h.say.slice(0, 200) : undefined,
    }));
}

export function newHotspotId(): string {
  return `hs_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

/* ------------------------------------------------------------------ */
/* jembatan ke slide (dipakai pratinjau, video, dan rekaman)           */
/* ------------------------------------------------------------------ */

export type HotspotLive = {
  index: number;
  label: string;
  x: number;
  y: number;
  size: number;
  frame: HotspotFrame;
};

/**
 * Hotspot yang sedang beranimasi karena `hotspotCues` (animasi otomatis di
 * video). `seconds` = waktu berjalan di dalam halaman.
 */
export function cueLive(hotspots: Hotspot[] | undefined, cues: number[] | undefined, seconds: number): HotspotLive | null {
  if (!hotspots?.length || !cues?.length) return null;
  let best: HotspotLive | null = null;
  hotspots.forEach((h, i) => {
    const cue = cues[i];
    if (typeof cue !== "number" || !Number.isFinite(cue) || cue < 0) return;
    const dur = h.ms || DEFAULT_HOTSPOT_MS;
    const elapsed = seconds * 1000 - cue * 1000;
    if (elapsed < 0 || elapsed > dur + 600) return;
    best = { index: i, label: h.label, x: h.x, y: h.y, size: h.size, frame: hotspotFrame(h.effect, elapsed, dur) };
  });
  return best;
}

/** Hotspot yang sedang beranimasi karena disentuh (interaktif). */
export function clickLive(hotspots: Hotspot[] | undefined, index: number, elapsedMs: number): HotspotLive | null {
  const h = hotspots?.[index];
  if (!h) return null;
  const dur = h.ms || DEFAULT_HOTSPOT_MS;
  if (elapsedMs < 0 || elapsedMs > dur + 800) return null;
  return { index, label: h.label, x: h.x, y: h.y, size: h.size, frame: hotspotFrame(h.effect, elapsedMs, dur) };
}

/**
 * Sebar waktu animasi otomatis secara merata di dalam durasi halaman.
 * Dipakai tombol "atur otomatis" di editor & agen interaktif, supaya guru tidak
 * perlu menghitung detik sendiri. Animasi tidak pernah melewati akhir halaman.
 */
export function spreadCues(hotspots: Hotspot[] | undefined, durationSec: number): number[] {
  if (!hotspots?.length) return [];
  const dur = Math.max(3, durationSec || 8);
  const n = hotspots.length;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    // titik tengah tiap jendela, dijaga agar tetap di dalam durasi
    const at = ((i + 1) / (n + 1)) * Math.max(1, dur - 2);
    out.push(Math.round(at * 10) / 10);
  }
  return out;
}
