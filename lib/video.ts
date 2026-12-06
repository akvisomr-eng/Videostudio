/**
 * Video di dalam deck: sumber video, poster, dan alat bantu prompt.
 *
 * Prinsip yang dipakai di sini — sama dengan buku interaktif:
 *
 *  - **Tidak ada model AI berbayar di jalur tampilan.** Video yang sudah ada
 *    (unggahan guru, tautan YouTube, atau hasil generator video mana pun)
 *    ditampilkan apa adanya; renderer hanya menggambar frame-nya ke kanvas.
 *  - **Prompt generator bersifat lokal & deterministik.** Guru menulis ide
 *    singkat, sistem menyusun prompt sinematik lengkap (gaya, kamera, durasi,
 *    negatif) yang bisa disalin ke generator video apa pun. Tidak ada kunci API
 *    yang dibutuhkan, jadi fitur ini tidak pernah "belum aktif".
 *  - **Storyboard dulu, video kemudian.** Sebelum video dihasilkan, tiap slide
 *    bisa diberi adegan (visual, gerak kamera, narasi) sehingga guru melihat
 *    rencananya lebih dulu — video yang dihasilkan tidak asal jadi.
 */

export type VideoSourceKind = "file" | "youtube" | "vimeo" | "direct";

export type VideoSource = {
  /** URL siap putar (file yang diunggah / URL langsung) atau URL halaman video */
  url: string;
  /** poster (gambar diam) — dipakai saat video belum termuat atau untuk PNG */
  poster?: string | null;
  /** jenis sumber, menentukan cara penayangan */
  kind: VideoSourceKind;
  /** id video pada penyedia (YouTube/Vimeo) */
  providerId?: string;
  /** detik mulai di dalam video (bila memakai potongan) */
  start?: number;
  /** gambar penuh (bukan panel) */
  full?: boolean;
  /** keterangan singkat, dipakai sebagai alt-text & subtitle */
  label?: string;
};

const YT =
  /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{6,})/i;
