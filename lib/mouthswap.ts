"use client";

/**
 * Mouth-swap lipsync.
 *
 * Teknik ini adalah standar industri untuk avatar 2D (VTuber 2D, animasi
 * potret): potret digambar dua kali — mulut tertutup dan mulut terbuka —
 * lalu area mulut disilangkan (cross-fade) mengikuti pengucapan. Hasilnya
 * jauh lebih alami daripada "melukis" mulut di atas gambar, karena bentuk
 * bibir, gigi, dan bayangan berasal dari render asli.
 *
 * Untuk template bawaan, gambar "mulut terbuka" sudah tersedia
 * (`<id>-open.png`) dan posisinya pixel-identik dengan gambar dasar.
 */

import type { FaceLandmarks } from "./face";
import { sampleMouth, type SyllableEvent } from "./viseme";

export type MouthSwapOptions = {
  /** gambar mulut tertutup */
  base: HTMLImageElement;
  /** gambar mulut terbuka (posisi sama) */
  open?: HTMLImageElement | null;
  landmarks: FaceLandmarks;
  /** 0..1 bukaan */
  amount: number;
};

/**
 * Gambar potret dengan mulut terswap.
 *
 * `draw` adalah fungsi yang menggambar sebuah gambar pada kanvas tujuan
 * (dipakai untuk menggambar base lalu patch mulut).
 */
export function drawMouthSwap(
  ctx: CanvasRenderingContext2D,
  o: {
    base: CanvasImageSource;
    open: CanvasImageSource | null;
    landmarks: FaceLandmarks;
    amount: number;
    /** ukuran gambar sumber (piksel asli) */
    srcW: number;
    srcH: number;
    /** transform gambar di kanvas tujuan */
    dx: number;
    dy: number;
    dw: number;
    dh: number;
  }
) {
  const { open, landmarks: lm, amount, dx, dy, dw, dh } = o;

  if (!open || amount <= 0.08) return;

  // ukuran gambar "open" bisa berbeda dari gambar dasar: pakai skalanya sendiri
  const srcW = (open as any).naturalWidth || (open as any).width || o.srcW;
  const srcH = (open as any).naturalHeight || (open as any).height || o.srcH;

  // 1. area mulut dalam koordinat gambar open
  const mw = lm.mouthW * srcW; // lebar bibir penuh
  const mh = lm.mouthH * srcH; // tebal bibir
  const mx = lm.mouthX * srcW;
  const my = lm.mouthY * srcH;

  // patch hanya bibir + dagu, tidak sampai mata/pipi
  const patchW = mw * 1.12;
  const patchH = mh * 2.9;
  const px = mx - patchW / 2;
  const py = my - patchH * 0.3;

  // 2. posisi di kanvas: pakai koordinat ternormalisasi (0..1) supaya
  //    gambar "open" boleh beresolusi berbeda dari gambar dasar
  const nx = px / srcW;
  const ny = py / srcH;
  const nw = patchW / srcW;
  const nh = patchH / srcH;
  const tx = dx + nx * dw;
  const ty = dy + ny * dh;
  const tw = nw * dw;
  const th = nh * dh;

  // 3. layer sementara untuk masking lembut
  const lw = Math.max(4, Math.round(tw));
  const lh = Math.max(4, Math.round(th));
  const layer = getLayer(lw, lh);
  if (!layer) return;
  const lc = layer.getContext("2d")!;
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.clearRect(0, 0, lw, lh);

  // gambar bagian mulut dari gambar "open"
  lc.drawImage(open, px, py, patchW, patchH, 0, 0, lw, lh);

  // mask elips lembut tepat pada area bibir
  lc.save();
  lc.globalCompositeOperation = "destination-in";
  const cx = lw / 2;
  const cy = lh * (0.32 + 0.35);
  lc.translate(cx, cy);
  lc.scale(1, lh / lw);
  const rad = lw * 0.5;
  const g = lc.createRadialGradient(0, 0, rad * 0.5, 0, 0, rad);
  g.addColorStop(0, "rgba(0,0,0,1)");
  g.addColorStop(0.7, "rgba(0,0,0,1)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  lc.fillStyle = g;
  lc.fillRect(-cx, -lw, lw, lw * 2);
  lc.restore();

  // 4. campur sesuai bukaan mulut
  ctx.save();
  ctx.globalAlpha = Math.min(1, Math.max(0, (amount - 0.05) / 0.7));
  ctx.drawImage(layer, 0, 0, lw, lh, tx, ty, tw, th);
  ctx.restore();
}

let layerCanvas: HTMLCanvasElement | null = null;
function getLayer(w: number, h: number) {
  if (typeof document === "undefined") return null;
  if (!layerCanvas) layerCanvas = document.createElement("canvas");
  // ukuran harus persis: canvas yang lebih besar menyisakan piksel lama
  if (layerCanvas.width !== w) layerCanvas.width = w;
  if (layerCanvas.height !== h) layerCanvas.height = h;
  return layerCanvas;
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
