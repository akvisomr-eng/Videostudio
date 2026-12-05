"use client";

/**
 * Efek wajah untuk avatar portrait (template 3D maupun hasil generator foto):
 * - lipsync: bagian bawah wajah digeser turun ("buka rahang") dengan falloff
 *   halus, celahnya diisi rongga mulut + gigi + bibir,
 * - kedipan mata: kelopak turun menutup mata, warna dari kulit sekitar,
 * - anggukan/ayunan/miring kepala: transform ringan di sekitar leher.
 *
 * Semua murni canvas 2D — tanpa model AI, tanpa layar tambahan.
 */

import type { FaceLandmarks } from "./face";

export type FaceFrame = {
  /** 0..1 bukaan mulut */
  speak: number;
  /** 0..1 kelopak menutup */
  blink: number;
  /** derajat kemiringan kepala */
  tilt: number;
  /** offset vertikal (px pada ruang gambar asli) */
  nod: number;
  /** offset horizontal */
  sway: number;
  /** 0..1 seberapa lebar senyum (mimik) */
  smile: number;
  /** 0..1 angkat alis (penekanan) */
  brow: number;
};

export type MouthSkin = {
  dark: string;
  lip: string;
  teeth: string;
  above: string;
  below: string;
  side: string;
};

/* ------------------------------------------------------------------ */
/* Util warna                                                          */
/* ------------------------------------------------------------------ */