const VIMEO = /vimeo\.com\/(?:video\/)?(\d{5,})/i;
const DIRECT_EXT = /\.(mp4|webm|ogv|ogg|mov|m4v)(\?|#|$)/i;

/** Kenali jenis sumber video dari URL apa pun yang ditempel guru. */
export function parseVideoUrl(raw: string): VideoSource | null {
  const url = (raw || "").trim();
  if (!url) return null;

  const yt = YT.exec(url);
  if (yt) {
    return {
      url: `https://www.youtube.com/watch?v=${yt[1]}`,
      kind: "youtube",
      providerId: yt[1],
      poster: `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg`,
    };
  }
  const vm = VIMEO.exec(url);
  if (vm) {
    return { url: `https://vimeo.com/${vm[1]}`, kind: "vimeo", providerId: vm[1] };
  }
  if (/^https?:\/\//i.test(url)) {
    return { url, kind: DIRECT_EXT.test(url) ? "direct" : "direct" };
  }
  return null;
}

/**
 * Apakah video bisa digambar ke kanvas (ikut rekaman & PNG)?
 *
 * YouTube/Vimeo tidak bisa: iframe mereka tidak dapat diambil pikselnya.
 * Untuk sumber seperti itu UI wajib menampilkan pemutar sendiri dan
 * memberi tahu bahwa rekaman memakai poster — lebih jujur daripada
 * menghasilkan video dengan kotak hitam.
 */
export function canEmbedInCanvas(src?: VideoSource | null): boolean {
  if (!src) return false;
  if (src.kind === "youtube" || src.kind === "vimeo") return false;
  return /^(https?:\/\/|data:|blob:|\/)/i.test(src.url);
}

/** Url putar untuk elemen <video> (file langsung). */
export function playableUrl(src: VideoSource): string {
  return src.url;
}

/** Embed YouTube/Vimeo untuk pemutar di halaman (bukan kanvas). */
export function embedUrl(src: VideoSource, autoplay = false): string | null {
  if (src.kind === "youtube" && src.providerId) {
    return `https://www.youtube-nocookie.com/embed/${src.providerId}?rel=0&modestbranding=1${
      autoplay ? "&autoplay=1&mute=1" : ""
    }`;
  }
  if (src.kind === "vimeo" && src.providerId) {
    return `https://player.vimeo.com/video/${src.providerId}?title=0&byline=0${autoplay ? "&autoplay=1&muted=1" : ""}`;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* registry elemen video (dipakai renderer, pratinjau, dan rekaman)     */
/* ------------------------------------------------------------------ */

type AnyVideo = HTMLVideoElement;
const REGISTRY = new Map<string, AnyVideo>();
/** frame terakhir yang berhasil digambar — jaring pengaman untuk ekspor PNG */
const FRAME_CACHE = new Map<string, HTMLCanvasElement>();
/** poster yang sudah termuat */
const POSTERS = new Map<string, HTMLImageElement>();

export function isBrowser() {
  return typeof window !== "undefined" && typeof document !== "undefined";
}

/**
 * Ambil (atau buat) elemen video untuk URL ini.
 *
 * `muted` wajib: autoplay di peramban hanya diizinkan tanpa suara, dan suara
 * narasi sudah diurus jalur TTS. Video yang bunyi sendiri akan menabrak narasi.
 */
export function getVideo(url: string): AnyVideo | null {
  if (!isBrowser() || !url) return null;
  let v = REGISTRY.get(url);
  if (v) return v;
  const el = document.createElement("video");
  el.src = url;
  el.muted = true;
  el.defaultMuted = true;
  el.loop = false;
  el.playsInline = true;
  el.crossOrigin = "anonymous";
  el.preload = "auto";
  el.setAttribute?.("playsinline", "true");
  el.setAttribute?.("muted", "true");
  try {
    el.load();
  } catch {
    /* biarkan; error ditangani saat menggambar */
  }
  REGISTRY.set(url, el);
  return el;
}

export function getPoster(url?: string | null): HTMLImageElement | null {
  if (!isBrowser() || !url) return null;
  let img = POSTERS.get(url);
  if (!img) {
    img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    POSTERS.set(url, img);
  }
  return img;
}

/** Tunggu video siap diputar (metadata + frame pertama). */
export async function primeVideo(url: string, timeoutMs = 6000): Promise<AnyVideo | null> {
  const v = getVideo(url);
  if (!v) return null;
  if (v.readyState >= 2) return v;
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      v.removeEventListener("loadeddata", finish);
      v.removeEventListener("canplay", finish);
      v.removeEventListener("error", finish);
      resolve();
    };
    v.addEventListener("loadeddata", finish, { once: true });
    v.addEventListener("canplay", finish, { once: true });
    v.addEventListener("error", finish, { once: true });
    setTimeout(finish, timeoutMs);
  });
  return v;
}

/**
 * Muat poster lebih dulu.
 *
 * Poster adalah jaring pengaman: dipakai saat video belum siap (detik pertama
 * rekaman) dan di ekspor PNG/PDF. Tanpa preload, frame pertama bisa kosong.
 */
export async function preloadPosters(urls: (string | null | undefined)[]): Promise<void> {
  const list = [...new Set(urls.filter((u): u is string => !!u))];
  await Promise.all(
    list.map(
      (u) =>
        new Promise<void>((resolve) => {
          const img = getPoster(u);
          if (!img) return resolve();
          if (img.complete) return resolve();
          const done = () => resolve();
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
          setTimeout(done, 4000);
        })
    )
  );
}

/** Muat semua video + poster slide lebih dulu (ekspor PNG & rekaman). */
export async function preloadVideos(
  urls: (string | null | undefined)[],
  posters: (string | null | undefined)[] = []
): Promise<void> {
  const list = [...new Set(urls.filter((u): u is string => !!u))];
  await Promise.all([...list.map((u) => primeVideo(u)), preloadPosters(posters)]);
}

