"use client";

/**
 * Penggambar avatar portrait: dipakai oleh pratinjau React, slide, ekspor
 * PDF/PPTX, dan rekaman video — sehingga tampilannya selalu identik.
 *
 * Fitur: piringan latar, cincin aksen, napas/angguk/kemiringan kepala,
 * kedipan mata, lipsync (tambal mulut), sapuan cahaya, indikator bicara.
 */

import { DEFAULT_LANDMARKS, type FaceLandmarks } from "./face";
import {
  makeFaceFrame,
  patchBlink,
  patchMouth,
  sampleMouthColors,
  sampleSkinColor,
  type MouthSkin,
} from "./facefx";
import { drawMouthSwap } from "./mouthswap";

export type PortraitDrawOptions = {
  img: HTMLImageElement;
  landmarks?: FaceLandmarks;
  size: number;
  x?: number;
  y?: number;
  t: number;
  talking?: boolean;
  /** 0..1 amplitudo bicara (menimpa animasi prosedural) */
  speak?: number;
  /** frasa yang sedang diucapkan (lipsync per suku kata) */
  words?: string;
  /** waktu mulai frasa (detik pada jam animasi) */
  wordStart?: number;
  /** kecepatan bicara relatif */
  rate?: number;
  /** render mulut terbuka (mouth-swap) */
  openImage?: HTMLImageElement | null;
  accent?: string;
  background?: string;
  /** gambar piringan latar & cincin */
  stage?: boolean;
  round?: boolean;
  showWave?: boolean;
  /** cache warna per gambar agar tidak dihitung tiap frame */
  skinCache?: Map<HTMLImageElement, { mouth: MouthSkin; skin: string }>;
};

const cache: WeakMap<HTMLImageElement, { mouth: MouthSkin; skin: string }> = new WeakMap();
let scratch: CanvasRenderingContext2D | null = null;

function getScratch(w: number, h: number) {
  if (typeof document === "undefined") return null;
  if (!scratch) {
    const c = document.createElement("canvas");
    scratch = c.getContext("2d", { willReadFrequently: true });
  }
  const canvas = scratch!.canvas;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return scratch;
}

function colorsFor(img: HTMLImageElement, lm: FaceLandmarks) {
  const hit = cache.get(img);
  if (hit) return hit;
  const ctx = getScratch(img.naturalWidth || img.width, img.naturalHeight || img.height);
  if (!ctx) {
    return {
      mouth: {
        dark: "rgb(70,30,34)",
        lip: "rgb(168,96,92)",
        teeth: "rgba(255,252,246,.94)",
        above: "rgb(232,188,158)",
        below: "rgb(220,174,146)",
        side: "rgb(226,180,150)",
      },
      skin: "rgb(226,180,150)",
    };
  }
  const mouth = sampleMouthColors(ctx, img, lm);
  const skin = sampleSkinColor(ctx, img, lm);
  const val = { mouth, skin };
  cache.set(img, val);
  return val;
}

