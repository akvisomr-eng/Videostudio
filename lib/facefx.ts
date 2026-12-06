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
  /** 0..1 gerak rahang (dari bukaan mulut, sudah diredam) */
  jaw?: number;
  /** 0..1 napas dada */
  breathe?: number;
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
/**
 * Lipsync prosedural: dagu diturunkan dengan displacement per piksel
 * (bilinear, bell horizontal) lalu rongga mulut digambar di celahnya.
 *
 * Dipakai untuk avatar yang tidak punya render "mulut terbuka". Untuk template
 * bawaan, `drawMouthSwap` (mouth-swap dengan render asli) yang dipakai karena
 * hasilnya jauh lebih natural.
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
  const my = lm.mouthY * ih; // garis bibir
  const mw = Math.max(10, lm.mouthW * iw);
  const mh = Math.max(6, lm.mouthH * ih);
  const faceW = faceWidthOf(lm) * iw;

  const pose = f.mouth || { open: f.speak, wide: 0.55, round: 0 };
  const jaw = Math.max(0, Math.min(1, f.jaw ?? pose.open));
  const open = Math.max(0, Math.min(1, pose.open * 0.7 + jaw * 0.3));
  const wide = Math.max(0, Math.min(1, pose.wide ?? 0.55));
  const round = Math.max(0, Math.min(1, pose.round ?? 0));

  // Bicara normal: bukaan rahang ± 1/4 lebar bibir. Lebih besar terlihat menganga.
  const maxDrop = Math.min(mw * 0.26, faceW * 0.16);
  const drop = open * maxDrop;
  if (drop < 0.6) return;

  const halfW = Math.max(mw * 0.58, faceW * 0.22);
  const chinEnd = my + Math.max(mh * 7, faceW * 0.28); // batas bawah dagu
  const y0 = Math.max(0, Math.round(my - mh * 1.2));
  const yBot = Math.min(ih - 1, chinEnd + mh * 2);
  const x0 = Math.max(0, Math.round(mx - halfW));
  const w = Math.min(iw - x0, Math.round(halfW * 2));
  const h = Math.floor(yBot - y0);
  if (w < 8 || h < 8) return;

  // getImageData/putImageData selalu di piksel perangkat & mengabaikan transform
  const m = ctx.getTransform ? ctx.getTransform() : null;
  const kx = m && m.a ? m.a : 1;
  const ky = m && m.d ? m.d : 1;
  const ox = m ? m.e : 0;
  const oy = m ? m.f : 0;
  const devX = Math.round(ox + x0 * kx);
  const devY = Math.round(oy + y0 * ky);
  const devW = Math.max(2, Math.round(w * kx));
  const devH = Math.max(2, Math.round(h * ky));

  let src: ImageData;
  try {
    src = ctx.getImageData(devX, devY, devW, devH);
  } catch {
    return; // kanvas tercemar -> biarkan tanpa warp
  }
  const s = src.data;
  const rw = src.width;
  const rh = src.height;
  const out = ctx.createImageData(rw, rh);
  const d = out.data;
  d.set(s);

  // posisi penting dalam piksel ROI
  const lipR = (my - y0) * ky; // garis bibir
  const jawR = (chinEnd - y0) * ky; // sendi rahang mulai mereda
  const dropR = drop * ky;
  const halfR = halfW * kx;
  const mxR = (mx - x0) * kx;

  // ---------- 1. rahang turun kaku + peredaman hanya di dagu ----------
  for (let y = Math.ceil(lipR + dropR); y < rh; y++) {
    // 1 dari bawah bibir sampai dagu, lalu mereda ke rahang
    const t = Math.min(1, Math.max(0, (y - lipR) / Math.max(1, jawR - lipR)));
    const ramp = t < 0 ? 1 : Math.pow(1 - t, 1.35);
    const shift = dropR * (0.55 + 0.45 * ramp);
    for (let x = 0; x < rw; x++) {
      const dx = Math.abs(x - mxR);
      if (dx > halfR) continue;
      const hFall = Math.pow(Math.cos((dx / halfR) * Math.PI * 0.5), 1.5);
      const sh = shift * hFall;
      if (sh < 0.4) continue;
      const from = Math.min(rh - 1, Math.max(0, Math.round(y - sh)));
      const di = (y * rw + x) * 4;
      const si = (from * rw + x) * 4;
      d[di] = s[si];
      d[di + 1] = s[si + 1];
      d[di + 2] = s[si + 2];
      d[di + 3] = s[si + 3];
    }
  }
  ctx.putImageData(out, devX, devY);

  // ---------- 2. rongga mulut mengisi celah antara bibir atas & bawah ----------
  const lipHalf = (mw / 2) * (0.92 + wide * 0.1) * (1 - round * 0.08);
  const gapTop = my - mh * 0.28;
  const gapBot = gapTop + Math.max(mh * 0.55, drop * 0.98);
  const cornerY = my + drop * 0.06;

  ctx.save();
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(mx - lipHalf, cornerY);
    ctx.quadraticCurveTo(mx - lipHalf * 0.5, gapTop - mh * 0.25, mx, gapTop);
    ctx.quadraticCurveTo(mx + lipHalf * 0.5, gapTop - mh * 0.25, mx + lipHalf, cornerY);
    ctx.quadraticCurveTo(mx + lipHalf * 0.45, gapBot, mx, gapBot + mh * 0.06);
    ctx.quadraticCurveTo(mx - lipHalf * 0.45, gapBot, mx - lipHalf, cornerY);
    ctx.closePath();
  };

  shape();
  const mg = ctx.createLinearGradient(mx, gapTop, mx, gapBot);
  mg.addColorStop(0, "rgba(18,7,9,0.92)");
  mg.addColorStop(0.62, "rgba(48,17,20,0.9)");
  mg.addColorStop(1, "rgba(84,38,36,0.8)");
  ctx.fillStyle = mg;
  ctx.fill();

  // gigi atas: pita tipis, hanya bagian tengah
  const teethH = Math.min((gapBot - gapTop) * 0.42, mh * 1.6);
  if (teethH > 1) {
    ctx.save();
    shape();
    ctx.clip();
    const tg = ctx.createLinearGradient(mx, gapTop, mx, gapTop + teethH);
    tg.addColorStop(0, "rgba(252,250,245,0.98)");
    tg.addColorStop(1, "rgba(212,199,186,0.85)");
    ctx.fillStyle = tg;
    ctx.beginPath();
    ctx.moveTo(mx - lipHalf * 0.66, cornerY - mh * 0.15);
    ctx.lineTo(mx + lipHalf * 0.66, cornerY - mh * 0.15);
    ctx.lineTo(mx + lipHalf * 0.6, gapTop + teethH);
    ctx.quadraticCurveTo(mx, gapTop + teethH + mh * 0.28, mx - lipHalf * 0.6, gapTop + teethH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // bibir: tepi atas & bawah rongga (tipis, mengikuti lengkung asli)
  ctx.strokeStyle = skin.lipSoft || skin.lip;
  ctx.globalAlpha = 0.62;
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(1, mh * 0.16);
  ctx.beginPath();
  ctx.moveTo(mx - lipHalf, cornerY);
  ctx.quadraticCurveTo(mx, gapTop - mh * 0.26, mx + lipHalf, cornerY);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(mx - lipHalf, cornerY);
  ctx.quadraticCurveTo(mx, gapBot + mh * 0.12, mx + lipHalf, cornerY);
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

/** Noise halus 0..1 (tanpa ketergantungan pihak ketiga). */
function nxSmooth(x: number, seed = 1) {
  const h = (n: number) => {
    const v = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return h(i) + (h(i + 1) - h(i)) * u;
}

/**
 * Inersia rahang: bukaan mengikuti nilai sekarang, tetapi tidak pernah
 * "meloncat" dari 0 ke 1 dalam satu frame. Dihitung dari sekitar waktu t.
 */
function mouthOpenBias(t: number, open: number, seed: number) {
  const a = open;
  // riak kecil dari otot rahang (2-4 mm pada wajah), bukan pola sinus besar
  const flutter = (nxSmooth(t * 6.5, seed) - 0.5) * 0.09;
  return Math.max(0, Math.min(1, a * 0.94 + flutter));
}

/** Seberapa "hangat" sebuah kalimat (memengaruhi sudut bibir). */
function wordWarmth(text: string) {
  const t = (text || "").toLowerCase();
  let v = 0.3;
  if (/terima kasih|selamat|senang|baik|bagus|hebat|sukses|maju|untung|peluang|terbaik/.test(t)) v += 0.28;
  if (/maaf|sayangnya|risiko|masalah|gagal|turun|rugi/.test(t)) v -= 0.22;
  if (/[!]/.test(text)) v += 0.16;
  if (/\?/.test(text)) v += 0.04;
  return Math.max(0.05, Math.min(0.95, v));
}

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
    // tanpa teks: nilai `speak` dari pemanggil (mis. level audio) tetap
    // dihormati, ditambah riak kecil dari noise supaya tidak kaku
    const driven = Math.max(0, Math.min(1, opts.speak ?? 0));
    const inten = driven > 0.02 ? driven : 0.4;
    const n = Math.sin(t * 7.3 + seed) * 0.5 + 0.5;
    const n2 = Math.sin(t * 2.1 + seed * 2) * 0.5 + 0.5;
    const ripple = n * n2 * 0.18;
    mouth = {
      open: driven > 0.02 ? Math.min(1, driven * 0.95 + ripple * 0.12) : 0.05 + ripple * 0.18,
      wide: 0.55 + Math.sin(t * 3.1) * 0.05,
      round: 0.1,
    };
  } else {
    mouth = { open: 0.015, wide: 0.55, round: 0 };
  }

  // --- kepala & mata ---
  const energy = talking ? 0.75 : 0.18;
  const head = headMotion(t, energy, seed);
  const blink = blinkAt(t, seed);

  // rahang punya massa: ambil rata-rata bukaan sedikit ke belakang supaya
  // gerakan tidak bergetar mengikuti tiap frame
  const lag = talking ? mouthOpenBias(t, mouth.open, seed) : mouth.open * 0.4;
  const jaw = Math.max(0, Math.min(1, lag));

  // mimik: senyum tipis saat diam; saat bicara senyum menyesuaikan kata
  // (kata bernada positif/menggurui sedikit lebih lebar), bukan sinus tetap
  const warmth = talking && opts.words ? wordWarmth(opts.words) : 0.35;
  const smile = talking
    ? 0.26 + warmth * 0.22 + Math.sin(t * 0.53 + seed) * 0.04
    : 0.46 + Math.sin(t * 0.5 + seed) * 0.05;

  // alis bergerak pada penekanan: tiap frasa baru sedikit terangkat lalu turun
  const phraseAge = talking ? Math.max(0, t - (opts.wordStart ?? 0)) : 99;
  const browKick = talking ? Math.exp(-phraseAge * 1.8) * 0.35 : 0;
  const brow = (talking ? 0.18 + browKick : 0.06) + (nxSmooth(t * 0.8, seed) - 0.5) * 0.12;

  return {
    speak: mouth.open,
    mouth,
    jaw,
    blink,
    tilt: head.tilt,
    nod: head.nod,
    sway: head.sway,
    breathe: head.breathe,
    smile: Math.max(0, Math.min(1, smile)),
    brow: Math.max(0, Math.min(1, brow)),
  };
}
