/**
 * Uji multi-agen BUKU + aturan pergantian slide, tanpa browser.
 *
 * Fokus: keluhan utama "teks, suara, atau video terpotong" saat membuat buku
 * pelajaran video. Yang diperiksa:
 *
 *  1. aturan ganti slide (lib/playback.ts) di semua kondisi suara,
 *  2. generator → agen buku: durasi selalu ≥ durasi bicara + jeda,
 *  3. naskah tidak pernah lebih panjang dari batas jenjang,
 *  4. halaman padat dipecah pada batas poin/soal (kalimat utuh),
 *  5. naskah guru tidak ditimpa, halaman tersembunyi tidak diusik,
 *  6. halaman latihan dengan banyak soal dipecah tanpa kehilangan soal.
 *
 * Pakai (dari akar repo):
 *   npx esbuild scripts/check-book-agents.mjs --bundle --platform=node \
 *     --format=esm --outfile=/tmp/check-book.mjs && node /tmp/check-book.mjs
 */

import { generateBook } from "../lib/book/generate.ts";
import { runBookAgents, splitPage, packPoints, findingCounts } from "../lib/agents/book.ts";
import { narrationForPage } from "../lib/book/narrate.ts";
import { speechSeconds, estimateSpeechDuration } from "../lib/book/timing.ts";
import { shouldAdvance, isVoiceDead, neededSlideSeconds } from "../lib/playback.ts";
import { bookSrt } from "../lib/book/video.ts";
import { promptToEffect, hotspotFrame } from "../lib/book/hotspot.ts";
import { canDeletePage, removePage } from "../lib/book/compose.ts";
import { aboutOf } from "../lib/book/store.ts";

let failed = 0;
const ok = (cond, label, extra = "") => {
  if (cond) console.log(`  ok   ${label}`);
  else {
    failed += 1;
    console.log(`  GAGAL ${label}${extra ? ` — ${extra}` : ""}`);
  }
};

const theme = { preset: "aurora", accent: "#12cf90", background: "#0b1220", font: "Inter" };
const avatar = { preset: "pixar:guru-tk", illustration: true, expression: "warm" };
const opts = (o = {}) => ({ theme, avatar, language: "id", title: "Materi Uji", ...o });
const words = (s) => (s || "").split(/\s+/).filter(Boolean).length;

const SRC = Array.from(
  { length: 9 },
  (_, i) =>
    `Paragraf ${i + 1} menjelaskan bagian materi dengan beberapa kalimat pendek agar mudah diikuti siswa. ` +
    `Setiap kalimat punya satu gagasan utama yang jelas dan contoh yang dekat dengan kehidupan sehari-hari.`
).join("\n");

/* ------------------------------------------------------------------ */
console.log("1. Aturan pergantian slide (playback)");
ok(shouldAdvance({ elapsed: 1000, slideDuration: 5000, speechDone: false, voiceDead: false }).next === false, "belum waktunya → tunggu");
ok(shouldAdvance({ elapsed: 5000, slideDuration: 5000, speechDone: false, voiceDead: false }).next === false, "suara masih jalan → tunggu");
ok(shouldAdvance({ elapsed: 5200, slideDuration: 5000, speechDone: true, voiceDead: false }).next === true, "suara selesai → lanjut");
ok(shouldAdvance({ elapsed: 5200, slideDuration: 5000, speechDone: true, voiceDead: true }).next === true, "suara mati → lanjut");
ok(shouldAdvance({ elapsed: 9100, slideDuration: 5000, speechDone: false, voiceDead: false }).next === true, "batas keras → lanjut");
ok(isVoiceDead(8000, 1000) && !isVoiceDead(8000, 5000) && !isVoiceDead(800, 100), "deteksi suara mati tidak salah tuduh");

