"use client";

/**
 * Halaman **Studio Video** — merencanakan video dari slide yang sudah ada.
 *
 * Alur yang diyakini benar untuk guru/sekolah:
 *   1. lihat storyboard (adegan, detik mulai, durasi) → tahu video akan jadi apa;
 *   2. salin prompt video/gambar per adegan ke generator favoritnya;
 *   3. unggah klip hasilnya ke slide (di Studio atau dari halaman ini);
 *   4. rekam presentasi seperti biasa — video ikut di dalamnya.
 *
 * Tidak ada kunci API yang dibutuhkan, tidak ada tagihan per menit, dan guru
 * tetap memilih generator mana pun (termasuk yang gratis). Karena itu fitur ini
 * tidak pernah berhenti bekerja seperti generator avatar yang butuh secret.
 */

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clapperboard,
  Copy,
  Film,
  ImagePlus,
  Loader2,
  Play,
  Sparkles,
  UploadCloud,
  Wand2,
} from "lucide-react";
import { Modal, Spinner, useToast } from "@/components/ui";
import { fileToDataUrl, firstFramePoster } from "@/components/VideoEditor";
import { CAMERA_MOVES, VIDEO_STYLES, storyboard, type SceneShot } from "@/lib/video";
import { uploadAsset } from "@/lib/store";
import { slideNarration } from "@/lib/narasi";
import type { Project, Slide } from "@/lib/types";
import { loadLocal, loadDeck, getProject, listProjects } from "@/lib/store";

const btn = "btn-ghost !px-2.5 !py-1.5 text-[11px]";

