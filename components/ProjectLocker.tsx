"use client";

/**
 * Locker (lemari) proyek: daftar semua yang pernah dibuat.
 *
 * Dua sumber digabung supaya tidak ada karya yang "hilang":
 *  - **Buku pelajaran** dari rak perangkat (`lib/book/store`), dan
 *  - **Presentasi/slide** dari Supabase (login) atau draf perangkat (demo).
 *
 * Yang ditampilkan sengaja informatif, bukan hanya judul: tentang, tanggal
 * dibuat, terakhir diubah, jumlah halaman/slide, durasi video, kata naskah,
 * berkas sumber, dan ukuran data. Semua bisa diurutkan, dicari, dibuka,
 * diduplikat (sebagai salinan), diekspor, atau dihapus permanen.
 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import {
  ArrowLeft,
  ArrowUpDown,
  BookOpen,
  Calendar,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  HardDrive,
  Loader2,
  Plus,
  Presentation,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { useToast } from "@/components/ui";
import {
  aboutOf,
  listShelf,
  loadBookById,
  removeFromShelf,
  saveBookCopy,
  type ShelfEntry,
} from "@/lib/book/store";
import { DEMO_KEY, deleteProject, listProjects, loadDeck, loadLocal } from "@/lib/store";
import type { Book } from "@/lib/book/types";
import type { Project, Slide } from "@/lib/types";

type Item = {
  key: string;
  kind: "buku" | "presentasi";
  title: string;
  about: string;
  createdAt?: string;
  updatedAt?: string;
  /** unit utama: halaman buku atau jumlah slide + durasi */
  count: number;
  countLabel: string;
  durationSec: number;
  words: number;
  meta: string[];
  /** ukuran data (byte) untuk kolom berkas */
  bytes?: number;
  sourceName?: string;
  open?: () => void;
  remove: () => Promise<void> | void;
  duplicate?: () => Promise<void> | void;
  exportJson?: () => void;
};

const SORTS = [
  { id: "updated", label: "Terakhir diubah" },
  { id: "created", label: "Tanggal dibuat" },
  { id: "title", label: "Judul (A–Z)" },
  { id: "size", label: "Ukuran berkas" },
  { id: "duration", label: "Durasi video" },
] as const;
type SortId = (typeof SORTS)[number]["id"];

function fmtDate(iso?: string) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" });
}

function fmtRelative(iso?: string) {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const min = Math.round((Date.now() - t) / 60000);
  if (min < 1) return "baru saja";
  if (min < 60) return `${min} menit lalu`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} jam lalu`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d} hari lalu`;
  return fmtDate(iso);
}

function fmtBytes(n?: number) {
  if (!n) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function fmtDuration(sec: number) {
  if (!sec) return "—";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec % 60);
  return m ? `${m}m ${s}s` : `${s}s`;
}

