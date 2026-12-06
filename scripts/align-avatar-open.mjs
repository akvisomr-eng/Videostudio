/**
 * Selaraskan render mulut-terbuka avatar ke gambar dasar.
 *
 * Latar belakang: lipsync memakai dua render (mulut tertutup + terbuka). Hasil
 * generasi "open" biasanya beda resolusi & pembingkaian, sehingga tambalan
 * mendarat bergeser dan mulut tampak bergerak sendiri. Skrip ini mencari
 * transform (skala + geser) terbaik dengan mencocokkan pita mata/hidung, lalu
 * menulis `public/avatars/<id>-open.png` SEUKURAN gambar dasar.
 *
 * Pakai: node scripts/align-avatar-open.mjs eksekutif guru-tk ...
 * Input : <id>.png (dasar) + tmp-open-test/<id>.png (render open mentah)
 * Output: public/avatars/<id>-open.png  (ukuran = dasar, framing = dasar)
 */
import { createCanvas, loadImage } from "@napi-rs/canvas";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Cari sumber agar skrip ini mandiri:
 *  - `@napi-rs/canvas`  : opsional, install dulu bila belum ada
 *  - landmark avatar    : dibaca dari lib/face.ts (satu sumber kebenaran)
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");

/** Ambil PRESET_LANDMARKS dari lib/face.ts tanpa build step. */
async function loadLandmarks() {
  const src = fs.readFileSync(path.join(root, "lib/face.ts"), "utf8");
  const start = src.indexOf("export const PRESET_LANDMARKS");
  const body = src.slice(start);
  const map = {};
  // kunci bisa dikutip ("guru-tk") atau tanpa kutip (eksekutif)
  const re = /"?([a-z][a-z-]*)"?\s*:\s*\{([^}]+)\}/g;
  let m;
  while ((m = re.exec(body))) {
    const id = m[1];
    const obj = {};
    for (const part of m[2].split(",")) {
      const kv = part.split(":");
      if (kv.length !== 2) continue;
      const key = kv[0].trim();
      const val = Number(kv[1].trim());
      if (key && !Number.isNaN(val)) obj[key] = val;
    }
    if (Object.keys(obj).length) map[id] = obj;
  }
  return map;
}

const PRESET_LANDMARKS = await loadLandmarks();

const S = 4;
function grayOf(img, w, h) {
  const c = createCanvas(w, h);
  const x = c.getContext("2d");
  x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return g;
}

function fit(base, open, BW, BH) {
  const bw = Math.round(BW / S), bh = Math.round(BH / S);
  const ow = Math.round((open.width / base.width) * BW / S), oh = Math.round((open.height / base.height) * BH / S);
  const gb = grayOf(base, bw, bh), go = grayOf(open, ow, oh);
  const y0 = Math.round(bh * 0.15), y1 = Math.round(bh * 0.4); // pita mata+hidung
  let best = { err: Infinity, s: 1, tx: 0, ty: 0 };
  const s0 = BW / open.width / (BW / base.width);
  for (let s = s0 * 0.92; s <= s0 * 1.14; s += s0 * 0.004) {
    for (let ty = -bh * 0.1; ty <= bh * 0.1; ty += 1.5) {
      for (let tx = -bw * 0.07; tx <= bw * 0.07; tx += 1.5) {
        let err = 0, n = 0;
        for (let y = y0; y < y1; y += 2) {
          const sy = Math.round((y - ty) / s);
          if (sy < 0 || sy >= oh) continue;
          for (let x = Math.round(bw * 0.22); x < bw * 0.78; x += 2) {
            const sx = Math.round((x - tx) / s);
            if (sx < 0 || sx >= ow) continue;
            err += Math.abs(gb[y * bw + x] - go[sy * ow + sx]);
            n++;
          }
        }
        if (n < 300) continue;
        err /= n;
        if (err < best.err) best = { err, s, tx, ty };
      }
    }
  }
  return best;
}

/** pusat massa piksel tergelap di kotak sekitar mulut (ciri "rongga/bayangan bibir") */
function mouthCentroid(img, lm, BW, BH) {
  const c = createCanvas(BW, BH);
  const x = c.getContext("2d");
  x.drawImage(img, 0, 0);
  const bx = Math.round(lm.mouthX * BW - BW * 0.18);
  const by = Math.round(lm.mouthY * BH - BH * 0.075);
  const bw = Math.round(BW * 0.36);
  const bh = Math.round(BH * 0.15);
  const d = x.getImageData(bx, by, bw, bh).data;
  const pts = [];
  for (let i = 0; i < bw * bh; i++) {
    const lum = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    pts.push({ x: (i % bw), y: Math.floor(i / bw), lum });
  }
  pts.sort((a, b) => a.lum - b.lum);
  const take = Math.max(20, Math.floor(pts.length * 0.02));
  let sx = 0, sy = 0;
  for (let i = 0; i < take; i++) { sx += pts[i].x; sy += pts[i].y; }
  return { x: bx + sx / take, y: by + sy / take };
}

const ids = process.argv.slice(2);
if (!ids.length) {
  console.error("Pakai: node scripts/align-avatar-open.mjs <id> [id...]");
  process.exit(1);
}

for (const id of ids) {
  const basePath = path.join(root, "public/avatars", `${id}.png`);
  const rawPath = path.join(root, "tmp-open-test", `${id}.png`);
  if (!fs.existsSync(rawPath)) {
    console.error(`${id}: tidak ada ${path.relative(root, rawPath)} (render open mentah)`);
    continue;
  }
  const base = await loadImage(basePath);
  const src = await loadImage(rawPath);
  const lm = PRESET_LANDMARKS[id];
  if (!lm) {
    console.error(`${id}: landmark tidak ditemukan di lib/face.ts`);
    continue;
  }
  const BW = base.width, BH = base.height;
  const r = fit(base, src, BW, BH);
  const s = r.s, tx = r.tx * S, ty = r.ty * S;
  const stage = createCanvas(BW, BH);
  const sc = stage.getContext("2d");
  sc.imageSmoothingQuality = "high";
  sc.drawImage(src, 0, 0, src.width, src.height, tx, ty, src.width * s, src.height * s);
  // koreksi posisi mulut
  const cb = mouthCentroid(base, lm, BW, BH);
  const co = mouthCentroid(stage, lm, BW, BH);
  const dx = Math.max(-8, Math.min(8, cb.x - co.x)) * 0.5, dy = Math.max(-8, Math.min(8, cb.y - co.y)) * 0.5;
  const final = createCanvas(BW, BH);
  const fc = final.getContext("2d");
  fc.imageSmoothingQuality = "high";
  fc.drawImage(stage, Math.round(dx), Math.round(dy));
  fs.writeFileSync(path.join(root, "public/avatars", `${id}-open.png`), final.toBuffer("image/png"));
  console.log(id, `s=${s.toFixed(3)} shift=${dx.toFixed(1)},${dy.toFixed(1)} err=${r.err.toFixed(2)}`);
}
