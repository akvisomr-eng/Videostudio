"use client";

/**
 * Mesin animasi wajah tingkat kata (word-accurate lipsync).
 *
 * Masalah pendekatan lama: bukaan mulut dihasilkan gelombang sinus, sehingga
 * terlihat "dipaksa" dan tidak berhubungan dengan kata yang diucapkan.
 *
 * Pendekatan di sini:
 * 1. Setiap frasa narasi dipecah menjadi suku kata. Tiap suku kata punya
 *    perkiraan bunyi (vokal buka/tutup, konsonan bilabial, desis) yang
 *    diterjemahkan menjadi pose mulut (bukaan + lebar + bentuk).
 * 2. Durasi tiap suku kata mengikuti kecepatan bicara, sehingga jumlah
 *    buka-tutup mulut sepadan dengan jumlah suku kata yang terdengar.
 * 3. Transisi antar pose memakai fungsi halus (attack/decay) supaya tidak
 *    bergetar dan tidak terlihat seperti animasi kartun berlebihan.
 * 4. Gerak kepala memakai model pegas/redam (spring-damper) sehingga
 *    gerakan terasa punya massa, bukan sinus berulang.
 */

/* ------------------------------------------------------------------ */
/* 1. Suku kata -> pose mulut                                          */
/* ------------------------------------------------------------------ */

export type MouthPose = {
  /** 0..1 seberapa lebar mulut (0 = bulat sempit, 1 = melebar) */
  wide: number;
  /** 0..1 bukaan mulut */
  open: number;
  /** 0..1 bibir membulat ke depan (bunyi o/u) */
  round: number;
};

const VOWEL: Record<string, MouthPose> = {
  a: { wide: 0.92, open: 0.78, round: 0 },
  e: { wide: 0.72, open: 0.5, round: 0 },
  i: { wide: 0.86, open: 0.3, round: 0 },
  o: { wide: 0.36, open: 0.58, round: 0.7 },
  u: { wide: 0.3, open: 0.42, round: 0.85 },
};

const CLOSED: MouthPose = { wide: 0.5, open: 0.04, round: 0 };
const BILABIAL: MouthPose = { wide: 0.46, open: 0.02, round: 0 }; // m, b, p
const FRICATIVE: MouthPose = { wide: 0.72, open: 0.2, round: 0 }; // s, z, f, v
const NEUTRAL: MouthPose = { wide: 0.6, open: 0.34, round: 0.1 };

export type SyllableEvent = {
  /** awal (detik, relatif terhadap awal frasa) */
  start: number;
  /** durasi (detik) */
  dur: number;
  pose: MouthPose;
  /** suku kata ditekan (stres) */
  stressed: boolean;
  /** akhir frasa: mulut menutup lalu jeda */
  tail: boolean;
};

function poseFor(chunk: string): MouthPose {
  const lower = chunk.toLowerCase();
  const first = lower[0] || "";
  const vowel = lower.match(/[aiou]/)?.[0] || lower.match(/e/)?.[0] || "";
  const base = vowel ? VOWEL[vowel] : NEUTRAL;

  // konsonan awal mengubah bentuk: bibir tertutup (m/b/p), bulat (w), desis (s/f)
  if (/^[mbp]/.test(lower)) return { ...BILABIAL, open: Math.max(0.05, base.open * 0.35) };
  if (/^[w]/.test(lower)) return { ...base, wide: Math.min(base.wide, 0.35), round: 0.8 };
  if (/^[fvsz]/.test(lower)) return { ...base, wide: base.wide * 0.95, open: Math.min(base.open, 0.32) };
  if (/^[lr]/.test(lower)) return { ...base, wide: Math.min(base.wide, 0.62), open: base.open * 0.85 };
  if (/^[kg]/.test(lower) && !vowel) return CLOSED;
  return base;
}

/** Pecah kata Indonesia menjadi suku kata sederhana (v-k-v-k). */
export function syllabifyWord(word: string): string[] {
  const w = word.toLowerCase().replace(/[^a-zà-ÿ]/g, "");
  if (!w) return [];
  const out: string[] = [];
  let i = 0;
  const isV = (c: string) => "aeiou".includes(c);
  while (i < w.length) {
    // konsonan awal (maks 2)
    let start = i;
    let cons = 0;
    while (i < w.length && !isV(w[i]) && cons < 2) {
      i++;
      cons++;
    }
    if (i >= w.length) {
      out.push(w.slice(start));
      break;
    }
    // vokal inti
    i++;
    // konsonan penutup (maks 1), kecuali masih ada vokal berikutnya
    if (i < w.length && !isV(w[i]) && i + 1 < w.length && isV(w[i + 1])) {
      // biarkan konsonan ini jadi awal suku berikutnya
    } else if (i < w.length && !isV(w[i])) {
      i++;
    }
    if (i < w.length && w[i] === w[i - 1] && !isV(w[i])) i++;
    out.push(w.slice(start, i));
  }
  return out.filter(Boolean);
}