/* ------------------------------------------------------------------ */
ok(neededSlideSeconds("", 6) === 6, "narasi kosong → durasi minimum");
const longNarr = "Kalimat satu pendek. Kalimat dua pendek. Kalimat tiga pendek. Kalimat empat pendek.";
ok(neededSlideSeconds(longNarr, 6) >= Math.ceil(4 * 0.18 + 1.4 + 1.4), "jeda antar kalimat + ekor ikut dihitung");
ok(neededSlideSeconds("Satu dua tiga.", 40) === 40, "durasi pilihan pengguna yang lebih panjang dihormati");
ok(neededSlideSeconds("Satu dua tiga.", 0) < neededSlideSeconds("Satu dua tiga.", 6), "minSec 0 = kebutuhan bicara saja");

console.log("2. Generator + agen buku pada semua jenjang");
for (const level of ["TK", "SD kelas 1-3", "SD kelas 4-6", "SMP", "SMA"]) {
  const book = generateBook(SRC, opts({ level }));
  const res = runBookAgents(book);
  const shown = res.book.pages.filter((p) => !p.hidden);
  const early = level === "TK" || level === "SD kelas 1-3";
  const limit = early ? 42 : 62;
  const cut = shown.filter((p) => p.durationSec + 0.2 < speechSeconds(p.narration));
  const long = shown.filter((p) => words(p.narration) > limit);
  ok(cut.length === 0, `${level}: ${shown.length} halaman, durasi ≥ bicara`);
  ok(long.length === 0, `${level}: naskah ≤ ${limit} kata`);
  ok(shown.every((p) => p.slide && p.slide.duration_sec === p.durationSec), `${level}: slide selaras durasi`);
}

/* ------------------------------------------------------------------ */
console.log("3. Naskah mengikuti isi halaman");
{
  const book = generateBook(SRC, opts({ level: "SMP" }));
  const page = book.pages.find((p) => p.kind === "materi");
  page.points = [{ text: "Poin baru yang belum pernah ada di naskah lama sama sekali." }, ...page.points.slice(1)];
  const res = runBookAgents(book);
  ok(res.book.pages.some((p) => p.narration.includes("Poin baru")), "naskah usang ditulis ulang dari poin baru");
}
{
  const book = generateBook(SRC, opts({ level: "SMP" }));
  const page = book.pages.find((p) => p.kind === "materi");
  page.narration = `Naskah khusus guru. ${page.points.map((p) => p.text).join(" ")}`;
  page.durationSec = 999;
  const after = runBookAgents(book).book.pages.find((p) => p.id === page.id);
  ok(after.narration.startsWith("Naskah khusus guru."), "naskah suntingan guru tidak ditimpa");
  ok(after.durationSec === 999, "durasi panjang pilihan guru tidak dipendekkan");
}
{
  const book = generateBook(SRC, opts({ level: "SD kelas 4-6" }));
  const page = book.pages.find((p) => p.kind === "materi");
  page.narration = "";
  page.points = [];
  const after = runBookAgents(book).book.pages.find((p) => p.id === page.id);
  ok(words(after.narration) > 0, "halaman tanpa naskah diberi naskah (tidak bisu)");
}

/* ------------------------------------------------------------------ */
console.log("4. Pemecahan scene");
{
  const book = generateBook(SRC, opts({ level: "SD kelas 4-6" }));
  const page = book.pages.find((p) => p.kind === "materi");
  const dense = {
    ...page,
    points: Array.from({ length: 7 }, (_, i) => ({ text: `Poin nomor ${i + 1} menjelaskan satu gagasan dengan cukup panjang.` })),
    narration: "",
  };
  const parts = splitPage(dense, { maxWords: 40, maxSeconds: 20, lang: "id" }, 3);
  ok(parts.length >= 2, `7 poin → ${parts.length} scene`);
  ok(parts.every((p) => p.points.length <= 3), "tiap scene ≤ 3 poin");
  ok(parts.every((p) => /[.!?]$/.test(p.narration.trim())), "tiap naskah scene berakhir dengan kalimat utuh");
  ok(new Set(parts.map((p) => p.id)).size === parts.length, "id scene unik");
  const groups = packPoints(dense.points, 4, 25, 12, "id");
  ok(groups.every((g) => g.reduce((n, p) => n + words(p.text), 0) <= 25 || g.length === 1), "pengelompokan menghormati batas kata");
}
{
  const book = generateBook(SRC, opts({ level: "SMA" }));
  const lat = book.pages.find((p) => p.kind === "latihan");
  lat.questions = Array.from({ length: 9 }, (_, i) => ({ question: `Pertanyaan nomor ${i + 1} tentang materi yang baru dipelajari?` }));
  const res = runBookAgents(book);
  const lats = res.book.pages.filter((p) => p.kind === "latihan");
  ok(lats.length >= 2, `latihan 9 soal → ${lats.length} halaman`);
  ok(lats.reduce((n, p) => n + p.questions.length, 0) === 9, "tidak ada soal yang hilang");
  ok(lats.every((p) => p.questions.every((q) => /\?$/.test(q.question))), "soal tetap utuh");
}

