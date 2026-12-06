"use client";

import { SlideRenderer } from "./renderer";
import { preloadPixarAvatar } from "./pixar";
import { slideNarration, speechDuration } from "./narasi";
import { normalizeForSpeech, splitForSpeech } from "./speech";
import { calibrateRate } from "./viseme";
import { animateState } from "./avatar";
import { aspectSize, type AvatarConfig, type DeckSettings, type Slide, type Theme } from "./types";
import { pickNeuralVoice, synthesizeSpeech } from "./ttsNeural";
import { animatedSlide } from "./book/compose";
import { getVideo, preloadVideos } from "./video";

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
  /** "neural" = suara server ikut terekam ke video (default bila narasi aktif) */
  ttsEngine?: "neural" | "device";
  /** id suara neural, mis. id-ID-ArdiNeural */
  neuralVoice?: string;
  /** karakter suara yang diminta (ikut avatar bila kosong) */
  voiceGender?: "male" | "female" | "auto";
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

  // Video slide harus siap sebelum frame pertama direkam, kalau tidak detik
  // awal tiap slide akan terekam sebagai kotak kosong.
  await preloadVideos(
    opts.slides.map((s) => s.video?.url),
    opts.slides.map((s) => s.video?.poster || s.image_url)
  );

  /**
   * Audio video slide ikut terekam? Ya, bila video punya suara.
   *
   * Elemen video diputar tanpa suara di speaker (supaya tidak menabrak narasi
   * dan memenuhi syarat autoplay), lalu suaranya disalurkan ke bus rekaman.
   * Tanpa langkah ini, rekaman akan bisu video — padahal guru mengunggah video
   * yang mungkin berisi penjelasan.
   */
  const videoNodes: { el: HTMLMediaElement; src: MediaElementAudioSourceNode; gain: GainNode }[] = [];
  function wireVideoAudio() {
    if (!ac || !dest) return;
    for (const s of opts.slides) {
      const url = s.video?.url;
      if (!url) continue;
      const el = getVideo(url);
      if (!el) continue;
      if (videoNodes.some((v) => v.el === el)) continue;
      try {
        const src = ac.createMediaElementSource(el);
        const gain = ac.createGain();
        gain.gain.value = 0.9;
        // hanya ke rekaman: speaker tetap milik narasi
        src.connect(gain).connect(dest);
        videoNodes.push({ el, src, gain });
      } catch {
        // elemen yang sama sudah terhubung ke context lain — lewati
      }
    }
  }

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
  /** titik sambung untuk audio narasi (masuk ke rekaman + speaker) */
  let voiceBus: GainNode | null = null;
  try {
    ac = new (window.AudioContext || (window as any).webkitAudioContext)();
    dest = ac.createMediaStreamDestination();
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    gain.gain.value = 0.0001;
    osc.connect(gain).connect(dest);
    osc.start();

    voiceBus = ac.createGain();
    voiceBus.gain.value = 1;
    voiceBus.connect(dest);
    voiceBus.connect(ac.destination); // pengguna tetap mendengar narasi
  } catch {
    /* opsional */
  }

  wireVideoAudio();

  /* ---- narasi neural: sintesis per slide, diputar & direkam ---- */
  const lang: "id" | "en" = (opts.settings?.language as any) === "en" ? "en" : "id";
  const wantNeural =
    (opts.ttsEngine || (opts.settings as any)?.ttsEngine || "neural") === "neural" &&
    (opts.settings?.narrator ?? true);
  const neuralVoiceId =
    opts.neuralVoice ||
    (opts.settings as any)?.neuralVoice ||
    pickNeuralVoice(lang, opts.voiceGender || "auto").id;
  const neuralGender = opts.voiceGender || "auto";
  let neuralOk = wantNeural;
  let neuralSources: AudioBufferSourceNode[] = [];

  function stopNeuralAudio() {
    for (const src of neuralSources) {
      try {
        src.stop();
      } catch {}
    }
    neuralSources = [];
  }
  /** Putar buffer audio narasi; resolve saat selesai. */
  function playBuffer(buf: AudioBuffer): Promise<void> {
    return new Promise((resolve) => {
      if (!ac || !voiceBus) return resolve();
      const src = ac.createBufferSource();
      src.buffer = buf;
      src.connect(voiceBus);
      neuralSources.push(src);
      src.onended = () => resolve();
      src.start();
    });
  }

  const narrations = opts.slides.map((s, i) =>
    slideNarration(s, i, opts.slides.length, opts.settings?.language || "id")
  );
  const cleanNarrations = narrations.map((n) => normalizeForSpeech(n, opts.settings?.language || "id"));

  // Sintesis seluruh narasi lebih dulu supaya video punya audio utuh & durasi pas
  const audioPerSlide: { buf: AudioBuffer; text: string }[] = [];
  if (neuralOk && ac) {
    opts.onProgress?.(0);
    for (let i = 0; i < cleanNarrations.length; i++) {
      const text = cleanNarrations[i];
      if (!text) {
        audioPerSlide.push(null as any);
        continue;
      }
      try {
        const chunks = splitForSpeech(text, 180);
        const parts: AudioBuffer[] = [];
        for (const c of chunks) {
          const { blob } = await synthesizeSpeech({
            text: c,
            voice: neuralVoiceId,
            lang,
            gender: neuralGender as any,
            rate: (opts.settings as any)?.voiceRate ?? 1,
          });
          const arr = await blob.arrayBuffer();
          parts.push(await ac.decodeAudioData(arr));
        }
        const total = parts.reduce((n, b) => n + b.duration, 0);
        const buf = ac.createBuffer(2, Math.max(1, Math.ceil(total * ac.sampleRate)), ac.sampleRate);
        let at = 0;
        for (const b of parts) {
          for (let ch = 0; ch < Math.min(2, b.numberOfChannels); ch++) {
            buf.copyToChannel(b.getChannelData(ch), ch, at);
          }
          at += Math.ceil(b.duration * ac.sampleRate);
        }
        audioPerSlide.push({ buf, text });
      } catch {
        // server suara tidak tersedia -> lanjut tanpa audio neural
        neuralOk = false;
        audioPerSlide.length = 0;
        break;
      }
    }
  }
  const speechOk = neuralOk;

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



  let slideIdx = 0;
  let slideStart = performance.now();
  let stopped = false;
  let raf = 0;
  const t0 = performance.now();

  const durOf = (s: Slide, i?: number) => {
    const minDur = Math.max(4, Number(s.duration_sec || 12)) * 1000;
    const au = i != null ? audioPerSlide[i]?.buf.duration : undefined;
    // bila ada audio narasi, durasi slide mengikuti panjang audionya
    return au ? Math.max(minDur, (au + 0.8) * 1000) : minDur;
  };

  /** mulai audio narasi slide (bila tersedia) */
  function startSlideAudio(i: number) {
    stopNeuralAudio();
    const entry = audioPerSlide[i];
    if (!entry || !speechOk) return;
    void playBuffer(entry.buf);
  }

  function frame() {
    if (stopped) return;
    const now = performance.now();
    const elapsed = now - slideStart;
    const dur = durOf(opts.slides[slideIdx], slideIdx);
    const p = Math.min(1, elapsed / dur);
    const gt = (now - t0) / 1000;
    // lipsync: kalimat yang sedang diputar (bila ada audio), jika tidak narasi penuh
    const au = speechOk ? audioPerSlide[slideIdx] : null;
    const liveText = au
      ? sentenceAt(au.buf.duration, elapsed / 1000, au.text)
      : cleanNarrations[slideIdx] || undefined;

    // animasi halaman buku ikut terekam, sama seperti pratinjau
    const slideNow = opts.slides[slideIdx] as any;
    const drawable =
      slideNow.bookMotion || slideNow.hotspots?.length
        ? // waktu DI DALAM halaman (detik) — dipakai animasi hotspot & kamera
          animatedSlide(slideNow, slideNow.bookMotion, p, elapsed / 1000, slideIdx)
        : opts.slides[slideIdx];

    renderer.drawSlide(
      ctx,
      drawable,
      {
        // ekspor PDF/PPTX = gambar diam, jadi ekspresi netral (mulut tertutup)
        showAvatar: opts.showAvatar !== false,
        theme: opts.theme,
        avatar: opts.avatar,
        settings: opts.settings,
        time: gt,
        localTime: elapsed / 1000,
        progress: p,
        state: {
          ...animateState(gt, { talking: opts.animate !== false }),
          // lipsync mengikuti kalimat yang benar-benar sedang berbunyi
          words: opts.animate === false ? undefined : liveText,
          wordStart: au ? gt - elapsed / 1000 : 0,
          lipRate: au ? calibrateRate(liveText || "", au.buf.duration) : 1,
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

    const totalT = opts.slides.reduce((n, s, i) => n + durOf(s, i), 0);
    opts.onProgress?.(Math.min(1, (now - t0) / totalT));

    if (elapsed >= dur) {
      if (slideIdx >= opts.slides.length - 1) {
        finish();
        return;
      }
      slideIdx += 1;
      slideStart = now;
      opts.onSlide?.(slideIdx);
      startSlideAudio(slideIdx);
    }
    raf = requestAnimationFrame(frame);
  }

  function finish() {
    stopped = true;
    cancelAnimationFrame(raf);
    stopNeuralAudio();
    for (const v of videoNodes) {
      try {
        v.el.pause();
      } catch {}
    }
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

  startSlideAudio(0);
  raf = requestAnimationFrame(frame);

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      stopNeuralAudio();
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

/** Ambil kalimat yang kira-kira sedang berbunyi pada detik tertentu. */
function sentenceAt(totalSec: number, atSec: number, text: string) {
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 1) return text;
  const chars = sentences.map((s) => s.length);
  const all = chars.reduce((a, b) => a + b, 0) || 1;
  let acc = 0;
  const ratio = totalSec > 0 ? Math.min(0.999, atSec / totalSec) : 0;
  for (let i = 0; i < sentences.length; i++) {
    acc += chars[i] / all;
    if (ratio <= acc) return sentences[i];
  }
  return sentences[sentences.length - 1];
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
