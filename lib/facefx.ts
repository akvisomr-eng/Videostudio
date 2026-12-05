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

import { faceWidthOf, type FaceLandmarks } from "./face";
import { blinkAt, buildSyllableTimeline, headMotion, sampleMouth } from "./viseme";

export type MouthDetail = {
  /** 0..1 bukaan */
  open: number;
  /** 0..1 lebar mulut (0 bulat, 1 melebar) */
  wide: number;
  /** 0..1 bibir membulat */
  round: number;
};

export type FaceFrame = {
  /** 0..1 bukaan mulut */
  speak: number;
  /** pose mulut rinci (dari mesin viseme) */
  mouth?: MouthDetail;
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
  /** versi lebih terang/desaturasi untuk garis bibir */
  lipSoft?: string;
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
  const lip = mix(base, { r: 150, g: 86, b: 82 }, 0.44);
  const dark = mix(base, { r: 48, g: 20, b: 26 }, 0.88);

  return {
    lip: rgb(lip),
    lipSoft: rgb(mix(mix(base, { r: 138, g: 84, b: 80 }, 0.34), { r: 255, g: 244, b: 238 }, 0.1)),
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
  const mw = Math.max(8, lm.mouthW * iw); // lebar bibir penuh
  const mh = Math.max(5, lm.mouthH * ih); // tebal bibir

  const pose = f.mouth || { open: f.speak, wide: 0.55, round: 0 };
  const open = Math.max(0, Math.min(1, pose.open));
  if (open <= 0.02) return;
  const wide = Math.max(0, Math.min(1, pose.wide ?? 0.55));
  const round = Math.max(0, Math.min(1, pose.round ?? 0));
  const smile = Math.max(0, Math.min(1, f.smile ?? 0.3));

  // bukaan dagu maksimum ±0,85× tebal bibir — bicara biasa, bukan teriakan
  const delta = open * mh * 1.15;

  // wilayah kerja dibatasi lebar wajah — jangan sampai menyapu pipi/telinga
  const faceW = faceWidthOf(lm) * iw;
  const bandW = Math.min(faceW * 0.94, mw * 1.9);
  const rx = Math.round(mx - bandW / 2);
  const ry = Math.round(my - mh * 2.2);
  const rw = Math.round(bandW);
  const rh = Math.round(mh * 7.5);
  if (rw <= 2 || rh <= 2) return;

  const layer = scratchCanvas(jawScratch, rw, rh);
  if (!layer) return;

  // ---------- 1. lapisan bergeser (dagu turun) ----------
  const lineY = my - mh * 0.05; // garis tengah bibir
  const startY = Math.max(ry, lineY);
  const span = Math.max(1, ry + rh - startY);
  const slice = 1.5;
  for (let y = startY; y < ry + rh; y += slice) {
    const p = Math.min(1, (y - startY) / span);
    const shift = delta * Math.pow(p, 0.75);
    layer.drawImage(img, rx, y, rw, slice + 2, 0, y - ry + shift, rw, slice + 2);
  }

  // ---------- 2. mask: hanya di sekitar mulut & dagu ----------
  layer.save();
  layer.setTransform(1, 0, 0, 1, 0, 0);
  layer.globalCompositeOperation = "destination-in";
  const mc = (mx - rx);
  const mcy = my - ry + mh * 1.4;
  const g = layer.createRadialGradient(mc, mcy, 0, mc, mcy, Math.max(bandW * 0.62, rh * 0.52));
  g.addColorStop(0, "rgba(0,0,0,1)");
  g.addColorStop(0.55, "rgba(0,0,0,1)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  layer.fillStyle = g;
  layer.fillRect(0, 0, rw, rh);
  layer.restore();

  // gambar lapisan ke ctx (di atas wajah asli yang sudah digambar)
  ctx.drawImage(layer.canvas!, rx, ry);

  // ---------- 3. rongga mulut & gigi (digambar terpisah, koordinat gambar) ----------
  const cx = mx;
  const lipHalf = (mw / 2) * (0.78 + wide * 0.22) * (1 - round * 0.18);
  const gapTop = lineY - mh * 0.1;
  const gapBot = gapTop + delta * 1.05 + mh * 0.1;
  const cornerY = lineY + delta * 0.1;

  ctx.save();
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(cx - lipHalf, cornerY);
    ctx.quadraticCurveTo(cx, gapTop, cx + lipHalf, cornerY);
    ctx.quadraticCurveTo(cx, gapBot, cx - lipHalf, cornerY);
    ctx.closePath();
  };
  shape();
  const mg = ctx.createLinearGradient(cx, gapTop, cx, gapBot);
  mg.addColorStop(0, "#1a0708");
  mg.addColorStop(0.5, skin.dark);
  mg.addColorStop(1, "#33100e");
  ctx.fillStyle = mg;
  ctx.fill();

  if (delta > 2) {
    ctx.save();
    shape();
    ctx.clip();
    // gigi atas: hanya di tengah, setinggi sepertiga rongga
    const teethH = Math.min(delta * 0.42, mh * 0.4);
    const tw = lipHalf * 0.62;
    const tg = ctx.createLinearGradient(cx, gapTop, cx, gapTop + teethH);
    tg.addColorStop(0, "rgba(248,245,239,0.95)");
    tg.addColorStop(1, "rgba(208,195,180,0.45)");
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(cx - tw, cornerY);
    ctx.lineTo(cx + tw, cornerY);
    ctx.lineTo(cx + tw * 0.94, gapTop + teethH);
    ctx.quadraticCurveTo(cx, gapTop + teethH + mh * 0.08, cx - tw * 0.94, gapTop + teethH);
    ctx.closePath();
    ctx.fill();

    if (open > 0.55) {
      ctx.fillStyle = "rgba(150,64,72,0.4)";
      ctx.beginPath();
      ctx.ellipse(cx, gapBot - delta * 0.2, lipHalf * 0.42, Math.max(1, delta * 0.16), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // bibir: garis atas & bawah, warna lembut agar tidak terlihat tempelan
  ctx.strokeStyle = skin.lipSoft || skin.lip;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(1, mh * 0.08);
  ctx.beginPath();
  ctx.moveTo(cx - lipHalf, cornerY);
  ctx.quadraticCurveTo(cx, gapTop - mh * 0.05, cx + lipHalf, cornerY);
  ctx.stroke();
  ctx.lineWidth = Math.max(1, mh * 0.11);
  ctx.beginPath();
  ctx.moveTo(cx - lipHalf, cornerY);
  ctx.quadraticCurveTo(cx, gapBot + mh * 0.08, cx + lipHalf, cornerY);
  ctx.stroke();
  ctx.restore();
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

const timelineCache = new Map<string, { events: ReturnType<typeof buildSyllableTimeline>["events"]; duration: number }>();

function timelineFor(text: string, rate: number) {
  const key = `${rate.toFixed(2)}|${text}`;
  const hit = timelineCache.get(key);
  if (hit) return hit;
  const built = buildSyllableTimeline(text, rate);
  if (timelineCache.size > 40) timelineCache.clear();
  timelineCache.set(key, built);
  return built;
}

/**
 * State wajah untuk waktu `t`.
 *
 * - `words`/`wordStart`: frasa yang sedang diucapkan + waktu mulai → lipsync
 *   mengikuti suku kata sungguhan.
 * - `talking` tanpa frasa: mulut bergerak halus dari noise (tanpa kata).
 * - Gerak kepala memakai noise berlapis, bukan sinus berulang.
 */
export function makeFaceFrame(
  t: number,
  opts: {
    talking: boolean;
    speak?: number;
    seed?: number;
    /** teks frasa yang sedang diucapkan */
    words?: string;
    /** waktu (detik) saat frasa mulai diucapkan */
    wordStart?: number;
    /** kecepatan bicara relatif */
    rate?: number;
  }
): FaceFrame {
  const seed = opts.seed ?? 1.3;
  const talking = opts.talking;
  const rate = opts.rate ?? 1;

  // --- mulut ---
  let mouth: MouthDetail;
  if (talking && opts.words && opts.words.trim()) {
    const { events } = timelineFor(opts.words, rate);
    const local = t - (opts.wordStart ?? 0);
    mouth = sampleMouth(events, local);
    // jika pembicaraan melebihi perkiraan durasi, tutup mulut (jeda)
    if (local > (events[events.length - 1]?.start ?? 0) + 0.6) mouth = { open: 0.02, wide: 0.5, round: 0 };
  } else if (talking) {
    // tanpa teks: napas mulut tipis mengikuti noise (bukan sinus)
    const inten = Math.max(0, Math.min(1, opts.speak ?? 0.4));
    const n = Math.sin(t * 7.3 + seed) * 0.5 + 0.5;
    const n2 = Math.sin(t * 2.1 + seed * 2) * 0.5 + 0.5;
    mouth = { open: 0.05 + n * n2 * 0.22 * inten, wide: 0.55, round: 0.1 };
  } else {
    mouth = { open: 0.015, wide: 0.55, round: 0 };
  }

  // --- kepala & mata ---
  const energy = talking ? 0.75 : 0.18;
  const head = headMotion(t, energy, seed);
  const blink = blinkAt(t, seed);

  // mimik: senyum tipis saat diam, sedikit menegang saat bicara
  const smile = talking ? 0.3 + Math.sin(t * 0.7 + seed) * 0.06 : 0.48 + Math.sin(t * 0.5 + seed) * 0.05;
  const brow = talking ? 0.25 + Math.sin(t * 1.9 + seed) * 0.12 : 0.08;

  return {
    speak: mouth.open,
    mouth,
    blink,
    tilt: head.tilt,
    nod: head.nod,
    sway: head.sway,
    smile: Math.max(0, Math.min(1, smile)),
    brow,
  };
}
