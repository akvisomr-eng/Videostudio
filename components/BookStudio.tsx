"use client";

/**
 * Studio Buku: ruang kerja editorial.
 *
 * Tiga kolom yang mencerminkan cara guru benar-benar bekerja:
 *   kiri   — struktur buku (bab & halaman) yang bisa disusun ulang;
 *   tengah — pratinjau buku persis seperti yang dilihat siswa;
 *   kanan  — editor halaman (teks, gambar, animasi, naskah).
 *
 * Prinsip penyimpanan: perubahan ditahan sebagai `draft` sampai guru menekan
 * "Simpan". Begitu disimpan, `composeBook()` membangun ulang semua slide 16:9,
 * jadi video tidak pernah menyimpang dari teks.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import {
  ArrowLeft,
  Bot,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileArchive,
  FileText,
  Film,
  Layers,
  ChevronDown,
  ChevronUp,
  Copy,
  Eye,
  EyeOff,
  ListOrdered,
  MoreVertical,
  Plus,
  Save,
  Pencil,
  Sparkles,
  Subtitles,
  Trash2,
  Undo2,
  UploadCloud,
  Users,
} from "lucide-react";
import { BookReader } from "@/components/BookReader";
import { BookPageEditor } from "@/components/BookPageEditor";
import { BookAgentsPanel } from "@/components/BookAgentsPanel";
import { bookChanges } from "@/lib/agents/book";
import { Progress, Spinner, useToast } from "@/components/ui";
import { canDeletePage, composeBook, composeSlide, preloadBookImages, removePage } from "@/lib/book/compose";
import { renderPagePng } from "@/lib/book/render";
import { bookFileBase } from "@/lib/book/video";
import { buildTeachingPackage, parseBookJson } from "@/lib/book/package";
import { BOOK_KIND_LABEL, type Book, type BookPage, type BookRevision } from "@/lib/book/types";
import { loadBookById, removeFromShelf, saveActiveBook } from "@/lib/book/store";
import { estimateSpeechDuration } from "@/lib/book/timing";
import { narrationForPage, isEarlyLevel } from "@/lib/book/narrate";

type Busy = { label: string; p: number } | null;

export function BookStudio({ initial, onExit }: { initial: Book; onExit: () => void }) {
  const { push } = useToast();
  const [book, setBook] = useState<Book>(initial);
  const [selected, setSelected] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [agentsOpen, setAgentsOpen] = useState(false);
  const history = useRef<Book[]>([]);
  /** buku saat terakhir disimpan — dipakai untuk mencatat revisi yang jujur */
  const savedRef = useRef<Book>(initial);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [collapsedChapters, setCollapsedChapters] = useState<string[]>([]);
  const [plusKind, setPlusKind] = useState<BookPage["kind"]>("materi");
  const [confirmWipe, setConfirmWipe] = useState(false);

  // gambar dimuat lebih dulu supaya pratinjau tidak berkedip kosong
  useEffect(() => {
    preloadBookImages(book);
  }, [book]);

  const snapshot = useCallback((next: Book) => {
    history.current = [...history.current.slice(-20), book];
    setBook(next);
    setDirty(true);
  }, [book]);

  /**
   * Terapkan suntingan. Dua hal dijaga otomatis:
   *  1. Naskah ditulis ulang dari isi halaman bila guru tidak sedang menyunting
   *     naskah itu sendiri — dulu poin yang ditambah bisa tidak ikut dinarasikan.
   *  2. Durasi slide diselaraskan dengan panjang naskah (minimal sama dengan
   *     durasi yang dipilih guru), sehingga teks/suara tidak pernah terpotong.
   */
  function patchPage(index: number, patch: Partial<BookPage>) {
    const pages = book.pages.map((p, i) => {
      if (i !== index) return p;
      let merged: BookPage = { ...p, ...patch };

      const contentChanged = ["title", "subtitle", "points", "questions", "body"].some((k) => k in patch);
      // Interaktif: hotspot baru otomatis diberi waktu animasi di video supaya
      // guru tidak perlu menghitung detiknya sendiri.
      if (("hotspots" in patch || "image" in patch) && !("hotspotCues" in patch)) {
        const hs = merged.hotspots;
        if (hs?.length) {
          const dur = Math.max(6, merged.durationSec || 8);
          merged = {
            ...merged,
            hotspotCues: hs.map((_, i) => {
              const at = ((i + 1) / (hs.length + 1)) * Math.max(1, dur - 2);
              return Math.round(at * 10) / 10;
            }),
          };
        } else if (merged.hotspotCues?.length) {
          merged = { ...merged, hotspotCues: undefined };
        }
      }
      // Durasi berubah (mis. setelah narasi diperpanjang): waktu animasi ikut
      // disesuaikan supaya tidak ada titik sentuh yang beranimasi setelah
      // halaman berganti.
      if ("durationSec" in patch && merged.hotspots?.length) {
        const dur = Math.max(6, merged.durationSec || 8);
        const cues = merged.hotspotCues || [];
        if (cues.length !== merged.hotspots.length || cues.some((c) => !Number.isFinite(c) || c > dur - 0.4)) {
          merged = {
            ...merged,
            hotspotCues: merged.hotspots.map((_, i) => {
              const at = ((i + 1) / (merged.hotspots!.length + 1)) * Math.max(1, dur - 2);
              return Math.round(at * 10) / 10;
            }),
          };
        }
      }
      const narrationEdited = "narration" in patch;

      // Naskah hanya dibuat ulang bila guru belum menyuntingnya. Kalimat yang
      // sudah ditulis sendiri tidak boleh hilang hanya karena judul diubah.
      if (contentChanged && !narrationEdited && !p.narrationEdited) {
        merged = { ...merged, narration: narrationForPage(merged, book.language, isEarlyLevel(book.level)) };
      }
      if (contentChanged || narrationEdited) {
        const need = estimateSpeechDuration(merged.narration, book.language);
        // jangan pernah memendekkan durasi yang sengaja dipilih guru
        const floor = narrationEdited ? merged.durationSec : p.durationSec;
        merged = { ...merged, durationSec: Math.max(need, Math.min(floor, need + 4)) };
      }
      // Naskah yang disunting manual tidak boleh ditimpa lagi oleh generator,
      // jadi halaman ditandai. Tanpa ini, guru yang mengedit satu kata lalu
      // mengubah judul akan kehilangan seluruh kalimatnya.
      // `narrationEdited` boleh dikirim eksplisit (mis. tombol "buat ulang dari
      // isi"), jadi nilai dari patch dihormati lebih dulu.
      if ("narrationEdited" in patch) merged = { ...merged, narrationEdited: patch.narrationEdited };
      else if (narrationEdited) merged = { ...merged, narrationEdited: true };
      return merged;
    });
    snapshot(composeBook({ ...book, pages }));
  }

  function movePage(index: number, dir: -1 | 1) {
    const to = index + dir;
    if (to < 0 || to >= book.pages.length) return;
    const pages = [...book.pages];
    [pages[index], pages[to]] = [pages[to], pages[index]];
    snapshot(composeBook({ ...book, pages }));
    setSelected(to);
  }

  function deletePage(index: number) {
    const check = canDeletePage(book, index);
    if (!check.ok) {
      push(check.reason || "Halaman tidak bisa dihapus.", "err");
      return;
    }
    // `removePage` menyusun ulang posisi & slide; tombol Undo tetap tersedia.
    snapshot(removePage(book, index));
    setSelected(Math.max(0, Math.min(index, book.pages.length - 2)));
    push(`Halaman ${index + 1} dihapus. Bisa dibatalkan dengan Undo.`, "ok");
  }

  /** Hapus seluruh presentasi/buku (dari rak buku & perangkat). */
  function deleteBook() {
    if (!confirmWipe) {
      setConfirmWipe(true);
      return;
    }
    removeFromShelf(book.id);
    try {
      if (localStorage.getItem("vs_book_v1") && loadBookById(book.id)?.id === book.id) {
        // jangan biarkan "buku aktif" menunjuk ke data yang sudah dihapus
        localStorage.removeItem("vs_book_v1");
      }
    } catch {
      /* penyimpanan perangkat tidak tersedia */
    }
    setConfirmWipe(false);
    push("Buku dihapus dari perangkat ini. Anda bisa membuat buku baru.", "ok");
    onExit();
  }

  function duplicatePage(index: number) {
    const src = book.pages[index];
    const copy: BookPage = {
      ...src,
      id: `${src.id}-copy-${Date.now().toString(36).slice(-4)}`,
      title: `${src.title} (salinan)`,
      // naskah salinan sudah final — jangan dihasilkan ulang dari teks
      narrationEdited: true,
    };
    const pages = [...book.pages.slice(0, index + 1), copy, ...book.pages.slice(index + 1)];
    snapshot(composeBook({ ...book, pages }));
    setSelected(index + 1);
  }

  function addPage(kind: BookPage["kind"], chapter?: string) {
    const index = chapter ? undefined : selected + 1;
    const lastChapter = chapter || [...book.pages].reverse().find((p) => p.chapter)?.chapter;
    // menambah dari sebuah bab → letakkan di akhir bab itu, bukan sembarang tempat
    const groupEnd = chapter
      ? (() => {
          const last = book.pages.map((p, i) => ({ p, i })).filter((x) => (x.p.chapter || "") === chapter).pop();
          return last ? last.i + 1 : book.pages.length;
        })()
      : index!;
    const id = `p-${Date.now().toString(36)}`;
    const title =
      kind === "latihan" ? "Latihan Tambahan" : kind === "ringkasan" ? "Ringkasan" : "Halaman Baru";
    const draft: BookPage = {
      id,
      position: groupEnd,
      kind,
      chapter: lastChapter,
      title,
      body: [],
      points: [],
      narration: "",
      durationSec: 12,
      motion: kind === "latihan" ? "pop" : "rise",
      slide: composeSlide(
        { id, position: groupEnd, kind, chapter: lastChapter, title, body: [], points: [], narration: "", durationSec: 12 },
        groupEnd
      ),
    };
    // Halaman baru langsung diberi naskah dari isi halaman supaya tidak masuk
    // daftar "bisu" dan sudah punya durasi yang cukup saat diputar.
    const narration = narrationForPage(draft, book.language, isEarlyLevel(book.level));
    const durationSec = Math.max(12, Math.ceil(estimateSpeechDuration(narration, book.language) + 1.4));
    const pages = [...book.pages.slice(0, groupEnd), draft, ...book.pages.slice(groupEnd)];
    snapshot(
      composeBook({
        ...book,
        pages: pages.map((p, i) =>
          p.id === draft.id ? { ...p, position: i, narration, durationSec, slide: composeSlide({ ...p, narration, durationSec }, i) } : p
        ),
      })
    );
    setSelected(groupEnd);
  }

  function save() {
    // catat revisi hanya bila memang ada yang berubah sejak simpan terakhir,
    // supaya riwayat tidak penuh entri kosong
    const delta = bookChanges(savedRef.current, book);
    const withRev: Book = delta.changed
      ? {
          ...book,
          revisions: [
            ...(book.revisions || []),
            { at: new Date().toISOString(), what: `disunting: ${delta.detail.slice(0, 3).join("; ")}${delta.changed > 3 ? `; +${delta.changed - 3} halaman lain` : ""}` },
          ].slice(-40),
        }
      : book;
    const next = composeBook(withRev);
    const res = saveActiveBook(next);
    if (!res.ok) {
      push(res.error || "Gagal menyimpan.", "err");
      return;
    }
    setBook(next);
    savedRef.current = next;
    setDirty(false);
    push("Buku tersimpan di perangkat ini.", "ok");
  }

  function undo() {
    const prev = history.current.pop();
    if (!prev) return;
    setBook(prev);
    setDirty(true);
  }

  /** Ekspor paket ajar: dokumen + soal + subtitle + PNG halaman. */
  async function exportPackage(withImages: boolean) {
    if (busy) return;
    setBusy({ label: "menyiapkan paket", p: 0.05 });
    try {
      const images: { index: number; blob: Blob }[] = [];
      if (withImages) {
        const shown = book.pages.map((p, i) => ({ p, i })).filter(({ p }) => !p.hidden);
        for (const [k, { p, i }] of shown.entries()) {
          setBusy({ label: `menggambar halaman ${k + 1}/${shown.length}`, p: 0.1 + (k / shown.length) * 0.55 });
          const blob = await renderPagePng(book, p, i, book.pages.length);
          images.push({ index: i, blob });
        }
      }
      const zip = await buildTeachingPackage(book, images, (p, label) => setBusy({ label, p: 0.7 + p * 0.28 }));
      const url = URL.createObjectURL(zip);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${bookFileBase(book)}-paket-ajar.zip`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      push(`Paket ajar siap: ${images.length ? `${images.length} PNG + ` : ""}dokumen, soal, subtitle.`, "ok");
    } catch (e: any) {
      push(e?.message || "Paket ajar gagal dibuat.", "err");
    } finally {
      setBusy(null);
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(book, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${bookFileBase(book)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function importJson(file: File) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = composeBook(parseBookJson(String(reader.result || "")));
        snapshot(imported);
        setSelected(0);
        push(`Buku “${imported.title}” dimuat dari berkas. Tekan Simpan untuk menetapkannya.`, "ok");
      } catch (e: any) {
        push(e?.message || "Berkas buku tidak valid.", "err");
      }
    };
    reader.readAsText(file);
  }

  const stats = useMemo(() => {
    const shown = book.pages.filter((p) => !p.hidden);
    const sec = shown.reduce((n, p) => n + (p.durationSec || 0), 0);
    const words = shown.reduce((n, p) => n + p.narration.split(/\s+/).filter(Boolean).length, 0);
    const withImage = shown.filter((p) => p.image?.url).length;
    const interactive = shown.filter((p) => p.hotspots?.length).length;
    const hotspots = shown.reduce((n, p) => n + (p.hotspots?.length || 0), 0);
    return { pages: shown.length, hidden: book.pages.length - shown.length, sec, words, withImage, interactive, hotspots };
  }, [book]);

  const issues = useMemo(() => {
    const out: string[] = [];
    book.pages.forEach((p, i) => {
      if (p.hidden) return;
      const words = p.narration.split(/\s+/).filter(Boolean).length;
      if (!p.title.trim()) out.push(`Halaman ${i + 1}: judul kosong.`);
      if (!words) out.push(`Halaman ${i + 1}: naskah narasi kosong — video akan bisu.`);
      if (words > 90) out.push(`Halaman ${i + 1}: narasi ${words} kata, terlalu panjang untuk satu halaman.`);
      if (p.kind === "materi" && !p.points.length) out.push(`Halaman ${i + 1}: belum ada poin kunci.`);
      if (p.kind === "latihan" && !(p.questions || []).length) out.push(`Halaman ${i + 1}: halaman latihan tanpa soal.`);
      if (p.image?.url && !p.image.caption) out.push(`Halaman ${i + 1}: gambar tanpa keterangan (aksesibilitas).`);
    });
    return out.slice(0, 8);
  }, [book]);

  const chapterGroups = useMemo(() => {
    const groups: { name: string; items: { p: BookPage; i: number }[] }[] = [];
    book.pages.forEach((p, i) => {
      const name = p.chapter || "Pembuka & Penutup";
      const last = groups[groups.length - 1];
      if (last && last.name === name) last.items.push({ p, i });
      else groups.push({ name, items: [{ p, i }] });
    });
    return groups;
  }, [book.pages]);

  return (
    <div className="space-y-3">
      {/* bilah alat studio */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-ink-900/70 px-3 py-2">
        <button onClick={onExit} className="btn-ghost !px-2.5 !py-1.5 text-[11px]">
          <ArrowLeft size={13} /> Pembaca
        </button>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-white">{book.title}</p>
          <p className="text-[10px] text-slate-500">
            {stats.pages} halaman · {Math.floor(stats.sec / 60)}m {stats.sec % 60}d video · {stats.words} kata naskah
            {stats.hotspots ? ` · ${stats.hotspots} titik sentuh di ${stats.interactive} halaman` : ""}
            {stats.hidden ? ` · ${stats.hidden} disembunyikan` : ""}
          </p>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => setAgentsOpen((v) => !v)}
            className={clsx("!px-2.5 !py-1.5 text-[11px]", agentsOpen ? "btn-primary" : "btn-ghost")}
            title="Jalankan agen buku: naskah, scene, suara, sinkron, penjaga"
          >
            <Bot size={13} /> Agen
          </button>
          <button onClick={undo} disabled={!history.current.length} className="btn-ghost !px-2 !py-1.5 text-[11px] disabled:opacity-30" title="Batalkan perubahan terakhir">
            <Undo2 size={13} />
          </button>
          {/* tambah halaman: semua jenis, bukan hanya materi/latihan */}
          <div className="flex items-center gap-0.5 rounded-lg border border-white/10 p-0.5">
            <button
              onClick={() => addPage(plusKind)}
              className="flex items-center gap-1 rounded-md px-2 py-1 text-[11px] text-slate-200 hover:bg-white/5"
              title={`Tambah halaman ${BOOK_KIND_LABEL[plusKind]} setelah halaman terpilih`}
            >
              <Plus size={13} /> Tambah {BOOK_KIND_LABEL[plusKind].toLowerCase()}
            </button>
            <select
              value={plusKind}
              onChange={(e) => setPlusKind(e.target.value as BookPage["kind"])}
              className="rounded-md border border-white/10 bg-ink-950 px-1 py-1 text-[10px] text-slate-300"
              title="Jenis halaman baru"
            >
              {(Object.keys(BOOK_KIND_LABEL) as BookPage["kind"][]).map((k) => (
                <option key={k} value={k}>
                  {BOOK_KIND_LABEL[k]}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={() => fileRef.current?.click()}
            className="btn-ghost !px-2.5 !py-1.5 text-[11px]"
            title="Muat buku dari berkas JSON (hasil ekspor)"
          >
            <UploadCloud size={13} /> Impor
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) importJson(f);
            }}
          />
          <button onClick={exportJson} className="btn-ghost !px-2.5 !py-1.5 text-[11px]" title="Ekspor data buku (bisa diimpor kembali)">
            <FileText size={13} /> JSON
          </button>
          <button onClick={() => exportPackage(false)} className="btn-ghost !px-2.5 !py-1.5 text-[11px]">
            <FileArchive size={13} /> Paket ajar
          </button>
          <button
            onClick={() => exportPackage(true)}
            className="btn-ghost !px-2.5 !py-1.5 text-[11px]"
            title="Sertakan PNG tiap halaman"
          >
            <Film size={13} /> Paket + PNG
          </button>
          <button
            onClick={() => setConfirmWipe((v) => !v)}
            className="btn-ghost !px-2.5 !py-1.5 text-[11px] text-rose-200"
            title="Hapus seluruh buku ini dari perangkat"
          >
            <Trash2 size={13} /> Hapus buku
          </button>
          <button
            onClick={save}
            className={clsx(
              "!px-3 !py-1.5 text-[11px] font-semibold",
              dirty ? "btn-primary" : "btn-ghost"
            )}
          >
            {dirty ? <Save size={13} /> : <CheckCircle2 size={13} className="text-brand-300" />}
            {dirty ? "Simpan" : "Tersimpan"}
          </button>
        </div>
      </div>

      {confirmWipe && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2">
          <p className="text-[11px] font-semibold text-rose-100">
            Hapus seluruh buku “{book.title}” ({book.pages.length} halaman)?
          </p>
          <p className="mt-0.5 text-[10px] leading-relaxed text-rose-100/75">
            Buku beserta semua halaman, gambar, dan naskahnya dikeluarkan dari perangkat &amp; rak buku. Unduh JSON
            lebih dulu bila masih ingin menyimpannya sebagai berkas.
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <button onClick={deleteBook} className="rounded-md bg-rose-500 px-2.5 py-1 text-[11px] font-semibold text-white">
              Ya, hapus seluruh buku
            </button>
            <button onClick={exportJson} className="rounded-md border border-white/20 px-2.5 py-1 text-[11px] text-slate-200">
              Unduh JSON dulu
            </button>
            <button onClick={() => setConfirmWipe(false)} className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] text-slate-300">
              Batal
            </button>
          </div>
        </div>
      )}

      {busy && (
        <div className="rounded-xl border border-white/10 bg-ink-900/60 px-3 py-2">
          <p className="flex items-center gap-2 text-[11px] text-slate-300">
            <Spinner size={12} /> {busy.label}
          </p>
          <Progress value={Math.round(busy.p * 100)} className="mt-1.5" />
        </div>
      )}

      {agentsOpen && (
        <BookAgentsPanel
          book={book}
          onApply={(next) => {
            // hasil agen = suntingan, jadi bisa dibatalkan dengan Undo
            snapshot(composeBook(next));
            setSelected((i) => Math.min(i, Math.max(0, next.pages.length - 1)));
          }}
          onClose={() => setAgentsOpen(false)}
        />
      )}

      <div className="grid gap-3 lg:grid-cols-[240px_1fr]">
        {/* struktur */}
        <aside className="rounded-2xl border border-white/10 bg-ink-900/60 p-2">
          <p className="flex items-center gap-1.5 px-1 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">
            <Layers size={12} /> Struktur buku
          </p>
          <p className="px-1 pb-1 text-[9px] leading-relaxed text-slate-500">
            Klik halaman untuk mengedit. Tanda <Pencil size={8} className="inline" /> = naskah disunting manual.
          </p>
          <div className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
            {chapterGroups.map((g) => {
              const collapsed = collapsedChapters.includes(g.name);
              return (
                <div key={g.name}>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() =>
                        setCollapsedChapters((prev) =>
                          prev.includes(g.name) ? prev.filter((x) => x !== g.name) : [...prev, g.name]
                        )
                      }
                      className="flex min-w-0 flex-1 items-center gap-1 rounded px-1 py-1 text-left hover:bg-white/5"
                      title={collapsed ? "Buka bab" : "Ringkas bab"}
                    >
                      {collapsed ? <ChevronDown size={11} className="shrink-0 text-slate-500" /> : <ChevronUp size={11} className="shrink-0 text-slate-500" />}
                      <span className="min-w-0 flex-1 truncate text-[10px] font-semibold uppercase tracking-wide text-brand-300/80" title={g.name}>
                        {g.name}
                      </span>
                      <span className="shrink-0 rounded-full bg-white/5 px-1.5 text-[9px] text-slate-400">{g.items.length}</span>
                    </button>
                    <button
                      onClick={() => addPage("materi", g.name)}
                      className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-brand-200"
                      title={`Tambah halaman di bab “${g.name}”`}
                    >
                      <Plus size={11} />
                    </button>
                  </div>
                  {!collapsed &&
                    g.items.map(({ p, i }) => (
                      <div
                        key={p.id}
                        className={clsx(
                          "group mb-1 flex items-center gap-1 rounded-lg border pl-1 pr-0.5",
                          i === selected
                            ? "border-brand-500/50 bg-brand-500/10"
                            : "border-transparent hover:border-white/10 hover:bg-white/5"
                        )}
                      >
                        <button onClick={() => setSelected(i)} className="flex min-w-0 flex-1 items-center gap-1.5 py-1.5 text-left">
                          <span className="w-4 shrink-0 text-[10px] text-slate-500">{i + 1}</span>
                          <span className="min-w-0 flex-1">
                            <span className={clsx("block truncate text-[11px]", p.hidden ? "text-slate-500 line-through" : "text-slate-200")}>
                              {p.title || "(tanpa judul)"}
                            </span>
                            <span className="flex items-center gap-1 text-[9px] text-slate-500">
                              {BOOK_KIND_LABEL[p.kind]} · {p.durationSec}s
                              {p.image?.url ? " · 🖼" : ""}
                              {p.narrationEdited && <Pencil size={8} className="text-brand-300/80" />}
                            </span>
                          </span>
                          {p.hidden && <span className="text-[9px] text-rose-300">off</span>}
                        </button>
                        {/* aksi cepat per halaman — sebelumnya hanya ikon di panel editor,
                            sehingga guru tidak menemukan cara menghapus/duplikat */}
                        <span className="flex shrink-0 items-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100">
                          <button onClick={() => movePage(i, -1)} disabled={i === 0} className="rounded p-1 text-slate-500 hover:text-white disabled:opacity-20" title="Naikkan">
                            <ChevronUp size={11} />
                          </button>
                          <button onClick={() => movePage(i, 1)} disabled={i === book.pages.length - 1} className="rounded p-1 text-slate-500 hover:text-white disabled:opacity-20" title="Turunkan">
                            <ChevronDown size={11} />
                          </button>
                          <button onClick={() => duplicatePage(i)} className="rounded p-1 text-slate-500 hover:text-white" title="Duplikat halaman">
                            <Copy size={11} />
                          </button>
                          <button
                            onClick={() => patchPage(i, { hidden: !p.hidden })}
                            className="rounded p-1 text-slate-500 hover:text-white"
                            title={p.hidden ? "Tampilkan halaman" : "Sembunyikan halaman"}
                          >
                            {p.hidden ? <Eye size={11} /> : <EyeOff size={11} />}
                          </button>
                          <button onClick={() => setSelected(i)} className="rounded p-1 text-slate-500 hover:text-brand-200" title="Edit halaman">
                            <Pencil size={11} />
                          </button>
                          <button
                            onClick={() => {
                              setSelected(i);
                              if (confirm(`Hapus halaman ${i + 1} “${p.title || "(tanpa judul)"}”?

Bisa dibatalkan dengan tombol Undo.`)) deletePage(i);
                            }}
                            className="rounded p-1 text-slate-500 hover:text-rose-300"
                            title="Hapus halaman"
                          >
                            <Trash2 size={11} />
                          </button>
                        </span>
                      </div>
                    ))}
                </div>
              );
            })}
          </div>

          {issues.length > 0 && (
            <div className="mt-2 rounded-lg border border-amber-400/25 bg-amber-400/5 p-2">
              <p className="text-[10px] font-semibold text-amber-200">Perlu diperiksa</p>
              <ul className="mt-1 space-y-0.5">
                {issues.map((t, i) => (
                  <li key={i} className="text-[10px] leading-relaxed text-amber-100/80">
                    · {t}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>

        {/* pratinjau + editor */}
        <div className="space-y-3">
          <BookReader book={book} canEdit onEdit={(i) => setSelected(i)} />
          {book.pages[selected] && (
            <BookPageEditor
              book={book}
              page={book.pages[selected]}
              index={selected}
              onChange={(patch) => patchPage(selected, patch)}
              onDelete={() => deletePage(selected)}
              onMove={(dir) => movePage(selected, dir)}
              onDuplicate={() => duplicatePage(selected)}
              onClose={() => {}}
            />
          )}
        </div>
      </div>

      <p className="flex flex-wrap items-center gap-3 px-1 text-[10px] text-slate-500">
        <span className="flex items-center gap-1">
          <Subtitles size={11} /> subtitle &amp; bank soal ikut di paket ajar
        </span>
        <span className="flex items-center gap-1">
          <Users size={11} /> catatan guru tidak tampil ke siswa
        </span>
        <span className="flex items-center gap-1">
          <Clock size={11} /> durasi video dihitung dari naskah
        </span>
        <span className="flex items-center gap-1">
          <Sparkles size={11} /> animasi deterministik: pratinjau = hasil rekaman
        </span>
        <span className="flex items-center gap-1">
          <Download size={11} /> {book.revisions?.length || 0} revisi tercatat
        </span>
        <a
          href="#riwayat"
          className="flex items-center gap-1 text-brand-300/80 hover:text-brand-200"
          title="Lihat riwayat revisi di bagian bawah"
        >
          lihat riwayat
        </a>
      </p>

      {/* Riwayat revisi: bukti kerja agen & suntingan, tanpa harus membuka JSON */}
      {!!book.revisions?.length && (
        <details id="riwayat" className="rounded-2xl border border-white/10 bg-ink-900/60 px-3 py-2">
          <summary className="cursor-pointer text-[11px] font-semibold text-slate-300">
            Riwayat revisi ({book.revisions.length})
          </summary>
          <ol className="mt-1.5 space-y-1">
            {[...book.revisions].reverse().slice(0, 20).map((r, i) => (
              <li key={`${r.at}-${i}`} className="flex gap-2 text-[10px] text-slate-400">
                <span className="shrink-0 tabular-nums text-slate-500">
                  {new Date(r.at).toLocaleString("id-ID", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                </span>
                <span>{r.what}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}
