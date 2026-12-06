export type Theme = {
  preset: string;
  accent: string;
  background: string;
  font: string;
};

export type AvatarConfig = {
  preset: string;
  illustration: boolean;
  expression: "warm" | "focused" | "friendly" | "formal";
  accent?: string;
  hair?: string;
  outfit?: string;
  skin?: string;
  name?: string;
  /** hasil kalibrasi wajah untuk avatar portrait (lipsync & kedip) */
  landmarks?: {
    mouthX: number;
    mouthY: number;
    mouthW: number;
    mouthH: number;
    eyeLX: number;
    eyeRX: number;
    eyeY: number;
    eyeW: number;
    crop: number;
  };
  /** gender suara yang cocok dengan avatar */
  gender?: "male" | "female" | "auto";
  /** foto asli (untuk referensi/unduhan) */
  sourceURL?: string;
};

export type DeckSettings = {
  language: "id" | "en";
  narrator: boolean;
  captions: boolean;
  music: boolean;
  aspect: "16:9" | "9:16" | "1:1";
  /** gender suara narasi: ikuti avatar, atau paksa pria/wanita */
  voiceGender?: "auto" | "male" | "female";
  /** "neural" = suara server (dewasa, natural); "device" = suara bawaan peramban */
  ttsEngine?: "neural" | "device";
  /** id suara neural, mis. "id-ID-ArdiNeural" */
  neuralVoice?: string;
  /** voiceURI perangkat yang dipilih pengguna (opsional) */
  voiceURI?: string | null;
  /** kecepatan bicara (0.7 - 1.3) */
  voiceRate?: number;
};

/**
 * Gerakan halaman yang dikenali renderer. Dihitung dari `applyBookPage()`
 * (lib/book/compose) — slide biasa tidak mengisinya.
 */
export type SlideMotion = {
  scale?: number;
  dx?: number;
  dy?: number;
  rotate?: number;
  /** 0..1 — kartu/teks masuk berurutan */
  reveal?: number;
  /** gaya masuk elemen teks */
  entrance?: "fade" | "rise" | "pop";
  /**
   * Titik sentuh yang sedang beranimasi (buku interaktif). Diisi oleh
   * `composeSlide()` dari `hotspotCues` (video) atau dari klik siswa
   * (pembaca). Renderer memakai ini untuk menggambar potongan gambar yang
   * membesar/berputar tanpa mengubah gambar lainnya.
   */
  hotspot?: {
    /** posisi pusat hotspot, persen terhadap panel gambar (0..100) */
    x: number;
    y: number;
    /** diameter area, persen dari lebar panel */
    size: number;
    scale: number;
    rotate: number;
    dx: number;
    dy: number;
    glow: number;
    /** label untuk cincin sorotan & pembaca layar */
    label?: string;
  };
};

export type SlidePageKind =
  | "sampul"
  | "daftar-isi"
  | "materi"
  | "latihan"
  | "ringkasan"
  | "penutup";

export type Bullet = {
  text: string;
  metric?: string;
  icon?: string;
};

export type ChartSpec = {
  type: "bar" | "line" | "donut" | "kpi";
  title?: string;
  labels: string[];
  values: number[];
  unit?: string;
};

export type SlideKind =
  | "cover"
  | "agenda"
  | "bullets"
  | "stats"
  | "quote"
  | "compare"
  | "chart"
  | "image"
  | "video"
  | "timeline"
  | "closing";