export function ProjectLocker({ onOpenBook }: { onOpenBook?: (book: Book) => void }) {
  const { push } = useToast();
  const [loading, setLoading] = useState(true);
  const [books, setBooks] = useState<ShelfEntry[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [localDeck, setLocalDeck] = useState<{ slides: Slide[]; title?: string; updatedAt?: string } | null>(null);
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortId>("updated");
  const [kind, setKind] = useState<"semua" | "buku" | "presentasi">("semua");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setBooks(listShelf());
      const local = loadLocal();
      setLocalDeck(local ? { slides: local.slides || [], title: (local as any).title, updatedAt: local.updatedAt } : null);
      const list = await listProjects().catch(() => [] as Project[]);
      setProjects(list);
      setSignedIn(list.length > 0);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  /** Buku + presentasi → satu daftar yang bisa diurutkan. */
  const items = useMemo(() => {
    const out: Item[] = [];

    for (const b of books) {
      const bytes = (() => {
        try {
          return (localStorage.getItem(`vs_book_v1_${b.id}`) || "").length;
        } catch {
          return 0;
        }
      })();
      out.push({
        key: `buku-${b.id}`,
        kind: "buku",
        title: b.title || "Buku tanpa judul",
        about: b.about || "Buku pelajaran video.",
        createdAt: b.createdAt || b.updatedAt,
        updatedAt: b.updatedAt,
        count: b.pages,
        countLabel: `${b.pages} halaman`,
        durationSec: b.durationSec || 0,
        words: b.words || 0,
        meta: [
          b.level ? `Jenjang ${b.level}` : "",
          b.subject ? b.subject : "",
          b.hiddenPages ? `${b.hiddenPages} disembunyikan` : "",
        ].filter(Boolean),
        bytes,
        sourceName: b.sourceName,
        open: () => {
          const full = loadBookById(b.id);
          if (!full) {
            push("Data buku tidak ditemukan di perangkat ini.", "err");
            return;
          }
          onOpenBook?.(full);
        },
        duplicate: () => {
          const full = loadBookById(b.id);
          if (!full) return;
          const copy: Book = {
            ...full,
            id: `bk-${Date.now().toString(36)}`,
            title: `${full.title} (salinan)`,
            createdAt: new Date().toISOString(),
            revisions: [],
          };
          saveBookCopy(copy);
          setBooks(listShelf());
          push("Salinan buku dibuat di rak buku.", "ok");
        },
        exportJson: () => {
          const full = loadBookById(b.id);
          if (!full) return;
          const blob = new Blob([JSON.stringify(full, null, 2)], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `${(b.title || "buku").replace(/[^\w-]+/g, "-").toLowerCase()}.json`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        },
        remove: () => {
          removeFromShelf(b.id);
          setBooks(listShelf());
          push("Buku dihapus dari perangkat.", "ok");
        },
      });
    }

    for (const p of projects) {
      out.push({
        key: `proj-${p.id}`,
        kind: "presentasi",
        title: p.title || "Presentasi tanpa judul",
        about: p.summary || "Presentasi slide.",
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        count: p.slide_count || 0,
        countLabel: `${p.slide_count || 0} slide`,
        durationSec: 0,
        words: 0,
        meta: [p.status === "ready" ? "siap" : p.status, p.share_token ? "punya tautan publik" : ""].filter(Boolean),
        remove: async () => {
          await deleteProject(p.id);
          setProjects((prev) => prev.filter((x) => x.id !== p.id));
          push("Presentasi dihapus.", "ok");
        },
        duplicate: async () => {
          const deck = await loadDeck(p.id).catch(() => null);
          if (!deck?.slides?.length) {
            push("Isi presentasi tidak bisa dimuat untuk diduplikasi.", "err");
            return;
          }
          const raw = JSON.stringify(deck.slides);
          try {
            sessionStorage.setItem("vs_copy_slides", raw);
          } catch {
            push("Perangkat menolak menyimpan salinan (ukuran terlalu besar).", "err");
            return;
          }
          push(
            "Isi presentasi disalin. Buka Studio (workspace kosong) — slide langsung ditempel sebagai proyek baru.",
            "info"
          );
        },
      });
    }

    if (localDeck?.slides.length) {
      const sec = localDeck.slides.reduce((n, s) => n + (s.duration_sec || 0), 0);
      out.push({
        key: "proj-demo",
        kind: "presentasi",
        title: localDeck.title || "Draf di perangkat",
        about: "Draf presentasi mode demo (tanpa login) yang tersimpan di perangkat ini.",
        createdAt: localDeck.updatedAt,
        updatedAt: localDeck.updatedAt,
        count: localDeck.slides.length,
        countLabel: `${localDeck.slides.length} slide`,
        durationSec: sec,
        words: 0,
        meta: ["mode demo"],
        bytes: JSON.stringify(localDeck).length,
        remove: () => {
          try {
            localStorage.removeItem(DEMO_KEY);
          } catch {
            /* abaikan */
          }
          setLocalDeck(null);
          push("Draf perangkat dihapus.", "ok");
        },
      });
    }

    const needle = q.trim().toLowerCase();
    const filtered = needle
      ? out.filter((i) => `${i.title} ${i.about} ${i.meta.join(" ")}`.toLowerCase().includes(needle))
      : out;
    const byKind = kind === "semua" ? filtered : filtered.filter((i) => i.kind === kind);

    const cmp: Record<SortId, (a: Item, b: Item) => number> = {
      updated: (a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""),
      created: (a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""),
      title: (a, b) => a.title.localeCompare(b.title, "id"),
      size: (a, b) => (b.bytes || 0) - (a.bytes || 0),
      duration: (a, b) => b.durationSec - a.durationSec,
    };
    return byKind.sort(cmp[sort]);
  }, [books, projects, localDeck, q, sort, kind, onOpenBook, push]);

  const totals = useMemo(() => {
    const b = items.filter((i) => i.kind === "buku");
    return {
      books: b.length,
      presentations: items.filter((i) => i.kind === "presentasi").length,
      pages: b.reduce((n, i) => n + i.count, 0),
      minutes: Math.round(items.reduce((n, i) => n + i.durationSec, 0) / 60),
      bytes: items.reduce((n, i) => n + (i.bytes || 0), 0),
    };
  }, [items]);

  return (
    <main className="mx-auto max-w-6xl px-5 py-8">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/" className="btn-ghost !px-2.5 !py-1.5 text-xs">
          <ArrowLeft size={13} /> Beranda
        </Link>
        <Link href="/studio" className="btn-ghost !px-2.5 !py-1.5 text-xs">
          <Presentation size={13} /> Studio
        </Link>
        <Link href="/buku" className="btn-primary ml-auto !px-3 !py-1.5 text-xs">
          <Plus size={13} /> Buat buku baru
        </Link>
      </div>

      <header className="mt-4">
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">Locker proyek</h1>
        <p className="mt-1 max-w-3xl text-sm leading-relaxed text-slate-400">
          Semua yang pernah Anda buat — buku pelajaran dan presentasi — lengkap dengan keterangan berkasnya: tentang,
          tanggal dibuat, terakhir diubah, jumlah halaman, durasi video, dan ukuran data.
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-ink-950 px-2 py-1">
            <Search size={12} className="text-slate-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="cari judul / tentang / jenjang"
              className="w-52 bg-transparent text-[11px] text-slate-200 outline-none placeholder:text-slate-600"
            />
          </div>
          <div className="flex items-center gap-0.5 rounded-lg border border-white/10 p-0.5">
            {(["semua", "buku", "presentasi"] as const).map((k) => (
              <button
                key={k}
                onClick={() => setKind(k)}
                className={clsx(
                  "rounded-md px-2 py-1 text-[11px] capitalize",
                  kind === k ? "bg-brand-500 text-ink-950 font-semibold" : "text-slate-300 hover:bg-white/5"
                )}
              >
                {k}
              </button>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-500">
            <ArrowUpDown size={11} /> urutkan
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SortId)}
              className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1 text-[11px] normal-case tracking-normal text-slate-200"
            >
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ["Buku", totals.books, BookOpen],
            ["Presentasi", totals.presentations, Presentation],
            ["Halaman", totals.pages, FileText],
            ["Durasi video", `${totals.minutes}m`, Clock],
            ["Ukuran data", fmtBytes(totals.bytes), HardDrive],
          ].map(([label, value, Icon]: any) => (
            <div key={label} className="rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2">
              <p className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-slate-500">
                <Icon size={10} /> {label}
              </p>
              <p className="mt-0.5 text-sm font-bold text-white">{value}</p>
            </div>
          ))}
        </div>
      </header>

      {loading ? (
        <div className="mt-10 flex items-center gap-2 text-sm text-slate-400">
          <Loader2 size={14} className="animate-spin" /> Memuat locker…
        </div>
      ) : !items.length ? (
        <div className="card mt-6 p-8 text-center">
          <BookOpen size={26} className="mx-auto mb-2 text-slate-600" />
          <p className="text-sm text-slate-300">Locker masih kosong.</p>
          <p className="mt-1 text-xs text-slate-500">
            Buat buku pelajaran atau presentasi pertama — semuanya akan muncul di sini dengan keterangannya.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Link href="/buku" className="btn-primary !py-2 text-xs">
              <BookOpen size={13} /> Buku pelajaran
            </Link>
            <Link href="/studio" className="btn-ghost !py-2 text-xs">
              <Presentation size={13} /> Presentasi
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-2">
          {items.map((it) => (
            <div key={it.key} className="card p-3">
              <div className="flex flex-wrap items-start gap-2">
                <span
                  className={clsx(
                    "mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-lg",
                    it.kind === "buku" ? "bg-brand-500/15 text-brand-200" : "bg-accent-400/15 text-accent-400"
                  )}
                >
                  {it.kind === "buku" ? <BookOpen size={15} /> : <Presentation size={15} />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-white">{it.title}</p>
                  <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-400">{it.about}</p>

                  {/* keterangan berkas — inti permintaan: judul, tentang, tanggal, urutan */}
                  <div className="mt-1.5 grid gap-x-4 gap-y-0.5 text-[10px] text-slate-500 sm:grid-cols-2 lg:grid-cols-4">
                    <span className="flex items-center gap-1">
                      <Calendar size={10} /> dibuat {fmtDate(it.createdAt)}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock size={10} /> diubah {fmtRelative(it.updatedAt) || "—"}
                    </span>
                    <span className="flex items-center gap-1">
                      <FileText size={10} /> {it.countLabel}
                      {it.words ? ` · ${it.words} kata` : ""}
                    </span>
                    <span className="flex items-center gap-1">
                      <Film size={10} /> {fmtDuration(it.durationSec)} · {fmtBytes(it.bytes)}
                    </span>
                  </div>
                  {(it.meta.length > 0 || it.sourceName) && (
                    <p className="mt-1 flex flex-wrap items-center gap-1">
                      {it.meta.map((m) => (
                        <span key={m} className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-400">
                          {m}
                        </span>
                      ))}
                      {it.sourceName && (
                        <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] text-slate-400">
                          sumber: {it.sourceName}
                        </span>
                      )}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1">
                  {it.open && (
                    <button onClick={it.open} className="btn-ghost !px-2 !py-1 text-[10px]" title="Buka">
                      <ExternalLink size={11} /> Buka
                    </button>
                  )}
                  {it.kind === "presentasi" && it.key !== "proj-demo" && (
                    <Link href={`/studio?project=${it.key.replace("proj-", "")}`} className="btn-ghost !px-2 !py-1 text-[10px]">
                      <ExternalLink size={11} /> Studio
                    </Link>
                  )}
                  {it.key === "proj-demo" && (
                    <Link href="/studio?demo=1" className="btn-ghost !px-2 !py-1 text-[10px]">
                      <ExternalLink size={11} /> Studio
                    </Link>
                  )}
                  {it.duplicate && (
                    <button
                      onClick={() => it.duplicate?.()}
                      disabled={busy === it.key}
                      className="btn-ghost !px-2 !py-1 text-[10px]"
                      title="Buat salinan"
                    >
                      <Copy size={11} /> Salin
                    </button>
                  )}
                  {it.exportJson && (
                    <button onClick={it.exportJson} className="btn-ghost !px-2 !py-1 text-[10px]" title="Unduh JSON">
                      <Download size={11} />
                    </button>
                  )}
                  {confirm === it.key ? (
                    <span className="flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/10 px-1.5 py-0.5">
                      <span className="text-[10px] text-rose-100">hapus?</span>
                      <button
                        onClick={async () => {
                          setBusy(it.key);
                          try {
                            await it.remove();
                          } finally {
                            setBusy(null);
                            setConfirm(null);
                          }
                        }}
                        className="rounded bg-rose-500 px-1.5 py-0.5 text-[10px] font-semibold text-white"
                      >
                        ya
                      </button>
                      <button onClick={() => setConfirm(null)} className="text-[10px] text-slate-300">
                        batal
                      </button>
                    </span>
                  ) : (
                    <button
                      onClick={() => setConfirm(it.key)}
                      className="btn-ghost !px-2 !py-1 text-[10px] text-rose-200"
                      title="Hapus permanen"
                    >
                      {busy === it.key ? <Loader2 size={11} className="animate-spin" /> : <Trash2 size={11} />}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {signedIn === false && (
        <p className="mt-4 flex items-start gap-1.5 rounded-xl border border-white/10 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-400">
          <Users size={12} className="mt-0.5 shrink-0" />
          Presentasi tersimpan di akun (Supabase) setelah Anda masuk. Tanpa login, hanya draf di perangkat ini yang
          muncul. Buku pelajaran selalu tersimpan di perangkat dan tampil di locker.
        </p>
      )}

      <p className="mt-4 text-[10px] leading-relaxed text-slate-500">
        Menghapus berarti data dikeluarkan dari perangkat/akun ini secara permanen (tidak ada tempat sampah). Unduh JSON
        lebih dulu bila masih ingin menyimpannya sebagai berkas.
      </p>
    </main>
  );
}
