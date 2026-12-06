"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  Clock,
  FileText,
  FolderOpen,
  Layers,
  Trash2,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { BookReader } from "@/components/BookReader";
import { BookStudio } from "@/components/BookStudio";
import { Progress, Spinner, useToast } from "@/components/ui";
import { generateBook, isEarlyLevel } from "@/lib/book/generate";
import { visibleDuration, bookChapters, type Book } from "@/lib/book/types";
import {
  listShelf,
  loadBookById,
  readActiveBook,
  removeFromShelf,
  saveActiveBook,
  type ShelfEntry,
} from "@/lib/book/store";
import { extractFromFile, guessKind } from "@/lib/ingest";
import { AVATAR_PRESETS } from "@/lib/avatar";
import { PIXAR_AVATARS } from "@/lib/pixar";
import { loadLocal } from "@/lib/store";
import type { AvatarConfig, Theme } from "@/lib/types";

const KEY = "vs_book_v1";

const THEME: Theme = { preset: "aurora", accent: "#12cf90", background: "#0b1220", font: "Inter" };

/**
 * Jenjang menentukan kepadatan halaman: TK/PAUD memakai halaman lebih ringkas
 * (3 poin, narasi ±42 kata, soal konkret). Lihat `pageLimits()` di generator.
 */
const LEVELS = [
  "TK/PAUD",
  "SD kelas 1–3",
  "SD kelas 4–6",
  "SMP",
  "SMA",
  "Kuliah",
  "Umum",
];