/* ------------------------------------------------------------------ */
/* 2. Bangun timeline suku kata untuk satu frasa                       */
/* ------------------------------------------------------------------ */

/**
 * `rate` 1 = normal. Makin lambat, makin panjang tiap suku kata.
 * Angka & kata panjang otomatis diberi durasi lebih panjang.
 */
export function buildSyllableTimeline(
  text: string,
  rate = 1
): { events: SyllableEvent[]; duration: number } {
  const clean = text
    .replace(/[*_#`]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return { events: [], duration: 0 };

  const words = clean.split(" ").filter(Boolean);
  const events: SyllableEvent[] = [];
  let t = 0;
  const baseLen = 0.148 / Math.max(0.7, Math.min(1.4, rate)); // detik per suku kata

  words.forEach((word, wi) => {
    const numeric = /^[\d.,]+$/.test(word.replace(/[%.,]/g, ""));
    const syls = numeric ? [word] : syllabifyWord(word);
    const isLastWord = wi === words.length - 1;
    const stressed = /^[A-ZÀ-Ý]/.test(word) || numeric || /[!?.]$/.test(word);

    if (!syls.length) {
      t += baseLen * 0.6;
      return;
    }

    syls.forEach((syl, si) => {
      const long = syl.length > 3 ? 1.12 : 1;
      const dur = baseLen * long * (stressed ? 1.08 : 1) * (si === syls.length - 1 ? 1 : 0.94);
      events.push({
        start: t,
        dur,
        pose: poseFor(syl),
        stressed: stressed && si === 0,
        tail: false,
      });
      t += dur;
    });

    // jeda antar kata
    const punct = /[,.;:!?]$/.test(word);
    t += punct ? baseLen * 1.6 : baseLen * 0.34;
  });

  // penutup: mulut menutup di akhir frasa
  events.push({
    start: t,
    dur: baseLen * 1.2,
    pose: CLOSED,
    stressed: false,
    tail: true,
  });
  t += baseLen * 1.2;

  return { events, duration: t };
}

/**
 * Sesuaikan `rate` supaya total timeline suku kata sama dengan durasi audio
 * yang sebenarnya. Ini kunci bibir "pas" dengan suara: tanpa ini, avatar bisa
 * menutup mulut 1-2 detik sebelum kalimat audio selesai (atau sebaliknya).
 */
export function calibrateRate(text: string, audioSeconds: number, nominalRate = 1): number {
  if (!text?.trim() || !(audioSeconds > 0.15)) return nominalRate;
  const base = buildSyllableTimeline(text, 1).duration; // durasi pada rate 1
  if (base <= 0.01) return nominalRate;
  // durasi berskala ~1/rate
  const fitted = base / audioSeconds;
  return Math.max(0.55, Math.min(1.9, fitted));
}

function lerpPose(a: MouthPose, b: MouthPose, k: number): MouthPose {
  return {
    wide: a.wide + (b.wide - a.wide) * k,
    open: a.open + (b.open - a.open) * k,
    round: a.round + (b.round - a.round) * k,
  };
}

/**
 * Pose mulut pada waktu `t` (detik) dalam satu frasa.
 * Memakai serangan cepat + pelepasan lambat agar terasa seperti otot mulut.
 */
export function sampleMouth(events: SyllableEvent[], t: number): MouthPose {
  if (!events.length) return CLOSED;
  if (t <= 0) {
    // masuk halus dari mulut tertutup
    const k = Math.max(0, Math.min(1, (t + 0.12) / 0.12));
    return lerpPose(CLOSED, events[0].pose, k * 0.7);
  }

  let idx = 0;
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    if (t >= e.start && t < e.start + e.dur) {
      idx = i;
      break;
    }
    if (t >= e.start) idx = i;
  }
  const cur = events[idx];
  const nxt = events[idx + 1] || cur;
  const rawLocal = (t - cur.start) / Math.max(0.001, cur.dur);
  // di luar durasi suku kata (jeda antar kata) -> mulut tertutup
  if (rawLocal >= 1) return CLOSED;
  const local = Math.max(0, rawLocal);

  // rana bibir: buka cepat, tahan singkat, tutup; konsonan bilabial menutup
  const attack = cur.pose.open < 0.1 ? 0.34 : 0.22;
  const envelope =
    local < attack
      ? Math.pow(local / attack, 0.7)
      : local < 0.6
        ? 1
        : Math.pow(Math.max(0, 1 - (local - 0.6) / 0.4), 1.15);

  // bibir tidak pernah benar-benar "beku" selama bunyi: ada riak kecil
  const ripple = 0.06 * Math.sin((t * 17.3 + idx * 1.7) * 1.0);
  const amp = cur.tail ? 0 : Math.max(0, Math.min(1, envelope));
  const pose = {
    wide: cur.pose.wide + ripple * 0.25,
    open: Math.max(0, cur.pose.open * amp + ripple * 0.12),
    round: cur.pose.round,
  };

  // transisi ke suku kata berikutnya di 25% terakhir agar tidak kaku
  if (local > 0.78) {
    const k = (local - 0.78) / 0.22;
    return lerpPose(pose, { wide: nxt.pose.wide, open: nxt.pose.open * 0.35, round: nxt.pose.round }, k * 0.5);
  }
  return pose;
}

/* ------------------------------------------------------------------ */
/* 3. Gerak kepala: pegas teredam + gerak sekunder (FBM)               */
/* ------------------------------------------------------------------ */

/** noise halus 1D (nilai acak yang diinterpolasi) */
function noise1(seed: number) {
  return (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    const h = (n: number) => {
      const s = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453;
      return s - Math.floor(s);
    };
    const a = h(i);
    const b = h(i + 1);
    const u = f * f * (3 - 2 * f);
    return a + (b - a) * u;
  };
}

const nx = noise1(1.7);
const ny = noise1(3.3);
const nz = noise1(5.9);

/**
 * Gerak kepala mengikuti dua lapis:
 * - lapisan lambat: postur tubuh/kelelahan (periode ~8 detik)
 * - lapisan sedang: penekanan saat berbicara (~2 detik)
 * Ditambah hentakan kecil per suku kata yang diredam pegas.
 */
export function headMotion(t: number, talkEnergy: number, seed = 1) {
  const slowX = (nx(t * 0.11 + seed) - 0.5) * 2;
  const slowY = (ny(t * 0.13 + seed * 2) - 0.5) * 2;
  const slowZ = (nz(t * 0.09 + seed * 3) - 0.5) * 2;

  const midX = (nx(t * 0.42 + 11) - 0.5) * 2;
  const midY = (ny(t * 0.5 + 23) - 0.5) * 2;

  // getaran bicara yang sangat kecil — bukan sinus, tapi noise termodulasi
  const talkX = (nx(t * 2.6 + 31) - 0.5) * 2 * talkEnergy;
  const talkY = (ny(t * 3.1 + 41) - 0.5) * 2 * talkEnergy;

  // lapisan mikro: getaran otot leher, sangat kecil (sekitar 0,15 px)
  const micro = (nx(t * 9.1 + 71) - 0.5) * 2;

  return {
    /** derajat — maksimal ±1,6° agar tidak terlihat mengayun */
    tilt: slowZ * 0.95 + midX * 0.28 + talkX * 0.16 + micro * 0.06,
    /** piksel ruang gambar — kecil dan lambat */
    nod: slowY * 1.15 + midY * 0.55 + talkY * 0.7 + micro * 0.16,
    sway: slowX * 1.35 + midX * 0.5 + talkX * 0.45 + micro * 0.1,
    /** 0..1 napas dada (dipakai untuk menggeser bahu sedikit) */
    breathe: Math.sin(t * 1.15) * 0.5 + 0.5,
  };
}

/** Kedipan dengan pola manusia: interval acak, sesekali dua kali. */
export function blinkAt(t: number, seed = 1) {
  // rata-rata 4.1 detik, variasi dari noise (manusia: 2-10 detik)
  const base = 4.1;
  const jitter = (nx(Math.floor(t / base) + seed * 7) - 0.5) * 2.4;
  const period = Math.max(2.2, base + jitter);
  const phase = t % period;
  const dur = 0.13;
  if (phase < dur) return Math.sin((phase / dur) * Math.PI);
  // kedip ganda sesekali pada 1 dari 3 siklus
  const dbl = Math.floor(t / period) % 3 === 1;
  if (dbl && phase > dur + 0.1 && phase < dur + 0.2) {
    return Math.sin(((phase - dur - 0.1) / 0.1) * Math.PI) * 0.85;
  }
  return 0;
}