function hexA(hex: string, a: number) {
  const h = (hex || "#12cf90").replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export function drawPortrait(ctx: CanvasRenderingContext2D, o: PortraitDrawOptions) {
  const { img, size, t } = o;
  const x = o.x ?? 0;
  const y = o.y ?? 0;
  const accent = o.accent || "#12cf90";
  const bg = o.background || "#16324a";
  const round = o.round !== false;
  const lm = o.landmarks || DEFAULT_LANDMARKS;
  const seed = 1.1 + ((lm.eyeY * 13.7) % 1.9);

  const frame = makeFaceFrame(t, {
    talking: !!o.talking,
    speak: o.speak,
    seed,
    words: o.words,
    wordStart: o.wordStart,
    rate: o.rate,
  });
  const iw = img.naturalWidth || img.width || 1024;
  const ih = img.naturalHeight || img.height || 1536;
  const colors = colorsFor(img, lm);
  const openImg = o.openImage || null;

  ctx.save();

  // ---------- panggung ----------
  if (o.stage !== false) {
    const cx = x + size / 2;
    const cy = y + size / 2;
    const plate = ctx.createRadialGradient(cx, cy, size * 0.05, cx, cy, size * 0.6);
    plate.addColorStop(0, hexA(bg, 0.5));
    plate.addColorStop(0.7, hexA(bg, 0.2));
    plate.addColorStop(1, hexA(bg, 0));
    ctx.fillStyle = plate;
    ctx.beginPath();
    ctx.arc(cx, cy, size * 0.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(t * 0.05);
    ctx.strokeStyle = hexA(accent, 0.26);
    ctx.lineWidth = Math.max(1, size * 0.006);
    ctx.setLineDash([size * 0.02, size * 0.03]);
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.472, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // ---------- potret ----------
  // kepala selalu utuh: skala dihitung dari tinggi kepala, bukan dari lebar
  const headTop = lm.headTop ?? 0.06;
  // skala gambar konstan: gerak hanya dari transform kepala (tidak "berdenyut")
  const breathe = 0;
  // isi seluruh kanvas: lebar penuh, tinggi mengikuti rasio gambar
  let dw = size * (1 + breathe);
  let dh = dw * (ih / iw);
  if (dh < size * 1.12) {
    dh = size * 1.12 * (1 + breathe);
    dw = dh * (iw / ih);
  }
  const dx = x + (size - dw) / 2 + frame.sway;
  // atas kepala di 7% kanvas + anggukan kepala
  const headScreenTop = y + size * 0.07 + frame.nod;
  const dy = headScreenTop - headTop * dh;

  ctx.save();
  ctx.beginPath();
  if (round) ctx.arc(x + size / 2, y + size / 2, size * 0.5, 0, Math.PI * 2);
  else ctx.rect(x, y, size, size);
  ctx.clip();

  // pivot di leher supaya kemiringan terlihat natural
  const pivotY = y + size * 0.92;
  ctx.translate(x + size / 2, pivotY);
  ctx.rotate((frame.tilt * Math.PI) / 180);
  // napas: skala sangat kecil dari dada (1.000-1.006) — cukup terasa, tak terlihat aneh
  const br = 1 + ((frame.breathe ?? 0.5) - 0.5) * 0.012;
  ctx.scale(br, br);
  ctx.translate(-(x + size / 2), -pivotY);
  ctx.drawImage(img, dx, dy, dw, dh);

  // ---------- lipsync + kedip (koordinat gambar asli) ----------
  const kx = dw / iw;
  const ky = dh / ih;

  ctx.save();
  ctx.translate(dx, dy);
  ctx.scale(kx, ky);

  if (frame.blink > 0.02) {
    patchBlink(ctx, img, lm, frame.blink, colors.skin);
  }
  if (frame.speak > 0.02 || (frame.jaw ?? 0) > 0.03) {
    if (openImg) {
      // mouth-swap: pakai render mulut terbuka asli (paling natural)
      drawMouthSwap(ctx, {
        base: img,
        open: openImg,
        landmarks: lm,
        amount: Math.max(frame.speak, (frame.jaw ?? 0) * 0.85),
        srcW: iw,
        srcH: ih,
        dx,
        dy,
        dw,
        dh,
      });
    } else {
      patchMouth(ctx, img, lm, frame, colors.mouth);
    }
  }
  ctx.restore();

  // ---------- cahaya ----------
  const sweepP = ((t * 0.18) % 1.6) - 0.3;
  const sx = x + sweepP * size * 1.6;
  const sheen = ctx.createLinearGradient(sx - size * 0.35, y, sx + size * 0.35, y + size);
  sheen.addColorStop(0, "rgba(255,255,255,0)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0.09)");
  sheen.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, size, size);

  if (o.talking) {
    const pulse = 0.5 + Math.sin(t * 8) * 0.5;
    const mouthScreenY = dy + lm.mouthY * ih * ky;
    const mg = ctx.createRadialGradient(x + size / 2, mouthScreenY, 0, x + size / 2, mouthScreenY, size * 0.28);
    mg.addColorStop(0, hexA(accent, 0.08 + pulse * 0.1));
    mg.addColorStop(1, hexA(accent, 0));
    ctx.fillStyle = mg;
    ctx.fillRect(x, y, size, size);
  }

  const vg = ctx.createLinearGradient(0, y + size * 0.58, 0, y + size);
  vg.addColorStop(0, "rgba(4,10,18,0)");
  vg.addColorStop(1, "rgba(4,10,18,0.6)");
  ctx.fillStyle = vg;
  ctx.fillRect(x, y, size, size);
  ctx.restore();

  // ---------- bingkai ----------
  if (o.stage !== false) {
    ctx.strokeStyle = hexA(accent, 0.55);
    ctx.lineWidth = Math.max(1.5, size * 0.009);
    ctx.beginPath();
    if (round) ctx.arc(x + size / 2, y + size / 2, size * 0.5 - ctx.lineWidth / 2, 0, Math.PI * 2);
    else ctx.rect(x, y, size, size);
    ctx.stroke();

    if (o.showWave !== false && o.talking) {
      const bars = 5;
      const bw = size * 0.026;
      const gap = size * 0.016;
      const bx = x + size / 2 - (bars * bw + (bars - 1) * gap) / 2;
      const by = y + size * 0.9;
      for (let i = 0; i < bars; i++) {
        const amp = (Math.sin(t * 10 + i * 1.5) * 0.5 + 0.5) * (0.45 + frame.speak);
        const h = size * 0.014 + amp * size * 0.05;
        ctx.fillStyle = hexA(accent, 0.9);
        ctx.beginPath();
        roundRect(ctx, bx + i * (bw + gap), by - h, bw, Math.max(size * 0.01, h), bw / 2);
        ctx.fill();
      }
    }
  }

  ctx.restore();
}
