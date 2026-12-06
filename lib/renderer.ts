import { AVATAR_PRESETS, drawAvatar, rgba, shade, type AvatarState } from "./avatar";
import { customAvatarURL, getPixarAvatar, isPixarAvatar, isCustomAvatar, openMouthFile } from "./pixar";
import { PRESET_LANDMARKS } from "./face";
import { drawPortrait } from "./portrait";
import { makeFaceFrame } from "./facefx";
import type { AvatarConfig, Bullet, ChartSpec, Slide, SlideMotion, Theme } from "./types";
import { cachedFrame, canEmbedInCanvas, getPoster, getVideo, syncVideo, type VideoSource } from "./video";

/** Ruang koordinat virtual (16:9). Semua layout digambar relatif ke sini. */
export const VW = 1600;
export const VH = 900;

export type RenderOptions = {
  theme: Theme;
  avatar: AvatarConfig;
  settings: { captions?: boolean; narrator?: boolean; aspect?: string };
  /** waktu global (detik) untuk animasi */
  time: number;
  /** progres dalam slide 0..1 */
  progress: number;
  state?: AvatarState;
  /** teks narasi yang sedang diucapkan (untuk caption) */
  narration?: string;
  slideIndex?: number;
  slideTotal?: number;
  projectTitle?: string;
  watermark?: boolean;
  showAvatar?: boolean;
  /**
   * Detik DI DALAM slide ini (bukan waktu global). Video slide memakai nilai
   * ini supaya klip selalu mulai dari detik 0 saat halaman berganti, sama
   * seperti animasi titik sentuh.
   */
  localTime?: number;
};

const FONT_STACK = `"Inter", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif`;

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 3): string[] {
  const words = (text || "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines) break;
    } else {
      line = test;
    }
  }
  if (lines.length < maxLines && line) lines.push(line);
  if (lines.length === maxLines) {
    let last = lines[maxLines - 1];
    if (ctx.measureText(last).width > maxWidth) {
      while (ctx.measureText(last + "…").width > maxWidth && last.length > 4) last = last.slice(0, -1);
      lines[maxLines - 1] = last + "…";
    } else if (words.length && lines.join(" ").split(/\s+/).length < words.length) {
      while (ctx.measureText(last + " …").width > maxWidth && last.length > 4) last = last.slice(0, -1);
      lines[maxLines - 1] = last + " …";
    }
  }
  return lines;
}

function easeOut(t: number) {
  return 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3);
}

export class SlideRenderer {
  private orbCache = new Map<string, HTMLCanvasElement>();

  /** Gambar satu slide ke context dengan lebar/tinggi px tertentu. */
  drawSlide(
    ctx: CanvasRenderingContext2D,
    slide: Slide,
    opts: RenderOptions,
    width: number,
    height: number
  ) {
    const theme = opts.theme;
    const scale = width / VW;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = theme.background || "#0b1220";
    ctx.fillRect(0, 0, width, height);

    ctx.scale(scale, scale);

    this.drawBackdrop(ctx, theme, opts.time, width / scale, height / scale);

    // untuk rasio non 16:9, desain 1600x900 dipusatkan (letterbox berbingkai)
    const designH = VH;
    const offsetY = Math.max(0, (height / scale - designH) / 2);
    ctx.save();
    ctx.translate(0, offsetY);

    const p = opts.progress;
    const appear = easeOut(p * 2.4);
    const layout = slide.layout;

    if (layout === "cover") this.drawCover(ctx, slide, opts, appear);
    else if (layout === "closing") this.drawClosing(ctx, slide, opts, appear);
    else if (layout === "quote") this.drawQuote(ctx, slide, opts, appear);
    else if (layout === "stats") this.drawStats(ctx, slide, opts, appear);
    else if (layout === "chart") this.drawChartSlide(ctx, slide, opts, appear);
    else if (layout === "compare") this.drawCompare(ctx, slide, opts, appear);
    else if (layout === "timeline") this.drawTimeline(ctx, slide, opts, appear);
    else if (layout === "agenda") this.drawAgenda(ctx, slide, opts, appear);
    // "video" memakai komposisi panel gambar (video menggantikan gambar);
    // sampul/penutup bergaya layar penuh ditangani drawFullImagePage.
    else if (layout === "image" || layout === "video") this.drawImageSlide(ctx, slide, opts, appear);
    else this.drawBullets(ctx, slide, opts, appear);

    this.drawChrome(ctx, slide, opts);
    if (opts.settings?.captions && layout !== "cover") this.drawCaption(ctx, slide, opts);
    if (opts.watermark) this.drawWatermark(ctx);
    ctx.restore();
    ctx.restore();
  }

