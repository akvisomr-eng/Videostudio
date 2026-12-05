"use client";

import { SlideRenderer } from "./renderer";
import { preloadPixarAvatar } from "./pixar";
import { slideNarration, speechDuration } from "./narasi";
import { normalizeForSpeech } from "./speech";
import { animateState } from "./avatar";
import { aspectSize, type AvatarConfig, type DeckSettings, type Slide, type Theme } from "./types";

/** Render semua slide menjadi array canvas resolusi tinggi. */
export async function renderSlideCanvases(
  slides: Slide[],
  theme: Theme,
  avatar: AvatarConfig,
  settings: DeckSettings,
  opts: { width?: number; projectTitle?: string; captions?: boolean } = {}
): Promise<HTMLCanvasElement[]> {
  const renderer = new SlideRenderer();
  const { w, h } = aspectSize(settings?.aspect || "16:9");
  const width = opts.width || (settings?.aspect === "9:16" ? 1080 : 1920);
  const height = Math.round((width * h) / w);
  const out: HTMLCanvasElement[] = [];

  // pastikan potret avatar 3D & gambar slide sudah termuat sebelum render
  await preloadPixarAvatar(avatar?.preset);
  await Promise.all(
    slides
      .filter((s) => s.image_url)
      .map(
        (s) =>
          new Promise<void>((res) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => res();
            img.onerror = () => res();
            img.src = s.image_url as string;
          })
      )
  );

  for (let i = 0; i < slides.length; i++) {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    renderer.drawSlide(
      ctx,
      slides[i],
      {
        theme,
        avatar,
        settings,
        time: 0.6,
        progress: 1,
        state: { t: 0.6, speak: 0, talking: false, blink: 0, lookX: 0, lookY: 0, energy: 0.5, expression: avatar.expression || "warm" } as any,
        projectTitle: opts.projectTitle,
        slideIndex: i,
        slideTotal: slides.length,
        watermark: false,
      },
      width,
      height
    );
    // beri waktu satu frame agar gambar ter-cache masuk ke canvas
    await new Promise((r) => requestAnimationFrame(() => r(null)));
    out.push(canvas);
  }
  return out;
}

function waitImages(timeout = 3000) {
  return new Promise((r) => setTimeout(r, Math.min(timeout, 400)));
}

/* ----------------------------- PDF ----------------------------- */

export async function exportPdf(
  slides: Slide[],
  theme: Theme,
  avatar: AvatarConfig,
  settings: DeckSettings,
  projectTitle: string
) {
  const { jsPDF } = await import("jspdf");
  const canvases = await renderSlideCanvases(slides, theme, avatar, settings, {
    width: 1600,
    projectTitle,
  });
  const { w, h } = aspectSize(settings?.aspect || "16:9");
  const pdf = new jsPDF({
    orientation: w > h ? "landscape" : "portrait",
    unit: "px",
    format: [w / 2, h / 2],
    compress: true,
  });
  const pageW = w / 2;
  const pageH = h / 2;
  canvases.forEach((c, i) => {
    if (i > 0) pdf.addPage([pageW, pageH], w > h ? "landscape" : "portrait");
    pdf.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, pageW, pageH);
  });
  pdf.save(`${safeName(projectTitle)}.pdf`);
}

/* ----------------------------- PPTX ----------------------------- */

export async function exportPptx(
  slides: Slide[],
  theme: Theme,
  avatar: AvatarConfig,
  settings: DeckSettings,
  projectTitle: string
) {
  const pptxgen: any = (await import("pptxgenjs")).default;
  const pptx = new pptxgen();
  const { w, h } = aspectSize(settings?.aspect || "16:9");
  pptx.defineLayout({ name: "VS", width: 13.333, height: 13.333 * (h / w) });
  pptx.layout = "VS";
  pptx.author = "Videostudio";
  pptx.title = projectTitle;

  const canvases = await renderSlideCanvases(slides, theme, avatar, settings, {
    width: 1600,
    projectTitle,
  });

  canvases.forEach((c, i) => {
    const slide = pptx.addSlide();
    slide.addImage({ data: c.toDataURL("image/jpeg", 0.9), x: 0, y: 0, w: 13.333, h: 13.333 * (h / w) });
    // catatan pembicara
    const notes = slides[i].notes || "";
    if (notes) slide.addNotes(notes);
  });

  await pptx.writeFile({ fileName: `${safeName(projectTitle)}.pptx` });
}

/* ----------------------------- PNG per slide ----------------------------- */

export async function exportImages(
  slides: Slide[],
  theme: Theme,
  avatar: AvatarConfig,
  settings: DeckSettings,
  projectTitle: string
) {
  const canvases = await renderSlideCanvases(slides, theme, avatar, settings, {
    width: 1920,
    projectTitle,
  });
  canvases.forEach((c, i) => {
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png");
    a.download = `${safeName(projectTitle)}-slide-${String(i + 1).padStart(2, "0")}.png`;
    a.click();
  });
}

/* ----------------------------- Script ----------------------------- */

export function exportScript(text: string, projectTitle: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${safeName(projectTitle)}-narasi.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ----------------------------- Video ----------------------------- */

const MIME_CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4",
];

export function pickMime() {
  if (typeof MediaRecorder === "undefined") return "";
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {}
  }
  return "";
}