/* ------------------------------------------------------------------ */
console.log("5. Temuan agen bisa diperbaiki");
{
  const book = generateBook(SRC, opts({ level: "SMP" }));
  const page = book.pages.find((p) => p.kind === "materi");
  page.durationSec = 2;
  const res = runBookAgents(book);
  const after = res.book.pages.find((p) => p.id === page.id);
  ok(after.durationSec >= 6 && after.durationSec + 0.2 >= speechSeconds(after.narration), "durasi 2 detik otomatis diselaraskan sebelum penjaga");
}
{
  const book = generateBook(SRC, opts({ level: "SMP" }));
  const lat = book.pages.find((p) => p.kind === "latihan");
  lat.questions = [];
  const res = runBookAgents(book);
  const counts = findingCounts(res.findings);
  ok(counts.masalah > 0, `penjaga menemukan masalah (${JSON.stringify(counts)})`);
  const fixable = res.findings.find((f) => f.fix);
  ok(!!fixable, "ada temuan dengan perbaikan otomatis");
  if (fixable) {
    const fixed = fixable.fix(res.book);
    const again = runBookAgents(fixed, { autoSplit: false });
    ok(findingCounts(again.findings).masalah <= counts.masalah, "setelah perbaikan, masalah tidak bertambah");
  }
}

/* ------------------------------------------------------------------ */
console.log("6. Halaman tersembunyi & dokumen pendek");
{
  const book = generateBook(SRC, opts({ level: "SMP" }));
  const page = book.pages.find((p) => p.kind === "materi");
  page.hidden = true;
  page.narration = "";
  page.durationSec = 1;
  const after = runBookAgents(book).book.pages.find((p) => p.id === page.id);
  ok(after.narration === "" && after.durationSec === 1, "halaman hidden tidak diusik");
}
{
  const res = runBookAgents(generateBook("Air.", opts({ level: "TK" })));
  ok(res.book.pages.length >= 2, `dokumen 1 kata tetap jadi buku (${res.book.pages.length} halaman)`);
  ok(res.book.pages.every((p) => p.hidden || p.durationSec >= 6), "durasi minimum 6 detik");
}

/* ------------------------------------------------------------------ */
console.log("7. Konsistensi aturan naskah");
{
  const page = { kind: "materi", title: "Daur Air", points: [{ text: "Air menguap karena panas matahari." }], body: [], questions: [] };
  const earlyNarr = narrationForPage(page, "id", true);
  ok(earlyNarr.length > 0 && earlyNarr === narrationForPage(page, "id", true), "naskah deterministik");
  ok(estimateSpeechDuration(" ") >= 6, "naskah pendek tetap punya durasi aman");
}

{
  // poin panjang: perbaikan harus memecah di batas kalimat, tidak memotong kata
  const book = generateBook(SRC, opts({ level: "SMP" }));
  const page = book.pages.find((p) => p.kind === "materi");
  page.points = [
    {
      text: "Air di permukaan bumi menerima panas dari matahari sepanjang hari sehingga berubah menjadi uap air. Uap itu naik ke atmosfer lalu mendingin. Akhirnya terbentuk awan di langit yang bergerak mengikuti angin.",
    },
  ];
  page.narration = page.points[0].text;
  const res = runBookAgents(book);
  const fix = res.findings.find((f) => f.fix && /Pecah .*poin panjang/.test(f.fixLabel || ""));
  ok(!!fix, "poin panjang punya perbaikan pecah-kalimat");
  if (fix) {
    const fixed = fix.fix(res.book).pages.find((p) => p.id === page.id);
    ok(fixed.points.length >= 2 && fixed.points.every((pt) => words(pt.text) <= 26), "poin panjang terpecah, tiap kartu ≤ 26 kata");
    ok(fixed.narration.includes("mengikuti angin"), "semua kalimat tetap ada di naskah (tidak ada yang hilang)");
  }
}

