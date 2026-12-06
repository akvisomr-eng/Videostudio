"use client";

/**
 * Mouth-swap lipsync.
 *
 * Teknik standar untuk avatar 2D: potret digambar dua kali — mulut tertutup
 * dan mulut terbuka — lalu area mulut diganti dengan render "open" mengikuti
 * pengucapan. Hasilnya jauh lebih alami daripada melukis mulut karena bentuk
 * bibir, gigi, dan bayangan berasal dari render asli.
 *
 * Dua hal yang wajib benar (keduanya pernah salah dan membuat lipsync terlihat
 * aneh):
 *  1. Kedua render harus SEJAJAR. `scripts/align-avatar-open.mjs` menyiapkan
 *     `*-open.png` seukuran gambar dasar.
 *  2. Nada kulit di dagu bisa berbeda (render "open" punya bayangan bawah
 *     bibir). Selisihnya dinetralkan per baris supaya tidak muncul pita abu.
 *
 * Semua pengolahan piksel di-cache per (gambar, ukuran tambalan) sehingga
 * pemutaran 30 fps hanya melakukan satu drawImage.
 */

import type { FaceLandmarks } from "./face";
import { sampleMouth, type SyllableEvent } from "./viseme";

export type MouthSwapOptions = {
  /** gambar mulut tertutup */
  base: CanvasImageSource;
  /** gambar mulut terbuka (boleh null) */
  open: CanvasImageSource | null;
  landmarks: FaceLandmarks;
  /** 0..1 seberapa terbuka mulut */
  amount: number;
  /** ukuran gambar sumber (piksel asli) */
  srcW: number;
  srcH: number;
  /** transform gambar di kanvas tujuan */
  dx: number;
  dy: number;
  dw: number;
  dh: number;
};

/* ------------------------------------------------------------------ */
/* Kanvas bantu                                                        */
/* ------------------------------------------------------------------ */

let layerCanvas: HTMLCanvasElement | null = null;
let baseCanvas: HTMLCanvasElement | null = null;

function scratch(which: "layer" | "base", w: number, h: number) {
  if (typeof document === "undefined") return null;
  let c = which === "layer" ? layerCanvas : baseCanvas;
  if (!c) {
    c = document.createElement("canvas");
    if (which === "layer") layerCanvas = c;
    else baseCanvas = c;
  }
  if (c.width < w || c.height < h) {
    c.width = w;
    c.height = h;
  }
  return c;
}

function resample(
  src: CanvasImageSource,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  w: number,
  h: number,
  which: "layer" | "base"
) {
  const c = scratch(which, w, h);
  const ctx = c?.getContext("2d", { willReadFrequently: true });
  if (!ctx || !c) return null;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
  return { ctx, w, h };
}

/* ------------------------------------------------------------------ */
/* Cache tambalan yang sudah diolah                                    */
/* ------------------------------------------------------------------ */

type Prepared = { canvas: HTMLCanvasElement };

const preparedCache = new WeakMap<object, Map<string, Prepared>>();

function cacheKey(amountBucket: number, lw: number, lh: number, lm: FaceLandmarks, srcW: number) {
  return [
    amountBucket,
    lw,
    lh,
    lm.mouthX.toFixed(4),
    lm.mouthY.toFixed(4),
    lm.mouthW.toFixed(4),
    lm.mouthH.toFixed(4),
    srcW,
  ].join("|");
}

/** Ukuran tambalan dibulatkan supaya cache tidak terus berubah saat napas. */
function bucket(v: number, step = 8) {
  return Math.max(step, Math.round(v / step) * step);
}

/* ------------------------------------------------------------------ */
/* Penggambaran                                                        */
/* ------------------------------------------------------------------ */

