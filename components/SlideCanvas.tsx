"use client";

import { useEffect, useRef } from "react";
import { SlideRenderer, VH, VW } from "@/lib/renderer";
import { animateState } from "@/lib/avatar";
import type { AvatarConfig, Slide, Theme } from "@/lib/types";
import { animatedSlide } from "@/lib/book/compose";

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
  avatarReady,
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
  /**
   * Naikkan nilainya setelah gambar avatar selesai di-preload. Tanpa ini,
   * canvas bisa menangkap frame pertama sebelum potret termuat dan menampilkan
   * avatar ilustrasi cadangan (terlihat seperti "avatar salah").
   */
  avatarReady?: number;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const raf = useRef(0);
  const animRef = useRef(0);

  useEffect(() => {
    animRef.current = time || 0;
  }, [time]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const h = Math.round((width * VH) / VW);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(h * dpr);
    // Ukuran layar TIDAK dipatok piksel di sini: kelas dari pemanggil (mis.
    // "w-full") yang menentukan. Dulu `style.width` ditimpa ke nilai piksel
    // tetap, sehingga di layar sempit canvas melebar keluar kartu dan tampilan
    // terlihat rusak. Rasio tetap dijaga lewat width/height atribut.
    canvas.style.aspectRatio = `${VW} / ${VH}`;
    canvas.style.width = "100%";
    canvas.style.height = "auto";
    canvas.style.maxWidth = `${width}px`;

    const r = new SlideRenderer();
    const started = performance.now();

    const drawFrame = (now: number) => {
      // waktu animasi berjalan sendiri agar avatar & latar tidak beku
      const t = animRef.current + (now - started) / 1000;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const state = {
        ...animateState(t, { talking }),
        expression: avatar?.expression || "warm",
        talking,
        energy: 0.6,
      };
      // halaman buku: gambar bergerak sendiri di kartu pratinjau
      // `t` = detik sejak halaman ini tampil, jadi animasi titik sentuh
      // berjalan pada detik yang dipilih guru di halaman tersebut.
      const drawn =
        slide.bookMotion || slide.hotspots?.length
          ? animatedSlide(slide, slide.bookMotion, progress, t, index ?? 0)
          : slide;
      r.drawSlide(
        ctx,
        drawn,
        {
          theme,
          avatar,
          settings: { captions, narrator: true },
          time: t,
          // detik di dalam slide: video slide mulai dari frame awal tiap halaman
          localTime: t,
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
      raf.current = requestAnimationFrame(drawFrame);
    };

    raf.current = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(raf.current);
  }, [slide, theme, avatar, index, total, projectTitle, progress, talking, captions, width, narration, watermark, avatarReady]);

  return <canvas ref={ref} className={className} />;
}