/**
 * Sinkronkan waktu video ke detik lokal slide.
 *
 * Tidak setiap frame di-seek: seek berulang membuat video tersendat dan
 * bikin rekaman berkedip. Kita hanya mengejar bila selisihnya berarti
 * (>0.25 s) atau video sudah selesai duluan.
 */
export function syncVideo(url: string, seconds: number, playing = true): AnyVideo | null {
  const v = getVideo(url);
  if (!v || v.readyState < 1) return v;
  const dur = Number.isFinite(v.duration) ? v.duration : 0;
  let target = Math.max(0, seconds);
  if (dur > 0) target = Math.min(target, Math.max(0, dur - 0.05));
  const drift = Math.abs(v.currentTime - target);
  if (drift > 0.25) {
    try {
      v.currentTime = target;
    } catch {
      /* seek di luar rentang diabaikan */
    }
  }
  if (playing && v.paused && dur > 0 && target < dur) {
    const p = v.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
  } else if (!playing && !v.paused) {
    v.pause();
  }
  return v;
}

export function pauseVideo(url: string) {
  const v = REGISTRY.get(url);
  if (v && !v.paused) v.pause();
}

export function pauseAllVideos() {
  REGISTRY.forEach((v) => {
    if (!v.paused) v.pause();
  });
}

/**
 * Simpan frame terakhir ke kanvas kecil.
 * Dipakai bila video belum selesai dimuat saat ekspor PNG: lebih baik
 * menampilkan frame terakhir yang sah daripada kotak kosong.
 */
export function cacheFrame(url: string, source: CanvasImageSource) {
  if (!isBrowser()) return;
  try {
    const w = 640;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = 360;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(source as any, 0, 0, w, 360);
    FRAME_CACHE.set(url, c);
  } catch {
    /* gambar lintas-origin: tidak bisa disimpan */
  }
}

export function cachedFrame(url: string): HTMLCanvasElement | null {
  return FRAME_CACHE.get(url) || null;
}

/* ------------------------------------------------------------------ */
/* prompt generator video                                              */
/* ------------------------------------------------------------------ */

export type VideoPromptInput = {
  subject: string;
  action?: string;
  setting?: string;
  style?: string;
  camera?: string;
  durationSec?: number;
  aspect?: "16:9" | "9:16" | "1:1";
  language?: "id" | "en";
  /** memberi gerakan halus pada gambar diam (image-to-video) */
  fromImage?: boolean;
};

export type PromptPreset = { id: string; label: string; hint: string; text: string };

export const VIDEO_STYLES: PromptPreset[] = [
  { id: "pixar", label: "Pixar 3D", hint: "karakter hangat, cahaya lembut", text: "3D Pixar-style render, soft studio lighting, warm color palette" },
  { id: "cinematic", label: "Sinematik", hint: "film, kontras sinematik", text: "cinematic film still, shallow depth of field, anamorphic lens flare, 35mm grain" },
  { id: "docu", label: "Dokumenter", hint: "nyata, natural", text: "natural documentary footage, realistic lighting, hand-held camera" },
  { id: "flat", label: "Ilustrasi datar", hint: "edukasi, bersih", text: "clean flat vector illustration, bold shapes, minimal shading, educational style" },
  { id: "watercolor", label: "Cat air", hint: "lembut, artistik", text: "soft watercolor illustration, paper texture, gentle washes" },
  { id: "clay", label: "Plastisin", hint: "clay, lucu", text: "claymation look, plasticine textures, stop-motion charm" },
  { id: "whiteboard", label: "Papan tulis", hint: "penjelasan kelas", text: "whiteboard animation, hand-drawn lines appearing progressively" },
  { id: "anime", label: "Anime", hint: "cerah, ekspresif", text: "anime style, vibrant colors, expressive characters, clean lineart" },
];

