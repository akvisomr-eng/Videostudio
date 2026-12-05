"use client";

import { useEffect, useRef, useState } from "react";
import { drawPortrait } from "@/lib/portrait";
import { customAvatarURL, getPixarAvatar, isCustomAvatar, isPixarAvatar, openMouthFile } from "@/lib/pixar";
import { getLocalCustom } from "@/lib/avatarGen";
import { PRESET_LANDMARKS, type FaceLandmarks } from "@/lib/face";
import type { AvatarConfig } from "@/lib/types";

type Props = {
  avatar: AvatarConfig;
  size: number;
  talking?: boolean;
  accent?: string;
  /** tampilkan piringan latar & cincin */
  stage?: boolean;
  round?: boolean;
  showWave?: boolean;
  /** 0..1 amplitudo bicara */
  speak?: number;
  /** frasa yang sedang diucapkan (lipsync per suku kata) */
  words?: string;
  /** detik saat frasa mulai diucapkan (performance.now()/1000) */
  wordStart?: number;
  rate?: number;
  className?: string;
  background?: string;
  paused?: boolean;
};

/**
 * Avatar portrait (3D stylized maupun hasil generator foto) dengan
 * lipsync, kedipan mata, dan gerakan kepala.
 */
export function PortraitAvatar({
  avatar,
  size,
  talking = false,
  accent,
  stage = true,
  round = true,
  showWave = true,
  speak,
  words,
  wordStart,
  rate,
  className,
  background,
  paused = false,
}: Props) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const raf = useRef(0);
  const start = useRef(performance.now());
  const talkRef = useRef(talking);
  const speakRef = useRef(speak);
  const wordsRef = useRef(words);
  const wordStartRef = useRef(wordStart);
  const rateRef = useRef(rate);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const openRef = useRef<HTMLImageElement | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);

  talkRef.current = talking;
  speakRef.current = speak;
  wordsRef.current = words;
  wordStartRef.current = wordStart;
  rateRef.current = rate;

  const preset = avatar?.preset || "";
  const customId = isCustomAvatar(preset) ? preset.replace("custom:", "") : "";
  const localCustom = customId ? getLocalCustom(customId) : undefined;
  const src = isPixarAvatar(preset)
    ? getPixarAvatar(preset)?.file || ""
    : localCustom?.dataURL || customAvatarURL(preset) || "";
  const meta = isPixarAvatar(preset) ? getPixarAvatar(preset) : null;
  const bgColor = background || meta?.bg || "#16324a";
  const ringColor = accent || meta?.accent || "#12cf90";
  const landmarks: FaceLandmarks | undefined =
    avatar?.landmarks || localCustom?.landmarks || (meta ? PRESET_LANDMARKS[meta.id] : undefined);

  useEffect(() => {
    let alive = true;
    setReady(false);
    setError(false);
    imgRef.current = null;
    if (!src) return;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (!alive) return;
      imgRef.current = img;
      setReady(true);
      // muat render mulut terbuka untuk mouth-swap
      const openSrc = isPixarAvatar(preset)
        ? openMouthFile(preset)
        : localCustom?.openURL || null;
      if (openSrc) {
        const o = new Image();
        o.crossOrigin = "anonymous";
        o.onload = () => {
          if (alive) openRef.current = o;
        };
        o.src = openSrc;
      }
    };
    img.onerror = () => alive && setError(true);
    img.src = src;
    return () => {
      alive = false;
    };
  }, [src]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !ready || !imgRef.current) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const started = performance.now();

    const loop = () => {
      const t = paused ? 1.4 : (performance.now() - started) / 1000;
      drawPortrait(ctx, {
        img: imgRef.current!,
        landmarks,
        size,
        x: 0,
        y: 0,
        t,
        talking: talkRef.current,
        speak: speakRef.current,
        openImage: openRef.current,
        words: wordsRef.current,
        wordStart: wordStartRef.current,
        rate: rateRef.current,
        accent: ringColor,
        background: bgColor,
        stage,
        round,
        showWave,
      });
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [ready, imgRef.current, size, landmarks, ringColor, bgColor, stage, round, showWave, paused]);

  if (error) {
    return (
      <div
        className={`grid place-items-center rounded-xl border border-white/10 bg-white/5 text-center text-[10px] text-slate-400 ${className || ""}`}
        style={{ width: size, height: size }}
      >
        Foto tidak dapat dimuat
      </div>
    );
  }

  return (
    <div className={className} style={{ width: size, height: size }}>
      <canvas ref={ref} style={{ width: size, height: size }} className="select-none" />
    </div>
  );
}