function mix(a: any, b: any, k: number) {
  return {
    r: a.r + (b.r - a.r) * k,
    g: a.g + (b.g - a.g) * k,
    b: a.b + (b.b - a.b) * k,
  };
}
function rgb(c: any) {
  return `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;
}
export function parseRGB(v: string) {
  const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(v || "");
  if (!m) return { r: 224, g: 178, b: 148 };
  return { r: +m[1], g: +m[2], b: +m[3] };
}

/** Ambil warna kulit di suatu area gambar (mengabaikan bayangan/gigi ekstrem). */
function sampleArea(img: HTMLImageElement, cx: number, cy: number, w: number, h: number) {
  if (typeof document === "undefined") return { r: 226, g: 180, b: 150 };
  const tmp = document.createElement("canvas");
  tmp.width = 10;
  tmp.height = 10;
  const tctx = tmp.getContext("2d", { willReadFrequently: true })!;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const sx = Math.max(0, Math.min(iw - w, cx - w / 2));
  const sy = Math.max(0, Math.min(ih - h, cy - h / 2));
  tctx.drawImage(img, sx, sy, w, h, 0, 0, 10, 10);
  const { data } = tctx.getImageData(0, 0, 10, 10);
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  for (let i = 0; i < 100; i++) {
    const R = data[i * 4];
    const G = data[i * 4 + 1];
    const B = data[i * 4 + 2];
    const lum = 0.299 * R + 0.587 * G + 0.114 * B;
    if (lum < 45 || lum > 246) continue;
    r += R;
    g += G;
    b += B;
    n++;
  }
  return n ? { r: r / n, g: g / n, b: b / n } : { r: 226, g: 180, b: 150 };
}

/** Warna kulit untuk kelopak mata: rata-rata dahi, pipi, dan batang hidung. */
export function sampleSkinColor(_ctx: CanvasRenderingContext2D, img: HTMLImageElement, lm: FaceLandmarks) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const w = Math.max(6, iw * 0.035);
  const h = Math.max(6, ih * 0.024);
  const parts = [
    sampleArea(img, (lm.mouthX - 0.15) * iw, (lm.eyeY + 0.09) * ih, w, h),
    sampleArea(img, (lm.mouthX + 0.15) * iw, (lm.eyeY + 0.09) * ih, w, h),
    sampleArea(img, (lm.mouthX + 0.02) * iw, (lm.eyeY + 0.06) * ih, w * 0.6, h * 0.6),
  ];
  const sum = parts.reduce((a, p) => ({ r: a.r + p.r, g: a.g + p.g, b: a.b + p.b }), { r: 0, g: 0, b: 0 });
  const avg = { r: sum.r / parts.length, g: sum.g / parts.length, b: sum.b / parts.length };
  return rgb(avg);
}

/** Warna bibir, rongga mulut, dan kulit sekitar mulut. */
export function sampleMouthColors(_ctx: CanvasRenderingContext2D, img: HTMLImageElement, lm: FaceLandmarks): MouthSkin {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const w = Math.max(8, lm.mouthW * iw * 0.5);
  const h = Math.max(6, lm.mouthH * ih * 0.5);
  const mx = lm.mouthX * iw;
  const my = lm.mouthY * ih;

  const above = sampleArea(img, mx, my - h * 2.6, w * 1.4, h * 1.2);
  const below = sampleArea(img, mx, my + h * 3.2, w * 1.4, h * 1.4);
  const side = sampleArea(img, mx + w * 1.7, my, w * 1.2, h * 2.2);

  const base = mix(mix(above, below, 0.5), side, 0.3);
  const lip = mix(base, { r: 172, g: 88, b: 88 }, 0.58);
  const dark = mix(base, { r: 48, g: 20, b: 26 }, 0.88);

  return {
    lip: rgb(lip),
    dark: rgb(dark),
    teeth: "rgba(255,250,242,0.93)",
    above: rgb(above),
    below: rgb(below),
    side: rgb(side),
  };
}

/* ------------------------------------------------------------------ */
/* Kanvas sementara                                                    */
/* ------------------------------------------------------------------ */

type Scratch = { canvas: HTMLCanvasElement | null; w: number; h: number };
const jawScratch: Scratch = { canvas: null, w: 0, h: 0 };

function scratchCanvas(store: Scratch, w: number, h: number) {
  if (typeof document === "undefined") return null;
  if (!store.canvas) store.canvas = document.createElement("canvas");
  if (store.w !== w || store.h !== h) {
    store.canvas.width = w;
    store.canvas.height = h;
    store.w = w;
    store.h = h;
  }
  const c = store.canvas.getContext("2d");
  if (!c) return null;
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.clearRect(0, 0, w, h);
  return c;
}

/* ------------------------------------------------------------------ */
/* Lipsync: buka rahang                                                */
/* ------------------------------------------------------------------ */

/**
 * `lm` memakai ukuran penuh (mouthW/mouthH = lebar/tinggi total),
 * dalam ruang gambar asli.
 */
export function patchMouth(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  lm: FaceLandmarks,
  f: FaceFrame,
  skin: MouthSkin
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const mx = lm.mouthX * iw;
  const my = lm.mouthY * ih;
  const mw = Math.max(8, lm.mouthW * iw);
  const mh = Math.max(5, lm.mouthH * ih);

  const open = Math.max(0, Math.min(1, f.speak));
  if (open <= 0.02) return;
  const smile = Math.max(0, Math.min(1, f.smile));
  const delta = open * mh * 0.8;

  // wilayah kerja (ruang gambar)
  const rx = Math.round(mx - mw * 1.15);
  const ry = Math.round(my - mh * 1.6);
  const rw = Math.round(mw * 2.3);
  const rh = Math.round(mh * 8.5);

  const tmp = scratchCanvas(jawScratch, rw, rh);
  if (!tmp) return;

  // 1. geser baris di bawah garis bibir (dagu ikut turun)
  const lineY = my - mh * 0.05;
  const rows = 24;
  const startY = Math.max(ry, lineY);
  const step = (ry + rh - startY) / rows;
  for (let i = 0; i < rows; i++) {
    const y0 = startY + i * step;
    const shift = delta * Math.pow(i / rows, 0.8);
    tmp.drawImage(img, rx, y0, rw, step + 0.9, 0, y0 - ry + shift, rw, step + 0.9);
  }

  // 2. celah mulut
  const lipHalf = mw * 0.34 * (0.94 + smile * 0.08);
  const gapTop = lineY - ry;
  const gapBot = gapTop + Math.max(delta, 0.8);

  const mg = tmp.createLinearGradient(mx - rx, gapTop, mx - rx, gapBot + mh * 0.5);
  mg.addColorStop(0, "#240d12");
  mg.addColorStop(0.45, skin.dark);
  mg.addColorStop(1, "#4a1a22");
  tmp.fillStyle = mg;
  tmp.beginPath();
  tmp.moveTo(mx - rx - lipHalf, gapTop);
  tmp.quadraticCurveTo(mx - rx, gapTop - mh * 0.14, mx - rx + lipHalf, gapTop);
  tmp.quadraticCurveTo(mx - rx, gapBot + mh * 0.3, mx - rx - lipHalf, gapTop);
  tmp.fill();

  // 3. gigi atas + bibir
  if (delta > 1) {
    tmp.save();
    tmp.beginPath();
    tmp.moveTo(mx - rx - lipHalf, gapTop);
    tmp.quadraticCurveTo(mx - rx, gapTop - mh * 0.14, mx - rx + lipHalf, gapTop);
    tmp.quadraticCurveTo(mx - rx, gapBot + mh * 0.3, mx - rx - lipHalf, gapTop);
    tmp.clip();
    const teeth = tmp.createLinearGradient(mx - rx, gapTop, mx - rx, gapTop + delta * 0.7);
    teeth.addColorStop(0, "rgba(252,248,240,0.92)");
    teeth.addColorStop(1, "rgba(210,196,180,0.15)");
    tmp.fillStyle = teeth;
    tmp.beginPath();
    tmp.ellipse(mx - rx, gapTop + delta * 0.1, lipHalf * 0.88, Math.max(1, delta * 0.24), 0, 0, Math.PI * 2);
    tmp.fill();
    tmp.restore();
  }

  tmp.strokeStyle = skin.lip;
  tmp.lineWidth = Math.max(1, mh * 0.16);
  tmp.lineCap = "round";
  tmp.beginPath();
  tmp.moveTo(mx - rx - lipHalf, gapTop);
  tmp.quadraticCurveTo(mx - rx, gapTop - mh * 0.14, mx - rx + lipHalf, gapTop);
  tmp.stroke();
  tmp.beginPath();
  tmp.moveTo(mx - rx - lipHalf, gapTop);
  tmp.quadraticCurveTo(mx - rx, gapBot + mh * 0.3, mx - rx + lipHalf, gapTop);
  tmp.stroke();

  // 4. tepi lembut supaya warp menyatu dengan wajah
  tmp.save();
  tmp.setTransform(1, 0, 0, 1, 0, 0);
  tmp.globalCompositeOperation = "destination-in";
  const cxp = mx - rx;
  const cyp = my - ry + mh;
  const rad = Math.max(rw * 0.62, rh * 0.6);
  const mask = tmp.createRadialGradient(cxp, cyp, rad * 0.42, cxp, cyp, rad);
  mask.addColorStop(0, "rgba(0,0,0,1)");
  mask.addColorStop(1, "rgba(0,0,0,0)");
  tmp.fillStyle = mask;
  tmp.fillRect(0, 0, rw, rh);
  tmp.restore();

  ctx.drawImage(tmp.canvas!, rx, ry);
}

/* ------------------------------------------------------------------ */
/* Kedipan mata                                                        */
/* ------------------------------------------------------------------ */

/**
 * `amount` 0 = mata terbuka, 1 = tertutup penuh.
 * Kelopak digambar dengan warna kulit asli (sampel di atas & di bawah mata)
 * sehingga menyatu dengan shading wajah.
 */
export function patchBlink(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  lm: FaceLandmarks,
  amount: number,
  _skinColor?: string
) {
  const a = Math.max(0, Math.min(1, amount));
  if (a <= 0.02) return;
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const ey = lm.eyeY * ih;
  const halfW = (lm.eyeW * iw) / 2;
  const halfH = halfW * 0.58;

  // warna kulit: atas mata (kelopak) & bawah mata (pipi)
  const up = sampleArea(img, lm.mouthX * iw, ey - halfH * 1.5, halfW * 2.2, halfH * 0.8);
  const down = sampleArea(img, lm.mouthX * iw, ey + halfH * 1.4, halfW * 2.2, halfH * 0.8);
  const upC = rgb({ r: up.r * 0.9, g: up.g * 0.87, b: up.b * 0.86 });
  const downC = rgb(down);

  for (const ex of [lm.eyeLX * iw, lm.eyeRX * iw]) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(ex, ey, halfW * 1.2, halfH * 1.45, 0, 0, Math.PI * 2);
    ctx.clip();

    const lidBottom = ey - halfH * 1.6 + a * halfH * 3.3;

    const g = ctx.createLinearGradient(ex, ey - halfH * 1.6, ex, lidBottom + halfH * 0.1);
    g.addColorStop(0, upC);
    g.addColorStop(0.55, downC);
    g.addColorStop(1, downC);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(ex - halfW * 1.5, ey - halfH * 2.6);
    ctx.lineTo(ex + halfW * 1.5, ey - halfH * 2.6);
    ctx.lineTo(ex + halfW * 1.5, lidBottom - halfH * 0.05);
    ctx.quadraticCurveTo(ex, lidBottom + halfH * 0.42, ex - halfW * 1.5, lidBottom - halfH * 0.05);
    ctx.closePath();
    ctx.fill();

    // bayangan lembut di bawah kelopak
    const sh = ctx.createLinearGradient(ex, lidBottom - halfH * 0.5, ex, lidBottom + halfH * 0.55);
    sh.addColorStop(0, "rgba(70,34,30,0)");
    sh.addColorStop(1, "rgba(70,34,30,0.16)");
    ctx.fillStyle = sh;
    ctx.beginPath();
    ctx.ellipse(ex, lidBottom + halfH * 0.1, halfW * 1.0, halfH * 0.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // garis bulu mata
    ctx.strokeStyle = `rgba(28,16,14,${0.32 + a * 0.5})`;
    ctx.lineWidth = Math.max(1.2, halfH * (0.18 + a * 0.14));
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(ex - halfW * 0.88, lidBottom - halfH * 0.04);
    ctx.quadraticCurveTo(ex, lidBottom + halfH * 0.4, ex + halfW * 0.88, lidBottom - halfH * 0.04);
    ctx.stroke();
    ctx.restore();
  }
}

/* ------------------------------------------------------------------ */
/* Animasi prosedural                                                  */
/* ------------------------------------------------------------------ */

/**
 * Hitung state wajah untuk waktu `t`.
 * `speak` (0..1) menimpa amplitudo bukaan mulut (mis. dari analisis audio).
 */
export function makeFaceFrame(
  t: number,
  opts: { talking: boolean; speak?: number; seed?: number }
): FaceFrame {
  const seed = opts.seed ?? 1.3;
  const talking = opts.talking;
  const inten = Math.max(0, Math.min(1, opts.speak ?? (talking ? 0.55 : 0)));

  // kedip setiap 3–6 detik, dengan sesekali kedip ganda
  const period = 4.0 + Math.sin(t * 0.31 + seed) * 1.6;
  const phase = t % period;
  let blink = phase < 0.14 ? Math.sin((phase / 0.14) * Math.PI) : 0;
  const doubleAt = period * 0.5 + 0.32;
  if (Math.abs(phase - doubleAt) < 0.1) blink = Math.max(blink, Math.sin((Math.abs(phase - doubleAt) / 0.1) * Math.PI) * 0.9);

  // viseme sederhana: gabungan dua gelombang -> gerak suku kata
  const fast = Math.sin(t * 11 + seed) * 0.5 + 0.5;
  const medium = Math.sin(t * 3.4 + seed * 2) * 0.5 + 0.5;
  const slow = Math.sin(t * 1.1 + seed * 0.7) * 0.5 + 0.5;
  const syllable = talking ? Math.pow(fast, 1.35) * (0.45 + medium * 0.55) * (0.5 + inten * 0.6) : 0;
  const speak = Math.min(1, Math.max(0, syllable));

  // kepala: miring lembut, angguk mengikuti irama, geser halus
  const tilt = Math.sin(t * 0.5 + seed) * 1.3 + (talking ? Math.sin(t * 2.3) * 0.8 : 0);
  const nod = Math.sin(t * 1.25 + seed) * 2.4 + (talking ? Math.sin(t * 4.6) * 1.5 : 0);
  const sway = Math.sin(t * 0.61 + seed) * 2.6;

  // mimik: senyum lebih lebar saat diam, alis naik pada penekanan
  const smile = talking ? 0.32 + 0.24 * slow : 0.5 + 0.2 * slow;
  const brow = talking ? Math.max(0, Math.sin(t * 3.1 + seed) * 0.5 + 0.35) * 0.55 : 0.1;

  return { speak, blink, tilt, nod, sway, smile, brow };
}
