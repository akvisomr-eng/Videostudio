"use client";

/**
 * Paket ajar: satu berkas ZIP berisi semua yang dibutuhkan sekolah/LMS.
 *
 * Isi paket (sengaja datar dan mudah diperiksa):
 *   buku.json            — data buku lengkap (bisa diimpor kembali)
 *   naskah.md            — naskah per halaman untuk dibaca/dicetak guru
 *   subtitle.srt / .vtt  — siap diunggah ke YouTube/LMS
 *   rencana-ajar.md      — tujuan pembelajaran, rincian halaman, latihan
 *   soal-latihan.csv     — bank soal untuk diimpor ke Google Forms/Quizizz
 *   halaman-XX.png       — (opsional) tangkapan tiap halaman
 *
 * ZIP ditulis sendiri (store/tanpa kompresi) karena pustaka zip menambah 100 KB
 * ke bundel hanya untuk tugas sederhana ini.
 */

import type { Book } from "./types";
import { bookFileBase, bookSrt, bookVtt } from "./video";
import { BOOK_KIND_LABEL } from "./types";
import { readAttachments } from "./store";

/* -------------------------------- zip --------------------------------- */

type ZipEntry = { name: string; data: Uint8Array<ArrayBuffer> };

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const enc = (s: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(s) as Uint8Array<ArrayBuffer>;

/** ZIP "store" (tanpa kompresi) — cukup untuk berkas teks + gambar PNG. */
export function makeZip(files: { name: string; content: string | Uint8Array | Blob }[]): Blob {
  return zipSync(files);
}

function zipSync(files: { name: string; content: string | Uint8Array | Blob }[]): Blob {
  const entries: ZipEntry[] = files.map((f) => ({
    name: f.name,
    data: typeof f.content === "string" ? enc(f.content) : (f.content as Uint8Array<ArrayBuffer>),
  }));
  const chunks: BlobPart[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() / 2) & 0x1f);
  const dosDate =
    (((now.getFullYear() - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0xf) << 5) | (now.getDate() & 0x1f);

  for (const e of entries) {
    const nameBytes = enc(e.name);
    const crc = crc32(e.data);
    const size = e.data.length;

    const local = new Uint8Array(30 + nameBytes.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true);
    dv.setUint16(4, 20, true);
    dv.setUint16(6, 0, true);
    dv.setUint16(8, 0, true);
    dv.setUint16(10, dosTime, true);
    dv.setUint16(12, dosDate, true);
    dv.setUint32(14, crc, true);
    dv.setUint32(18, size, true);
    dv.setUint32(22, size, true);
    dv.setUint16(26, nameBytes.length, true);
    dv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    chunks.push(local, e.data);

    const cd = new Uint8Array(46 + nameBytes.length);
    const dv2 = new DataView(cd.buffer);
    dv2.setUint32(0, 0x02014b50, true);
    dv2.setUint16(4, 20, true);
    dv2.setUint16(6, 20, true);
    dv2.setUint16(8, 0, true);
    dv2.setUint16(10, 0, true);
    dv2.setUint16(12, dosTime, true);
    dv2.setUint16(14, dosDate, true);
    dv2.setUint32(16, crc, true);
    dv2.setUint32(20, size, true);
    dv2.setUint32(24, size, true);
    dv2.setUint16(28, nameBytes.length, true);
    dv2.setUint16(30, 0, true);
    dv2.setUint16(32, 0, true);
    dv2.setUint16(34, 0, true);
    dv2.setUint16(36, 0, true);
    dv2.setUint32(38, 0, true);
    dv2.setUint32(42, offset, true);
    cd.set(nameBytes, 46);
    central.push(cd);

    offset += local.length + size;
  }

  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(new ArrayBuffer(22));
  const dv3 = new DataView(end.buffer);
  dv3.setUint32(0, 0x06054b50, true);
  dv3.setUint16(8, entries.length, true);
  dv3.setUint16(10, entries.length, true);
  dv3.setUint32(12, centralSize, true);
  dv3.setUint32(16, offset, true);
  dv3.setUint16(20, 0, true);

  return new Blob([...chunks, ...central, end] as BlobPart[], { type: "application/zip" });
}

/* ----------------------------- dokumen ------------------------------ */

export function bookMarkdown(book: Book): string {
  const s = book.settings;
  const lines: string[] = [];
  lines.push(`# ${book.title}`);
  if (book.subtitle) lines.push(`_${book.subtitle}_`);
  lines.push("");
  const meta = [
    book.subject && `Mata pelajaran: **${book.subject}**`,
    book.level && `Jenjang: **${book.level}**`,
    s?.code && `Kode: ${s.code}`,
    s?.author && `Penyusun: ${s.author}`,
    s?.edition && `Edisi: ${s.edition}`,
    s?.organization && `Instansi: ${s.organization}`,
  ].filter(Boolean);
  if (meta.length) lines.push(meta.join("  \n"), "");

  book.pages.forEach((p, i) => {
    if (p.hidden) return;
    lines.push(`## ${i + 1}. ${p.title}`, `*${BOOK_KIND_LABEL[p.kind]}${p.chapter ? ` · ${p.chapter}` : ""} · video ±${p.durationSec}s*`, "");
    if (p.subtitle) lines.push(p.subtitle, "");
    p.body.forEach((par) => lines.push(par, ""));
    if (p.points.length) {
      p.points.forEach((pt) => lines.push(`- ${pt.text}`));
      lines.push("");
    }
    if (p.questions?.length) {
      p.questions.forEach((q, k) => lines.push(`${k + 1}. ${q.question}${q.hint ? ` _(${q.hint})_` : ""}`));
      lines.push("");
    }
    if (p.image?.caption) lines.push(`> Gambar: ${p.image.caption}`, "");
    // buku interaktif: guru perlu tahu area mana yang bisa disentuh & kapan
    if (p.hotspots?.length) {
      lines.push("**Bagian interaktif:**");
      p.hotspots.forEach((h, k) => {
        const at = p.hotspotCues?.[k];
        lines.push(
          `- ${h.label} — animasi ${h.effect}${at !== undefined ? `, di video pada detik ${at}` : " (saat disentuh)"}${h.say ? ` · diucapkan: “${h.say}”` : ""}`
        );
      });
      lines.push("");
    }
    lines.push(`**Narasi:** ${p.narration}`, "");
    if (p.note) lines.push(`> Catatan guru: ${p.note}`, "");
    lines.push("---", "");
  });
  return lines.join("\n");
}

export function lessonPlanMarkdown(book: Book): string {
  const visible = book.pages.filter((p) => !p.hidden);
  const totalSec = visible.reduce((n, p) => n + p.durationSec, 0);
  const s = book.settings || {};
  const out: string[] = [];
  out.push(`# Rencana Ajar — ${book.title}`);
  out.push("");
  out.push(`- Jenjang: ${book.level || "-"}`);
  out.push(`- Mata pelajaran: ${book.subject || "-"}`);
  out.push(`- Penyusun: ${s.author || "-"}${s.organization ? ` · ${s.organization}` : ""}`);
  out.push(`- Jumlah halaman: ${visible.length} · total video ${Math.round(totalSec / 60)} menit`);
  out.push("");
  if (s.outcomes?.length) {
    out.push("## Tujuan pembelajaran");
    s.outcomes.forEach((o) => out.push(`- ${o}`));
    out.push("");
  }
  out.push("## Alur pertemuan");
  out.push("");
  out.push("| No | Halaman | Jenis | Durasi | Aktivitas |");
  out.push("| --- | --- | --- | --- | --- |");
  visible.forEach((p, i) => {
    const act =
      p.kind === "latihan"
        ? "Siswa menjawab soal, guru membahas"
        : p.kind === "materi"
          ? "Tonton video, tanya jawab singkat"
          : p.kind === "ringkasan"
            ? "Ulangi poin kunci bersama"
            : "Pengantar/penutup";
    out.push(`| ${i + 1} | ${p.title} | ${BOOK_KIND_LABEL[p.kind]} | ${p.durationSec}s | ${act} |`);
  });
  out.push("");
  const qs = visible.flatMap((p) => p.questions || []);
  if (qs.length) {
    out.push("## Bank soal");
    qs.forEach((q, i) => {
      out.push(`${i + 1}. ${q.question}`);
      if (q.hint) out.push(`   - Petunjuk: ${q.hint}`);
    });
    out.push("");
  }
  return out.join("\n");
}

export function questionsCsv(book: Book): string {
  const rows: string[][] = [["no", "halaman", "jenis", "soal", "petunjuk"]];
  let n = 1;
  book.pages.forEach((p, i) => {
    if (p.hidden) return;
    (p.questions || []).forEach((q) => {
      rows.push([String(n++), `${i + 1}. ${p.title}`, BOOK_KIND_LABEL[p.kind], q.question, q.hint || ""]);
    });
  });
  return rows
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
}

/**
 * Bangun paket ajar. `pageImages` opsional: PNG per halaman (dari renderer)
 * supaya guru bisa memasukkan halaman ke slide lain tanpa membuka aplikasi.
 */
export async function buildTeachingPackage(
  book: Book,
  pageImages?: { index: number; blob: Blob }[],
  onProgress?: (p: number, label: string) => void
): Promise<Blob> {
  const base = bookFileBase(book);
  const files: { name: string; content: string | Uint8Array | Blob }[] = [];
  onProgress?.(0.15, "menyiapkan data buku");
  files.push({ name: "buku.json", content: JSON.stringify(book, null, 2) });
  files.push({ name: "naskah.md", content: bookMarkdown(book) });
  files.push({ name: "rencana-ajar.md", content: lessonPlanMarkdown(book) });
  files.push({ name: "soal-latihan.csv", content: questionsCsv(book) });
  files.push({ name: "subtitle.srt", content: bookSrt(book) });
  files.push({ name: "subtitle.vtt", content: bookVtt(book) });

  const attaches = readAttachments(book.id);
  for (const a of attaches) {
    if (a.kind === "catatan") files.push({ name: `catatan/${a.id}.md`, content: `# ${a.name}\n\n${a.value}` });
    else if (a.kind === "link") files.push({ name: "catatan/tautan.md", content: `- [${a.name}](${a.value})` });
  }

  const entries: { name: string; content: string | Uint8Array | Blob }[] = [...files];
  // Blob gambar harus diubah ke byte DULU: zip menulis byte, bukan stream
  for (const [i, img] of (pageImages || []).entries()) {
    onProgress?.(0.3 + (i / Math.max(1, pageImages!.length)) * 0.6, `menyisipkan halaman ${img.index + 1}`);
    const buf = new Uint8Array(await img.blob.arrayBuffer()) as Uint8Array<ArrayBuffer>;
    entries.push({ name: `halaman-${String(img.index + 1).padStart(2, "0")}.png`, content: buf });
  }

  onProgress?.(0.95, "membungkus zip");
  const blob = zipSync(entries);
  onProgress?.(1, `${base}.zip`);
  return blob;
}

/** Baca kembali `buku.json` hasil ekspor (impor). */
export function parseBookJson(text: string): Book {
  const data = JSON.parse(text);
  if (!data?.pages?.length) throw new Error("Berkas itu bukan buku Videostudio (tidak ada halaman).");
  return data as Book;
}
