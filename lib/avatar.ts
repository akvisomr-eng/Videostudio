/**
 * Avatar ilustrasi bergerak — digambar murni dengan Canvas 2D.
 * Gratis (tanpa API berbayar), deterministik, dan bisa dirender ke video
 * lewat MediaRecorder di browser.
 */

export type AvatarPalette = {
  skin: string;
  skinShade: string;
  skinLight: string;
  hair: string;
  hairShade: string;
  hairLight: string;
  outfit: string;
  outfitShade: string;
  accent: string;
  eye: string;
  lips: string;
  blush: string;
};

export type AvatarPreset = {
  key: string;
  name: string;
  tagline: string;
  palette: AvatarPalette;
  hairStyle: "bob" | "short" | "ponytail" | "bun" | "curly" | "hijab";
  outfit: "blazer" | "shirt" | "turtleneck" | "hijab-style" | "blouse";
  glasses?: boolean;
  earrings?: boolean;
  beard?: boolean;
  freckles?: boolean;
  headset?: boolean;
};

const P = (
  skin: string,
  hair: string,
  outfit: string,
  accent: string,
  lips = "#d9705f"
): AvatarPalette => ({
  skin,
  skinShade: shade(skin, -0.14),
  skinLight: shade(skin, 0.16),
  hair,
  hairShade: shade(hair, -0.26),
  hairLight: shade(hair, 0.2),
  outfit,
  outfitShade: shade(outfit, -0.2),
  accent,
  eye: "#2a2119",
  lips,
  blush: "rgba(232,120,110,0.20)",
});

export const AVATAR_PRESETS: Record<string, AvatarPreset> = {
  narrator: {
    key: "narrator",
    name: "Naya — Narrator",
    tagline: "Hangat, ramah, cocok untuk profil perusahaan & edukasi",
    palette: P("#f6c9a8", "#2b2233", "#123a4b", "#12cf90"),
    hairStyle: "bob",
    outfit: "blazer",
    earrings: true,
  },
  presenter: {
    key: "presenter",
    name: "Raka — Presenter",
    tagline: "Tegas & optimis, pas untuk pitch produk dan laporan",
    palette: P("#e8b48f", "#191a22", "#1b2b52", "#63b3ff"),
    hairStyle: "short",
    outfit: "shirt",
    glasses: true,
  },
  analyst: {
    key: "analyst",
    name: "Sinta — Analyst",
    tagline: "Rapi dan terpercaya untuk data, riset, dan keuangan",
    palette: P("#f2c7aa", "#3a2b22", "#2a2140", "#a78bfa"),
    hairStyle: "ponytail",
    outfit: "turtleneck",
    glasses: true,
  },
  host: {
    key: "host",
    name: "Dewa — Host",
    tagline: "Energik dan ekspresif untuk konten sosial & reels",
    palette: P("#d9a074", "#141018", "#331b2a", "#ffb347"),
    hairStyle: "curly",
    outfit: "blouse",
    earrings: true,
    beard: true,
  },
  formal: {
    key: "formal",
    name: "Amira — Formal",
    tagline: "Berwibawa untuk laporan tahunan & pemaparan resmi",
    palette: P("#eec4a4", "#1c1720", "#0f2f2b", "#34d399"),
    hairStyle: "hijab",
    outfit: "hijab-style",
  },
  studio: {
    key: "studio",
    name: "Bagas — Studio",
    tagline: "Kreator konten dengan headset, siap merekam 24 jam",
    palette: P("#e4b18c", "#221a18", "#17233a", "#63b3ff"),
    hairStyle: "short",
    outfit: "turtleneck",
    headset: true,
    freckles: true,
  },
};

export const AVATAR_EXPRESSIONS = {
  warm: { browLift: 0.1, smile: 0.55, eyeOpen: 1, label: "Hangat" },
  friendly: { browLift: 0.16, smile: 0.85, eyeOpen: 1.02, label: "Ramah" },
  focused: { browLift: -0.08, smile: 0.18, eyeOpen: 0.9, label: "Fokus" },
  formal: { browLift: 0.02, smile: 0.3, eyeOpen: 1, label: "Formal" },
} as const;

export type ExpressionKey = keyof typeof AVATAR_EXPRESSIONS;

