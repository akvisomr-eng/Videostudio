"use client";

/**
 * Editor video & scene untuk satu slide.
 *
 * Dua jalur yang sengaja dipisah tegas:
 *
 *  1. **Video yang sudah ada** — unggah berkas (disimpan ke Storage bila
 *     login, atau di perangkat saat mode demo) atau tempel tautan. Langsung
 *     bisa diputar di slide, ikut terekam, dan tersedia poster untuk PNG/PDF.
 *  2. **Buat video baru** — halaman /video: storyboard dari slide + prompt
 *     siap tempel untuk generator video/animasi mana pun, termasuk
 *     "image → video" dari poster slide. Tidak butuh kunci API, jadi selalu
 *     bisa dipakai; hasilnya diunggah balik lewat jalur 1.
 */

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  ArrowUpRight,
  Check,
  Clapperboard,
  Copy,
  Film,
  ImagePlus,
  Link2,
  Loader2,
  MonitorPlay,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
} from "lucide-react";
import {
  CAMERA_MOVES,
  VIDEO_STYLES,
  buildSceneImagePrompt,
  buildVideoPrompt,
  parseVideoUrl,
  suggestScene,
  type VideoSource,
} from "@/lib/video";
import type { Slide } from "@/lib/types";

const field =
  "w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-1.5 text-[11px] text-slate-200 outline-none focus:border-brand-500/60";
const labelCls = "text-[10px] font-semibold uppercase tracking-wider text-slate-500";