export type Slide = {
  id?: string;
  position: number;
  layout: SlideKind;
  title: string;
  subtitle?: string | null;
  bullets: Bullet[];
  notes?: string | null;
  chart?: ChartSpec | null;
  image_url?: string | null;
  image_prompt?: string | null;
  duration_sec: number;
  /** animasi halaman (hanya diisi mesin buku) */
  motion?: SlideMotion;
  /** jenis halaman buku, dipakai renderer untuk tata letak khusus */
  pageKind?: SlidePageKind;
  /**
   * Gerakan kamera halaman buku (kenburns/pan/rise/pop). Disimpan di slide
   * karena animasi diterapkan saat menggambar — bukan saat menyusun data.
   */
  bookMotion?: "none" | "kenburns" | "pan" | "rise" | "pop";
  /**
   * Titik sentuh pada gambar halaman. Dibawa ke slide agar renderer yang sama
   * menggambar animasinya di pratinjau, PNG, dan rekaman.
   */
  hotspots?: import("./book/hotspot").Hotspot[];
  /** detik (dalam halaman) saat hotspot ke-n beranimasi otomatis di video */
  hotspotCues?: number[];
  /**
   * Video yang tampil di slide ini (unggahan, tautan langsung, YouTube/Vimeo).
   * Disimpan sebagai sumber + poster agar proyek tetap ringan: berkas besar
   * tidak ikut ke database, hanya URL-nya.
   */
  video?: import("./video").VideoSource | null;
  /** storyboard/prompt yang dipakai untuk menghasilkan video slide ini */
  scene?: import("./video").SceneShot | null;
};

export type Project = {
  id: string;
  user_id: string;
  title: string;
  summary: string | null;
  status: string;
  thumbnail_url: string | null;
  theme: Theme;
  avatar: AvatarConfig;
  settings: DeckSettings;
  slide_count: number;
  share_token: string | null;
  created_at: string;
  updated_at: string;
};

export type SourceKind = "pdf" | "image" | "url" | "docx" | "text" | "pptx" | "audio";

export type Source = {
  id?: string;
  project_id?: string;
  user_id?: string;
  kind: SourceKind;
  name: string;
  storage_path?: string | null;
  source_url?: string | null;
  page_count?: number | null;
  char_count?: number;
  extracted_text?: string | null;
  meta?: Record<string, any>;
  status?: string;
  created_at?: string;
};

export type RenderJob = {
  id: string;
  project_id: string;
  status: "queued" | "rendering" | "done" | "error" | "canceled";
  format: string;
  progress: number;
  duration_sec: number | null;
  frames: number | null;
  output_url: string | null;
  output_path: string | null;
  error: string | null;
  meta: Record<string, any>;
  created_at: string;
};

export const THEME_PRESETS: Record<
  string,
  { name: string; accent: string; background: string; soft: string; ink: string }
> = {
  aurora: { name: "Aurora", accent: "#12cf90", background: "#0b1220", soft: "#12324a", ink: "#eafff7" },
  midnight: { name: "Midnight", accent: "#63b3ff", background: "#0a0f1c", soft: "#16233d", ink: "#e6f0ff" },
  sunrise: { name: "Sunrise", accent: "#ffb347", background: "#1a1020", soft: "#3a2136", ink: "#fff4e6" },
  royal: { name: "Royal", accent: "#a78bfa", background: "#0e0b1f", soft: "#241b47", ink: "#f3efff" },
  slate: { name: "Slate", accent: "#94a3b8", background: "#12161c", soft: "#232a34", ink: "#f1f5f9" },
  emerald: { name: "Emerald", accent: "#34d399", background: "#04120e", soft: "#0b2b23", ink: "#e9fff7" },
};

export const ASPECTS: Record<string, { w: number; h: number; label: string }> = {
  "16:9": { w: 1920, h: 1080, label: "16:9 Landscape" },
  "9:16": { w: 1080, h: 1920, label: "9:16 Reels" },
  "1:1": { w: 1080, h: 1080, label: "1:1 Square" },
};

export function aspectSize(aspect: string) {
  const a = ASPECTS[aspect] || ASPECTS["16:9"];
  return { w: a.w, h: a.h };
}

export function totalDuration(slides: Pick<Slide, "duration_sec">[]) {
  return slides.reduce((n, s) => n + Number(s.duration_sec || 0), 0);
}

export function fmtDuration(sec: number) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m}m ${r}s` : `${r}s`;
}

export function fmtDate(iso?: string | null) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}