function BukuInner() {
  const params = useSearchParams();
  const { push } = useToast();
  const [book, setBook] = useState<Book | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [pasted, setPasted] = useState("");
  const [title, setTitle] = useState("");
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState(LEVELS[1]);
  const [avatarId, setAvatarId] = useState("dosen");
  const [sourceName, setSourceName] = useState("");
  const isEarly = isEarlyLevel(level);
  const [mode, setMode] = useState<"baca" | "studio">("baca");
  const [shelf, setShelf] = useState<ShelfEntry[]>([]);
  const [org, setOrg] = useState("");
  const [author, setAuthor] = useState("");
  const [code, setCode] = useState("");
  const [outcomes, setOutcomes] = useState("");
  const fileRef = useRef<HTMLInputElement | null>(null);

  // muat buku terakhir / kerangka dari Studio
  useEffect(() => {
    const stored = readActiveBook();
    if (stored) setBook(stored);
    setShelf(listShelf());
    const t = params.get("title");
    const fromStudio = params.get("from") === "studio";
    if (fromStudio) {
      const deck = loadLocal();
      if (deck?.slides?.length) {
        const text = deck.slides.map((s) => `${s.title}\n${(s.bullets || []).map((b) => b.text).join(" ")}`).join("\n\n");
        setPasted(text);
        setTitle(t || deck.project?.title || "");
        setSourceName("Dari deck Studio");
        push("Materi Studio dimuat. Periksa lalu tekan Susun buku.", "info");
      }
    }
    if (t) setTitle(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const avatar: AvatarConfig = useMemo(() => {
    const preset = PIXAR_AVATARS.find((a) => a.id === avatarId);
    return {
      preset: `pixar:${avatarId}`,
      illustration: true,
      expression: "warm",
      name: preset?.name || "Narator",
    };
  }, [avatarId]);

  async function handleFile(file: File) {
    const kind = guessKind(file.name);
    setBusy(`Membaca ${file.name}…`);
    setProgress(15);
    try {
      const { kind: extracted, result } = await extractFromFile(file, (p) => setProgress(p));
      if (extracted === "unsupported" || !result.text?.trim()) {
        push("Berkas itu tidak memuat teks yang bisa dibaca. Coba PDF berbasis teks atau tempel materinya.", "err");
        return;
      }
      setPasted(result.text);
      setSourceName(file.name);
      push(`Teks dari ${file.name} dimuat (${result.text.length.toLocaleString("id-ID")} karakter).`, "ok");
    } catch (e: any) {
      push(e?.message || `Gagal membaca ${kind} tersebut.`, "err");
    } finally {
      setBusy(null);
      setProgress(0);
    }
  }

  function build() {
    const text = pasted.trim();
    if (text.length < 200) {
      push("Materi terlalu pendek — tempel minimal beberapa paragraf.", "err");
      return;
    }
    setBusy("Menyusun halaman…");
    setProgress(40);
    try {
      const b = generateBook(text, {
        title: title || undefined,
        subject: subject || undefined,
        level,
        language: "id",
        theme: THEME,
        avatar,
        sourceName: sourceName || undefined,
        settings:
          org || author || code || outcomes
            ? {
                organization: org || undefined,
                author: author || undefined,
                code: code || undefined,
                outcomes: outcomes.split(/\n+/).map((t) => t.trim()).filter(Boolean),
              }
            : undefined,
      });
      // satu tick supaya indikator sempat tampil
      const withSettings: Book = {
        ...b,
        settings: {
          organization: org || undefined,
          author: author || undefined,
          code: code || undefined,
          outcomes: outcomes
            .split(/\n+/)
            .map((s) => s.trim())
            .filter(Boolean),
        },
      };
      setTimeout(() => {
        setBook(withSettings);
        const saved = saveActiveBook(withSettings);
        if (!saved.ok) push(saved.error || "Buku tidak tersimpan di perangkat.", "err");
        setShelf(listShelf());
        setBusy(null);
        setProgress(0);
        push(`Buku dibuat: ${b.pages.length} halaman, ${Math.round(visibleDuration(b) / 60)} menit video.`, "ok");
      }, 120);
    } catch (e: any) {
      setBusy(null);
      setProgress(0);
      push(e?.message || "Gagal menyusun buku.", "err");
    }
  }

  if (book) {
    return (
      <main className="mx-auto max-w-7xl px-4 py-5">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Link href="/studio" className="btn-ghost !px-2.5 !py-1.5 text-xs">
            <ArrowLeft size={14} /> Studio
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-sm font-semibold text-white">{book.title}</h1>
            <p className="text-[11px] text-slate-500">
              {book.pages.filter((p) => !p.hidden).length} halaman · {Math.floor(visibleDuration(book) / 60)}m{" "}
              {Math.round(visibleDuration(book) % 60)}d video · {book.avatar?.name}
              {book.settings?.organization ? ` · ${book.settings.organization}` : ""}
            </p>
          </div>

          <div className="ml-auto flex items-center gap-1 rounded-xl border border-white/10 bg-ink-900/70 p-0.5">
            {(["baca", "studio"] as const).map((m) => (
              <button
                key={m}
                onClick={() => setMode(m)}
                className={
                  mode === m
                    ? "rounded-lg bg-brand-500 px-2.5 py-1.5 text-[11px] font-semibold text-ink-950"
                    : "rounded-lg px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/5"
                }
              >
                {m === "baca" ? "Pembaca" : "Studio buku"}
              </button>
            ))}
          </div>
          <Link href="/locker" className="btn-ghost !px-2.5 !py-1.5 text-xs" title="Lihat semua buku & presentasi">
            <FolderOpen size={13} /> Locker
          </Link>
          <button
            onClick={() => {
              setBook(null);
              setMode("baca");
            }}
            className="btn-ghost !px-2.5 !py-1.5 text-xs"
          >
            Buku baru
          </button>
        </div>
        {mode === "studio" ? (
          <BookStudio
            initial={book}
            onExit={() => {
              setBook(readActiveBook() || book);
              setMode("baca");
            }}
          />
        ) : (
          <BookReader book={book} canEdit onEdit={() => setMode("studio")} />
        )}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <div className="flex items-center gap-3">
        <Link href="/studio" className="btn-ghost !px-2.5 !py-1.5 text-xs">
          <ArrowLeft size={14} /> Studio
        </Link>
        <h1 className="flex items-center gap-2 text-lg font-semibold text-white">
          <BookOpen size={18} className="text-brand-400" /> Buku Pelajaran Video
        </h1>
      </div>
      <p className="mt-2 text-sm leading-relaxed text-slate-400">
        Tempel materi atau unggah PDF/dokumen. Videostudio memecahnya menjadi bab dan halaman,
        menulis naskah video untuk tiap halaman, lalu menyajikannya sebagai buku yang bisa dibalik —
        dengan video pembelajaran di setiap halaman.
      </p>

      {shelf.length > 0 && (
        <section className="mt-4 rounded-2xl border border-white/10 bg-ink-900/50 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Rak buku ({shelf.length})</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {shelf.slice(0, 6).map((b) => (
              <div
                key={b.id}
                className="group relative rounded-xl border border-white/10 bg-white/[0.02] transition hover:border-brand-500/40 hover:bg-brand-500/5"
              >
                <button
                  onClick={() => {
                    const loaded = loadBookById(b.id);
                    if (!loaded) {
                      push("Buku itu tidak ditemukan di perangkat ini.", "err");
                      return;
                    }
                    setBook(loaded);
                    setMode("baca");
                  }}
                  className="w-full px-3 py-2 pr-9 text-left"
                >
                  <p className="truncate text-[11px] font-semibold text-slate-200">{b.title}</p>
                  {b.about && <p className="line-clamp-1 text-[10px] text-slate-500">{b.about}</p>}
                  <p className="text-[10px] text-slate-500">
                    {b.pages} halaman{b.level ? ` · ${b.level}` : ""}
                    {b.subject ? ` · ${b.subject}` : ""}
                  </p>
                  <p className="text-[10px] text-slate-600">
                    dibuat {new Date(b.createdAt || b.updatedAt).toLocaleDateString("id-ID")} · diubah{" "}
                    {new Date(b.updatedAt).toLocaleDateString("id-ID")}
                  </p>
                </button>
                <button
                  onClick={() => {
                    if (!confirm(`Hapus buku “${b.title}” dari perangkat ini?`)) return;
                    removeFromShelf(b.id);
                    setShelf(listShelf());
                    if (book?.id === b.id) setBook(null);
                    push("Buku dihapus dari rak.", "ok");
                  }}
                  className="absolute right-1.5 top-1.5 rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                  title="Hapus buku ini"
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-[1fr_300px]">
        {/* kiri: materi */}
        <section className="order-2 space-y-3 lg:order-1">
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer.files?.[0];
              if (f) handleFile(f);
            }}
            className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-5 text-center"
          >
            <UploadCloud size={22} className="mx-auto text-slate-500" />
            <p className="mt-2 text-xs text-slate-300">Tarik PDF / DOCX / gambar teks ke sini</p>
            <button onClick={() => fileRef.current?.click()} className="btn-ghost mt-2 !px-3 !py-1.5 text-xs">
              Pilih berkas
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
            {sourceName && <p className="mt-2 text-[11px] text-emerald-300">Sumber: {sourceName}</p>}
          </div>

          <div>
            <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Materi (boleh tempel langsung)
            </label>
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={12}
              placeholder={"Tempel isi bab di sini.\n\nBaris pendek tanpa titik di akhir akan dianggap judul bab, sehingga struktur buku lebih rapi."}
              className="mt-1.5 w-full rounded-xl border border-white/10 bg-ink-950 p-3 text-xs leading-relaxed text-slate-200 outline-none focus:border-brand-500/60"
            />
            <p className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
              <span>{pasted.trim().length.toLocaleString("id-ID")} karakter</span>
              {pasted.trim().length > 0 && <span>±{Math.max(1, Math.round(pasted.length / 1800))} halaman materi</span>}
            </p>
          </div>
        </section>

        {/* kanan: pengaturan */}
        <aside className="order-1 space-y-3 lg:order-2">
          <div className="rounded-2xl border border-white/10 bg-ink-900/60 p-3">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Judul buku</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="otomatis dari materi"
              className="mt-1 w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-brand-500/60"
            />

            <label className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Mata pelajaran
            </label>
            <input
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="mis. Biologi"
              className="mt-1 w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-brand-500/60"
            />

            <label className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">Jenjang</label>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-2 text-xs text-slate-200"
            >
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>

            {isEarly && (
              <p className="mt-1.5 rounded-lg border border-emerald-400/20 bg-emerald-400/5 px-2.5 py-2 text-[11px] leading-relaxed text-emerald-200/90">
                Jenjang {level}: halaman dibuat lebih ringkas — maksimal 3 poin, narasi ±40 kata,
                dan soal yang bisa dijawab dengan menunjuk benda di sekitar anak.
              </p>
            )}

            <details className="mt-3 rounded-lg border border-white/10 bg-white/[0.02] px-2.5 py-2">
              <summary className="cursor-pointer text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                Identitas &amp; kurikulum (opsional)
              </summary>
              <div className="mt-2 space-y-2">
                <input value={org} onChange={(e) => setOrg(e.target.value)} placeholder="Instansi / sekolah" className="w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-1.5 text-xs text-slate-200" />
                <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="Penyusun" className="w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-1.5 text-xs text-slate-200" />
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Kode buku, mis. BIO-11-A" className="w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-1.5 text-xs text-slate-200" />
                <textarea
                  value={outcomes}
                  onChange={(e) => setOutcomes(e.target.value)}
                  rows={3}
                  placeholder={"Tujuan pembelajaran, satu per baris"}
                  className="w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-1.5 text-xs leading-relaxed text-slate-200"
                />
                <p className="text-[10px] text-slate-500">Dipakai di sampul, rencana ajar, dan paket ekspor.</p>
              </div>
            </details>

            <label className="mt-3 block text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              Narator (video)
            </label>
            <select
              value={avatarId}
              onChange={(e) => setAvatarId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-2 text-xs text-slate-200"
            >
              {PIXAR_AVATARS.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} — {a.role}
                </option>
              ))}
            </select>

            <button
              onClick={build}
              disabled={!!busy}
              className="mt-4 w-full rounded-lg bg-brand-500 px-3 py-2.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busy ? (
                <span className="flex items-center justify-center gap-2">
                  <Spinner size={13} /> {busy}
                </span>
              ) : (
                <span className="flex items-center justify-center gap-2">
                  <Sparkles size={14} /> Susun buku
                </span>
              )}
            </button>
            {progress > 0 && <Progress value={progress} className="mt-2" />}
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-400">
            <p className="font-semibold text-slate-300">Yang otomatis dibuat</p>
            <ul className="mt-1.5 space-y-1">
              <li className="flex gap-1.5">
                <Layers size={12} className="mt-0.5 shrink-0" /> sampul, daftar isi, materi per bab
              </li>
              <li className="flex gap-1.5">
                <FileText size={12} className="mt-0.5 shrink-0" /> latihan di akhir tiap bab
              </li>
              <li className="flex gap-1.5">
                <Clock size={12} className="mt-0.5 shrink-0" /> ringkasan + penutup, durasi video per halaman
              </li>
            </ul>
          </div>
        </aside>
      </div>
    </main>
  );
}

export default function BukuPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-[60vh] items-center justify-center gap-2 text-sm text-slate-400">
          <Spinner size={16} /> Memuat…
        </div>
      }
    >
      <BukuInner />
    </Suspense>
  );
}