export default function VideoStudioPage() {
  const toast = useToast();
  const [slides, setSlides] = useState<Slide[]>([]);
  const [project, setProject] = useState<Project | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [style, setStyle] = useState(VIDEO_STYLES[0].id);
  const [cameraFilter, setCameraFilter] = useState<string>("auto");
  const [copied, setCopied] = useState<string | null>(null);
  const [open, setOpen] = useState<SceneShot | null>(null);
  const [uploading, setUploading] = useState(false);
  const [lang, setLang] = useState<"id" | "en">("id");
  const [aspect, setAspect] = useState<"16:9" | "9:16" | "1:1">("16:9");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // 1) coba proyek dari URL, 2) proyek terbaru, 3) draf di perangkat
      const param = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("project") : null;
      const list = await listProjects().catch(() => [] as Project[]);
      setProjects(list);
      const target = param ? list.find((p) => p.id === param) || (await getProject(param)) : list[0];
      if (target) {
        setProject(target);
        setLang(target.settings?.language === "en" ? "en" : "id");
        setAspect((target.settings?.aspect as any) || "16:9");
        const deck = await loadDeck(target.id).catch(() => ({ slides: [] as Slide[] }));
        setSlides(deck.slides || []);
      } else {
        const local = loadLocal();
        if (local?.slides?.length) {
          setSlides(local.slides);
          setLang((local as any).settings?.language === "en" ? "en" : "id");
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const styleText = (VIDEO_STYLES.find((s) => s.id === style) || VIDEO_STYLES[0]).text;

  const shots = useMemo(() => {
    const withNarration = slides.map((s, i) => ({
      ...s,
      notes: s.notes || slideNarration(s, i, slides.length, lang),
    }));
    return storyboard(withNarration, { style: styleText, language: lang, aspect });
  }, [slides, styleText, lang, aspect]);

  const shown = useMemo(
    () =>
      shots.map((sh) => ({
        ...sh,
        camera:
          cameraFilter === "auto"
            ? sh.camera
            : (CAMERA_MOVES.find((c) => c.id === cameraFilter) || CAMERA_MOVES[0]).text,
      })),
    [shots, cameraFilter]
  );

  const totalSec = shown.reduce((n, s) => n + s.durationSec, 0);
  const withVideo = slides.filter((s) => s.video?.url).length;

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1800);
    } catch {
      toast.push("Peramban menolak menyalin — pilih teks lalu salin manual.", "info");
    }
  };

  const copyAll = async () => {
    const text = shown
      .map(
        (s) =>
          `# Adegan ${s.index + 1} — ${s.title} (mulai ${s.start}s, ${s.durationSec}s)\n${s.prompt}${
            s.narration ? `\nNarasi: ${s.narration}` : ""
          }`
      )
      .join("\n\n");
    await copy(text, "all");
    toast.push("Semua prompt disalin — tempel ke generator video pilihan Anda.", "ok");
  };

  /** Unggah klip hasil generator ke slide tertentu. */
  async function attach(file: File, slideId?: string) {
    setUploading(true);
    try {
      const up = await uploadAsset(file, "video");
      if (!up) {
        toast.push("Gagal mengunggah video. Coba berkas lebih kecil atau login dulu.", "err");
        return;
      }
      const poster = await firstFramePoster(up.url).catch(() => null);
      setSlides((prev) =>
        prev.map((s) =>
          (slideId ? s.id === slideId : false)
            ? {
                ...s,
                layout: "video",
                video: { url: up.url, kind: "file", poster, label: file.name.replace(/\.[a-z0-9]+$/i, "") },
              }
            : s
        )
      );
      toast.push(
        slideId
          ? "Video dipasang di slide. Buka Studio → Simpan agar tersimpan permanen."
          : "Video terunggah. Pilih slide tujuan di daftar adegan.",
        "ok"
      );
    } finally {
      setUploading(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-8">
      <div className="flex flex-wrap items-center gap-2">
        <Link href="/studio" className="btn-ghost !px-2.5 !py-1.5 text-xs">
          <ArrowLeft size={13} /> Studio
        </Link>
        <Link href="/buku" className={btn}>
          Buku pelajaran
        </Link>
        <span className="ml-auto text-[11px] text-slate-500">
          {project ? project.title : slides.length ? "draf di perangkat" : "belum ada slide"}
        </span>
      </div>

      <header className="mt-4">
        <p className="chip border-brand-500/25 bg-brand-500/10 text-brand-200">
          <Clapperboard size={12} /> Studio video
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-white sm:text-3xl">
          Storyboard & prompt video dari slide Anda
        </h1>
        <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-400">
          Setiap slide menjadi satu adegan: visual, gerak kamera, durasi, dan narasi. Salin prompt ke generator video /
          image-to-video mana pun, lalu unggah klipnya kembali — video jadi bagian dari presentasi, bukan sekadar teks.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-[10px] uppercase tracking-wider text-slate-500">Gaya</span>
          <select
            value={style}
            onChange={(e) => setStyle(e.target.value)}
            className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1 text-[11px] text-slate-200"
          >
            {VIDEO_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
          <span className="ml-2 text-[10px] uppercase tracking-wider text-slate-500">Kamera</span>
          <select
            value={cameraFilter}
            onChange={(e) => setCameraFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1 text-[11px] text-slate-200"
          >
            <option value="auto">Variasi otomatis</option>
            {CAMERA_MOVES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          <select
            value={aspect}
            onChange={(e) => setAspect(e.target.value as any)}
            className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1 text-[11px] text-slate-200"
          >
            <option value="16:9">16:9</option>
            <option value="9:16">9:16</option>
            <option value="1:1">1:1</option>
          </select>
          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as any)}
            className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1 text-[11px] text-slate-200"
          >
            <option value="id">Bahasa Indonesia</option>
            <option value="en">English</option>
          </select>
          <button onClick={copyAll} className="btn-primary ml-auto !px-3 !py-1.5 text-[11px]" disabled={!shown.length}>
            {copied === "all" ? <Check size={12} /> : <Copy size={12} />} Salin semua prompt
          </button>
        </div>
        {!!shown.length && (
          <p className="mt-2 text-[11px] text-slate-500">
            {shown.length} adegan · total {Math.floor(totalSec / 60)}m {totalSec % 60}s · {withVideo} slide sudah punya
            video
          </p>
        )}
      </header>

      {loading ? (
        <div className="mt-10 flex items-center gap-2 text-sm text-slate-400">
          <Spinner size={14} /> Memuat slide…
        </div>
      ) : !shown.length ? (
        <div className="card mt-6 p-8 text-center">
          <Film size={26} className="mx-auto mb-2 text-slate-600" />
          <p className="text-sm text-slate-300">Belum ada slide untuk dijadikan storyboard.</p>
          <p className="mt-1 text-xs text-slate-500">Buat deck dulu di Studio, lalu kembali ke halaman ini.</p>
          <Link href="/studio" className="btn-primary mt-4 !py-2 text-xs">
            Buka Studio <ArrowRight size={13} />
          </Link>
        </div>
      ) : (
        <div className="mt-5 space-y-2">
          {shown.map((s) => (
            <div key={s.index} className="card p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="grid h-7 w-7 place-items-center rounded-lg bg-brand-500/15 text-[11px] font-bold text-brand-200">
                  {s.index + 1}
                </span>
                <p className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{s.title}</p>
                <span className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-slate-400">
                  mulai {s.start}s · {s.durationSec}s
                </span>
                <button onClick={() => setOpen(s)} className={btn} title="Lihat prompt & unggah klip">
                  <Wand2 size={11} /> Prompt
                </button>
              </div>
              <p className="mt-1.5 line-clamp-2 text-[11px] leading-relaxed text-slate-400">{s.prompt}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-slate-400">
                  {s.camera.split(" ").slice(0, 3).join(" ")}
                </span>
                <span className="rounded bg-white/5 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-slate-400">
                  {s.style.split(",")[0]}
                </span>
                {slides[s.index]?.video?.url && (
                  <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-200">
                    video terpasang
                  </span>
                )}
                <button onClick={() => copy(s.prompt, `p${s.index}`)} className="ml-auto text-[10px] text-slate-400 underline-offset-2 hover:text-white hover:underline">
                  {copied === `p${s.index}` ? "tersalin" : "salin prompt"}
                </button>
                <button
                  onClick={() => copy(s.imagePrompt, `i${s.index}`)}
                  className="text-[10px] text-slate-400 underline-offset-2 hover:text-white hover:underline"
                >
                  {copied === `i${s.index}` ? "tersalin" : "prompt gambar"}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <section className="card mt-6 p-5">
        <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
          <Sparkles size={13} /> Cara pakai (3 langkah)
        </p>
        <ol className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-slate-400">
          <li>
            <span className="font-semibold text-slate-200">1.</span> Salin prompt adegan → tempel di generator video
            pilihan Anda (image-to-video bila memakai poster slide sebagai frame awal).
          </li>
          <li>
            <span className="font-semibold text-slate-200">2.</span> Unduh klipnya, lalu unggah lewat tombol{" "}
            <span className="text-slate-200">Unggah klip</span> pada adegan tersebut.
          </li>
          <li>
            <span className="font-semibold text-slate-200">3.</span> Buka Studio → <span className="text-slate-200">Simpan</span>{" "}
            lalu rekam/ekspor. Video ikut tampil di slide, di PDF/PNG (poster), dan di rekaman.
          </li>
        </ol>
        <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
          Tidak ada kunci API yang perlu dipasang: prompt disusun di perangkat dan generator dipilih sendiri oleh guru,
          termasuk yang gratis. Video YouTube/Vimeo bisa ditampilkan, tetapi rekaman memakai posternya karena
          piksel videonya tidak dapat diakses.
        </p>
      </section>

      {/* modal adegan */}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `Adegan ${open.index + 1} — ${open.title}` : ""} wide>
        {open && (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                ["mulai", `${open.start}s`],
                ["durasi", `${open.durationSec}s`],
                ["kamera", open.camera],
              ].map(([k, v]) => (
                <div key={k} className="rounded-lg border border-white/8 bg-white/[0.02] p-2">
                  <p className="text-[9px] uppercase tracking-wider text-slate-500">{k}</p>
                  <p className="mt-0.5 text-[11px] text-slate-200">{v}</p>
                </div>
              ))}
            </div>

            <div>
              <p className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <span>prompt video</span>
                <button onClick={() => copy(open.prompt, "mv")} className="text-brand-300">
                  {copied === "mv" ? "tersalin" : "salin"}
                </button>
              </p>
              <p className="max-h-40 overflow-y-auto rounded-lg border border-white/10 bg-ink-950 p-2 text-[11px] leading-relaxed text-slate-300">
                {open.prompt}
              </p>
            </div>

            <div>
              <p className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                <span>prompt gambar / poster (image → video)</span>
                <button onClick={() => copy(open.imagePrompt, "mi")} className="text-brand-300">
                  {copied === "mi" ? "tersalin" : "salin"}
                </button>
              </p>
              <p className="rounded-lg border border-white/10 bg-ink-950 p-2 text-[11px] leading-relaxed text-slate-300">
                {open.imagePrompt}
              </p>
            </div>

            {open.narration && (
              <div>
                <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">narasi slide</p>
                <p className="max-h-24 overflow-y-auto rounded-lg border border-white/10 bg-white/[0.02] p-2 text-[11px] leading-relaxed text-slate-400">
                  {open.narration}
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-1.5">
              <label className={clsx("btn-primary cursor-pointer !py-2 text-[11px]", uploading && "opacity-60")}>
                {uploading ? <Loader2 size={12} className="animate-spin" /> : <UploadCloud size={12} />}
                {uploading ? "Mengunggah…" : "Unggah klip untuk slide ini"}
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/ogg"
                  className="hidden"
                  disabled={uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    const id = slides[open.index]?.id;
                    if (f) attach(f, id);
                  }}
                />
              </label>
              <label className={clsx(btn, "cursor-pointer")}>
                <ImagePlus size={12} /> Jadikan poster
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    const data = await fileToDataUrl(f);
                    const idx = open.index;
                    setSlides((prev) =>
                      prev.map((s, i) =>
                        i === idx
                          ? {
                              ...s,
                              image_url: data,
                              layout: "image",
                              video: s.video ? { ...s.video, poster: data } : s.video,
                            }
                          : s
                      )
                    );
                    toast.push("Gambar dipasang sebagai poster slide.", "ok");
                  }}
                />
              </label>
              <Link href="/studio" className="btn-ghost !py-2 text-[11px]">
                <Play size={12} /> Buka di Studio
              </Link>
            </div>
            <p className="text-[10px] leading-relaxed text-slate-500">
              Jangan lupa tekan <span className="text-slate-300">Simpan</span> di Studio setelah mengunggah agar
              perubahan masuk ke proyek.
            </p>
          </div>
        )}
      </Modal>
    </main>
  );
}