export type RecordOptions = {
  slides: Slide[];
  theme: Theme;
  avatar: AvatarConfig;
  settings: DeckSettings;
  projectTitle: string;
  fps?: number;
  onProgress?: (p: number) => void;
  onSlide?: (i: number) => void;
  onDone?: (blob: Blob, ext: string) => void;
  onError?: (e: Error) => void;
  /** tampilkan avatar (default true) */
  showAvatar?: boolean;
  /** animasi wajah saat merekam (default true) */
  animate?: boolean;
};

/**
 * Merekam presentasi menjadi video tanpa server.
 * Slide digambar ke canvas, dipotong dengan MediaRecorder, plus audio
 * narasi dari Web Speech API bila tersedia (audio speechSynthesis tidak
 * dapat ditangkap langsung, jadi video tetap memuat caption).
 */
export async function recordPresentation(opts: RecordOptions) {
  const fps = opts.fps || 30;
  const { w, h } = aspectSize(opts.settings?.aspect || "16:9");
  const width = Math.min(w, 1600);
  const height = Math.round((width * h) / w);

  await preloadPixarAvatar(opts.avatar?.preset);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const renderer = new SlideRenderer();

  const mime = pickMime();
  const hasMediaRecorder = typeof MediaRecorder !== "undefined" && !!mime;

  // AudioContext senyap untuk memenuhi syarat track audio pada beberapa encoder
  let ac: AudioContext | null = null;
  let dest: MediaStreamAudioDestinationNode | null = null;
  try {
    ac = new (window.AudioContext || (window as any).webkitAudioContext)();
    dest = ac.createMediaStreamDestination();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain).connect(dest);
    osc.start();
  } catch {
    /* opsional */
  }

  const videoStream = (canvas as any).captureStream(fps) as MediaStream;
  const tracks = [...videoStream.getVideoTracks(), ...(dest ? dest.stream.getAudioTracks() : [])];
  const stream = new MediaStream(tracks);

  let recorder: MediaRecorder | null = null;
  const chunks: BlobPart[] = [];

  if (hasMediaRecorder) {
    recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 5_000_000 });
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.start(250);
  }

  const narrations = opts.slides.map((s, i) =>
    slideNarration(s, i, opts.slides.length, opts.settings?.language || "id")
  );
  const cleanNarrations = narrations.map((n) => normalizeForSpeech(n, opts.settings?.language || "id"));

  let slideIdx = 0;
  let slideStart = performance.now();
  let stopped = false;
  let raf = 0;
  const t0 = performance.now();

  const durOf = (s: Slide) => Math.max(4, Number(s.duration_sec || 12)) * 1000;

  function frame() {
    if (stopped) return;
    const now = performance.now();
    const elapsed = now - slideStart;
    const dur = durOf(opts.slides[slideIdx]);
    const p = Math.min(1, elapsed / dur);
    const gt = (now - t0) / 1000;

    renderer.drawSlide(
      ctx,
      opts.slides[slideIdx],
      {
        // ekspor PDF/PPTX = gambar diam, jadi ekspresi netral (mulut tertutup)
        showAvatar: opts.showAvatar !== false,
        theme: opts.theme,
        avatar: opts.avatar,
        settings: opts.settings,
        time: gt,
        progress: p,
        state: {
          ...animateState(gt, { talking: opts.animate !== false }),
          // lipsync mengikuti narasi slide yang sedang direkam
          words: opts.animate === false ? undefined : cleanNarrations[slideIdx] || undefined,
          wordStart: 0,
          rate: (opts.settings as any)?.voiceRate ?? 1,
          energy: 0.6,
          expression: opts.avatar.expression || "warm",
        } as any,
        narration: opts.settings?.captions ? cleanNarrations[slideIdx] || undefined : undefined,
        slideIndex: slideIdx,
        slideTotal: opts.slides.length,
        projectTitle: opts.projectTitle,
      },
      width,
      height
    );

    const totalT = opts.slides.reduce((n, s) => n + durOf(s), 0);
    opts.onProgress?.(Math.min(1, (now - t0) / totalT));

    if (elapsed >= dur) {
      if (slideIdx >= opts.slides.length - 1) {
        finish();
        return;
      }
      slideIdx += 1;
      slideStart = now;
      opts.onSlide?.(slideIdx);
    }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    stopped = true;
    cancelAnimationFrame(raf);
    setTimeout(() => {
      try {
        recorder?.stop();
      } catch {}
      setTimeout(() => {
        try {
          ac?.close();
        } catch {}
        if (chunks.length) {
          const blob = new Blob(chunks, { type: mime.split(";")[0] || "video/webm" });
          opts.onDone?.(blob, mime.includes("mp4") ? "mp4" : "webm");
        } else {
          // fallback: unduh sebagai gambar berurutan bila recorder tidak tersedia
          opts.onError?.(new Error("Perekaman video tidak didukung peramban ini. Coba Chrome/Edge atau gunakan ekspor PDF."));
        }
      }, 600);
    }, 260);
  }

  raf = requestAnimationFrame(frame);

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      try {
        recorder?.stop();
      } catch {}
      try {
        ac?.close();
      } catch {}
    },
    canvas,
  };
}

export function safeName(s: string) {
  return (s || "videostudio").replace(/[^\w\s.-]+/g, "").replace(/\s+/g, "-").slice(0, 60).toLowerCase();
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
