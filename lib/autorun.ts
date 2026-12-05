"use client";

import { SlideRenderer, VH, VW } from "./renderer";
import { animateState } from "./avatar";
import { captionChunks, slideNarration, speechDuration } from "./narasi";
import { aspectSize, type AvatarConfig, type DeckSettings, type Slide, type Theme } from "./types";

export type AutoplayCallbacks = {
  onSlide?: (index: number) => void;
  onNarration?: (text: string, index: number) => void;
  onProgress?: (p: number) => void;
  onEnd?: () => void;
  onTalking?: (t: boolean) => void;
};

export type AutoplayHandle = {
  stop: () => void;
  paused: boolean;
  toggle: () => void;
};

type AutoplayOpts = {
  slides: Slide[];
  theme: Theme;
  avatar: AvatarConfig;
  settings: DeckSettings;
  projectTitle?: string;
  loop?: boolean;
};

/** Utterance TTS bebas biaya memakai Web Speech API. */
class Narrator {
  private utter: SpeechSynthesisUtterance | null = null;
  private supported: boolean;

  constructor(private lang: "id" | "en" = "id") {
    this.supported = typeof window !== "undefined" && "speechSynthesis" in window;
  }

  static isSupported() {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  speak(text: string, cbs: { onStart?: () => void; onEnd?: () => void }) {
    if (!this.supported || !text) {
      // fallback tanpa suara: selesai sesuai estimasi durasi
      const ms = speechDuration(text) * 1000;
      cbs.onStart?.();
      setTimeout(() => cbs.onEnd?.(), ms);
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    this.utter = u;
    const voices = window.speechSynthesis.getVoices();
    const pref =
      voices.find((v) => v.lang?.toLowerCase().startsWith(this.lang === "id" ? "id" : "en")) ||
      voices.find((v) => v.default);
    if (pref) u.voice = pref;
    u.lang = this.lang === "id" ? "id-ID" : "en-US";
    u.rate = 1.02;
    u.pitch = 1.02;
    u.onstart = () => cbs.onStart?.();
    u.onend = () => cbs.onEnd?.();
    u.onerror = () => cbs.onEnd?.();
    window.speechSynthesis.speak(u);
  }

  cancel() {
    if (this.supported) window.speechSynthesis.cancel();
  }
}

/**
 * Memutar deck secara otomatis: slide + narasi + avatar + caption.
 * Juga dipakai saat ekspor video (direkam lewat captureStream).
 */
export function autoplay(canvas: HTMLCanvasElement, opts: AutoplayOpts, cbs: AutoplayCallbacks = {}): AutoplayHandle {
  const renderer = new SlideRenderer();
  const narrator = new Narrator(opts.settings?.language || "id");
  const useVoice = (opts.settings?.narrator ?? true) && Narrator.isSupported();

  let raf = 0;
  let stopped = false;
  let paused = false;
  let slideIdx = 0;
  let slideStart = performance.now();
  let slideDuration = 0;
  let currentNarration = "";
  let chunkIdx = 0;
  let chunksDone = false;
  let active = true;
  let lastTick = performance.now();

  const { w, h } = aspectSize(opts.settings?.aspect || "16:9");
  const drawW = canvas.width;
  const drawH = Math.round((drawW * h) / w);

  const narrations = opts.slides.map((s, i) => slideNarration(s, i, opts.slides.length, opts.settings?.language || "id"));

  function beginSlide(i: number) {
    slideIdx = i;
    slideStart = performance.now();
    currentNarration = narrations[i] || "";
    cbs.onSlide?.(i);
    cbs.onNarration?.(currentNarration, i);

    // durasi dinamis: ikuti panjang narasi
    const estimate = Math.max(opts.slides[i].duration_sec || 12, speechDuration(currentNarration));
    slideDuration = estimate * 1000;
    chunkIdx = 0;
    chunksDone = false;

    if (useVoice && currentNarration) {
      const chunks = captionChunks(currentNarration, 220);
      const speakNext = () => {
        if (stopped || slideIdx !== i) return;
        if (chunkIdx >= chunks.length) {
          chunksDone = true;
          return;
        }
        const c = chunks[chunkIdx++];
        narrator.speak(c, {
          onStart: () => cbs.onTalking?.(true),
          onEnd: () => {
            cbs.onTalking?.(false);
            setTimeout(speakNext, 120);
          },
        });
      };
      speakNext();
    } else {
      // tanpa suara, mulut tetap bergerak selama slide berjalan
      cbs.onTalking?.(true);
    }
  }

  function tick(now: number) {
    if (stopped) return;
    const dt = now - lastTick;
    lastTick = now;

    if (!paused) {
      const elapsed = now - slideStart;
      const p = Math.min(1, elapsed / Math.max(1000, slideDuration));

      // lanjut bila waktu habis, atau narasi sudah selesai + jeda
      const minimumElapsed = Math.min(slideDuration, speechDuration(currentNarration) * 1000 + 500);
      if (elapsed >= slideDuration && (p >= 1 || chunksDone)) {
        if (slideIdx >= opts.slides.length - 1) {
          if (opts.loop) {
            beginSlide(0);
          } else {
            stopped = true;
            cbs.onEnd?.();
            return;
          }
        } else {
          beginSlide(slideIdx + 1);
        }
      } else if (elapsed >= slideDuration) {
        slideDuration = Math.max(slideDuration, minimumElapsed);
      }

      cbs.onProgress?.(Math.min(1, (now - slideStart) / slideDuration));
    }

    const ctx = canvas.getContext("2d")!;
    const t = (now - (active ? (beginSlide as any)._t0 || 0 : 0)) / 1000;
    const globalT = now / 1000;
    const progress = Math.min(1, (now - slideStart) / slideDuration);
    if (canvas.height !== drawH) canvas.height = drawH;

    const state = {
      ...animateState(globalT, { talking: useVoice ? !chunksDone : true }),
      expression: opts.avatar?.expression || "warm",
      talking: true,
      energy: 0.6,
    };

    renderer.drawSlide(
      ctx,
      opts.slides[slideIdx],
      {
        theme: opts.theme,
        avatar: opts.avatar,
        settings: { ...opts.settings },
        time: globalT,
        progress,
        state: state as any,
        narration: opts.settings?.captions ? currentNarration : undefined,
        slideIndex: slideIdx,
        slideTotal: opts.slides.length,
        projectTitle: opts.projectTitle,
      },
      canvas.width,
      drawH
    );

    raf = requestAnimationFrame(tick);
  }

  beginSlide(0);
  raf = requestAnimationFrame(tick);

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      narrator.cancel();
      cbs.onTalking?.(false);
    },
    get paused() {
      return paused;
    },
    toggle() {
      paused = !paused;
      if (paused) {
        narrator.cancel();
        slideStart = performance.now() - slideStart; // tidak dipakai; sederhanakan:
      } else {
        slideStart = performance.now();
        narrator.cancel();
      }
    },
  };
}
