"use client";

import { useEffect, useRef, useState } from "react";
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
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let alive = true;
    preloadPixarAvatar(preset).then((img) => {
      if (alive && img) {
        imgRef.current = img;
        setLoaded(true);
      }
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
      const cx = size / 2;
      const cy = size / 2;

      // panggung cahaya berdenyut
      const plate = ctx.createRadialGradient(cx, cy, size * 0.05, cx, cy, size * 0.6);
      plate.addColorStop(0, hexA(avatar.bg, 0.48 + Math.sin(t * 0.9) * 0.07));
      plate.addColorStop(0.72, hexA(avatar.bg, 0.18));
      plate.addColorStop(1, hexA(avatar.bg, 0));
      ctx.fillStyle = plate;
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.6, 0, Math.PI * 2);
      ctx.fill();

      // cincin berputar
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.16);
      ctx.strokeStyle = hexA(ring, 0.24);
      ctx.lineWidth = Math.max(1, size * 0.006);
      ctx.setLineDash([size * 0.02, size * 0.03]);
      ctx.beginPath();
      ctx.arc(0, 0, size * 0.472, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const img = imgRef.current;
      if (img && img.complete && img.naturalWidth) {
        const breathe = Math.sin(t * 1.5) * 0.018;
        const bob = Math.sin(t * 1.5 + 0.4) * size * 0.022;
        const sway = Math.sin(t * 0.62) * size * 0.012;
        const tilt = Math.sin(t * 0.48) * 0.018;
        const pulse = talkRef.current ? (Math.sin(t * 10) * 0.5 + 0.5) * 0.012 : 0;

        const dw = size * (1.12 + breathe + pulse);
        const dh = dw * (img.naturalHeight / img.naturalWidth);
        const dx = (size - dw) / 2 + sway;
        const dy = -size * 0.045 + bob;

        ctx.save();
        ctx.beginPath();
        if (round) ctx.arc(cx, cy, size * 0.5, 0, Math.PI * 2);
        else ctx.rect(0, 0, size, size);
        ctx.clip();

        const pivotY = size * 0.86;
        ctx.translate(cx, pivotY);
        ctx.rotate(tilt);
        ctx.translate(-cx, -pivotY);
        ctx.drawImage(img, dx, dy, dw, dh);

        // sapuan cahaya
        const sweepP = ((t * 0.18) % 1.6) - 0.3;
        const sx = sweepP * size * 1.6;
        const sheen = ctx.createLinearGradient(sx - size * 0.35, 0, sx + size * 0.35, size);
        sheen.addColorStop(0, "rgba(255,255,255,0)");
        sheen.addColorStop(0.5, "rgba(255,255,255,0.1)");
        sheen.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = sheen;
        ctx.fillRect(0, 0, size, size);

        if (talkRef.current) {
          const mg = ctx.createRadialGradient(cx, size * 0.42, 0, cx, size * 0.42, size * 0.3);
          mg.addColorStop(0, hexA(ring, 0.1 + (Math.sin(t * 8) * 0.5 + 0.5) * 0.12));
          mg.addColorStop(1, hexA(ring, 0));
          ctx.fillStyle = mg;
          ctx.fillRect(0, 0, size, size);
        }

        const vg = ctx.createLinearGradient(0, size * 0.58, 0, size);
        vg.addColorStop(0, "rgba(4,10,18,0)");
        vg.addColorStop(1, "rgba(4,10,18,0.55)");
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, size, size);
        ctx.restore();

        ctx.strokeStyle = hexA(ring, 0.5);
        ctx.lineWidth = Math.max(1.5, size * 0.008);
        ctx.beginPath();
        if (round) ctx.arc(cx, cy, size * 0.5 - ctx.lineWidth / 2, 0, Math.PI * 2);
        else ctx.rect(0, 0, size, size);
        ctx.stroke();

        if (showWave && talkRef.current) {
          const bars = 5;
          const bw = size * 0.026;
          const gap = size * 0.016;
          const bx = cx - (bars * bw + (bars - 1) * gap) / 2;
          for (let i = 0; i < bars; i++) {
            const amp = (Math.sin(t * 10 + i * 1.5) * 0.5 + 0.5) * 0.9 + 0.15;
            const h = size * 0.014 + amp * size * 0.052;
            ctx.fillStyle = hexA(ring, 0.9);
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(bx + i * (bw + gap), size * 0.9 - h, bw, Math.max(size * 0.01, h), bw / 2);
            else ctx.rect(bx + i * (bw + gap), size * 0.9 - h, bw, h);
            ctx.fill();
          }
        }
      } else {
        ctx.fillStyle = "rgba(255,255,255,0.05)";
        ctx.beginPath();
        ctx.arc(cx, cy, size * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
      raf.current = requestAnimationFrame(loop);
    };
  }, [avatar, size, round, accent, paused, showWave, loaded]);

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
