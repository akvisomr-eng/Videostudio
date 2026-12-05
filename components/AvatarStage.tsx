"use client";

import { useEffect, useRef } from "react";
import {
  AVATAR_EXPRESSIONS,
  AVATAR_PRESETS,
  animateState,
  defaultAvatarState,
  drawAvatar,
  type ExpressionKey,
} from "@/lib/avatar";

/**
 * Avatar ilustrasi bergerak — animasi canvas 60fps.
 * `talking` mengaktifkan viseme mulut, `listening` mode tenang.
 */
export function AvatarStage({
  preset = "narrator",
  expression = "warm",
  talking = false,
  size = 320,
  bust = true,
  ring = true,
  accent,
  className,
  intensity = 1,
  paused = false,
  glowClass = "",
}: {
  preset?: string;
  expression?: ExpressionKey;
  talking?: boolean;
  size?: number;
  bust?: boolean;
  ring?: boolean;
  accent?: string;
  className?: string;
  intensity?: number;
  paused?: boolean;
  glowClass?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const raf = useRef(0);
  const start = useRef(performance.now());
  const talkRef = useRef(talking);
  const exprRef = useRef(expression);

  talkRef.current = talking;
  exprRef.current = expression;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const loop = () => {
      const t = paused ? 1.2 : (performance.now() - start.current) / 1000;
      ctx.clearRect(0, 0, size, size);
      const st = {
        ...defaultAvatarState(t),
        ...animateState(t, { talking: talkRef.current, intensity }),
        expression: exprRef.current,
      };
      const presetDef = AVATAR_PRESETS[preset] || AVATAR_PRESETS.narrator;
      const key = accent ? "__custom" : preset;
      if (accent) AVATAR_PRESETS.__custom = { ...presetDef, palette: { ...presetDef.palette, accent } };
      drawAvatar(ctx, key, st, { size, bust, ring, ringColor: accent });
      if (accent) delete AVATAR_PRESETS.__custom;
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [preset, size, bust, ring, accent, intensity, paused]);

  return (
    <div className={className} style={{ width: size, height: size }}>
      <canvas
        ref={ref}
        style={{ width: size, height: size }}
        className={`select-none ${glowClass || "drop-shadow-[0_20px_60px_rgba(18,207,144,0.18)]"}`}
      />
    </div>
  );
}

export function AvatarBadge({ preset, size = 40 }: { preset: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = size * dpr;
    c.height = size * dpr;
    const ctx = c.getContext("2d")!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawAvatar(ctx, preset, defaultAvatarState(0.4), { size, bust: true, ring: true });
  }, [preset, size]);
  return (
    <canvas
      ref={ref}
      style={{ width: size, height: size }}
      className="rounded-full border border-white/10 bg-ink-900"
    />
  );
}

export { AVATAR_PRESETS, AVATAR_EXPRESSIONS };
