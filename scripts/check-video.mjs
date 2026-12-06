/**
 * Uji logika video & prompt (tanpa peramban).
 * Jalankan: npm run check:video
 */

import {
  buildSceneImagePrompt,
  buildVideoPrompt,
  canEmbedInCanvas,
  embedUrl,
  parseVideoUrl,
  storyboard,
  suggestScene,
  totalSeconds,
  VIDEO_STYLES,
} from "../lib/video.ts";

let failed = 0;
function ok(cond, label) {
  if (!cond) failed += 1;
  console.log(`  ${cond ? "ok  " : "GAGAL"} ${label}`);
}

console.log("1. Kenali tautan video");
{
  const yt = parseVideoUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  ok(yt?.kind === "youtube" && yt.providerId === "dQw4w9WgXcQ", "youtube watch → id");
  ok(parseVideoUrl("https://youtu.be/abc123XYZ_-")?.kind === "youtube", "youtu.be pendek dikenali");
  ok(parseVideoUrl("https://www.youtube.com/shorts/abc123XYZ")?.kind === "youtube", "shorts dikenali");
  const vm = parseVideoUrl("https://vimeo.com/123456789");
  ok(vm?.kind === "vimeo" && vm.providerId === "123456789", "vimeo dikenali");
  const mp4 = parseVideoUrl("https://cdn.sekolah.id/klip.mp4");
  ok(mp4?.kind === "direct", "URL .mp4 → direct");
  ok(parseVideoUrl("bukan url") === null, "teks bukan URL ditolak");
  ok(parseVideoUrl("") === null, "kosong ditolak");
  ok(!!yt?.poster?.includes("ytimg"), "poster otomatis dari YouTube");
}

console.log("2. Bisa digambar ke kanvas (ikut rekaman)");
{
  const yt = parseVideoUrl("https://youtu.be/abc123XYZ");
  ok(!canEmbedInCanvas(yt), "youtube TIDAK bisa (poster dipakai saat rekam)");
  const mp4 = parseVideoUrl("https://cdn.sekolah.id/klip.mp4");
  ok(canEmbedInCanvas(mp4), "file mp4 bisa");
  ok(canEmbedInCanvas({ url: "data:video/mp4;base64,AAA", kind: "file" }), "data URL bisa");
  ok(!canEmbedInCanvas(null), "tanpa video → false");
  ok(embedUrl(yt)?.includes("youtube-nocookie.com/embed/abc123XYZ") === true, "embed youtube tanpa cookie");
}

console.log("3. Prompt video lengkap & konsisten");
{
  const p = buildVideoPrompt({
    subject: "seorang anak",
    action: "menyusun huruf kayu",
    setting: "ruang kelas",
    style: VIDEO_STYLES[0].text,
    camera: "slow push-in toward the subject",
    durationSec: 8,
    aspect: "16:9",
    language: "id",
  });
  ok(p.includes("8 detik"), "durasi disebut");
  ok(p.includes("menyusun huruf kayu"), "aksi ikut");
  ok(p.includes("ruang kelas"), "latar ikut");
  ok(p.includes("35mm") || p.includes("Pixar"), "gaya ikut");
  ok(p.includes("16:9"), "rasio disebut");
  ok(/Negatif/.test(p), "ada bagian negatif (kualitas lebih stabil)");
  ok(!/\bundefined\b|\bnull\b/.test(p), "tidak ada nilai kosong bocor");

  const itv = buildVideoPrompt({ subject: "foto guru", fromImage: true, durationSec: 5, language: "en" });
  ok(/Animate this still image/i.test(itv), "image→video: instruksi animasi gambar");
  ok(/Preserve the identity/i.test(itv), "image→video: identitas wajah dijaga");

  const clamp = buildVideoPrompt({ subject: "x", durationSec: 999 });
  ok(clamp.includes("60 detik"), "durasi dijepit 60 s");
  const img = buildSceneImagePrompt({ subject: "apel", action: "di meja", aspect: "9:16" });
  ok(img.includes("apel") && img.includes("9:16"), "prompt gambar memuat subjek & rasio");
}

console.log("4. Storyboard dari slide");
{
  const slides = [
    { title: "Sampul", duration_sec: 6, bullets: [], notes: "Selamat datang." },
    { title: "Huruf A", duration_sec: 12, bullets: [{ text: "A seperti apel" }, { text: "A seperti ayam" }] },
    { title: "Latihan", duration_sec: 9, subtitle: "Sebutkan benda berawalan A", bullets: [] },
  ];
  const sb = storyboard(slides, { language: "id" });
  ok(sb.length === 3, "3 adegan dari 3 slide");
  ok(sb[0].start === 0 && sb[1].start === 6 && sb[2].start === 18, `detik mulai berurutan (${sb.map((s) => s.start).join(",")})`);
  ok(sb[1].action === "A seperti apel", "aksi memakai poin pertama");
  ok(sb[2].action.includes("Sebutkan"), "aksi jatuh ke subtitle bila poin kosong");
  ok(sb.every((s) => s.prompt.length > 80), "setiap adegan punya prompt siap tempel");
  ok(new Set(sb.map((s) => s.camera)).size > 1, "gerak kamera bervariasi (tidak monoton)");
  ok(totalSeconds(slides) === 27, "total durasi 27 s");
  const noDur = storyboard([{ title: "x" }]);
  ok(noDur[0].durationSec >= 3, "slide tanpa durasi diberi durasi aman");
  ok(storyboard([]).length === 0, "tanpa slide → tanpa adegan");
}

console.log("5. Saran adegan dari judul");
{
  ok(suggestScene("Mengenal Huruf A").action.includes("huruf"), "judul huruf → aktivitas huruf");
  ok(suggestScene("Berhitung 1–10", "en").action.includes("counting"), "judul angka (en) diterjemahkan");
  ok(suggestScene("Tumbuhan di Sekitar").setting.includes("kebun"), "judul sains → kebun");
  ok(suggestScene("judul acak").action.length > 10, "judul asing tetap dapat saran generik");
}

console.log("6. Prompt deterministik");
{
  const a = buildVideoPrompt({ subject: "x", action: "y", durationSec: 5 });
  const b = buildVideoPrompt({ subject: "x", action: "y", durationSec: 5 });
  ok(a === b, "input sama → prompt sama (bisa disimpan & diulang)");
}

console.log(failed ? `\n${failed} GAGAL` : "\nsemua lulus");
process.exit(failed ? 1 : 0);