export const CAMERA_MOVES: PromptPreset[] = [
  { id: "push", label: "Zoom masuk", hint: "perlahan mendekat", text: "slow push-in toward the subject" },
  { id: "pull", label: "Zoom keluar", hint: "memperlihatkan suasana", text: "slow pull-back revealing the surroundings" },
  { id: "pan", label: "Geser samping", hint: "menyapu pemandangan", text: "smooth lateral pan" },
  { id: "orbit", label: "Mengitari", hint: "360° ringan", text: "gentle orbit around the subject" },
  { id: "tilt", label: "Dongak", hint: "dari bawah ke atas", text: "slow tilt up from the ground to the subject" },
  { id: "static", label: "Diam", hint: "tanpa gerak kamera", text: "locked-off static camera" },
  { id: "handheld", label: "Genggam", hint: "energi dokumenter", text: "subtle handheld camera with natural micro-movements" },
];

const pick = <T,>(list: T[], i: number) => list[i % list.length];

/**
 * Susun prompt video dari ide singkat guru.
 *
 * Hasilnya sengaja lengkap (subjek + aksi + latar + gaya + kamera + durasi +
 * larangan) karena generator video mana pun bekerja jauh lebih baik dengan
 * prompt yang menyebut semua itu — dan guru tidak perlu hafal formatnya.
 */
export function buildVideoPrompt(input: VideoPromptInput): string {
  const lang = input.language || "id";
  const subject = (input.subject || "").trim() || (lang === "id" ? "seorang guru" : "a teacher");
  const action = (input.action || "").trim();
  const setting = (input.setting || "").trim();
  const style = (input.style || "").trim();
  const camera = (input.camera || "").trim();
  const dur = Math.max(2, Math.min(60, Math.round(input.durationSec || 6)));
  const aspect = input.aspect || "16:9";
  const fps = 24;

  const head = input.fromImage
    ? lang === "id"
      ? `Animasikan gambar ini menjadi klip video ${dur} detik.`
      : `Animate this still image into a ${dur}-second video clip.`
    : lang === "id"
      ? `Klip video ${dur} detik:`
      : `${dur}-second video clip:`;

  const parts: string[] = [head, subject + (action ? `, ${action}` : "") + (setting ? `, di ${setting}` : "") + "."];
  if (input.fromImage) {
    parts.push(
      lang === "id"
        ? "Pertahankan identitas, wajah, pakaian, dan gaya gambar asli; ubah hanya gerak."
        : "Preserve the identity, face, clothing and art style of the original image; change only motion."
    );
  }
  if (style) parts.push(`${lang === "id" ? "Gaya" : "Style"}: ${style}.`);
  if (camera) parts.push(`${lang === "id" ? "Kamera" : "Camera"}: ${camera}, ${fps} fps, stabil.`);
  parts.push(
    lang === "id"
      ? `Rasio ${aspect}, ${fps} fps, tanpa teks, tanpa watermark, tanpa potongan adegan ganda.`
      : `Aspect ratio ${aspect}, ${fps} fps, no text, no watermark, no scene cuts.`
  );
  parts.push(
    lang === "id"
      ? "Negatif: wajah berubah bentuk, tangan cacat, teks buram, kedip hitam, gerak tersendat."
      : "Negative: distorted faces, extra fingers, blurry text, black flashes, stuttering motion."
  );
  return parts.join(" ");
}

/** Prompt singkat untuk generator gambar (poster/storyboard) dari adegan yang sama. */
export function buildSceneImagePrompt(input: VideoPromptInput): string {
  const lang = input.language || "id";
  const aspect = input.aspect || "16:9";
  return [
    input.subject,
    input.action,
    input.setting,
    input.style,
    lang === "id" ? `komposisi ${aspect}, tanpa teks` : `${aspect} composition, no text`,
  ]
    .filter(Boolean)
    .join(", ");
}

/* ------------------------------------------------------------------ */
/* storyboard otomatis dari slide                                      */
/* ------------------------------------------------------------------ */

export type SceneShot = {
  index: number;
  /** detik mulai & durasi di video akhir */
  start: number;
  durationSec: number;
  title: string;
  /** aksi/visual utama */
  action: string;
  camera: string;
  style: string;
  prompt: string;
  imagePrompt: string;
  narration?: string;
};