export type AvatarState = {
  /** detik berjalan */
  t: number;
  /** 0..1 tingkat bukaan mulut (viseme) */
  speak: number;
  /** apakah sedang bicara */
  talking: boolean;
  /** 0..1 */
  blink: number;
  /** arah pandang -1..1 */
  lookX: number;
  lookY: number;
  /** energi ekspresi tambahan 0..1 */
  energy: number;
  expression: ExpressionKey;
};

export function defaultAvatarState(t = 0): AvatarState {
  return { t, speak: 0, talking: false, blink: 0, lookX: 0, lookY: 0, energy: 0.5, expression: "warm" };
}

/** Utilitas warna hex: positif = lebih terang, negatif = lebih gelap */
export function shade(hex: string, amt: number) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const num = parseInt(full, 16);
  let r = (num >> 16) & 255;
  let g = (num >> 8) & 255;
  let b = num & 255;
  if (amt >= 0) {
    r = Math.round(r + (255 - r) * amt);
    g = Math.round(g + (255 - g) * amt);
    b = Math.round(b + (255 - b) * amt);
  } else {
    const k = 1 + amt;
    r = Math.round(r * k);
    g = Math.round(g * k);
    b = Math.round(b * k);
  }
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

export function rgba(hex: string, a: number) {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const num = parseInt(full, 16);
  return `rgba(${(num >> 16) & 255},${(num >> 8) & 255},${num & 255},${a})`;
}

/** Simulasikan kedipan & gerak mikro dari waktu */
export function animateState(
  t: number,
  opts: { talking: boolean; seed?: number; intensity?: number } = { talking: false }
): Pick<AvatarState, "blink" | "speak" | "lookX" | "lookY" | "t"> {
  const seed = opts.seed ?? 1.7;
  // kedipan tiap ~2.8-5.4 detik, durasi 0.14s
  const period = 3.4 + Math.sin(t * 0.37 + seed) * 1.1;
  const phase = t % period;
  const blink = phase < 0.16 ? Math.sin((phase / 0.16) * Math.PI) : 0;

  // viseme: denyut cepat + variasi lambat agar terasa alami
  const fast = Math.sin(t * 11.3) * 0.5 + 0.5;
  const slow = Math.sin(t * 2.15 + seed) * 0.5 + 0.5;
  const syllable = Math.pow(fast, 1.8) * (0.55 + slow * 0.6);
  const gate = opts.talking ? 1 : 0;
  const speak = gate * Math.min(1, syllable * (opts.intensity ?? 1));

  const lookX = Math.sin(t * 0.42 + seed) * 0.34 + Math.sin(t * 0.17) * 0.1;
  const lookY = Math.sin(t * 0.31 + seed * 2) * 0.16;
  return { blink, speak, lookX, lookY, t };
}

type DrawOpts = {
  /** ukuran kotak gambar (px) */
  size: number;
  /** posisi kiri-atas di canvas */
  x?: number;
  y?: number;
  /** gambar sampai dada (true) atau hanya kepala (false) */
  bust?: boolean;
  /** cincin latar di belakang avatar */
  ring?: boolean;
  ringColor?: string;
  shadow?: boolean;
};

/**
 * Menggambar avatar ilustrasi. Semua dalam ruang koordinat 1000x1000
 * sehingga tajam di resolusi apa pun.
 */
