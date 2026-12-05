"use client";

import { SlideRenderer, VH, VW } from "./renderer";
import { animateState } from "./avatar";
import { slideNarration, speechDuration } from "./narasi";
import { Narrator, genderFromPreset, guessVoiceGender, loadVoices, normalizeForSpeech, splitForSpeech } from "./speech";
import { aspectSize, type AvatarConfig, type DeckSettings, type Slide, type Theme } from "./types";

export type AutoplayCallbacks = {
  onSlide?: (index: number) => void;
  onNarration?: (text: string, index: number) => void;
  onProgress?: (p: number) => void;
  onEnd?: () => void;
  onTalking?: (t: boolean) => void;
  /** info suara yang benar-benar dipakai (untuk peringatan di UI) */
  onVoice?: (info: { name: string; lang: string; gender: string; matchesGender: boolean; matchesLang: boolean }) => void;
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
  /** paksa suara tertentu (dipilih pengguna) */
  voiceURI?: string;
  voiceGender?: "male" | "female" | "auto";
  voiceRate?: number;
};

/**
 * Memutar deck secara otomatis: slide + narasi + avatar + caption.
 * Juga dipakai saat ekspor video (direkam lewat captureStream).
 */
export function autoplay(canvas: HTMLCanvasElement, opts: AutoplayOpts, cbs: AutoplayCallbacks = {}): AutoplayHandle {
  const renderer = new SlideRenderer();
  const lang = opts.settings?.language || "id";
  const useVoice = (opts.settings?.narrator ?? true) && Narrator.isSupported();
  const gender = opts.voiceGender || (opts.settings as any)?.voiceGender || genderFromPreset(opts.avatar?.preset);
  const voiceURI = opts.voiceURI ?? (opts.settings as any)?.voiceURI;
  const narrator = new Narrator({
    lang,
    gender,
    voiceURI,
    rate: opts.voiceRate ?? (opts.settings as any)?.voiceRate ?? 1,
  });

  let raf = 0;
  let stopped = false;
  let paused = false;
  let slideIdx = 0;
  let slideStart = performance.now();
  let pausedElapsed = 0; // waktu berjalan per slide saat dijeda
  let slideDuration = 0;
  let currentNarration = "";
  let spokenText = "";
  let spokenStart = 0;
  let speechDone = false;
  let spokenElapsed = 0;
  let lastTick = performance.now();

  const { w, h } = aspectSize(opts.settings?.aspect || "16:9");
  const drawW = canvas.width;
  const drawH = Math.round((drawW * h) / w);

  // laporkan suara yang benar-benar dipakai agar UI bisa memperingatkan
  narrator.init().then(() => {
    const v = narrator.getVoice();
    if (!v) return;
    const vg = guessVoiceGender(v);
    cbs.onVoice?.({
      name: v.name,
      lang: v.lang,
      gender: vg,
      matchesGender: gender === "auto" || vg === "unknown" || vg === gender,
      matchesLang: narrator.voiceMatchesLanguage(),
    });
  });

  const narrations = opts.slides.map((s, i) => slideNarration(s, i, opts.slides.length, lang));

  function beginSlide(i: number) {
    slideIdx = i;
    slideStart = performance.now();
    pausedElapsed = 0;
    currentNarration = narrations[i] || "";
    speechDone = false;
    spokenElapsed = 0;
    cbs.onSlide?.(i);
    cbs.onNarration?.(currentNarration, i);

    // durasi: cukup untuk narasi + jeda, minimal sesuai durasi slide
    spokenText = "";
    spokenStart = performance.now() / 1000;
    const speechSec = speechDuration(normalizeForSpeech(currentNarration, lang));
    const minDur = Number(opts.slides[i].duration_sec || 12);
    slideDuration = Math.max(minDur, speechSec + 1.2) * 1000;

    if (useVoice && currentNarration) {
      narrator.speak(currentNarration, {
        onStart: () => cbs.onTalking?.(true),
        onChunk: (chunk) => {
          // lipsync mengikuti frasa yang benar-benar sedang diucapkan
          spokenText = chunk;
          spokenStart = performance.now() / 1000;
        },
        onEnd: () => {
          speechDone = true;
          spokenText = "";
          cbs.onTalking?.(false);
        },
      });
    } else {
      cbs.onTalking?.(true);
      speechDone = true; // tanpa suara: cukup timer
    }
  }

  function tick(now: number) {
    if (stopped) return;
    lastTick = now;

    if (!paused) {
      const elapsed = now - slideStart - pausedElapsed;
      spokenElapsed = elapsed;
      const p = Math.min(1, elapsed / Math.max(1000, slideDuration));

      if (elapsed >= slideDuration && (speechDone || elapsed >= slideDuration + 4000)) {
        if (slideIdx >= opts.slides.length - 1) {
          if (opts.loop) {
            beginSlide(0);
          } else {
            stopped = true;
            cancelAnimationFrame(raf);
            narrator.cancel();
            cbs.onTalking?.(false);
            cbs.onEnd?.();
            return;
          }
        } else {
          beginSlide(slideIdx + 1);
        }
      }

      cbs.onProgress?.(Math.min(1, elapsed / Math.max(1, slideDuration)));
    }

    const ctx = canvas.getContext("2d")!;
    const globalT = now / 1000;
    const elapsedNow = paused ? pausedElapsed : now - slideStart - pausedElapsed;
    const progress = Math.min(1, elapsedNow / Math.max(1, slideDuration));
    if (canvas.height !== drawH) canvas.height = drawH;

    const talking = !speechDone || paused;
    // tanpa suara (mode bisu), timer tetap perlu menggerakkan mulut
    if (!useVoice && currentNarration && !spokenText) {
      spokenText = currentNarration;
      spokenStart = slideStart / 1000;
    }
    // teks lip-sync: pakai frasa aktif, atau narasi penuh bila belum ada chunk
    const lipsyncText = spokenText || (talking ? currentNarration : "");
    const state = {
      ...animateState(globalT, { talking }),
      expression: opts.avatar?.expression || "warm",
      talking: talking && !paused,
      energy: 0.6,
      words: lipsyncText,
      wordStart: spokenStart,
      rate: (opts.settings as any)?.voiceRate ?? 1,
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
      if (!paused) {
        paused = true;
        pausedElapsed = performance.now() - slideStart - pausedElapsed;
        narrator.cancel();
        cbs.onTalking?.(false);
      } else {
        paused = false;
        slideStart = performance.now() - pausedElapsed;
        // ulangi kalimat yang sedang berjalan
        const text = currentNarration;
        if (useVoice && text) {
          narrator.speak(text, {
            onStart: () => cbs.onTalking?.(true),
            onChunk: (chunk) => {
              spokenText = chunk;
              spokenStart = performance.now() / 1000;
            },
            onEnd: () => {
              speechDone = true;
              spokenText = "";
              cbs.onTalking?.(false);
            },
          });
        }
      }
    },
  };
}
