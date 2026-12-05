/**
 * Peta titik wajah untuk avatar portrait (ruang ternormalisasi 0..1
 * terhadap gambar aslinya). Dipakai untuk lipsync, kedipan mata, dan
 * gerakan kepala kecil.
 *
 * Nilai di sini dikalibrasi manual per potret. Untuk potret hasil generator
 * foto (avatar kustom), aplikasi menjalankan pendeteksi wajah ringan untuk
 * mengisi nilai ini secara otomatis.
 */
export type FaceLandmarks = {
  /** pusat mulut (0..1 dari lebar/tinggi gambar) */
  mouthX: number;
  mouthY: number;
  /** LEBAR PENUH mulut (bukan radius), relatif terhadap lebar gambar */
  mouthW: number;
  /** TINGGI PENUH bibir tertutup, relatif terhadap tinggi gambar */
  mouthH: number;
  /** pusat kedua mata */
  eyeLX: number;
  eyeRX: number;
  eyeY: number;
  /** LEBAR PENUH satu mata, relatif terhadap lebar gambar */
  eyeW: number;
  /** 1 = potret rapat (wajah besar), 0 = setengah badan */
  crop: number;
  /** batas atas kepala (rambut/hijab) dan dagu, 0..1 tinggi gambar */
  headTop?: number;
  headBottom?: number;
  /**
   * lebar wajah (0..1 gambar). Dipakai untuk membatasi area warp mulut agar
   * tidak menyapu seluruh wajah. Bila kosong dihitung dari jarak mata.
   */
  faceW?: number;
};

/** Lebar wajah perkiraan: jarak antar mata ± 0,42 × lebar wajah. */
export function faceWidthOf(lm: FaceLandmarks) {
  if (lm.faceW && lm.faceW > 0.05) return lm.faceW;
  const eyeDist = Math.abs(lm.eyeRX - lm.eyeLX);
  return Math.max(0.2, eyeDist * 2.35);
}

export const DEFAULT_LANDMARKS: FaceLandmarks = {
  mouthX: 0.5,
  mouthY: 0.46,
  mouthW: 0.3,
  mouthH: 0.028,
  eyeLX: 0.42,
  eyeRX: 0.58,
  eyeY: 0.34,
  eyeW: 0.046,
  crop: 1,
};

/** Titik wajah hasil pengukuran per potret (ruang 0..1 gambar). */
export const PRESET_LANDMARKS: Record<string, FaceLandmarks> = {
  // mouthW = lebar bibir penuh, mouthH = tebal bibir; mouthY = garis bibir
  "guru-tk": { mouthX: 0.5, mouthY: 0.475, mouthW: 0.397, mouthH: 0.03, eyeLX: 0.393, eyeRX: 0.612, eyeY: 0.343, eyeW: 0.048, crop: 1, headTop: 0.05, headBottom: 0.52 },
  eksekutif: { mouthX: 0.51, mouthY: 0.293, mouthW: 0.31, mouthH: 0.028, eyeLX: 0.418, eyeRX: 0.589, eyeY: 0.245, eyeW: 0.046, crop: 0, headTop: 0.06, headBottom: 0.365 },
  analis: { mouthX: 0.512, mouthY: 0.471, mouthW: 0.3, mouthH: 0.028, eyeLX: 0.418, eyeRX: 0.617, eyeY: 0.365, eyeW: 0.049, crop: 1, headTop: 0.1, headBottom: 0.55 },
  presenter: { mouthX: 0.515, mouthY: 0.398, mouthW: 0.27, mouthH: 0.05, eyeLX: 0.443, eyeRX: 0.604, eyeY: 0.325, eyeW: 0.05, crop: 0, headTop: 0.155, headBottom: 0.475 },
  dokter: { mouthX: 0.512, mouthY: 0.397, mouthW: 0.28, mouthH: 0.026, eyeLX: 0.428, eyeRX: 0.575, eyeY: 0.315, eyeW: 0.047, crop: 0, headTop: 0.13, headBottom: 0.478 },
  dosen: { mouthX: 0.5, mouthY: 0.368, mouthW: 0.395, mouthH: 0.028, eyeLX: 0.425, eyeRX: 0.575, eyeY: 0.283, eyeW: 0.05, crop: 0, headTop: 0.125, headBottom: 0.388 },
};

/* ------------------------------------------------------------------ */
/* Deteksi wajah ringan (untuk avatar hasil generator foto pengguna)    */
/* ------------------------------------------------------------------ */

function skinMask(data: Uint8ClampedArray, w: number, h: number) {
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    const isSkin =
      r > 60 &&
      g > 30 &&
      r > g &&
      r > b &&
      max - min > 12 &&
      y > 55 &&
      cb > 77 &&
      cb < 135 &&
      cr > 133 &&
      cr < 182;
    mask[i] = isSkin ? 1 : 0;
  }
  return mask;
}

function bboxOf(mask: Uint8Array, w: number, h: number, fromY = 0, toY = h) {
  let x0 = w,
    x1 = 0,
    y0 = h,
    y1 = 0,
    count = 0;
  for (let y = fromY; y < toY; y++) {
    for (let x = 0; x < w; x++) {
      if (!mask[y * w + x]) continue;
      count++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (!count) return null;
  return { x0, x1, y0, y1, count };
}

/**
 * Perkiraan landmark wajah dari gambar potret: cari area kulit terbesar
 * (wajah), lalu turunkan posisi mata/mulut secara proporsional.
 */
export function estimateLandmarks(img: HTMLImageElement | HTMLCanvasElement): FaceLandmarks {
  const W = 128;
  const H = 192;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img as any, 0, 0, W, H);
  const { data } = ctx.getImageData(0, 0, W, H);
  const mask = skinMask(data, W, H);

  // buang kolom latar: hitung kepadatan kulit per baris
  const face = bboxOf(mask, W, H, Math.floor(H * 0.08), Math.floor(H * 0.8));
  if (!face || face.count < W * H * 0.01) return { ...DEFAULT_LANDMARKS };

  const fw = face.x1 - face.x0;
  const fh = face.y1 - face.y0;
  const cx = (face.x0 + face.x1) / 2 / W;
  const cy = (face.y0 + face.y1) / 2 / H;
  const faceW = fw / W;

  // proporsi wajah rata-rata (mata ±26% dari puncak kepala, mulut ±66%)
  const top = face.y0 / H;
  const bottom = face.y1 / H;
  const eyeY = top + (bottom - top) * 0.42;
  const mouthY = top + (bottom - top) * 0.76;
  const eyeGap = faceW * 0.19;

  return {
    mouthX: cx,
    mouthY,
    mouthW: Math.max(0.05, faceW * 0.34),
    mouthH: Math.max(0.014, faceW * 0.085),
    eyeLX: cx - eyeGap,
    eyeRX: cx + eyeGap,
    eyeY,
    eyeW: Math.max(0.03, faceW * 0.17),
    crop: cy > 0.42 ? 0 : 1,
  };
}

export function imageSize(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => resolve({ w: 1024, h: 1536 });
    img.src = src;
  });
}