export function drawMouthSwap(ctx: CanvasRenderingContext2D, o: MouthSwapOptions) {
  const { open, landmarks: lm, amount } = o;
  if (!open || amount <= 0.2) return; // di bawah ini mulut tetap dari gambar dasar

  const ow = (open as any).naturalWidth || (open as any).width || o.srcW;
  const oh = (open as any).naturalHeight || (open as any).height || o.srcH;

  // area tambalan: bibir + dagu (tidak sampai pipi)
  const mw = lm.mouthW * o.srcW;
  const mh = lm.mouthH * o.srcH;
  const patchW = mw * 1.5;
  const patchH = mh * 3.4;
  const patchX = lm.mouthX * o.srcW - patchW / 2;
  const patchY = lm.mouthY * o.srcH - patchH * 0.46;

  const lw = bucket((patchW / o.srcW) * o.dw);
  const lh = bucket((patchH / o.srcH) * o.dh);
  if (lw < 8 || lh < 8) return;

  const key = cacheKey(0, lw, lh, lm, o.srcW);
  let map = preparedCache.get(open as object);
  if (!map) {
    map = new Map();
    preparedCache.set(open as object, map);
  }
  let prep = map.get(key);

  if (!prep) {
    // Ambil potongan yang sama dari kedua render. Kalau ukurannya berbeda
    // (avatar hasil generator), skala dulu agar framing-nya sama.
    const k = ow === o.srcW && oh === o.srcH ? 1 : Math.max(o.srcW / ow, o.srcH / oh);
    const offX = (o.srcW - ow * k) / 2;
    const offY = (o.srcH - oh * k) / 2;

    const openPart = resample(
      open,
      (patchX - offX) / k,
      (patchY - offY) / k,
      patchW / k,
      patchH / k,
      lw,
      lh,
      "layer"
    );
    if (!openPart) return;
    const basePart = resample(o.base, patchX, patchY, patchW, patchH, lw, lh, "base");

    const out = document.createElement("canvas");
    out.width = lw;
    out.height = lh;
    const oc = out.getContext("2d");
    if (!oc) return;
    oc.imageSmoothingQuality = "high";
    oc.drawImage(openPart.ctx.canvas, 0, 0, lw, lh, 0, 0, lw, lh);

    // ---- tepi lunak (elips) langsung di alpha ----
    const im = oc.getImageData(0, 0, lw, lh);
    const d = im.data;
    const cx = lw / 2;
    const cy = (lm.mouthY * o.srcH + mh * 0.3 - patchY) * (lh / patchH);
    const rx = lw * 0.46;
    const ry = lh * 0.44;
    for (let y = 0; y < lh; y++) {
      for (let x = 0; x < lw; x++) {
        const u = (x - cx) / rx;
        const v = (y - cy) / ry;
        const r = Math.sqrt(u * u + v * v);
        const f = r >= 1 ? 0 : r <= 0.8 ? 1 : (1 - r) / 0.2;
        if (f < 0.999) d[(y * lw + x) * 4 + 3] *= f;
      }
    }

    // ---- samakan nada per baris dengan gambar dasar ----
    if (basePart) {
      try {
        const bd = basePart.ctx.getImageData(0, 0, lw, lh).data;
        const lum = (a: Uint8ClampedArray, i: number) => 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
        const raw: number[] = [];
        let last = 0;
        for (let y = 0; y < lh; y++) {
          let sb = 0;
          let so = 0;
          let n = 0;
          for (let x = 0; x < lw; x++) {
            const i = (y * lw + x) * 4;
            if (d[i + 3] < 240) continue;
            const lb = lum(bd, i);
            // lewati bibir/rongga (gelap) dan gigi (sangat terang)
            if (lb < 95 || lb > 250) continue;
            sb += lb;
            so += lum(d, i);
            n++;
          }
          if (n < lw * 0.12) {
            raw.push(NaN);
          } else {
            const delta = Math.max(-20, Math.min(20, (sb - so) / n));
            last = delta;
            raw.push(delta);
          }
        }
        // isi baris kosong dari tetangga terdekat, lalu ratakan
        for (let y = 0; y < lh; y++) {
          if (!Number.isNaN(raw[y])) continue;
          let f = NaN;
          let b = NaN;
          for (let k = y - 1; k >= 0 && Number.isNaN(f); k--) f = raw[k];
          for (let k = y + 1; k < lh && Number.isNaN(b); k++) b = raw[k];
          raw[y] = Number.isNaN(f) ? (Number.isNaN(b) ? last : b) : Number.isNaN(b) ? f : (f + b) / 2;
        }
        for (let y = 0; y < lh; y++) {
          let s2 = 0;
          let n2 = 0;
          for (let k = Math.max(0, y - 6); k <= Math.min(lh - 1, y + 6); k++) {
            s2 += raw[k];
            n2++;
          }
          const delta = s2 / n2;
          if (Math.abs(delta) < 0.4) continue;
          for (let x = 0; x < lw; x++) {
            const i = (y * lw + x) * 4;
            if (d[i + 3] === 0) continue;
            d[i] = Math.max(0, Math.min(255, d[i] + delta));
            d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + delta));
            d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + delta));
          }
        }
      } catch {
        /* tanpa koreksi nada */
      }
    }

    oc.putImageData(im, 0, 0);
    prep = { canvas: out };
    map.set(key, prep);
  }

  // ---------- tempel ke kanvas tujuan ----------
  // Ambang hampir tanpa ramp: fase setengah-transparan memunculkan bayangan
  // ganda antara dua render mulut.
  const a = Math.min(1, Math.max(0, (amount - 0.2) / 0.08));
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.drawImage(prep.canvas, 0, 0, lw, lh, patchX, patchY, patchW, patchH);
  ctx.restore();
}

/**
 * Pose mulut dari timeline suku kata; dipakai bersama oleh renderer slide,
 * pratinjau React, dan perekaman video.
 */
export function mouthAmountAt(events: SyllableEvent[], localSeconds: number) {
  if (!events.length) return 0;
  const pose = sampleMouth(events, localSeconds);
  return pose.open;
}