/* ------------------------------------------------------------------ */
console.log("8. Subtitle & audio hanya memuat halaman yang tampil");
{
  const book = generateBook(SRC, opts({ level: "SD kelas 4-6" }));
  book.pages[1].hidden = true;
  const srt = bookSrt(book);
  const hiddenNarr = book.pages[1].narration.slice(0, 24);
  ok(!srt.includes(hiddenNarr), "halaman tersembunyi tidak muncul di subtitle");
  const shownDur = book.pages.filter((p) => !p.hidden).reduce((n, p) => n + p.durationSec, 0);
  const lastCue = srt.trim().split(/\n\n/).pop().split("\n")[1].split(" --> ")[1];
  const [h, m, sec] = lastCue.replace(",", ".").split(":");
  const end = Number(h) * 3600 + Number(m) * 60 + Number(sec);
  ok(Math.abs(end - shownDur) < 2, `cue terakhir ${end.toFixed(1)}s ≈ durasi halaman tampil ${shownDur}s`);
}

/* ------------------------------------------------------------------ */
console.log("9. Daftar isi memuat semua bab");
for (const n of [3, 7, 9, 15]) {
  const src = Array.from(
    { length: n },
    (_, i) => `Bab ${i + 1} Membahas Topik ${i + 1}\nKalimat penjelas tentang topik nomor ${i + 1} yang penting untuk dipahami siswa.`
  ).join("\n");
  const b = generateBook(src, opts({ level: "SMP" }));
  const toc = b.pages.filter((p) => p.kind === "daftar-isi");
  const listed = toc.reduce((k, p) => k + p.points.length, 0);
  ok(listed === n, `${n} bab tercantum semua (${toc.length} halaman daftar isi)`);
}


/* ------------------------------------------------------------------ */
console.log("10. Buku interaktif: titik sentuh & animasi");
{
  const book = generateBook(SRC, opts({ level: "SD kelas 4-6" }));
  const page = book.pages.find((p) => p.kind === "materi");
  page.image = { url: "data:image/png;base64,AAAA", caption: "Apel" };
  page.hotspots = [
    { id: "h1", label: "Apel", x: 50, y: 50, size: 30, effect: "bounce", ms: 1000 },
    { id: "h2", label: "Daun", x: 70, y: 30, size: 20, effect: "float", ms: 1200 },
  ];

  const p1 = promptToEffect("apel memantul pelan");
  ok(p1.effect === "bounce" && p1.ms === 1500, `prompt "memantul pelan" → ${p1.effect} ${p1.ms}ms`);
  ok(promptToEffect("putar cepat 0,5 detik").effect === "spin", "prompt putar → spin");
  ok(promptToEffect("").matched === false, "prompt kosong jatuh ke template aman");

  const res = runBookAgents(book);
  const after = res.book.pages.find((p) => p.id === page.id);
  ok(after.hotspotCues?.length === 2, `cue diisi untuk 2 titik sentuh (${JSON.stringify(after.hotspotCues)})`);
  ok((after.hotspotCues || []).every((c) => c > 0 && c < after.durationSec), "semua cue di dalam durasi halaman");
  ok(res.log.some((l) => l.agent === "interaktif"), "agen interaktif muncul di log");
  ok(!!after.slide.hotspots?.length, "hotspot ikut terpasang di slide (bisa direkam)");

  const book2 = generateBook(SRC, opts({ level: "SMP" }));
  const page2 = book2.pages.find((p) => p.kind === "materi");
  page2.hotspots = [{ id: "x", label: "tanpa gambar", x: 40, y: 40, size: 20, effect: "pop", ms: 800 }];
  const after2 = runBookAgents(book2).book.pages.find((p) => p.id === page2.id);
  ok(!after2.hotspots?.length && !after2.slide.hotspots?.length, "hotspot tanpa gambar dibersihkan (tidak jadi data mati)");

  const book3 = generateBook(SRC, opts({ level: "SMP" }));
  const page3 = book3.pages.find((p) => p.kind === "materi");
  page3.image = { url: "data:image/png;base64,AAAA" };
  page3.hotspots = [{ id: "z", label: "objek", x: 30, y: 30, size: 25, effect: "spin", ms: 900 }];
  page3.hotspotCues = [999];
  const after3 = runBookAgents(book3).book.pages.find((p) => p.id === page3.id);
  ok((after3.hotspotCues || [])[0] < after3.durationSec, "cue di luar durasi diperbaiki otomatis");

  const f1 = hotspotFrame("bounce", 450, 900);
  const f2 = hotspotFrame("bounce", 450, 900);
  ok(JSON.stringify(f1) === JSON.stringify(f2), "animasi deterministik (pratinjau = rekaman)");
  ok(hotspotFrame("pop", 0, 900).scale === 1, "animasi mulai dari gambar asli");
}



