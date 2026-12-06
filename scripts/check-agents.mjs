/**
 * Uji orkestrasi agen tanpa browser.
 *
 * Memastikan:
 *  1. tidak ada dua agen menulis bidang yang sama (tidak ada pekerjaan ganda),
 *  2. tidak ada siklus ketergantungan,
 *  3. urutan eksekusi sesuai `needs`,
 *  4. hasilnya masuk akal (durasi slide >= durasi narasi, tempo bibir wajar),
 *  5. pembatalan benar-benar menghentikan agen berikutnya.
 *
 * Pakai: node --experimental-strip-types scripts/check-agents.mjs
 */
import { AGENTS, planOrder, validateAgents, runAgents, emptyData } from "../lib/agents/orchestrator.ts";
import { review } from "../lib/agents/qa.ts";
import { generateDeck } from "../lib/engine.ts";

let failed = 0;
const ok = (cond, label, extra = "") => {
  if (cond) {
    console.log(`  ok   ${label}`);
  } else {
    failed += 1;
    console.log(`  GAGAL ${label}${extra ? ` — ${extra}` : ""}`);
  }
};

console.log("1. Konfigurasi agen");
const errors = validateAgents(AGENTS);
ok(errors.length === 0, "tidak ada tumpang tindih bidang / siklus", errors.join("; "));

const order = planOrder(AGENTS).map((a) => a.id);
console.log(`     urutan: ${order.join(" -> ")}`);
ok(order.indexOf("naskah") < order.indexOf("suara"), "naskah sebelum suara");
ok(order.indexOf("suara") <= order.indexOf("animasi"), "suara sebelum animasi");
ok(order.indexOf("tata-letak") < order.indexOf("penjaga"), "tata letak sebelum penjaga");

console.log("2. Setiap bidang hasil punya tepat satu pemilik");
const owners = new Map();
for (const a of AGENTS) for (const f of a.produces) owners.set(f, (owners.get(f) || []).concat(a.id));
for (const [field, ids] of owners) ok(ids.length === 1, `"${field}" milik ${ids.join(",")}`);

console.log("3. Jalankan alur penuh pada materi contoh");
const brief = `Ringkasan kinerja kuartal keempat. Pendapatan naik dua puluh empat persen menjadi 8,4 miliar rupiah.
Marjin kotor membaik dari 31 persen ke 34 persen. Pelanggan baru bertambah 1.200 akun korporat.
Biaya akuisisi turun delapan belas persen. Fokus tahun depan: otomasi layanan dan ekspansi regional.`;
const deck = generateDeck(brief, { title: "Kinerja Kuartal IV", language: "id" }).slides;

const data = emptyData({
  brief,
  title: "Kinerja Kuartal IV",
  language: "id",
  slides: deck.map((s) => ({ ...s })),
  theme: { preset: "midnight", accent: "#12cf90", background: "#0b1220", font: "sans" },
  avatar: { preset: "pixar:eksekutif", illustration: true, expression: "warm" },
  settings: { language: "id", narrator: true, captions: true, music: false, aspect: "16:9", ttsEngine: "neural", voiceRate: 1 },
});

const logs = [];
const { runs } = await runAgents(data, {
  onEvent: (e) => {
    if (e.type === "log") logs.push(`${e.agentId}: ${e.message}`);
  },
});

for (const r of runs) ok(r.status === "selesai", `${r.name} selesai`, r.error || r.status);
ok(data.narration.length === deck.length, `narasi ${data.narration.length}/${deck.length} slide`);
ok(data.durations.length === deck.length, "durasi dihitung untuk semua slide");

const tooShort = data.slides.filter((s, i) => s.duration_sec + 0.9 < data.narrationSeconds[i]);
ok(tooShort.length === 0, "tidak ada slide yang berganti sebelum narasi selesai", `${tooShort.length} slide`);

ok(data.lipsync.calibrated, "tempo bibir terkalibrasi");
ok(data.lipsync.rate > 0.55 && data.lipsync.rate < 1.9, `tempo bibir wajar (${data.lipsync.rate}×)`);

console.log("4. Penjaga kualitas menangkap data yang salah");
const broken = { ...data, narrationSeconds: data.narrationSeconds.map(() => 40), durations: data.durations.map(() => 10), slides: data.slides.map((s) => ({ ...s, duration_sec: 10 })) };
const found = review(broken);
ok(found.some((f) => f.severity === "masalah" && /sebelum narasinya selesai/.test(f.message)), "mendeteksi slide terlalu pendek");
ok(found.some((f) => f.fix), "menyediakan perbaikan otomatis");

console.log("5. Pembatalan menghentikan agen berikutnya");
const data2 = emptyData({
  brief,
  title: "Batal",
  language: "id",
  slides: deck.map((s) => ({ ...s })),
  theme: { preset: "midnight", accent: "#12cf90", background: "#0b1220", font: "sans" },
  avatar: { preset: "pixar:eksekutif", illustration: true, expression: "warm" },
  settings: { language: "id", narrator: true, captions: true, music: false, aspect: "16:9", ttsEngine: "neural" },
});
let seen = 0;
const { runs: runs2 } = await runAgents(data2, {
  shouldCancel: () => {
    seen += 1;
    return seen > 1; // batalkan setelah agen pertama
  },
});
const skipped = runs2.filter((r) => r.status === "lewat").length;
ok(skipped > 0, `agen setelah pembatalan ditandai lewat (${skipped})`);

console.log(`\n${logs.length} log agen; ${failed ? `${failed} GAGAL` : "semua lulus"}`);
process.exit(failed ? 1 : 0);