export function VideoEditor({
  slide,
  language,
  aspect,
  accent,
  onPatch,
  onUpload,
}: {
  slide: Slide;
  language: "id" | "en";
  aspect: "16:9" | "9:16" | "1:1";
  accent: string;
  onPatch: (patch: Partial<Slide>) => void;
  /**
   * Unggah berkas → URL. Disediakan pemanggil karena hanya Studio yang tahu
   * apakah pengguna login (Storage) atau mode demo (perangkat).
   */
  onUpload: (file: File) => Promise<{ url: string; kind: "file" } | null>;
}) {
  const video = slide.video || null;
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const input = useRef<HTMLInputElement | null>(null);

  // adegan: nilai awal dari scene tersimpan, atau saran dari judul slide
  const suggestion = useMemo(() => suggestScene(slide.title, language), [slide.title, language]);
  const [subject, setSubject] = useState(slide.scene?.title || slide.title || "");
  const [action, setAction] = useState(slide.scene?.action || "");
  const [setting, setSetting] = useState("");
  const [styleId, setStyleId] = useState(
    VIDEO_STYLES.find((s) => s.text === slide.scene?.style)?.id || VIDEO_STYLES[0].id
  );
  const [cameraId, setCameraId] = useState(
    CAMERA_MOVES.find((c) => c.text === slide.scene?.camera)?.id || CAMERA_MOVES[0].id
  );

  const style = VIDEO_STYLES.find((s) => s.id === styleId) || VIDEO_STYLES[0];
  const camera = CAMERA_MOVES.find((c) => c.id === cameraId) || CAMERA_MOVES[0];
  const dur = Math.max(2, Math.min(30, Math.round(slide.duration_sec || 6)));

  const prompt = buildVideoPrompt({
    subject,
    action,
    setting,
    style: style.text,
    camera: camera.text,
    durationSec: dur,
    aspect,
    language,
  });
  const imagePrompt = buildSceneImagePrompt({ subject, action, setting, style: style.text, aspect, language });

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      setErr("Peramban menolak menyalin. Pilih teksnya dan salin manual.");
    }
  };

  function applySource(src: VideoSource) {
    onPatch({ video: src, layout: "video" });
    setErr(null);
  }

  async function handleFile(file: File) {
    setErr(null);
    setBusy("Mengunggah video…");
    try {
      const up = await onUpload(file);
      if (!up) {
        setErr("Gagal menyimpan video. Coba berkas lebih kecil atau login dulu.");
        return;
      }
      // poster: frame pertama diambil di klien supaya PNG/PDF tetap punya gambar
      const poster = await firstFramePoster(up.url).catch(() => null);
      applySource({
        url: up.url,
        kind: "file",
        poster: poster || slide.image_url || null,
        label: file.name.replace(/\.[a-z0-9]+$/i, ""),
      });
    } catch (e: any) {
      setErr(e?.message || "Gagal memproses video.");
    } finally {
      setBusy(null);
    }
  }

  const splitBudget = (kb: number) => (kb > 9000 ? "±6 menit" : kb > 2000 ? "±1–2 menit" : "pendek");

  return (
    <div className="space-y-2.5">
      {/* status video */}
      {video ? (
        <div className="rounded-xl border border-brand-500/25 bg-brand-500/[0.06] p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-brand-200">
            <Film size={12} /> Video terpasang
            <span className="ml-auto rounded-full bg-ink-950/60 px-2 py-0.5 text-[9px] uppercase tracking-wider text-slate-400">
              {video.kind}
            </span>
          </p>
          <p className="mt-1 truncate text-[10px] text-slate-400" title={video.url}>
            {video.label || video.url}
          </p>
          <div className="mt-2 overflow-hidden rounded-lg border border-white/10 bg-black">
            {video.kind === "youtube" || video.kind === "vimeo" ? (
              <iframe
                src={
                  video.kind === "youtube"
                    ? `https://www.youtube-nocookie.com/embed/${video.providerId}?rel=0`
                    : `https://player.vimeo.com/video/${video.providerId}`
                }
                className="aspect-video w-full"
                allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture"
                title={video.label || "Video slide"}
              />
            ) : (
              <video src={video.url} poster={video.poster || undefined} controls playsInline className="w-full" />
            )}
          </div>
          {(video.kind === "youtube" || video.kind === "vimeo") && (
            <p className="mt-1.5 text-[10px] leading-relaxed text-amber-300/80">
              Video dari penyedia tidak bisa diambil pikselnya — saat merekam, slide memakai poster. Untuk rekaman
              berisi videonya, unggah berkasnya.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            <label className="chip cursor-pointer hover:border-brand-500/40 hover:text-brand-200">
              <ImagePlus size={11} /> Poster
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const url = await fileToDataUrl(f);
                  onPatch({ video: { ...video, poster: url } });
                }}
              />
            </label>
            <button
              onClick={() => onPatch({ video: { ...video, full: !video.full } })}
              className="chip hover:border-brand-500/40"
              title="Tampilkan video penuh atau di panel kiri"
            >
              <MonitorPlay size={11} /> {video.full ? "layar penuh" : "panel kiri"}
            </button>
            <button
              onClick={() => onPatch({ video: null })}
              className="chip hover:border-rose-400/40 hover:text-rose-200"
            >
              <Trash2 size={11} /> Hapus video
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
            <Film size={12} /> Tambah video ke slide
          </p>
          <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
            Unggah berkas (MP4/WebM) atau tempel tautan YouTube/Vimeo. Video ikut terekam saat mengekspor.
          </p>
          <button
            onClick={() => input.current?.click()}
            disabled={!!busy}
            className="btn-primary mt-2 w-full !py-1.5 text-[11px]"
          >
            {busy ? <Loader2 size={12} className="animate-spin" /> : <UploadCloud size={12} />}
            {busy || "Pilih berkas video"}
          </button>
          <input
            ref={input}
            type="file"
            accept="video/mp4,video/webm,video/quicktime,video/ogg"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
          />
          <p className="mt-1 text-[9px] leading-relaxed text-slate-500">
            Batas praktis {splitBudget(10000)}; video panjang sebaiknya dipotong dulu.
          </p>
          <div className="mt-2 flex gap-1.5">
            <input
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://youtu.be/… atau https://…/klip.mp4"
              className={field}
            />
            <button
              onClick={() => {
                const src = parseVideoUrl(link);
                if (!src) {
                  setErr("Tautan tidak dikenali. Gunakan URL video atau tautan YouTube/Vimeo.");
                  return;
                }
                applySource({ ...src, label: link.slice(0, 60) });
                setLink("");
              }}
              className="shrink-0 rounded-lg bg-brand-500 px-2.5 text-[11px] font-semibold text-white"
            >
              <Link2 size={12} />
            </button>
          </div>
        </div>
      )}

      {err && <p className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-2 text-[10px] text-amber-200">{err}</p>}

      {/* scene & prompt */}
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-200">
          <Wand2 size={12} style={{ color: accent }} /> Scene & prompt video
        </p>
        <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
          Tulis adegan singkat → sistem menyusun prompt lengkap (gaya, kamera, durasi) untuk generator video apa pun.
        </p>

        <div className="mt-2 space-y-1.5">
          <div>
            <label className={labelCls}>Subjek</label>
            <input value={subject} onChange={(e) => setSubject(e.target.value)} className={clsx(field, "mt-0.5")} placeholder="mis. seorang anak" />
          </div>
          <div>
            <label className={labelCls}>Aksi / visual</label>
            <div className="mt-0.5 flex gap-1.5">
              <input
                value={action}
                onChange={(e) => setAction(e.target.value)}
                className={field}
                placeholder={suggestion.action}
              />
              <button
                onClick={() => {
                  setAction(suggestion.action);
                  setSetting(suggestion.setting);
                  if (!subject) setSubject(slide.title || "");
                }}
                className="shrink-0 rounded-lg border border-white/10 px-2 text-[10px] text-slate-300 hover:border-brand-500/40 hover:text-brand-200"
                title="Isi dari judul slide"
              >
                <Sparkles size={11} />
              </button>
            </div>
          </div>
          <div>
            <label className={labelCls}>Latar</label>
            <input value={setting} onChange={(e) => setSetting(e.target.value)} className={clsx(field, "mt-0.5")} placeholder={suggestion.setting} />
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <label className={labelCls}>Gaya</label>
              <select value={styleId} onChange={(e) => setStyleId(e.target.value)} className={clsx(field, "mt-0.5")}>
                {VIDEO_STYLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelCls}>Kamera</label>
              <select value={cameraId} onChange={(e) => setCameraId(e.target.value)} className={clsx(field, "mt-0.5")}>
                {CAMERA_MOVES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div className="mt-2 rounded-lg border border-white/10 bg-ink-950/70 p-2">
          <p className="text-[9px] uppercase tracking-wider text-slate-500">prompt video · {dur} detik · {aspect}</p>
          <p className="mt-1 max-h-24 overflow-y-auto text-[10px] leading-relaxed text-slate-300">{prompt}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <button onClick={() => copy(prompt, "v")} className="btn-ghost !px-2 !py-1 text-[10px]">
              {copied === "v" ? <Check size={10} /> : <Copy size={10} />} {copied === "v" ? "tersalin" : "salin prompt"}
            </button>
            <button onClick={() => copy(imagePrompt, "i")} className="btn-ghost !px-2 !py-1 text-[10px]">
              {copied === "i" ? <Check size={10} /> : <ImagePlus size={10} />} prompt gambar
            </button>
            <button
              onClick={() =>
                onPatch({
                  scene: {
                    index: slide.position,
                    start: 0,
                    durationSec: dur,
                    title: subject || slide.title,
                    action,
                    camera: camera.text,
                    style: style.text,
                    prompt,
                    imagePrompt,
                    narration: slide.notes || undefined,
                  },
                })
              }
              className="btn-ghost !px-2 !py-1 text-[10px] text-brand-200"
            >
              <Clapperboard size={10} /> simpan adegan
            </button>
          </div>
        </div>

        {slide.image_url && (
          <p className="mt-2 rounded-lg border border-white/10 bg-white/[0.02] p-2 text-[10px] leading-relaxed text-slate-400">
            <span className="font-semibold text-slate-200">Image → video:</span> pakai gambar slide ini sebagai frame
            awal. Salin prompt di atas ke generator image-to-video, lalu unggah hasilnya kembali di sini.
          </p>
        )}

        <Link
          href={`/video?slide=${encodeURIComponent(slide.id || "")}&title=${encodeURIComponent(slide.title || "")}`}
          className="mt-2 flex items-center justify-center gap-1.5 rounded-lg border border-brand-500/30 bg-brand-500/10 py-1.5 text-[11px] font-semibold text-brand-200 hover:bg-brand-500/15"
        >
          <Clapperboard size={12} /> Buka storyboard video lengkap <ArrowUpRight size={11} />
        </Link>
      </div>
    </div>
  );
}

/** Ambil frame pertama video sebagai poster (data URL). */
export async function firstFramePoster(url: string): Promise<string | null> {
  if (typeof document === "undefined") return null;
  const v = document.createElement("video");
  v.src = url;
  v.crossOrigin = "anonymous";
  v.muted = true;
  await new Promise<void>((resolve) => {
    const done = () => resolve();
    v.addEventListener("loadeddata", done, { once: true });
    v.addEventListener("error", done, { once: true });
    setTimeout(done, 5000);
  });
  if (!v.videoWidth) return null;
  const c = document.createElement("canvas");
  const w = Math.min(960, v.videoWidth);
  c.width = w;
  c.height = Math.round((w * v.videoHeight) / v.videoWidth);
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(v, 0, 0, c.width, c.height);
  try {
    return c.toDataURL("image/jpeg", 0.86);
  } catch {
    return null;
  }
}

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Gagal membaca berkas"));
    r.readAsDataURL(file);
  });
}