/**
 * Ubah seluruh slide menjadi rencana video (storyboard).
 *
 * Guru melihat: urutan adegan, detik mulai, dan prompt siap tempel. Ini yang
 * membuat "image to video" punya arah: tiap slide sudah punya visual, gerak,
 * dan durasi sebelum satu klip pun dihasilkan.
 */
export function storyboard(
  slides: { title?: string; subtitle?: string | null; bullets?: { text: string }[]; notes?: string | null; duration_sec?: number }[],
  opts: { style?: string; language?: "id" | "en"; aspect?: "16:9" | "9:16" | "1:1" } = {}
): SceneShot[] {
  const lang = opts.language || "id";
  let t = 0;
  return slides.map((s, i) => {
    const bullets = (s.bullets || []).map((b) => b.text).filter(Boolean);
    const action =
      bullets[0] ||
      s.subtitle ||
      (lang === "id" ? `menampilkan ${s.title || "materi"}` : `showing ${s.title || "the material"}`);
    const dur = Math.max(3, Math.round(s.duration_sec || 8));
    const camera = pick(CAMERA_MOVES, i).text;
    const style = opts.style || VIDEO_STYLES[0].text;
    const shot: SceneShot = {
      index: i,
      start: Math.round(t * 10) / 10,
      durationSec: dur,
      title: s.title || `Scene ${i + 1}`,
      action,
      camera,
      style,
      prompt: buildVideoPrompt({
        subject: s.title || (lang === "id" ? "materi pelajaran" : "lesson material"),
        action,
        style,
        camera,
        durationSec: Math.min(dur, 10),
        aspect: opts.aspect,
        language: lang,
      }),
      imagePrompt: buildSceneImagePrompt({
        subject: s.title || "",
        action,
        style,
        aspect: opts.aspect,
        language: lang,
      }),
      narration: (s.notes || "").trim() || undefined,
    };
    t += dur;
    return shot;
  });
}

/** Saran ide singkat dari judul slide — tombol "isi contoh". */
export function suggestScene(title: string, lang: "id" | "en" = "id"): { action: string; setting: string } {
  const t = (title || "").toLowerCase();
  if (/huruf|abjad|membaca|letter/.test(t))
    return lang === "id"
      ? { action: "seorang anak menyusun huruf kayu warna-warni di meja", setting: "ruang kelas cerah" }
      : { action: "a child arranging colourful wooden letters on a table", setting: "a bright classroom" };
  if (/angka|hitung|matematika|number|math/.test(t))
    return lang === "id"
      ? { action: "tangan guru memindahkan blok angka sambil menghitung", setting: "meja belajar kayu" }
      : { action: "a teacher's hands moving number blocks while counting", setting: "a wooden desk" };
  if (/sains|ipa|tumbuhan|hewan|science|plant|animal/.test(t))
    return lang === "id"
      ? { action: "daun hijau bergoyang tertiup angin pagi, embun menetes", setting: "kebun sekolah" }
      : { action: "green leaves swaying in the morning breeze, dew dripping", setting: "a school garden" };
  if (/sejarah|budaya|history|culture/.test(t))
    return lang === "id"
      ? { action: "peta kuno terbuka perlahan memperlihatkan jalur pelayaran", setting: "meja perpustakaan" }
      : { action: "an old map slowly unrolling to reveal a sea route", setting: "a library table" };
  if (/bisnis|keuangan|strategi|business|finance|strategy/.test(t))
    return lang === "id"
      ? { action: "grafik penjualan naik di layar rapat, orang mengamati", setting: "ruang rapat modern" }
      : { action: "a rising sales chart on a meeting screen, people watching", setting: "a modern meeting room" };
  return lang === "id"
    ? { action: "guru menjelaskan sambil menunjuk materi di papan", setting: "ruang kelas" }
    : { action: "a teacher explaining while pointing at the board", setting: "a classroom" };
}

/** Ringkas durasi video (slide yang punya durasi) — untuk label UI. */
export function totalSeconds(slides: { duration_sec?: number }[]): number {
  return Math.round(slides.reduce((n, s) => n + (s.duration_sec || 0), 0));
}
