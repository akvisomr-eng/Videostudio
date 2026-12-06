"use client";

import { SlideRenderer, VH, VW } from "./renderer";
import { animateState } from "./avatar";
import { slideNarration, speechDuration } from "./narasi";
import { Narrator, genderFromPreset, guessVoiceGender, loadVoices, normalizeForSpeech, splitForSpeech } from "./speech";
import { NeuralNarrator, neuralStatus, pickNeuralVoice } from "./ttsNeural";
import { calibrateRate } from "./viseme";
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
  /** "neural" (default bila tersedia) atau "device" */
  ttsEngine?: "neural" | "device";
  /** id suara neural, mis. id-ID-ArdiNeural */
  neuralVoice?: string;
  voiceGender?: "male" | "female" | "auto";
  voiceRate?: number;
  /**
   * Tempo bibir hasil kalibrasi awal (mis. dari Agen Animasi). Dipakai sampai
   * audio slide pertama selesai diukur, supaya pratinjau tidak bergerak lebih
   * lambat/cepat daripada hasil ekspor.
   */
  lipRate?: number;
};

/**
 * Memutar deck secara otomatis: slide + narasi + avatar + caption.
 * Juga dipakai saat ekspor video (direkam lewat captureStream).
 */
export function autoplay(canvas: HTMLCanvasElement, opts: AutoplayOpts, cbs: AutoplayCallbacks = {}): AutoplayHandle {
  const renderer = new SlideRenderer();
  const lang = opts.settings?.language || "id";
  const wantVoice = opts.settings?.narrator ?? true;
  const gender = opts.voiceGender || (opts.settings as any)?.voiceGender || genderFromPreset(opts.avatar?.preset);
  const voiceURI = opts.voiceURI ?? (opts.settings as any)?.voiceURI;
  const rate = opts.voiceRate ?? (opts.settings as any)?.voiceRate ?? 1;

  // mesin suara: neural (dewasa, natural) diutamakan; bisa dipaksa lewat settings
  const enginePref = opts.ttsEngine || (opts.settings as any)?.ttsEngine || "neural";
  let engine: "neural" | "device" = "device";
  if (enginePref === "neural" && wantVoice) {
    engine = "neural";
  } else if (enginePref === "device") {
    engine = "device";
  }

  const neuralVoice =
    opts.neuralVoice ||
    (opts.settings as any)?.neuralVoice ||
    pickNeuralVoice(lang === "en" ? "en" : "id", gender === "auto" ? "auto" : gender).id;

  const neural = new NeuralNarrator({ voice: neuralVoice, lang: lang === "en" ? "en" : "id", gender, rate });
  const useVoice = wantVoice && (engine === "neural" || Narrator.isSupported());
  const voiceLabel = engine === "neural" ? "neural" : "perangkat";

  const narrator = new Narrator({
    lang,
    gender,
    voiceURI,
    rate,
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
  /** rate bibir yang sudah dikalibrasi ke durasi audio frasa berjalan */
  let lipRate = opts.lipRate ?? opts.voiceRate ?? (opts.settings as any)?.voiceRate ?? 1;
  let spokenStart = 0;
  let speechDone = false;
  let spokenElapsed = 0;
  let lastTick = performance.now();

  const { w, h } = aspectSize(opts.settings?.aspect || "16:9");
  const drawW = canvas.width;
  const drawH = Math.round((drawW * h) / w);

  // laporkan suara yang benar-benar dipakai agar UI bisa memperingatkan
  if (engine === "neural") {
    const nv = pickNeuralVoice(lang === "en" ? "en" : "id", gender === "auto" ? "auto" : gender);
    cbs.onVoice?.({
      name: `${nv.name} (neural)`,
      lang: nv.lang,
      gender: nv.gender,
      matchesGender: true,
      matchesLang: true,
    });
  } else {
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
  }

  const narrations = opts.slides.map((s, i) => slideNarration(s, i, opts.slides.length, lang));

  /** Hentikan suara apa pun yang sedang berjalan (neural maupun perangkat). */
  function stopVoice() {
    try {
      neural.cancel();
    } catch {}
    try {
      narrator.cancel();
    } catch {}
    cbs.onTalking?.(false);
  }

  /** Ucapkan satu naskah dengan mesin yang sedang aktif. */
  function speakText(text: string) {
    if (!useVoice || !text) return;
    const cbsSpeech: any = {
      onStart: () => cbs.onTalking?.(true),
      onChunk: (chunk: string) => {
        // lipsync mengikuti frasa yang benar-benar sedang diucapkan
        spokenText = chunk;
        spokenStart = performance.now() / 1000;
      },
      onEnd: () => {
        speechDone = true;
        spokenText = "";
        cbs.onTalking?.(false);
      },
      onSpeak: (info: { text: string; duration: number; rate: number }) => {
        spokenText = info.text;
        lipRate = info.rate || lipRate;
        // waktu mulai disetel dari progres audio yang sebenarnya
        spokenStart = performance.now() / 1000;
      },
      onProgress: (sec: number) => {
        // bibir mengikuti jam audio, bukan jam dinding -> selalu pas
        spokenStart = performance.now() / 1000 - sec;
      },
      onError: () => {
        // server suara gagal -> beralih ke suara perangkat, jangan biarkan slide macet
        if (engine === "neural" && Narrator.isSupported()) {
          engine = "device";
          cbs.onVoice?.({
            name: "suara perangkat (cadangan)",
            lang,
            gender,
            matchesGender: true,
            matchesLang: true,
          });
          narrator.speak(text, cbsSpeech);
          return;
        }
        speechDone = true;
        cbs.onTalking?.(false);
      },
    };
    if (engine === "neural") {
      neural.speakChunks(splitForSpeech(normalizeForSpeech(text, lang)), cbsSpeech);
    } else {
      narrator.speak(text, cbsSpeech);
    }
  }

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
      speakText(currentNarration);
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
            stopVoice();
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
      lipRate,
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
      stopVoice();
    },
    get paused() {
      return paused;
    },
    toggle() {
      if (!paused) {
        paused = true;
        pausedElapsed = performance.now() - slideStart - pausedElapsed;
        stopVoice();
      } else {
        paused = false;
        slideStart = performance.now() - pausedElapsed;
        // ulangi narasi slide yang sedang berjalan
        speakText(currentNarration);
      }
    },
  };
}
