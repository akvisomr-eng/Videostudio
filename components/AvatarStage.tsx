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
import { getPixarAvatar, isPixarAvatar, preloadPixarAvatar } from "@/lib/pixar";

/**
 * Avatar 3D stylized (Pixar-like) berbasis portrait AI.
 * Dianimasikan dengan napas, parallax halus, dan indikator bicara
 * sehingga terasa hidup tanpa perlu model 3D berbayar.
 */
export function Pixar3DStage({
  preset,
  size = 320,
  talking = false,
  accent,
  round = true,
  className,
  paused = false,
  showWave = true,
}: {
  preset: string;
  size?: number;
  talking?: boolean;
  accent?: string;
  round?: boolean;
  className?: string;
  paused?: boolean;
  showWave?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const raf = useRef(0);
  const start = useRef(performance.now());
  const talkRef = useRef(talking);
  talkRef.current = talking;
  const avatar = getPixarAvatar(preset);

  useEffect(() => {
    let alive = true;
    preloadPixarAvatar(preset).then((img) => {
      if (alive) imgRef.current = img;
    });
    return () => {
      alive = false;
    };
  }, [preset]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !avatar) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ring = accent || avatar.accent;

    const loop = () => {
      const t = paused ? 1.4 : (performance.now() - start.current) / 1000;
      ctx.clearRect(0, 0, size, size);

      // panggung cahaya
      const plate = ctx.createRadialGradient(size / 2, size / 2, size * 0.05, size / 2, size / 2, size * 0.56);
      plate.addColorStop(0, hexA(avatar.bg, 0.5));
      plate.addColorStop(0.75, hexA(avatar.bg, 0.2));
      plate.addColorStop(1, hexA(avatar.bg, 0));
      ctx.fillStyle = plate;
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.56, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = hexA(ring, 0.2);
      ctx.lineWidth = Math.max(1, size * 0.006);
      ctx.setLineDash([size * 0.011, size * 0.024]);
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size * 0.465 + Math.sin(t * 0.9) * size * 0.006, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      const img = imgRef.current;
      if (img && img.complete && img.naturalWidth) {
        const breathe = Math.sin(t * 1.25) * 0.007;
        const bob = Math.sin(t * 1.15) * size * 0.007;
        const sway = Math.sin(t * 0.72) * size * 0.005;
        const dw = size * (1.06 + breathe);
        const dh = dw * (img.naturalHeight / img.naturalWidth);
        const dx = (size - dw) / 2 + sway;
        const dy = -size * 0.02 + bob;

        ctx.save();
        ctx.beginPath();
        if (round) ctx.arc(size / 2, size / 2, size * 0.5, 0, Math.PI * 2);
        else ctx.rect(0, 0, size, size);
        ctx.clip();
        ctx.drawImage(img, dx, dy, dw, dh);
        const vg = ctx.createLinearGradient(0, size * 0.6, 0, size);
        vg.addColorStop(0, "rgba(4,10,18,0)");
        vg.addColorStop(1, "rgba(4,10,18,0.5)");
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, size, size);
        ctx.restore();

        ctx.strokeStyle = hexA(ring, 0.5);
        ctx.lineWidth = Math.max(1.5, size * 0.008);
        ctx.beginPath();
        if (round) ctx.arc(size / 2, size / 2, size * 0.5 - ctx.lineWidth / 2, 0, Math.PI * 2);
        else ctx.rect(0, 0, size, size);
        ctx.stroke();

        if (showWave && talkRef.current) {
          const bars = 4;
          const bw = size * 0.028;
          const gap = size * 0.018;
          const bx = size / 2 - (bars * bw + (bars - 1) * gap) / 2;
          for (let i = 0; i < bars; i++) {
            const amp = (Math.sin(t * 9 + i * 1.7) * 0.5 + 0.5) * 0.9 + 0.2;
            const h = size * 0.018 + amp * size * 0.05;
            ctx.fillStyle = hexA(ring, 0.9);
            ctx.beginPath();
            ctx.roundRect?.(
              bx + i * (bw + gap),
              size * 0.9 - h,
              bw,
              Math.max(size * 0.012, h),
              bw / 2
            );
            if (!ctx.roundRect) ctx.rect(bx + i * (bw + gap), size * 0.9 - h, bw, h);
            ctx.fill();
          }
        }
      } else {
        // placeholder lembut sambil memuat
        ctx.fillStyle = "rgba(255,255,255,0.05)";
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
      raf.current = requestAnimationFrame(loop);
    };
    raf.current = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf.current);
  }, [avatar, size, round, accent, paused, showWave]);

  if (!avatar) return null;
  return (
    <div className={className} style={{ width: size, height: size }}>
      <canvas ref={ref} style={{ width: size, height: size }} className="select-none" />
    </div>
  );
}

function hexA(hex: string, a: number) {
  const h = (hex || "#12cf90").replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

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

/** Pilih otomatis: portrait 3D stylized atau ilustrasi canvas. */
export function AvatarAny({
  preset,
  size = 320,
  talking = false,
  accent,
  className,
  ring = true,
  paused,
}: {
  preset: string;
  size?: number;
  talking?: boolean;
  accent?: string;
  className?: string;
  ring?: boolean;
  paused?: boolean;
}) {
  if (isPixarAvatar(preset)) {
    return (
      <Pixar3DStage
        preset={preset}
        size={size}
        talking={talking}
        accent={accent}
        className={className}
        paused={paused}
      />
    );
  }
  return (
    <AvatarStage
      preset={preset}
      size={size}
      talking={talking}
      accent={accent}
      className={className}
      ring={ring}
      paused={paused}
    />
  );
}

export function PixarBadge({ preset, size = 40 }: { preset: string; size?: number }) {
  const a = getPixarAvatar(preset);
  if (!a) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={a.file}
      alt={a.name}
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="rounded-full border border-white/15 object-cover object-top"
    />
  );
}

export function AvatarBadge({ preset, size = 40 }: { preset: string; size?: number }) {
  if (isPixarAvatar(preset)) return <PixarBadge preset={preset} size={size} />;
  return <IllustrationBadge preset={preset} size={size} />;
}

function IllustrationBadge({ preset, size = 40 }: { preset: string; size?: number }) {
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
export { PIXAR_AVATARS, getPixarAvatar, isPixarAvatar } from "@/lib/pixar";