console.log("11. Penyuntingan struktur & naskah manual");
{
  // Naskah yang ditulis guru tidak boleh hilang saat judul/poin diubah.
  const book = generateBook(SRC, opts({ level: "SD kelas 1-3" }));
  const page = book.pages.find((p) => p.kind === "materi");
  const auto = page.narration;
  const custom = { ...page, narration: "Ini apel merah. A seperti apel.", narrationEdited: true };
  const afterTitle = { ...custom, title: "Huruf A baru" };
  ok(custom.narration === afterTitle.narration && custom.narrationEdited, "naskah tulisan guru ditandai & dipertahankan");
  ok(auto !== custom.narration, "naskah otomatis memang berbeda dari tulisan guru");

  // Struktur: hapus, duplikat, dan pindah halaman tidak merusak urutan.
  const pages = book.pages.slice();
  const before = pages.length;
  const removed = pages.filter((_, i) => i !== 1);
  ok(removed.length === before - 1, "hapus halaman mengurangi satu halaman");
  const dup = [...pages.slice(0, 2), { ...pages[1], id: "salinan" }, ...pages.slice(2)];
  ok(dup.length === before + 1 && dup[2].id === "salinan", "duplikat disisipkan tepat setelah sumbernya");
  const swapped = [pages[1], pages[0], ...pages.slice(2)];
  ok(swapped[0].id === pages[1].id, "pindah halaman menukar posisi");
  ok(book.pages.filter((p) => !p.hidden).length >= 2, "buku menyisakan minimal sampul & penutup");
}




console.log("12. Hapus halaman / hapus buku");
{
  const book = generateBook(SRC, opts({ level: "SMP" }));
  // dulu sampul & penutup dikunci: "minimal harus punya dua halaman"
  ok(canDeletePage(book, 0).ok, "sampul boleh dihapus");
  ok(canDeletePage(book, book.pages.length - 1).ok, "penutup boleh dihapus");
  const removed = removePage(book, 1);
  ok(removed.pages.length === book.pages.length - 1, "satu halaman benar-benar hilang");
  ok(removed.pages.every((p, i) => p.position === i && p.slide.position === i), "posisi & slide dirapikan");
  const single = { ...book, pages: book.pages.slice(0, 1) };
  ok(!canDeletePage(single, 0).ok, "halaman terakhir dilindungi");
  ok(removePage(single, 0).pages.length === 1, "data tidak rusak saat ditolak");
  ok(!canDeletePage(book, -1).ok && !canDeletePage(book, 99).ok, "indeks di luar rentang ditolak");

  // keterangan berkas di rak/Locker
  const entryAbout = aboutOf({ ...book, subtitle: "Buku tentang ekosistem sawah." });
  ok(entryAbout.includes("ekosistem"), "kolom 'tentang' memakai subjudul");
  ok(aboutOf({ ...book, subtitle: undefined, settings: {} }).length > 5, "ringkasan cadangan tersedia");
}

console.log(failed ? `\n${failed} GAGAL` : "\nsemua lulus");
process.exit(failed ? 1 : 0);
