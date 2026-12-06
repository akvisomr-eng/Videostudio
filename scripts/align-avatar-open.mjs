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
import "/tmp/cvtest/shim.mjs";
const { createCanvas, loadImage } = await import("@napi-rs/canvas");
const { PRESET_LANDMARKS } = await import("/tmp/cvtest/face.mjs");
const fs = await import("fs");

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

for (const id of process.argv.slice(2)) {
  const base = await loadImage(`public/avatars/${id}.png`);
  const src = await loadImage(`tmp-open-test/${id}.png`);
  const lm = PRESET_LANDMARKS[id];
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
  fs.writeFileSync(`public/avatars/${id}-open.png`, final.toBuffer("image/png"));
  console.log(id, `s=${s.toFixed(3)} shift=${dx.toFixed(1)},${dy.toFixed(1)} err=${r.err.toFixed(2)}`);
}
