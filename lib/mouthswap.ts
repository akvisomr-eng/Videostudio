"use client";

/**
 * Mouth-swap lipsync.
 *
 * Teknik standar industri untuk avatar 2D: potret digambar dua kali — mulut
 * tertutup dan mulut terbuka — lalu area mulut disilang (cross-fade) mengikuti
 * pengucapan. Hasilnya jauh lebih alami daripada "melukis" mulut karena bentuk
 * bibir, gigi, dan bayangan berasal dari render asli.
 *
 * Syarat mutlak: kedua render harus SEJAJAR. Render `*-open.png` lama (848x1264)
 * tidak sejajar dengan gambar dasar (1024x1536), dan itu yang dulu membuat
 * lipsync tampak bergerak sendiri. Sekarang semua `*-open.png` diselaraskan
 * lebih dulu oleh `scripts/align-avatar-open.mjs` (ukuran sama, framing sama).
 * Bila suatu saat ukurannya berbeda, gambar open hanya diskalakan & dipusatkan.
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

let layerCanvas: HTMLCanvasElement | null = null;
function getLayer(w: number, h: number) {
  if (typeof document === "undefined") return null;
  if (!layerCanvas) layerCanvas = document.createElement("canvas");
  if (layerCanvas.width !== w) layerCanvas.width = w;
  if (layerCanvas.height !== h) layerCanvas.height = h;
  return layerCanvas;
}

export function drawMouthSwap(ctx: CanvasRenderingContext2D, o: MouthSwapOptions) {
  const { open, landmarks: lm, amount, dx, dy, dw, dh } = o;
  if (!open || amount <= 0.02) return;

  const ow = (open as any).naturalWidth || (open as any).width || o.srcW;
  const oh = (open as any).naturalHeight || (open as any).height || o.srcH;

  // area tambalan: bibir + dagu, tidak sampai pipi
  const mw = lm.mouthW * o.srcW;
  const mh = lm.mouthH * o.srcH;
  const patchW = mw * 1.12;
  const patchH = mh * 3.2;
  const patchX = lm.mouthX * o.srcW - patchW / 2;
  const patchY = lm.mouthY * o.srcH - patchH * 0.46;

  const lw = Math.max(4, Math.round((patchW / o.srcW) * dw));
  const lh = Math.max(4, Math.round((patchH / o.srcH) * dh));
  const layer = getLayer(lw, lh);
  if (!layer) return;
  const lc = layer.getContext("2d")!;
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.clearRect(0, 0, lw, lh);

  // Ambil potongan yang SAMA dari gambar open. Kalau ukurannya berbeda
  // (mis. avatar hasil generator), skala dulu agar framing-nya sama.
  const k = ow === o.srcW && oh === o.srcH ? 1 : Math.max(o.srcW / ow, o.srcH / oh);
  const offX = (o.srcW - ow * k) / 2;
  const offY = (o.srcH - oh * k) / 2;
  try {
    lc.drawImage(
      open,
      (patchX - offX) / k,
      (patchY - offY) / k,
      patchW / k,
      patchH / k,
      0,
      0,
      lw,
      lh
    );
  } catch {
    return;
  }

  // ---------- pelunakan tepi (per piksel, bukan composite op) ----------
  // Tepi kotak tambalan harus hilang sama sekali, kalau tidak terlihat "potongan"
  // di dagu. Dihitung langsung di alpha piksel supaya hasilnya sama di semua
  // implementasi canvas (browser maupun headless).
  try {
    const im = lc.getImageData(0, 0, lw, lh);
    const d = im.data;
    // pusat mask = bibir (landmark) + sedikit ke bawah agar menutup bibir bawah
    // dan dagu; ini juga menyerap selisih kecil landmark di template lama.
    const halfX = lw * 0.46;
    const cyP = (lm.mouthY * o.srcH + mh * 0.62 - patchY) * (lh / patchH);
    const halfY = lh * 0.44;
    for (let y = 0; y < lh; y++) {
      const ty = Math.abs(y - cyP) / halfY;
      const fy = ty >= 1 ? 0 : ty <= 0.55 ? 1 : 1 - Math.pow((ty - 0.55) / 0.45, 2);
      for (let x = 0; x < lw; x++) {
        const tx2 = Math.abs(x - halfX) / halfX;
        const fx = tx2 >= 1 ? 0 : tx2 <= 0.72 ? 1 : 1 - Math.pow((tx2 - 0.72) / 0.28, 2);
        const a = fx * fy;
        if (a >= 0.999) continue;
        const i = (y * lw + x) * 4 + 3;
        d[i] = d[i] * a;
      }
    }
    lc.putImageData(im, 0, 0);
  } catch {
    /* biarkan tanpa pelunakan bila piksel tak terbaca */
  }

  // ---------- blending ----------
  // Lipsync 2-frame ala animasi 2D: gambar "open" dipakai utuh (bibir, gigi,
  // dan bayangan asli), hanya di area mulut. Ramp di sekitar 0,3 supaya tidak
  // berkedip, tanpa fase bayangan ganda yang dulu bikin wajah terlihat kotor.
  const a = Math.min(1, Math.max(0, (amount - 0.16) / 0.22));
  if (a <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = a;
  ctx.drawImage(layer, 0, 0, lw, lh, patchX, patchY, patchW, patchH);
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
