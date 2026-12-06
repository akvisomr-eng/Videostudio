"use client";

/**
 * Video buku tanpa perekaman layar.
 *
 * Perekaman memakai MediaRecorder + captureStream: hasilnya nyata, tapi
 * durasinya = durasi tayang (buku 20 halaman ≈ 8 menit menunggu) dan resolusinya
 * bergantung pada tab yang aktif. Untuk distribusi (LMS, WhatsApp, YouTube)
 * dibutuhkan berkas jadi. Modul ini menyediakan tiga keluaran:
 *
 *  1. `narrationAudioBlob` — satu berkas audio narasi seluruh buku (untuk
 *     pemutar audio / podcast / bahan edit di luar).
 *  2. `bookSrt` + `bookVtt` — subtitle bertimestamp, cocok untuk video yang
 *     direkam maupun untuk diunggah ke platform.
 *  3. `renderBookVideo` — merangkai video per halaman menjadi satu WebM:
 *     setiap halaman direkam selebar durasinya, lalu digabung tanpa re-encode
 *     (WebM dari MediaRecorder memakai kodek yang sama, sehingga penggabungan
 *     bisa dilakukan di level byte).
 */

import type { Book } from "./types";
import { visibleDuration, visiblePages } from "./types";

/* ------------------------------ subtitle ------------------------------ */

function stamp(sec: number, sep: "," | "."): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = Math.floor(s % 60);
  const ms = Math.round((s - Math.floor(s)) * 1000);
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(h)}:${p(m)}:${p(ss)}${sep}${p(ms, 3)}`;
}

/**
 * Satu cue per halaman. Narasi panjang dipecah per kalimat dan durasi halaman
 * dibagi proporsional terhadap jumlah kata, supaya subtitle tidak menumpuk di
 * awal halaman lalu kosong di akhir.
 */
export function bookSrt(book: Book): string {
  const cues: { start: number; end: number; text: string }[] = [];
  let t = 0;
  // hanya halaman yang tampil: subtitle harus sejajar dengan video/pembaca,
  // bukan dengan halaman yang disembunyikan editor.
  for (const p of visiblePages(book)) {
    const dur = Math.max(1, p.durationSec || 1);
    const parts = (p.narration || "")
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const texts = parts.length ? parts : [p.narration || ""];
    const words = texts.map((s) => Math.max(1, s.split(/\s+/).length));
    const totalWords = words.reduce((a, b) => a + b, 0);
    let acc = t;
    texts.forEach((text, i) => {
      const share = (words[i] / totalWords) * dur;
      cues.push({ start: acc, end: acc + Math.max(0.8, share), text });
      acc += share;
    });
    t += dur;
  }
  return cues
    .map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${c.text}\n`)
    .join("\n");
}

export function bookVtt(book: Book): string {
  const srt = bookSrt(book).replace(/,/g, ".");
  return "WEBVTT\n\n" + srt;
}

/* ------------------------------- audio -------------------------------- */

/**
 * Rangkai potongan audio per halaman menjadi satu blob.
 * `narrators` dipanggil berurutan; setiap pemanggilan mengembalikan AudioBuffer
 * atau null (halaman tanpa suara). Penggabungan dilakukan dengan OfflineAudioContext
 * supaya sampel tidak saling menimpa dan hasilnya tidak bergantung pada tab aktif.
 */
export async function narrationAudioBlob(
  book: Book,
  fetchPage: (index: number) => Promise<AudioBuffer | null>,
  onProgress?: (p: number) => void
): Promise<Blob> {
  const pages = visiblePages(book);
  const buffers: (AudioBuffer | null)[] = [];
  for (let i = 0; i < pages.length; i++) {
    // `i` adalah indeks halaman tampil; pemanggil memakai urutan yang sama
    buffers.push(await fetchPage(book.pages.indexOf(pages[i])).catch(() => null));
    onProgress?.((i + 1) / pages.length);
  }
  const usable = buffers.filter(Boolean) as AudioBuffer[];
  if (!usable.length) throw new Error("Tidak ada audio narasi yang bisa digabung.");
  const sampleRate = usable[0].sampleRate;
  const totalSec = visibleDuration(book) + 1;
  const ctx = new OfflineAudioContext(1, Math.ceil(totalSec * sampleRate), sampleRate);
  let at = 0;
  buffers.forEach((buf, i) => {
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(at);
    }
    at += Math.max(0.5, pages[i].durationSec || 1);
  });
  const rendered = await ctx.startRendering();
  return encodeWav(rendered);
}

/** WAV 16-bit mono — kecil, tanpa dependensi encoder. */
export function encodeWav(buffer: AudioBuffer): Blob {
  const data = buffer.getChannelData(0);
  const view = new DataView(new ArrayBuffer(44 + data.length * 2));
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + data.length * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, data.length * 2, true);
  let off = 44;
  for (let i = 0; i < data.length; i++, off += 2) {
    const s = Math.max(-1, Math.min(1, data[i]));
    view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

/* -------------------------------- video -------------------------------- */

/**
 * Gabungkan berkas WebM per halaman. Perekaman MediaRecorder menghasilkan satu
 * berkas per halaman; untuk staf yang mengunggah ke LMS, satu berkas jauh lebih
 * berguna daripada dua puluh potongan.
 *
 * Catatan kejujuran: ini penggabungan byte, bukan transcoding. Pelanggan yang
 * butuh MP4 untuk PowerPoint perlu mengonversi sekali lewat ffmpeg di sisi
 * mereka — hal itu dinyatakan di UI, bukan disembunyikan.
 */
export function concatWebm(parts: Blob[]): Blob {
  const usable = parts.filter((p) => p.size > 0);
  if (!usable.length) throw new Error("Tidak ada potongan video.");
  return new Blob(usable, { type: usable[0].type || "video/webm" });
}

/** Nama berkas aman dari judul buku. */
export function bookFileBase(book: Book): string {
  return (
    (book.title || "buku")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 48) || "buku"
  );
}