export function drawAvatar(
  ctx: CanvasRenderingContext2D,
  presetKey: string,
  state: AvatarState,
  opts: DrawOpts
) {
  const preset = AVATAR_PRESETS[presetKey] || AVATAR_PRESETS.narrator;
  const pal = preset.palette;
  const { size, x = 0, y = 0, bust = true, ring = true } = opts;
  const cfg = AVATAR_EXPRESSIONS[state.expression] || AVATAR_EXPRESSIONS.warm;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 1000, size / 1000);

  const t = state.t;
  const bob = Math.sin(t * 1.25) * 6 + Math.sin(t * 0.53) * 3;
  const sway = Math.sin(t * 0.62) * 8;
  const headTilt = Math.sin(t * 0.45) * 0.022 + state.lookX * 0.02;

  if (ring) {
    const g = ctx.createRadialGradient(500, 430, 60, 500, 470, 470);
    g.addColorStop(0, rgba(opts.ringColor || pal.accent, 0.22));
    g.addColorStop(0.62, rgba(opts.ringColor || pal.accent, 0.07));
    g.addColorStop(1, rgba(opts.ringColor || pal.accent, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(500, 470, 470, 0, Math.PI * 2);
    ctx.fill();

    const bg = ctx.createRadialGradient(500, 520, 120, 500, 560, 520);
    bg.addColorStop(0, "rgba(2,6,12,0.50)");
    bg.addColorStop(0.72, "rgba(2,6,12,0.18)");
    bg.addColorStop(1, "rgba(2,6,12,0)");
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(500, 560, 520, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = rgba(opts.ringColor || pal.accent, 0.18);
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 10]);
    ctx.beginPath();
    ctx.arc(500, 470, 380 + Math.sin(t * 0.9) * 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---------- NECK (badan menutupi ujung bawahnya) ----------
  ctx.save();
  ctx.translate(500, 0);
  const neckGrad = ctx.createLinearGradient(-80, 0, 80, 0);
  neckGrad.addColorStop(0, pal.skinShade);
  neckGrad.addColorStop(0.4, pal.skin);
  neckGrad.addColorStop(0.62, pal.skinLight);
  neckGrad.addColorStop(1, pal.skinShade);
  ctx.fillStyle = neckGrad;
  ctx.beginPath();
  ctx.moveTo(-60, 400);
  ctx.bezierCurveTo(-62, 500, -96, 620, -110, 760);
  ctx.lineTo(110, 760);
  ctx.bezierCurveTo(96, 620, 62, 500, 60, 400);
  ctx.closePath();
  ctx.fill();

  // trapezius (bahu miring) supaya leher tidak tampak seperti tabung
  ctx.fillStyle = pal.skinShade;
  ctx.beginPath();
  ctx.moveTo(-110, 760);
  ctx.bezierCurveTo(-72, 640, -34, 590, 0, 586);
  ctx.bezierCurveTo(34, 590, 72, 640, 110, 760);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // ---------- BODY ----------
  if (bust) {
    ctx.save();
    ctx.translate(sway * 0.5, 0);
    const shoulderY = 690 + bob * 0.25;
    const bodyGrad = ctx.createLinearGradient(320, 540, 700, 1040);
    bodyGrad.addColorStop(0, shade(pal.outfit, 0.16));
    bodyGrad.addColorStop(0.42, pal.outfit);
    bodyGrad.addColorStop(1, shade(pal.outfit, -0.32));
    ctx.fillStyle = bodyGrad;

    if (preset.outfit === "hijab-style") {
      // hijab / khimar flow
      ctx.beginPath();
      ctx.moveTo(500, 512);
      ctx.bezierCurveTo(330, 544, 206, 700, 196, 920);
      ctx.bezierCurveTo(230, 960, 258, 1000, 300, 1020);
      ctx.lineTo(700, 1020);
      ctx.bezierCurveTo(742, 1000, 770, 960, 764, 900);
      ctx.bezierCurveTo(794, 700, 670, 544, 500, 512);
      ctx.closePath();
      ctx.fill();

      const hg = ctx.createLinearGradient(320, 600, 680, 1000);
      hg.addColorStop(0, pal.outfit);
      hg.addColorStop(1, pal.outfitShade);
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.moveTo(392, 470);
      ctx.bezierCurveTo(298, 566, 268, 760, 296, 1000);
      ctx.lineTo(704, 1000);
      ctx.bezierCurveTo(732, 760, 702, 566, 608, 470);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = rgba("#ffffff", 0.09);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(386, 640);
      ctx.bezierCurveTo(340, 760, 340, 880, 360, 1000);
      ctx.moveTo(614, 640);
      ctx.bezierCurveTo(660, 760, 660, 880, 640, 1000);
      ctx.stroke();
    } else {
      // torso (bahu menempel ke leher)
      ctx.beginPath();
      ctx.moveTo(500, 552);
      ctx.bezierCurveTo(392, 558, 300, 592, 252, 668);
      ctx.bezierCurveTo(206, 748, 186, 890, 178, 1040);
      ctx.lineTo(822, 1040);
      ctx.bezierCurveTo(814, 890, 794, 748, 748, 668);
      ctx.bezierCurveTo(700, 592, 608, 558, 500, 552);
      ctx.closePath();
      ctx.fill();

      // cahaya tepi (rim light) agar siluet terpisah dari latar gelap
      ctx.save();
      ctx.strokeStyle = rgba("#ffffff", 0.14);
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(258, 656);
      ctx.bezierCurveTo(310, 594, 404, 562, 500, 556);
      ctx.bezierCurveTo(596, 562, 690, 594, 742, 656);
      ctx.stroke();
      ctx.strokeStyle = rgba(pal.accent, 0.5);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(252, 670);
      ctx.bezierCurveTo(304, 606, 402, 574, 500, 568);
      ctx.bezierCurveTo(598, 574, 696, 606, 748, 670);
      ctx.stroke();
      ctx.restore();

      // bayangan leher pada kerah
      ctx.fillStyle = rgba("#000000", 0.28);
      ctx.beginPath();
      ctx.ellipse(500, 600, 96, 30, 0, 0, Math.PI * 2);
      ctx.fill();

      if (preset.outfit === "blazer") {
        // kerah blazer
        ctx.fillStyle = pal.outfitShade;
        ctx.beginPath();
        ctx.moveTo(500, 570);
        ctx.lineTo(612, 606);
        ctx.lineTo(652, 800);
        ctx.lineTo(566, 1040);
        ctx.lineTo(500, 880);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(500, 570);
        ctx.lineTo(388, 606);
        ctx.lineTo(348, 800);
        ctx.lineTo(434, 1040);
        ctx.lineTo(500, 880);
        ctx.closePath();
        ctx.fill();
        // kemeja dalam
        ctx.fillStyle = rgba("#ffffff", 0.92);
        ctx.beginPath();
        ctx.moveTo(500, 560);
        ctx.lineTo(558, 598);
        ctx.lineTo(548, 920);
        ctx.lineTo(500, 980);
        ctx.lineTo(452, 920);
        ctx.lineTo(442, 598);
        ctx.closePath();
        ctx.fill();
        // dasi / aksen
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.moveTo(500, 652);
        ctx.lineTo(534, 706);
        ctx.lineTo(518, 858);
        ctx.lineTo(500, 892);
        ctx.lineTo(482, 858);
        ctx.lineTo(466, 742);
        ctx.closePath();
        ctx.fill();
      } else if (preset.outfit === "shirt") {
        ctx.fillStyle = rgba("#ffffff", 0.94);
        ctx.beginPath();
        ctx.moveTo(500, 562);
        ctx.lineTo(566, 600);
        ctx.lineTo(552, 920);
        ctx.lineTo(500, 990);
        ctx.lineTo(448, 920);
        ctx.lineTo(434, 600);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.moveTo(470, 674);
        ctx.lineTo(546, 674);
        ctx.lineTo(534, 736);
        ctx.lineTo(482, 736);
        ctx.closePath();
        ctx.fill();
        // kerah
        ctx.fillStyle = pal.outfitShade;
        ctx.beginPath();
        ctx.moveTo(500, 566);
        ctx.lineTo(572, 542);
        ctx.lineTo(616, 632);
        ctx.lineTo(524, 700);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(500, 566);
        ctx.lineTo(428, 542);
        ctx.lineTo(384, 632);
        ctx.lineTo(476, 700);
        ctx.closePath();
        ctx.fill();
      } else if (preset.outfit === "turtleneck" || preset.outfit === "blouse") {
        ctx.strokeStyle = rgba("#ffffff", 0.1);
        ctx.lineWidth = 3;
        for (let i = 0; i < 5; i++) {
          ctx.beginPath();
          ctx.moveTo(330 + i * 12, 760 + i * 40);
          ctx.bezierCurveTo(420, 820 + i * 30, 580, 820 + i * 30, 670 + i * 8, 760 + i * 40);
          ctx.stroke();
        }
        ctx.fillStyle = pal.accent;
        ctx.beginPath();
        ctx.ellipse(660, 810, 16, 16, 0, 0, Math.PI * 2);
        ctx.fill();
        // kerah turtleneck
        ctx.fillStyle = pal.outfitShade;
        ctx.beginPath();
        ctx.ellipse(500, 586, 80, 34, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // headset
    if (preset.headset) {
      ctx.strokeStyle = shade(pal.outfit, -0.35);
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(500, 400, 196, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.fillStyle = shade(pal.outfit, -0.3);
      ctx.beginPath();
      ctx.roundRect?.(286, 372, 44, 96, 20);
      if (!ctx.roundRect) ctx.rect(286, 372, 44, 96);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect?.(670, 372, 44, 96, 20);
      if (!ctx.roundRect) ctx.rect(670, 372, 44, 96);
      ctx.fill();
      ctx.strokeStyle = rgba(pal.accent, 0.9);
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(310, 470);
      ctx.bezierCurveTo(330, 560, 380, 580, 420, 590);
      ctx.stroke();
      ctx.fillStyle = pal.accent;
      ctx.beginPath();
      ctx.arc(424, 592, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // ---------- HEAD ----------
  ctx.save();
  ctx.translate(500 + state.lookX * 6, 350 + bob);
  ctx.rotate(headTilt);

  const rx = 146;
  const ry = 172;

  // rambut belakang
  drawHairBack(ctx, preset, pal);

  // telinga
  ctx.fillStyle = pal.skin;
  ctx.beginPath();
  ctx.ellipse(-rx + 6, 22, 22, 32, -0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(rx - 6, 22, 22, 32, 0.15, 0, Math.PI * 2);
  ctx.fill();
  if (preset.earrings) {
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.arc(-rx + 2, 62, 10, 0, Math.PI * 2);
    ctx.arc(rx - 2, 62, 10, 0, Math.PI * 2);
    ctx.fill();
  }

  // wajah
  const faceGrad = ctx.createLinearGradient(-rx, -ry, rx, ry);
  faceGrad.addColorStop(0, pal.skinLight);
  faceGrad.addColorStop(0.45, pal.skin);
  faceGrad.addColorStop(1, pal.skinShade);
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.moveTo(0, -ry);
  ctx.bezierCurveTo(rx * 0.74, -ry + 6, rx, -ry * 0.34, rx, 8);
  ctx.bezierCurveTo(rx, ry * 0.56, rx * 0.6, ry, 0, ry);
  ctx.bezierCurveTo(-rx * 0.6, ry, -rx, ry * 0.56, -rx, 8);
  ctx.bezierCurveTo(-rx, -ry * 0.34, -rx * 0.74, -ry + 6, 0, -ry);
  ctx.closePath();
  ctx.fill();

  // dagu highlight
  ctx.fillStyle = rgba("#ffffff", 0.12);
  ctx.beginPath();
  ctx.ellipse(-6, ry * 0.62, 52, 26, 0, 0, Math.PI * 2);
  ctx.fill();

  // pipi blush
  ctx.fillStyle = pal.blush;
  ctx.beginPath();
  ctx.ellipse(-86, 52, 34, 20, 0.1, 0, Math.PI * 2);
  ctx.ellipse(86, 52, 34, 20, -0.1, 0, Math.PI * 2);
  ctx.fill();

  if (preset.freckles) {
    ctx.fillStyle = rgba(shade(pal.skin, -0.3), 0.5);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI;
      ctx.beginPath();
      ctx.arc(-70 + Math.cos(a) * 26, 44 + Math.sin(a) * 12, 2.4, 0, Math.PI * 2);
      ctx.arc(70 - Math.cos(a) * 26, 44 + Math.sin(a) * 12, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // alis
  const browY = -52 + cfg.browLift * -18 + Math.sin(t * 0.9) * 1.4;
  ctx.strokeStyle = pal.hairShade;
  ctx.lineWidth = 9;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-92, browY + 6);
  ctx.quadraticCurveTo(-58, browY - 12, -24, browY + 2);
  ctx.moveTo(92, browY + 6);
  ctx.quadraticCurveTo(58, browY - 12, 24, browY + 2);
  ctx.stroke();

  // mata
  const eyeY = -6;
  const eyeGap = 56;
  const open = Math.max(0.06, 1 - state.blink) * cfg.eyeOpen;
  drawEye(ctx, -eyeGap, eyeY, open, pal, state.lookX, state.lookY, 1);
  drawEye(ctx, eyeGap, eyeY, open, pal, state.lookX, state.lookY, -1);

  // hidung
  ctx.strokeStyle = rgba(pal.skinShade, 0.85);
  ctx.lineWidth = 6;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-2, 24);
  ctx.quadraticCurveTo(8, 52, -6, 58);
  ctx.stroke();

  // mulut (viseme)
  drawMouth(ctx, state, cfg, pal);

  // rambut depan
  drawHairFront(ctx, preset, pal, rx, ry, t);

  if (preset.glasses) drawGlasses(ctx, pal, eyeGap, eyeY);

  // janggut
  if (preset.beard) {
    ctx.fillStyle = rgba(pal.hairShade, 0.9);
    ctx.beginPath();
    ctx.moveTo(-92, 72);
    ctx.bezierCurveTo(-80, 150, -34, 176, 0, 176);
    ctx.bezierCurveTo(34, 176, 80, 150, 92, 72);
    ctx.bezierCurveTo(70, 120, 34, 132, 0, 132);
    ctx.bezierCurveTo(-34, 132, -70, 120, -92, 72);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore(); // head
  ctx.restore(); // outer
}

function drawEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  open: number,
  pal: AvatarPalette,
  lookX: number,
  lookY: number,
  side: number
) {
  ctx.save();
  ctx.translate(cx, cy);

  const w = 34;
  const h = 24 * open;

  // kelopak mata (bentuk almond)
  ctx.beginPath();
  ctx.moveTo(-w, 0);
  ctx.bezierCurveTo(-w * 0.6, -h * 1.35, w * 0.6, -h * 1.35, w, 0);
  ctx.bezierCurveTo(w * 0.6, h * 1.15, -w * 0.6, h * 1.15, -w, 0);
  ctx.closePath();
  ctx.fillStyle = "#fdfbf8";
  ctx.fill();

  // iris
  ctx.save();
  ctx.clip();
  const ix = lookX * 9 * side * 0.6 + lookX * 6;
  const iy = lookY * 7 + 2;
  const ig = ctx.createLinearGradient(ix - 14, iy - 14, ix + 14, iy + 14);
  ig.addColorStop(0, shade(pal.hairShade, 0.15));
  ig.addColorStop(1, "#1a1410");
  ctx.fillStyle = ig;
  ctx.beginPath();
  ctx.arc(ix, iy, 15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#0c0908";
  ctx.beginPath();
  ctx.arc(ix, iy + 1, 7, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.beginPath();
  ctx.arc(ix - 6, iy - 6, 4.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(ix + 6, iy + 6, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // garis mata atas tebal
  ctx.strokeStyle = "#251a16";
  ctx.lineWidth = 6.5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-w, 0);
  ctx.bezierCurveTo(-w * 0.6, -h * 1.35, w * 0.6, -h * 1.35, w, 0);
  ctx.stroke();

  // bulu mata
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(w * 0.86, -h * 0.42);
  ctx.lineTo(w * 1.22, -h * 0.72);
  ctx.stroke();

  ctx.restore();
}

function drawMouth(ctx: CanvasRenderingContext2D, state: AvatarState, cfg: any, pal: AvatarPalette) {
  const open = state.speak;
  const smile = cfg.smile;
  const cy = 108;
  const w = 40 + open * 6;
  const h = 6 + open * 30;
  const curve = 10 + smile * 14 - open * 5;

  // bentuk bibir: kurva smile + rongga mulut membuka
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-w, cy + curve * 0.15);
  ctx.quadraticCurveTo(-w * 0.55, cy + curve, 0, cy + curve * 0.55);
  ctx.quadraticCurveTo(w * 0.55, cy + curve, w, cy + curve * 0.15);
  ctx.quadraticCurveTo(w * 0.5, cy + curve - h, 0, cy + curve - h * 1.25);
  ctx.quadraticCurveTo(-w * 0.5, cy + curve - h, -w, cy + curve * 0.15);
  ctx.closePath();

  const mg = ctx.createLinearGradient(0, cy - h, 0, cy + curve + 6);
  mg.addColorStop(0, pal.lips);
  mg.addColorStop(0.55, shade(pal.lips, -0.22));
  mg.addColorStop(1, shade(pal.lips, -0.42));
  ctx.fillStyle = mg;
  ctx.fill();

  if (open > 0.12) {
    // gigi atas
    ctx.fillStyle = "#fffaf6";
    ctx.beginPath();
    ctx.moveTo(-w * 0.86, cy + curve * 0.2 - h * 0.05);
    ctx.quadraticCurveTo(0, cy + curve * 0.55 - h * 1.2, w * 0.86, cy + curve * 0.2 - h * 0.05);
    ctx.quadraticCurveTo(0, cy + curve * 0.55 - h * 0.55, -w * 0.86, cy + curve * 0.2 - h * 0.05);
    ctx.closePath();
    ctx.fill();

    // lidah
    ctx.fillStyle = rgba("#e06a72", 0.9);
    ctx.beginPath();
    ctx.ellipse(0, cy + curve * 0.75 + h * 0.12, w * 0.5, h * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // garis bibir bawah
  ctx.strokeStyle = rgba(shade(pal.lips, -0.3), 0.7);
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-w * 0.92, cy + curve * 0.2);
  ctx.quadraticCurveTo(0, cy + curve * 1.05, w * 0.92, cy + curve * 0.2);
  ctx.stroke();
}

function drawHairBack(ctx: CanvasRenderingContext2D, preset: AvatarPreset, pal: AvatarPalette) {
  const style = preset.hairStyle;
  ctx.fillStyle = pal.hairShade;
  if (style === "bob") {
    ctx.beginPath();
    ctx.moveTo(-160, 60);
    ctx.bezierCurveTo(-186, -120, -110, -210, 0, -212);
    ctx.bezierCurveTo(110, -210, 186, -120, 160, 60);
    ctx.bezierCurveTo(176, 150, 150, 186, 120, 190);
    ctx.lineTo(112, 60);
    ctx.lineTo(-112, 60);
    ctx.lineTo(-120, 190);
    ctx.bezierCurveTo(-150, 186, -176, 150, -160, 60);
    ctx.closePath();
    ctx.fill();
  } else if (style === "ponytail") {
    ctx.beginPath();
    ctx.ellipse(-150, 130, 62, 130, 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-120, -60);
    ctx.bezierCurveTo(-200, -150, -120, -230, 0, -230);
    ctx.bezierCurveTo(120, -230, 200, -150, 120, -60);
    ctx.closePath();
    ctx.fill();
  } else if (style === "bun") {
    ctx.beginPath();
    ctx.arc(0, -226, 68, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === "curly") {
    for (let i = 0; i < 9; i++) {
      const a = Math.PI * (0.08 + i * 0.105);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 150, -Math.sin(a) * 158, 52, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === "hijab") {
    // kain menutup kepala & turun ke bahu
    const hg = ctx.createLinearGradient(-170, -240, 180, 220);
    hg.addColorStop(0, pal.outfit);
    hg.addColorStop(1, pal.outfitShade);
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(0, -262);
    ctx.bezierCurveTo(158, -262, 212, -120, 206, 24);
    ctx.bezierCurveTo(202, 150, 172, 240, 154, 288);
    ctx.lineTo(-154, 288);
    ctx.bezierCurveTo(-172, 240, -202, 150, -206, 24);
    ctx.bezierCurveTo(-206, -120, -158, -262, 0, -262);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(0, -30, 158, 196, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawHairFront(
  ctx: CanvasRenderingContext2D,
  preset: AvatarPreset,
  pal: AvatarPalette,
  rx: number,
  ry: number,
  t: number
) {
  if (preset.hairStyle === "hijab") {
    // bukaan wajah: kain di dahi & sisi pipi
    const hg = ctx.createLinearGradient(-rx, -ry, rx, ry);
    hg.addColorStop(0, pal.outfit);
    hg.addColorStop(0.6, pal.outfit);
    hg.addColorStop(1, pal.outfitShade);
    ctx.fillStyle = hg;
    ctx.beginPath();
    ctx.moveTo(0, -ry - 34);
    ctx.bezierCurveTo(rx * 1.06, -ry - 20, rx * 1.1, ry * 0.36, rx * 1.0, ry * 1.02);
    ctx.bezierCurveTo(rx * 0.66, ry * 0.5, rx * 0.54, -ry * 0.18, rx * 0.34, -ry * 0.66);
    ctx.bezierCurveTo(rx * 0.12, -ry * 0.98, -rx * 0.12, -ry * 0.98, -rx * 0.34, -ry * 0.66);
    ctx.bezierCurveTo(-rx * 0.54, -ry * 0.18, -rx * 0.66, ry * 0.5, -rx * 1.0, ry * 1.02);
    ctx.bezierCurveTo(-rx * 1.1, ry * 0.36, -rx * 1.06, -ry - 20, 0, -ry - 34);
    ctx.closePath();
    ctx.fill();
    // lipatan kain
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, -ry - 28);
    ctx.bezierCurveTo(rx * 0.16, -ry * 0.72, -rx * 0.16, -ry * 0.3, 0, -ry * 0.04);
    ctx.stroke();
    return;
  }
  const g = ctx.createLinearGradient(-rx, -ry, rx, 40);
  g.addColorStop(0, pal.hairLight);
  g.addColorStop(0.42, pal.hair);
  g.addColorStop(1, pal.hairShade);
  ctx.fillStyle = g;
  const style = preset.hairStyle;

  // bentuk dasar rambut atas
  ctx.beginPath();
  ctx.moveTo(-rx * 1.02, 6);
  ctx.bezierCurveTo(-rx * 1.12, -ry * 1.02, -rx * 0.6, -ry * 1.16, 0, -ry * 1.14);
  ctx.bezierCurveTo(rx * 0.6, -ry * 1.16, rx * 1.12, -ry * 1.02, rx * 1.02, 6);
  ctx.bezierCurveTo(rx * 0.86, -ry * 0.34, rx * 0.5, -ry * 0.6, rx * 0.16, -ry * 0.5);
  ctx.bezierCurveTo(-rx * 0.2, -ry * 0.42, -rx * 0.62, -ry * 0.62, -rx * 0.86, -ry * 0.3);
  ctx.bezierCurveTo(-rx * 0.94, -ry * 0.1, -rx * 0.98, 0, -rx * 1.02, 6);
  ctx.closePath();
  ctx.fill();

  // poni / fringe
  if (style === "bob" || style === "ponytail" || style === "bun") {
    const sway = Math.sin(t * 0.8) * 4;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.98, -ry * 0.18);
    ctx.bezierCurveTo(-rx * 0.7, -ry * 0.62, -rx * 0.2, -ry * 0.66, rx * 0.28, -ry * 0.56);
    ctx.bezierCurveTo(rx * 0.12, -ry * 0.24, rx * 0.24, -ry * 0.06, rx * 0.42, -ry * 0.2 + sway * 0.2);
    ctx.bezierCurveTo(rx * 0.3, ry * 0.06, -rx * 0.4, ry * 0.02, -rx * 0.78, -ry * 0.02);
    ctx.closePath();
    ctx.fill();
  } else if (style === "curly") {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (0.62 + i * 0.06);
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rx * 0.82, -Math.sin(a) * ry * 0.86, 46, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // short: side part
    ctx.beginPath();
    ctx.moveTo(-rx * 1.02, 0);
    ctx.bezierCurveTo(-rx * 0.9, -ry * 0.7, -rx * 0.2, -ry * 0.9, rx * 0.4, -ry * 0.62);
    ctx.bezierCurveTo(rx * 0.2, -ry * 0.36, -rx * 0.1, -ry * 0.3, -rx * 0.2, -ry * 0.04);
    ctx.bezierCurveTo(-rx * 0.4, -ry * 0.2, -rx * 0.8, -ry * 0.12, -rx * 1.02, 0);
    ctx.closePath();
    ctx.fill();
  }

  // kilau rambut
  ctx.strokeStyle = rgba("#ffffff", 0.16);
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-rx * 0.5, -ry * 0.72);
  ctx.quadraticCurveTo(-rx * 0.1, -ry * 0.92, rx * 0.34, -ry * 0.7);
  ctx.stroke();

  // aksesori jepit
  if (preset.hairStyle === "ponytail") {
    ctx.fillStyle = pal.accent;
    ctx.beginPath();
    ctx.ellipse(-rx * 0.92, -ry * 0.42, 14, 8, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGlasses(ctx: CanvasRenderingContext2D, pal: AvatarPalette, gap: number, eyeY: number) {
  ctx.strokeStyle = rgba("#d7e3f5", 0.92);
  ctx.lineWidth = 5;
  ctx.fillStyle = "rgba(160,205,255,0.10)";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(s * gap, eyeY, 44, 32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-gap + 44, eyeY - 4);
  ctx.quadraticCurveTo(0, eyeY - 16, gap - 44, eyeY - 4);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-gap - 44, eyeY - 2);
  ctx.lineTo(-gap - 74, eyeY - 10);
  ctx.moveTo(gap + 44, eyeY - 2);
  ctx.lineTo(gap + 74, eyeY - 10);
  ctx.stroke();
}

/** Pratinjau statis untuk thumbnail / kartu pemilihan avatar */
export function avatarThumbnail(
  canvas: HTMLCanvasElement,
  presetKey: string,
  size = 320,
  expression: ExpressionKey = "warm",
  accent?: string
) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  const ctx = canvas.getContext("2d")!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const preset = AVATAR_PRESETS[presetKey] || AVATAR_PRESETS.narrator;
  if (accent) {
    // overide aksen tanpa memutasi preset global
    const clone = { ...preset, palette: { ...preset.palette, accent } };
    AVATAR_PRESETS.__tmp = clone;
    try {
      drawAvatar(ctx, "__tmp", { ...defaultAvatarState(0), expression, lookX: 0, lookY: 0 }, { size, ring: true });
    } finally {
      delete AVATAR_PRESETS.__tmp;
    }
    return;
  }
  drawAvatar(ctx, presetKey, { ...defaultAvatarState(0), expression, lookX: 0, lookY: 0 }, { size, ring: true });
}