  private drawBackdrop(ctx: CanvasRenderingContext2D, theme: Theme, t: number, w: number, h: number) {
    const accent = theme.accent || "#12cf90";

    // gradasi dasar
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, shade(theme.background || "#0b1220", 0.05));
    g.addColorStop(0.5, theme.background || "#0b1220");
    g.addColorStop(1, shade(theme.background || "#0b1220", -0.25));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // orb bercahaya
    const orbs = [
      { x: 0.16 + Math.sin(t * 0.11) * 0.03, y: 0.18 + Math.cos(t * 0.09) * 0.03, r: 0.42, a: 0.16 },
      { x: 0.92 + Math.cos(t * 0.08) * 0.03, y: 0.82 + Math.sin(t * 0.12) * 0.03, r: 0.5, a: 0.1 },
      { x: 0.75 + Math.sin(t * 0.07) * 0.04, y: 0.12 + Math.sin(t * 0.15) * 0.03, r: 0.3, a: 0.08 },
    ];
    for (const o of orbs) {
      const rg = ctx.createRadialGradient(o.x * w, o.y * h, 0, o.x * w, o.y * h, o.r * w);
      rg.addColorStop(0, rgba(accent, o.a));
      rg.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, w, h);
    }

    // grid halus
    ctx.save();
    ctx.globalAlpha = 0.3;
    ctx.strokeStyle = rgba("#ffffff", 0.045);
    ctx.lineWidth = 1;
    const step = 80;
    const off = (t * 6) % step;
    for (let x = -step + off; x < w + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = -step + off; y < h + step; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    ctx.restore();

    // garis diagonal aksen
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = rgba(accent, 0.12);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-100, h * 0.9);
    ctx.lineTo(w * 0.55, -50);
    ctx.stroke();
    ctx.restore();

    // vignette
    const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.95);
    vg.addColorStop(0, "rgba(0,0,0,0)");
    vg.addColorStop(1, "rgba(0,0,0,0.42)");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);
  }

  /* ---------------- layouts ---------------- */

  private drawCover(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    const avatarSize = Math.min(470, VH * 0.62);
    const textX = 130;
    const maxW = 900;

    if (o.showAvatar !== false) {
      this.drawAvatarPortrait(ctx, o, {
        x: VW - avatarSize - 30,
        y: VH - avatarSize - 92,
        size: avatarSize,
      });
    }

    // panel kiri agar teks selalu terbaca
    const paneGrad = ctx.createLinearGradient(0, 0, 1180, 0);
    paneGrad.addColorStop(0, "rgba(4,10,18,0.72)");
    paneGrad.addColorStop(0.72, "rgba(4,10,18,0.42)");
    paneGrad.addColorStop(1, "rgba(4,10,18,0)");
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = paneGrad;
    ctx.fillRect(0, 0, 1240, VH);

    // kicker
    ctx.font = `700 21px ${FONT_STACK}`;
    ctx.fillStyle = accent;
    const kicker = (o.projectTitle || "VIDEOSTUDIO").toUpperCase();
    ctx.fillText(kicker.slice(0, 34), textX, 236);
    ctx.fillStyle = rgba(accent, 0.7);
    ctx.fillRect(textX, 258, 62, 3);

    // judul
    const titleSize = fitTitleSize(ctx, s.title, maxW, 72, 112, 3);
    ctx.font = `800 ${titleSize}px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    const titleLines = wrap(ctx, s.title, maxW, 3);
    let y = 336;
    for (const line of titleLines) {
      ctx.fillText(line, textX, y);
      y += titleSize * 1.06;
    }

    // subtitle
    if (s.subtitle) {
      ctx.font = `400 28px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(226,240,255,0.8)";
      let sy = y + 16;
      for (const line of wrap(ctx, s.subtitle, maxW - 60, 3)) {
        ctx.fillText(line, textX, sy);
        sy += 40;
      }
    }

    // chip nama pembawa acara (di atas baseline, tidak menimpa teks)
    const pixarChip = getPixarAvatar(o.avatar?.preset);
    const chip = o.avatar?.name || pixarChip?.name || AVATAR_PRESETS[o.avatar?.preset]?.name || "";
    if (chip) {
      ctx.font = `600 19px ${FONT_STACK}`;
      const label = chip.split(" — ")[0];
      const cw = ctx.measureText(label).width + 66;
      const cy = VH - 112;
      ctx.fillStyle = rgba(accent, 0.14);
      ctx.strokeStyle = rgba(accent, 0.35);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      roundRect(ctx, textX, cy, cw, 52, 26);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(textX + 28, cy + 26, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(240,250,255,0.92)";
      ctx.fillText(label, textX + 46, cy + 33);
    }
    ctx.restore();
  }

  private drawClosing(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    if (o.showAvatar !== false) {
      this.drawAvatarPortrait(ctx, o, { x: VW / 2 - 210, y: 120, size: 420 });
    }
    ctx.save();
    ctx.globalAlpha = a;
    ctx.textAlign = "center";
    ctx.fillStyle = accent;
    ctx.font = `700 20px ${FONT_STACK}`;
    ctx.letterSpacing = "8px";
    ctx.fillText("SELESAI", VW / 2, 600);
    ctx.letterSpacing = "0px";
    const size = fitTitleSize(ctx, s.title, 1200, 84, 130, 1);
    ctx.font = `800 ${size}px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(wrap(ctx, s.title, 1200, 1)[0] || s.title, VW / 2, 600 + size);
    if (s.subtitle) {
      ctx.font = `400 30px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(226,240,255,0.7)";
      const y = 600 + size + 62;
      wrap(ctx, s.subtitle, 1100, 2).forEach((line, i) => ctx.fillText(line, VW / 2, y + i * 42));
    }
    ctx.textAlign = "left";
    ctx.restore();
  }

  private drawBullets(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    const left = 120;
    const maxW = 1000;
    const y0 = 210;

    ctx.save();
    ctx.globalAlpha = a;
    // judul
    const ts = fitTitleSize(ctx, s.title, maxW, 56, 84, 2);
    ctx.font = `800 ${ts}px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    const titleLines = wrap(ctx, s.title, maxW, 2);
    let y = y0;
    for (const line of titleLines) {
      ctx.fillText(line, left, y);
      y += ts * 1.1;
    }

    // aksen garis bawah judul
    const ug = ctx.createLinearGradient(left, 0, left + 220, 0);
    ug.addColorStop(0, accent);
    ug.addColorStop(1, rgba(accent, 0));
    ctx.fillStyle = ug;
    ctx.fillRect(left, y - ts * 0.45, 180, 3);

    if (s.subtitle) {
      ctx.font = `400 25px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(214,232,250,0.62)";
      y += 30;
      const sl = wrap(ctx, s.subtitle, maxW, 2);
      for (const line of sl) {
        ctx.fillText(line, left, y);
        y += 34;
      }
    }

    // bullet cards
    const items = (s.bullets || []).slice(0, 5);
    const entrance = s.motion?.entrance || "fade";
    const reveal = s.motion?.reveal ?? 1;
    const startY = Math.min(y + 44, 520);
    const gap = 14;
    // caption narasi digambar di bawah (tinggi ~2 baris + padding); tanpa
    // cadangan ini kartu terakhir tertutup caption — dulu terjadi pada halaman
    // buku/agenda yang caption-nya aktif.
    const capReserve = o.settings?.captions && o.narration ? 104 : 0;
    const avail = VH - startY - 176 - capReserve;
    const cardH = Math.min(104, Math.max(64, (avail - gap * (items.length - 1)) / Math.max(1, items.length)));

    items.forEach((b, i) => {
      // `reveal` (dari animasi halaman) menentukan seberapa berurutan kartu
      // muncul; tanpa animasi tetap pakai stagger bawaan agar tidak kaku.
      const stagger = entrance === "rise" ? 0.16 : entrance === "pop" ? 0.14 : 0.14;
      const t = Math.min(1, Math.max(0, a * 1.25 * Math.max(0.15, reveal) - i * stagger));
      const e = easeOut(t);
      if (e <= 0.01) return;
      const drop = entrance === "rise" ? 34 : 22;
      const cy = startY + i * (cardH + gap) + (1 - e) * drop;
      ctx.save();
      ctx.globalAlpha = e;
      if (entrance === "pop") {
        // skala kartu dari 96% → 100% dengan pivot tengah kartu
        const cx = left + (maxW + 40) / 2;
        const cyMid = cy + cardH / 2;
        ctx.translate(cx, cyMid);
        ctx.scale(0.96 + 0.04 * e, 0.96 + 0.04 * e);
        ctx.translate(-cx, -cyMid);
      }

      // kartu
      ctx.fillStyle = "rgba(255,255,255,0.045)";
      ctx.beginPath();
      roundRect(ctx, left - 16, cy, maxW + 40, cardH, 18);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.07)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // nomor
      const badge = 34;
      ctx.fillStyle = rgba(accent, 0.16);
      ctx.beginPath();
      ctx.arc(left + 26, cy + cardH / 2, badge / 2 + 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = accent;
      ctx.font = `800 22px ${FONT_STACK}`;
      ctx.textAlign = "center";
      ctx.fillText(String(i + 1).padStart(2, "0"), left + 26, cy + cardH / 2 + 8);
      ctx.textAlign = "left";

      // teks
      const textW = maxW - 140;
      const size = cardH > 92 ? 27 : cardH > 78 ? 25 : 22;
      ctx.font = `500 ${size}px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(240,248,255,0.94)";
      const lines = wrap(ctx, b.text, textW, cardH > 96 ? 3 : 2);
      const lineH = size * 1.34;
      const totalH = lines.length * lineH;
      let ly = cy + cardH / 2 - totalH / 2 + size;
      for (const line of lines) {
        ctx.fillText(line, left + 74, ly);
        ly += lineH;
      }
      // batalkan skala lokal kartu sebelum kartu berikutnya
      if (entrance === "pop") ctx.restore();
    });
    ctx.restore();
  }

  private drawAgenda(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `800 76px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(wrap(ctx, s.title, 900, 1)[0] || s.title, 120, 220);
    if (s.subtitle) {
      ctx.font = `400 26px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(214,232,250,0.6)";
      ctx.fillText(wrap(ctx, s.subtitle, 900, 1)[0] || "", 120, 268);
    }

    const items = s.bullets || [];
    const cols = items.length > 4 ? 2 : 1;
    const colW = cols === 1 ? 860 : 640;
    const startY = 340;
    const rowH = 84;
    items.forEach((b, i) => {
      const t = Math.min(1, Math.max(0, a * 1.3 - i * 0.1));
      const e = easeOut(t);
      if (e <= 0.01) return;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = 120 + col * (colW + 60);
      const y = startY + row * rowH;
      ctx.globalAlpha = e * a;
      ctx.translate(0, 0);

      ctx.font = `800 34px ${FONT_STACK}`;
      ctx.fillStyle = rgba(accent, 0.85);
      const num = String(i + 1).padStart(2, "0");
      ctx.fillText(num, x, y + 30);

      ctx.fillStyle = rgba("#ffffff", 0.9);
      ctx.font = `600 28px ${FONT_STACK}`;
      ctx.fillText(wrap(ctx, b.text, colW - 120, 1)[0] || "", x + 70, y + 30);

      ctx.strokeStyle = rgba("#ffffff", 0.07);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x, y + 52);
      ctx.lineTo(x + colW - 40, y + 52);
      ctx.stroke();
    });
    ctx.restore();
  }

  private drawStats(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `800 66px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(wrap(ctx, s.title, 1100, 1)[0] || s.title, 120, 200);
    if (s.subtitle) {
      ctx.font = `400 25px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(214,232,250,0.6)";
      ctx.fillText(wrap(ctx, s.subtitle, 1100, 1)[0] || "", 120, 246);
    }

    const items = (s.bullets || []).filter((b) => b.metric).slice(0, 4);
    const n = Math.max(1, items.length);
    const cols = n <= 2 ? n : 2;
    const rows = Math.ceil(n / cols);
    const areaW = VW - 240 - 300;
    const cardW = (areaW - (cols - 1) * 24) / cols;
    const cardH = rows === 1 ? 250 : 170;

    items.forEach((b, i) => {
      const t = Math.min(1, Math.max(0, a * 1.3 - i * 0.12));
      const e = easeOut(t);
      if (e <= 0.01) return;
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = 120 + col * (cardW + 24);
      const y = 300 + row * (cardH + 18) + (1 - e) * 26;
      ctx.globalAlpha = e;

      const cg = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
      cg.addColorStop(0, "rgba(255,255,255,0.07)");
      cg.addColorStop(1, "rgba(255,255,255,0.025)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      roundRect(ctx, x, y, cardW, cardH, 22);
      ctx.fill();
      ctx.strokeStyle = rgba(accent, 0.22);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = accent;
      ctx.fillRect(x + 26, y + 26, 40, 4);

      const vs = Math.min(cardH * 0.46, 84);
      ctx.font = `800 ${vs}px ${FONT_STACK}`;
      ctx.fillStyle = "#ffffff";
      const vw = ctx.measureText(b.metric || "").width;
      if (vw > cardW - 52) {
        const smaller = Math.floor(vs * ((cardW - 52) / vw));
        ctx.font = `800 ${smaller}px ${FONT_STACK}`;
      }
      ctx.fillText(b.metric || "", x + 26, y + cardH * 0.55);

      ctx.font = `500 ${cardH > 240 ? 24 : 20}px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(220,236,252,0.72)";
      wrap(ctx, b.text, cardW - 52, 2).forEach((line, k) =>
        ctx.fillText(line, x + 26, y + cardH * 0.55 + 42 + k * 28)
      );
    });
    ctx.restore();
  }

  private drawChartSlide(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `800 60px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(wrap(ctx, s.title, 900, 1)[0] || s.title, 120, 190);

    if (s.bullets?.length) {
      ctx.font = `500 24px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(220,236,252,0.7)";
      let y = 250;
      s.bullets.slice(0, 3).forEach((b) => {
        const lines = wrap(ctx, b.text, 520, 2);
        lines.forEach((l) => {
          ctx.fillText("•  " + l, 120, y);
          y += 34;
        });
        y += 8;
      });
    }

    if (s.chart) {
      this.drawChart(ctx, s.chart, { x: 700, y: 226, w: 620, h: 436 }, accent, o.time, a);
    }
    ctx.restore();
  }

  private drawChart(
    ctx: CanvasRenderingContext2D,
    chart: ChartSpec,
    box: { x: number; y: number; w: number; h: number },
    accent: string,
    t: number,
    a: number
  ) {
    const { x, y, w, h } = box;
    const maxV = Math.max(...chart.values, 1);
    const minV = Math.min(...chart.values, 0);
    const padL = 26;
    const padB = 68;

    // panel
    ctx.fillStyle = "rgba(255,255,255,0.035)";
    ctx.beginPath();
    roundRect(ctx, x - 30, y - 30, w + 60, h + 90, 24);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.07)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (chart.title) {
      ctx.font = `700 22px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(220,236,252,0.62)";
      ctx.fillText(chart.title, x + padL, y + 6);
    }

    const top = y + 40;
    const bottom = y + h - padB;
    const plotH = bottom - top;

    if (chart.type === "line") {
      // grid
      ctx.strokeStyle = "rgba(255,255,255,0.06)";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 4; i++) {
        const gy = top + (plotH / 4) * i;
        ctx.beginPath();
        ctx.moveTo(x + padL, gy);
        ctx.lineTo(x + w - padL, gy);
        ctx.stroke();
      }
      const n = chart.values.length;
      const stepX = (w - padL * 2) / Math.max(1, n - 1);
      const norm = (v: number) => bottom - ((v - minV) / (maxV - minV || 1)) * plotH * 0.92;
      const reveal = Math.min(1, a * 1.2);
      ctx.beginPath();
      chart.values.forEach((v, i) => {
        const px = x + padL + stepX * i;
        const py = norm(v);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(Math.min(px, x + padL + stepX * (n - 1) * reveal), py);
      });
      ctx.strokeStyle = accent;
      ctx.lineWidth = 5;
      ctx.lineJoin = "round";
      ctx.stroke();

      chart.values.forEach((v, i) => {
        const px = x + padL + stepX * i;
        const py = norm(v);
        if (px > x + padL + stepX * (n - 1) * reveal + 1) return;
        ctx.beginPath();
        ctx.arc(px, py, 8, 0, Math.PI * 2);
        ctx.fillStyle = accent;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(px, py, 3.4, 0, Math.PI * 2);
        ctx.fillStyle = "#04140e";
        ctx.fill();
        ctx.font = `600 18px ${FONT_STACK}`;
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.textAlign = "center";
        ctx.fillText(fmtNum(v, chart.unit), px, py - 20);
        ctx.fillStyle = "rgba(220,236,252,0.55)";
        ctx.font = `500 16px ${FONT_STACK}`;
        ctx.fillText(chart.labels[i] || "", px, bottom + 30);
        ctx.textAlign = "left";
      });
    } else if (chart.type === "donut") {
      const cx = x + w / 2;
      const cy = top + plotH / 2;
      const r = Math.min(w, plotH) * 0.36;
      const total = chart.values.reduce((n, v) => n + v, 0) || 1;
      let ang = -Math.PI / 2;
      chart.values.forEach((v, i) => {
        const sweep = (v / total) * Math.PI * 2 * Math.min(1, a * 1.3);
        ctx.beginPath();
        ctx.arc(cx, cy, r, ang, ang + sweep);
        ctx.strokeStyle = mix(accent, i, chart.values.length);
        ctx.lineWidth = 44;
        ctx.lineCap = "butt";
        ctx.stroke();
        ang += (v / total) * Math.PI * 2;
      });
      ctx.fillStyle = "#ffffff";
      ctx.font = `800 46px ${FONT_STACK}`;
      ctx.textAlign = "center";
      ctx.fillText(`${Math.round(total)}${chart.unit || ""}`, cx, cy + 10);
      ctx.textAlign = "left";
    } else {
      // bar
      const n = chart.values.length;
      const slot = (w - padL * 2) / n;
      const barW = Math.min(78, slot * 0.52);
      const reveal = Math.min(1, a * 1.2);
      chart.values.forEach((v, i) => {
        const bh = ((v - Math.min(0, minV)) / (maxV - Math.min(0, minV) || 1)) * plotH * 0.9 * reveal;
        const bx = x + padL + slot * i + (slot - barW) / 2;
        const by = bottom - bh;
        const g = ctx.createLinearGradient(bx, by, bx, bottom);
        g.addColorStop(0, mix(accent, i, n));
        g.addColorStop(1, rgba(mix(accent, i, n), 0.35));
        ctx.fillStyle = g;
        ctx.beginPath();
        roundRect(ctx, bx, by, barW, Math.max(2, bh), 12);
        ctx.fill();

        ctx.textAlign = "center";
        ctx.font = `700 19px ${FONT_STACK}`;
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.fillText(fmtNum(v, chart.unit), bx + barW / 2, by - 14);
        ctx.font = `500 16px ${FONT_STACK}`;
        ctx.fillStyle = "rgba(220,236,252,0.55)";
        const lbl = wrap(ctx, chart.labels[i] || "", slot * 0.94, 2);
        lbl.forEach((line, k) => ctx.fillText(line, bx + barW / 2, bottom + 28 + k * 20));
        ctx.textAlign = "left";
      });
    }
  }

  private drawQuote(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `800 220px ${FONT_STACK}`;
    ctx.fillStyle = rgba(accent, 0.18);
    ctx.fillText("“", 100, 330);

    const size = fitTitleSize(ctx, s.title, 1080, 40, 68, 5);
    ctx.font = `600 ${size}px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    const lines = wrap(ctx, s.title, 1080, 5);
    const lineH = size * 1.34;
    let y = 460 - ((lines.length - 1) * lineH) / 2;
    for (const line of lines) {
      ctx.fillText(line, 220, y);
      y += lineH;
    }
    if (s.subtitle) {
      ctx.font = `600 24px ${FONT_STACK}`;
      ctx.fillStyle = accent;
      ctx.fillText("— " + wrap(ctx, s.subtitle, 900, 1)[0], 220, y + 40);
    }
    ctx.restore();
  }

  private drawCompare(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `800 58px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(wrap(ctx, s.title, 1200, 1)[0] || s.title, 120, 180);

    const items = (s.bullets || []).slice(0, 2);
    const cardW = (VW - 240 - 40) / 2;
    items.forEach((b, i) => {
      const x = 120 + i * (cardW + 40);
      const y = 260;
      const h = 480;
      const cg = ctx.createLinearGradient(x, y, x + cardW, y + h);
      cg.addColorStop(0, i === 0 ? "rgba(255,255,255,0.06)" : rgba(accent, 0.16));
      cg.addColorStop(1, "rgba(255,255,255,0.02)");
      ctx.fillStyle = cg;
      ctx.beginPath();
      roundRect(ctx, x, y, cardW, h, 26);
      ctx.fill();
      ctx.strokeStyle = i === 0 ? "rgba(255,255,255,0.1)" : rgba(accent, 0.4);
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = i === 0 ? "rgba(255,255,255,0.5)" : accent;
      ctx.font = `700 20px ${FONT_STACK}`;
      ctx.fillText(i === 0 ? "SISI A" : "SISI B", x + 36, y + 56);

      ctx.font = `600 30px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(245,250,255,0.95)";
      const lines = wrap(ctx, b.text, cardW - 72, 8);
      lines.forEach((line, k) => ctx.fillText(line, x + 36, y + 130 + k * 46));
    });
    ctx.restore();
  }

  private drawTimeline(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `800 60px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(wrap(ctx, s.title, 1200, 1)[0] || s.title, 120, 200);

    const items = s.bullets || [];
    const n = Math.max(1, items.length);
    const y = 460;
    const startX = 160;
    const endX = VW - 160;
    const step = (endX - startX) / Math.max(1, n - 1);

    ctx.strokeStyle = rgba(accent, 0.35);
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(startX, y);
    ctx.lineTo(startX + (endX - startX) * Math.min(1, a * 1.2), y);
    ctx.stroke();

    items.forEach((b, i) => {
      const t = Math.min(1, Math.max(0, a * 1.4 - i * 0.12));
      const e = easeOut(t);
      if (e <= 0.01) return;
      const x = startX + step * i;
      ctx.globalAlpha = e;

      ctx.beginPath();
      ctx.arc(x, y, 20, 0, Math.PI * 2);
      ctx.fillStyle = rgba(accent, 0.18);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, 9, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();

      const up = i % 2 === 0;
      const cardW = 236;
      const cy = up ? y - 200 : y + 60;
      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.beginPath();
      roundRect(ctx, x - cardW / 2, cy, cardW, 132, 18);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.stroke();

      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.fillStyle = accent;
      ctx.fillText(`TAHAP ${i + 1}`, x - cardW / 2 + 20, cy + 32);

      ctx.font = `500 21px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(240,248,255,0.9)";
      wrap(ctx, b.text, cardW - 40, 3).forEach((line, k) =>
        ctx.fillText(line, x - cardW / 2 + 20, cy + 66 + k * 28)
      );
    });
    ctx.restore();
  }

  /**
   * Halaman bergambar penuh (sampul/penutup buku): gambar mengisi kanvas dengan
   * lapisan gelap agar judul tetap terbaca, plus tanda tangan instansi.
   */
  /**
   * Gambar potongan gambar halaman yang sedang beranimasi (buku interaktif).
   *
   * Caranya: potong area di sekitar titik sentuh dari gambar asli, lalu gambar
   * potongan itu kembali di posisi yang sama dengan skala/rotasi/geser dari
   * frame animasi. Hasilnya objek terlihat "hidup" tanpa mengubah sisa gambar.
   *
   * Batas area dipotong dengan `clip` bulat sehingga tepinya tidak terlihat
   * sebagai kotak — penting karena potongan ini menutupi gambar di bawahnya.
   */
  private drawHotspotPatch(
    ctx: CanvasRenderingContext2D,
    img: CanvasImageSource,
    natW: number,
    natH: number,
    box: { x: number; y: number; w: number; h: number; radius: number },
    hs: NonNullable<SlideMotion["hotspot"]>,
    accent: string
  ) {
    // geometri objek (cover di dalam box, sama seperti gambar dasar)
    const coverScale = Math.max(box.w / natW, box.h / natH);
    const drawnW = natW * coverScale;
    const drawnH = natH * coverScale;
    const offX = box.x + (box.w - drawnW) / 2;
    const offY = box.y + (box.h - drawnH) / 2;

    const cx = box.x + (hs.x / 100) * box.w;
    const cy = box.y + (hs.y / 100) * box.h;
    const r = Math.max(18, (hs.size / 100) * box.w * 0.5);

    ctx.save();
    ctx.beginPath();
    roundRect(ctx, box.x, box.y, box.w, box.h, box.radius);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    ctx.translate(cx + hs.dx, cy + hs.dy);
    if (hs.rotate) ctx.rotate((hs.rotate * Math.PI) / 180);
    ctx.scale(hs.scale, hs.scale);
    ctx.translate(-cx, -cy);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, offX, offY, drawnW, drawnH);

    if (hs.glow > 0) {
      ctx.globalCompositeOperation = "lighter";
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      g.addColorStop(0, rgba(accent, 0.55 * hs.glow));
      g.addColorStop(1, rgba(accent, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.restore();

    // cincin sorotan: memberi tahu siswa bahwa area ini bisa disentuh
    if (hs.label) {
      ctx.save();
      ctx.strokeStyle = rgba(accent, 0.75);
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx + hs.dx, cy + hs.dy, r * Math.max(1, hs.scale), 0, Math.PI * 2);
      ctx.stroke();
      ctx.font = `600 22px ${FONT_STACK}`;
      ctx.fillStyle = rgba(accent, 0.95);
      const label = wrap(ctx, hs.label, Math.max(120, r * 3), 1)[0] || "";
      if (label) ctx.fillText(label, cx - Math.min(r, 80), cy + r * Math.max(1, hs.scale) + 30);
      ctx.restore();
    }
  }

  private drawFullImagePage(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    const m = s.motion || {};
    const zoom = m.scale ?? 1;
    ctx.save();
    ctx.globalAlpha = a;
    const vid = s.video && s.video.full !== false ? s.video : null;
    const img = s.image_url ? this.getImage(s.image_url) : null;
    if (vid) {
      // video layar penuh: frame digambar langsung, tanpa animasi kamera
      const ok = this.drawVideoInto(ctx, vid, { x: 0, y: 0, w: VW, h: VH, radius: 0 }, o);
      if (!ok && img && img.complete && img.naturalWidth) {
        // video belum siap (mis. ekspor PNG di perangkat lambat): pakai gambar
        // slide apa adanya, jangan tinggalkan layar kosong
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, VW, VH);
      }
      if (ok || (img && img.complete && img.naturalWidth)) {
        const g = ctx.createLinearGradient(0, 0, VW * 0.85, 0);
        g.addColorStop(0, "rgba(4,10,18,0.92)");
        g.addColorStop(0.55, "rgba(4,10,18,0.62)");
        g.addColorStop(1, "rgba(4,10,18,0.12)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, VW, VH);
      }
    } else if (img && img.complete && img.naturalWidth) {
      const w = VW * zoom;
      const h = VH * zoom;
      const dx = (VW - w) / 2 + (m.dx || 0);
      const dy = (VH - h) / 2 + (m.dy || 0);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, dx, dy, w, h);
      // hotspot: gambar potongan objek yang beranimasi di atas gambar dasar
      if (m.hotspot) {
        this.drawHotspotPatch(
          ctx,
          img,
          img.naturalWidth,
          img.naturalHeight,
          { x: dx, y: dy, w, h, radius: 0 },
          m.hotspot,
          accent
        );
      }
      // lapisan gelap bertingkat supaya teks selalu kontras (juga untuk foto terang)
      const g = ctx.createLinearGradient(0, 0, VW * 0.85, 0);
      g.addColorStop(0, "rgba(4,10,18,0.92)");
      g.addColorStop(0.55, "rgba(4,10,18,0.62)");
      g.addColorStop(1, "rgba(4,10,18,0.12)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VW, VH);
    } else {
      ctx.fillStyle = o.theme.background || "#0b1220";
      ctx.fillRect(0, 0, VW, VH);
    }

    const left = 120;
    const maxW = 880;
    ctx.font = `800 84px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    const lines = wrap(ctx, s.title, maxW, 3);
    let y = VH / 2 - ((lines.length - 1) * 46) / 2;
    lines.forEach((l) => {
      ctx.fillText(l, left, y);
      y += 96;
    });
    ctx.fillStyle = accent;
    ctx.fillRect(left, y - 62, 160, 4);
    if (s.subtitle) {
      ctx.font = `400 30px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(226,240,255,0.86)";
      wrap(ctx, s.subtitle, maxW, 2).forEach((l, i) => ctx.fillText(l, left, y - 10 + i * 40));
    }
    // Catatan: tidak mencetak judul proyek di sini — drawChrome() sudah
    // menampilkannya di kaki slide, dulu judulnya tercetak dua kali.
    ctx.restore();
  }

  /**
   * Gambar satu frame video ke kotak tertentu (mode `cover`).
   *
   * Urutan cadangan: frame video → poster → kotak keterangan. Tanpa ini,
   * slide video yang belum termuat akan tampil sebagai kotak kosong di
   * rekaman/PNG dan guru mengira videonya hilang.
   */
  private drawVideoInto(
    ctx: CanvasRenderingContext2D,
    src: VideoSource,
    box: { x: number; y: number; w: number; h: number; radius: number },
    o: RenderOptions
  ): boolean {
    const { x, y, w, h, radius } = box;
    let media: CanvasImageSource | null = null;
    let mw = 16;
    let mh = 9;

    if (canEmbedInCanvas(src) && /\.(mp4|webm|ogv|ogg|mov|m4v)(\?|#|$)|^(data:|blob:)/i.test(src.url)) {
      const seconds = Math.max(0, (o.localTime ?? o.time) + (src.start || 0));
      const v = syncVideo(src.url, seconds, true);
      if (v && v.readyState >= 2 && v.videoWidth) {
        media = v;
        mw = v.videoWidth;
        mh = v.videoHeight;
      }
    }
    // poster & frame cadangan
    if (!media) {
      const poster = getPoster(src.poster);
      if (poster && poster.complete && poster.naturalWidth) {
        media = poster;
        mw = poster.naturalWidth;
        mh = poster.naturalHeight;
      }
    }
    if (!media) {
      const cached = cachedFrame(src.url);
      if (cached) {
        media = cached;
        mw = cached.width;
        mh = cached.height;
      }
    }

    if (!media) {
      ctx.save();
      ctx.strokeStyle = rgba(o.theme.accent, 0.3);
      ctx.setLineDash([10, 10]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      roundRect(ctx, x + 24, y + 24, w - 48, h - 48, Math.max(8, radius - 8));
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `600 22px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(220,236,252,0.55)";
      ctx.textAlign = "center";
      wrap(ctx, src.label || "Video belum termuat", w - 100, 2).forEach((line, i, arr) =>
        ctx.fillText(line, x + w / 2, y + h / 2 + (i - (arr.length - 1) / 2) * 30)
      );
      ctx.textAlign = "left";
      ctx.restore();
      return false;
    }

    // cover: penuhi kotak tanpa menyisakan tepi
    const scale = Math.max(w / mw, h / mh);
    const dw = mw * scale;
    const dh = mh * scale;
    const dx = x + (w - dw) / 2;
    const dy = y + (h - dh) / 2;
    ctx.save();
    if (radius > 0) {
      ctx.beginPath();
      roundRect(ctx, x, y, w, h, radius);
      ctx.clip();
    }
    ctx.imageSmoothingQuality = "high";
    try {
      ctx.drawImage(media as any, dx, dy, dw, dh);
    } catch {
      /* frame lintas-origin: biarkan poster/latar yang tampil */
      ctx.restore();
      return false;
    }
    ctx.restore();
    return true;
  }

  /** Tanda kecil "video" di sudut panel agar jenis media jelas saat diam. */
  private drawVideoBadge(ctx: CanvasRenderingContext2D, x: number, y: number, label = "VIDEO", accent = "#12cf90") {
    ctx.save();
    const w = 92;
    const h = 30;
    ctx.fillStyle = "rgba(4,10,18,0.72)";
    ctx.beginPath();
    roundRect(ctx, x, y, w, h, 15);
    ctx.fill();
    ctx.strokeStyle = rgba(accent, 0.55);
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(x + 18, y + 10);
    ctx.lineTo(x + 18, y + 20);
    ctx.lineTo(x + 27, y + 15);
    ctx.closePath();
    ctx.fill();
    ctx.font = `700 13px ${FONT_STACK}`;
    ctx.fillStyle = "rgba(226,240,255,0.9)";
    ctx.fillText(label, x + 34, y + 20);
    ctx.restore();
  }

  private drawImageSlide(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions, a: number) {
    const accent = o.theme.accent;
    // sampul/penutup bergambar memakai komposisi penuh, bukan panel di kiri
    if (s.pageKind === "sampul" || s.pageKind === "penutup") {
      this.drawFullImagePage(ctx, s, o, a);
      return;
    }
    const m = s.motion || {};
    const reveal = m.reveal ?? 1;
    let loaded = false;
    ctx.save();
    ctx.globalAlpha = a * (0.35 + 0.65 * reveal);
    // panel gambar
    const boxX = 120;
    const boxY = 180;
    const boxW = 800;
    const boxH = 560;
    ctx.fillStyle = "rgba(255,255,255,0.04)";
    ctx.beginPath();
    roundRect(ctx, boxX, boxY, boxW, boxH, 24);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.stroke();

    if (s.video) {
      const ok = this.drawVideoInto(ctx, s.video, { x: boxX, y: boxY, w: boxW, h: boxH, radius: 24 }, o);
      if (ok) {
        this.drawVideoBadge(ctx, boxX + 18, boxY + 18, "VIDEO", accent);
        loaded = true;
      }
    }
    if (!loaded && s.image_url) {
      const img = this.getImage(s.image_url);
      if (img && img.complete && img.naturalWidth) {
        // `cover` + zoom/geser: animasi kamera tidak boleh menyisakan tepi kosong
        const zoom = m.scale ?? 1;
        const dw = boxW * zoom;
        const dh = boxH * zoom;
        const dx = boxX + (boxW - dw) / 2 + (m.dx || 0);
        const dy = boxY + (boxH - dh) / 2 + (m.dy || 0);
        ctx.save();
        ctx.beginPath();
        roundRect(ctx, boxX, boxY, boxW, boxH, 24);
        ctx.clip();
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, dx, dy, dw, dh);
        // hotspot pada panel gambar (halaman materi bergambar)
        if (m.hotspot) {
          this.drawHotspotPatch(
            ctx,
            img,
            img.naturalWidth,
            img.naturalHeight,
            { x: boxX, y: boxY, w: boxW, h: boxH, radius: 24 },
            m.hotspot,
            accent
          );
        }
        // tepi lembut saat halaman baru dibuka
        if (reveal < 1) {
          const g = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY);
          g.addColorStop(0, rgba(o.theme.background || "#0b1220", 1 - reveal));
          g.addColorStop(1, rgba(o.theme.background || "#0b1220", 0));
          ctx.fillStyle = g;
          ctx.fillRect(boxX, boxY, boxW, boxH);
        }
        ctx.restore();
        loaded = true;
      }
    }
    if (!loaded && !s.video) {
      // Gambar gagal dimuat (tautan mati / belum diunggah). Jangan biarkan
      // kotak kosong tanpa penjelasan — tampilkan keterangan yang bisa dibaca,
      // plus ikon bingkai agar tetap terlihat disengaja.
      ctx.save();
      ctx.strokeStyle = rgba(o.theme.accent, 0.25);
      ctx.setLineDash([10, 10]);
      ctx.lineWidth = 2;
      ctx.beginPath();
      roundRect(ctx, boxX + 30, boxY + 30, boxW - 60, boxH - 60, 18);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = `600 24px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(220,236,252,0.45)";
      ctx.textAlign = "center";
      wrap(ctx, s.image_prompt || "Gambar belum tersedia", boxW - 120, 3).forEach((line, i, arr) =>
        ctx.fillText(line, boxX + boxW / 2, boxY + boxH / 2 + (i - (arr.length - 1) / 2) * 34)
      );
      ctx.textAlign = "left";
      ctx.restore();
    }

    // teks kanan
    const tx = 980;
    const tw = VW - tx - 120;
    ctx.font = `800 52px ${FONT_STACK}`;
    ctx.fillStyle = "#ffffff";
    let y = 250;
    wrap(ctx, s.title, tw, 3).forEach((line) => {
      ctx.fillText(line, tx, y);
      y += 60;
    });
    ctx.fillStyle = accent;
    ctx.fillRect(tx, y - 26, 60, 3);
    y += 40;
    ctx.font = `400 24px ${FONT_STACK}`;
    ctx.fillStyle = "rgba(220,236,252,0.72)";
    (s.bullets || []).slice(0, 3).forEach((b) => {
      const lines = wrap(ctx, b.text, tw, 3);
      lines.forEach((l, li) => {
        if (li === 0) {
          // penanda poin digambar sendiri supaya baris kedua tidak ikut bertanda
          ctx.fillStyle = accent;
          ctx.beginPath();
          ctx.arc(tx + 6, y - 8, 4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(220,236,252,0.72)";
          ctx.fillText(l, tx + 24, y);
        } else {
          ctx.fillText(l, tx + 24, y);
        }
        y += 34;
      });
      y += 14;
    });
    ctx.restore();
  }

  /* ---------------- chrome ---------------- */

  private drawChrome(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions) {
    const accent = o.theme.accent;
    // Halaman buku bergambar (layout image + pageKind sampul/penutup) memakai
    // footer nomor halaman, tapi tanpa judul — judulnya sudah besar di panel.
    const imagePage = s.layout === "image" && (s.pageKind === "sampul" || s.pageKind === "penutup");
    if (
      o.slideTotal &&
      o.slideIndex !== undefined &&
      (imagePage || (s.layout !== "cover" && s.layout !== "closing"))
    ) {
      ctx.save();
      // progress bar atas
      const pct = (o.slideIndex + 1) / o.slideTotal;
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(0, 0, VW, 4);
      const g = ctx.createLinearGradient(0, 0, VW * pct, 0);
      g.addColorStop(0, rgba(accent, 0.5));
      g.addColorStop(1, accent);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VW * pct, 4);

      // footer
      ctx.font = `600 17px ${FONT_STACK}`;
      ctx.fillStyle = "rgba(200,220,240,0.4)";
      if (!imagePage) ctx.fillText(o.projectTitle || "Videostudio", 120, VH - 44);

      ctx.textAlign = "right";
      ctx.fillStyle = "rgba(200,220,240,0.55)";
      ctx.font = `700 18px ${FONT_STACK}`;
      ctx.fillText(`${String(o.slideIndex + 1).padStart(2, "0")} / ${String(o.slideTotal).padStart(2, "0")}`, VW - 120, VH - 44);
      ctx.textAlign = "left";
      ctx.restore();
    }

    // avatar kecil di sudut untuk slide isi (kolom kanan-bawah, tidak menimpa konten)
    if (o.showAvatar !== false && o.settings?.narrator && s.layout !== "cover" && s.layout !== "closing") {
      const size = 196;
      const x = VW - size - 68;
      const y = VH - size - 108;
      ctx.save();
      ctx.globalAlpha = 0.95;
      this.drawAvatarPortrait(ctx, o, { x, y, size, halo: false });
      ctx.restore();
    }
  }

  private drawAvatarPortrait(
    ctx: CanvasRenderingContext2D,
    o: RenderOptions,
    pos: { x: number; y: number; size: number; halo?: boolean }
  ) {
    const { x, y, size } = pos;
    const st = o.state || { t: o.time, speak: 0, talking: false, blink: 0, lookX: 0, lookY: 0, energy: 0.5, expression: "warm" };
    ctx.save();
    // halo
    if (pos.halo !== false) {
      const g = ctx.createRadialGradient(x + size / 2, y + size / 2, size * 0.1, x + size / 2, y + size / 2, size * 0.62);
      g.addColorStop(0, rgba(o.theme.accent, 0.2));
      g.addColorStop(1, rgba(o.theme.accent, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - size * 0.3, y - size * 0.3, size * 1.6, size * 1.6);
    }

    // ---- Avatar portrait (3D stylized / hasil generator foto) ----
    const pixar = getPixarAvatar(o.avatar?.preset);
    const custom = isCustomAvatar(o.avatar?.preset);
    if (pixar || custom) {
      const customId = isCustomAvatar(o.avatar?.preset) ? String(o.avatar?.preset).replace("custom:", "") : "";
      const localURL =
        typeof window !== "undefined"
          ? (() => {
              try {
                const all = JSON.parse(localStorage.getItem("vs_custom_avatars") || "[]");
                return (all.find((a: any) => a.id === customId)?.dataURL as string) || null;
              } catch {
                return null;
              }
            })()
          : null;
      const src = pixar ? pixar.file : localURL || customAvatarURL(o.avatar?.preset)!;
      const img = this.getImage(src);
      const openSrc = pixar ? openMouthFile(pixar.id) : customId ? localCustomOpen(customId) : null;
      const openImg = openSrc ? this.getImage(openSrc) : null;
      if (img && img.complete && img.naturalWidth) {
        const lm = o.avatar?.landmarks || (pixar ? PRESET_LANDMARKS[pixar.id] : undefined);
        const tt = st.t || o.time || 0;
        const seed = 1.1 + (((lm?.eyeY ?? 0.3) * 13.7) % 1.9);
        // amplitudo bicara: dari state animasi atau hitung dari waktu
        const speakLevel = st.talking
          ? Math.min(1, 0.35 + Math.abs(st.speak || 0) + (makeFaceFrame(tt, { talking: true, seed }).speak * 0.65))
          : 0;
        drawPortrait(ctx, {
          img,
          landmarks: lm,
          size,
          x,
          y,
          t: tt,
          talking: !!st.talking,
          speak: speakLevel,
          words: (st as any).words,
          wordStart: (st as any).wordStart,
          rate: (st as any).lipRate ?? (st as any).rate,
          openImage: openImg && (openImg as HTMLImageElement).complete ? (openImg as HTMLImageElement) : null,
          accent: o.theme.accent,
          background: pixar?.bg,
          stage: true,
          round: true,
          showWave: true,
        });
        ctx.restore();
        return;
      }
      // gambar belum siap: pakai ilustrasi cadangan pada frame ini
      ctx.restore();
      drawAvatar(ctx, "narrator", st, { size, x, y, bust: true, ring: true, ringColor: o.theme.accent });
      ctx.save();
      return;
    }

    drawAvatar(ctx, o.avatar?.preset || "narrator", st, {
      size,
      x,
      y,
      bust: true,
      ring: true,
      ringColor: o.theme.accent,
    });
    ctx.restore();
  }

  private drawCaption(ctx: CanvasRenderingContext2D, s: Slide, o: RenderOptions) {
    const text = o.narration;
    if (!text) return;
    ctx.save();
    ctx.font = `500 25px ${FONT_STACK}`;
    const maxW = 1000;
    const lines = wrap(ctx, text, maxW, 2);
    const padX = 26;
    const lineH = 34;
    const boxH = lines.length * lineH + 22;
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = Math.min(maxW + padX * 2, maxLineW + padX * 2);
    const bx = 112;
    const by = VH - 96 - boxH;

    ctx.fillStyle = "rgba(4,10,18,0.72)";
    ctx.beginPath();
    roundRect(ctx, bx, by, boxW, boxH, 13);
    ctx.fill();
    ctx.strokeStyle = rgba(o.theme.accent, 0.3);
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = o.theme.accent;
    ctx.beginPath();
    roundRect(ctx, bx, by + 8, 4, boxH - 16, 2);
    ctx.fill();

    ctx.fillStyle = "rgba(240,250,255,0.96)";
    lines.forEach((line, i) => ctx.fillText(line, bx + padX, by + 27 + i * lineH));
    ctx.restore();
  }

  private drawWatermark(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.font = `700 16px ${FONT_STACK}`;
    ctx.fillStyle = "rgba(255,255,255,0.22)";
    ctx.textAlign = "center";
    ctx.fillText("Dibuat dengan VIDEOSTUDIO", VW / 2, VH - 16);
    ctx.textAlign = "left";
    ctx.restore();
  }

  private getImage(src: string): HTMLImageElement | null {
    if (typeof window === "undefined") return null;
    return sharedImage(src);
  }
}

/**
 * Cache gambar TINGKAT MODUL.
 *
 * Dulu cache disimpan per instance `SlideRenderer`. Setiap PNG diekspor dengan
 * instance baru, jadi gambar halaman selalu belum termuat saat frame pertama
 * digambar — hasilnya panel gambar kosong ("Apel merah" dengan kotak putus-putus)
 * pada paket ajar dan thumbnail, padahal di peramban videonya normal.
 */
const IMAGE_CACHE = new Map<string, HTMLImageElement>();

function sharedImage(src: string): HTMLImageElement {
  let img = IMAGE_CACHE.get(src);
  if (!img) {
    img = new Image();
    img.crossOrigin = "anonymous";
    img.src = src;
    IMAGE_CACHE.set(src, img);
  }
  return img;
}

/**
 * Muat semua gambar slide lebih dulu (dipakai ekspor PNG & thumbnail).
 * Resolve selalu — gambar yang gagal tidak boleh menggagalkan ekspor.
 */
export async function preloadSlideImages(urls: (string | null | undefined)[]): Promise<void> {
  if (typeof window === "undefined") return;
  const list = [...new Set(urls.filter((u): u is string => !!u))];
  await Promise.all(
    list.map(
      (u) =>
        new Promise<void>((resolve) => {
          const img = sharedImage(u);
          if (img.complete) return resolve();
          const done = () => resolve();
          img.addEventListener("load", done, { once: true });
          img.addEventListener("error", done, { once: true });
          // jaring pengaman: jangan menunggu selamanya
          setTimeout(done, 4000);
        })
    )
  );
}

/** render mulut terbuka untuk avatar kustom (data URL lokal) */
function localCustomOpen(id: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    const all = JSON.parse(localStorage.getItem("vs_custom_avatars") || "[]");
    return (all.find((a: any) => a.id === id)?.openURL as string) || null;
  } catch {
    return null;
  }
}

/* ---------------- helper ---------------- */

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function fitTitleSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number,
  min: number,
  max: number,
  maxLines: number
) {
  let size = max;
  while (size > min) {
    ctx.font = `800 ${size}px ${FONT_STACK}`;
    const lines = wrap(ctx, text, maxW, maxLines + 2);
    const fits = lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW);
    if (fits) return size;
    size -= 4;
  }
  return min;
}

function fmtNum(v: number, unit?: string) {
  const s = Math.abs(v) >= 1000 ? v.toLocaleString("id-ID") : String(Math.round(v * 10) / 10);
  return `${s}${unit || ""}`;
}

function mix(hex: string, i: number, n: number) {
  const palette = ["#12cf90", "#63b3ff", "#a78bfa", "#ffb347", "#f472b6", "#34d399", "#facc15"];
  return palette[i % palette.length];
}
