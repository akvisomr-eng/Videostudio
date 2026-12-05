"use client";

import { useEffect, useRef } from "react";
import { SlideRenderer, VH, VW } from "@/lib/renderer";
import { animateState } from "@/lib/avatar";
import type { AvatarConfig, Slide, Theme } from "@/lib/types";

const renderer = typeof window !== "undefined" ? new SlideRenderer() : (null as any);

export function SlideCanvas({
  slide,
  theme,
  avatar,
  index,
  total,
  projectTitle,
  progress = 0.35,
  time = 0,
  talking = false,
  captions,
  width = 640,
  className,
  narration,
  watermark,
}: {
  slide: Slide;
  theme: Theme;
  avatar: AvatarConfig;
  index?: number;
  total?: number;
  projectTitle?: string;
  progress?: number;
  time?: number;
  talking?: boolean;
  captions?: boolean;
  width?: number;
  className?: string;
  narration?: string;
  watermark?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const h = Math.round((width * VH) / VW);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const r = new SlideRenderer();
    const state = {
      ...animateState(time, { talking }),
      expression: avatar?.expression || "warm",
      talking,
      energy: 0.6,
    };
    r.drawSlide(
      ctx,
      slide,
      {
        theme,
        avatar,
        settings: { captions, narrator: true },
        time,
        progress,
        state: state as any,
        narration,
        slideIndex: index,
        slideTotal: total,
        projectTitle,
        watermark,
      },
      Math.round(width * dpr),
      Math.round(h * dpr)
    );
  }, [slide, theme, avatar, index, total, projectTitle, progress, time, talking, captions, width, narration, watermark]);

  return <canvas ref={ref} className={className} />;
}
