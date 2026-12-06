"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { SlideCanvas } from "@/components/SlideCanvas";
import { BookPageView } from "@/components/BookPageView";
import { HotspotActivity } from "@/components/HotspotActivity";
import { HotspotOverlay } from "@/components/HotspotOverlay";
import { autoplay } from "@/lib/autorun";
import { preloadBookImages } from "@/lib/book/compose";
import { preloadPixarAvatar } from "@/lib/pixar";
import { neuralStatus } from "@/lib/ttsNeural";
import { Narrator } from "@/lib/speech";
import { recordPresentation } from "@/lib/export";
import { bookToDeck, BOOK_KIND_LABEL, type Book } from "@/lib/book/types";
import { isEarlyLevel } from "@/lib/book/narrate";
import { useToast } from "@/components/ui";
import type { DeckSettings } from "@/lib/types";

/**
 * Pembaca buku: halaman teks di kiri, video pembelajaran halaman itu di kanan.
 *
 * Keputusan desain penting:
 *  - Video tiap halaman adalah slide yang sama dengan `page.slide`, diputar lewat
 *    `autoplay` (mesin yang juga dipakai ekspor). Jadi yang dilihat siswa saat
 *    membaca = yang keluar saat direkam.
 *  - Halaman boleh dibalik manual. Bila "putar otomatis" aktif, buku berpindah
 *    sendiri setelah video halaman selesai.
 *  - Ada dua tautan langsung: unduh halaman ini sebagai gambar, dan rekam
 *    seluruh buku menjadi video (memakai mesin ekspor yang sudah ada).
 */
export function BookReader({
  book,
  onEdit,
  canEdit,
}: {
  book: Book;
  /** buka editor halaman (mode studio) */
  onEdit?: (index: number) => void;
  canEdit?: boolean;
}) {
  const { push } = useToast();
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [talking, setTalking] = useState(false);
  const [muted, setMuted] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [avatarReady, setAvatarReady] = useState(0);
  const [recording, setRecording] = useState<number | null>(null);
  /**
   * Status layanan suara server. "belum" = sedang dicek. Bila layanan tidak
   * hidup DAN peramban tidak punya suara perangkat, pemutaran hanya akan diam;
   * itu harus diberitahukan, bukan dibiarkan terlihat seperti tombol rusak.
   */
  const [voice, setVoice] = useState<"belum" | "neural" | "perangkat" | "mati">("belum");
  const warnedRef = useRef(false);

  const [progress, setProgress] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<ReturnType<typeof autoplay> | null>(null);
  const indexRef = useRef(0);

  // halaman yang disembunyikan editor tidak ditampilkan & tidak dinarasikan
  const shown = useMemo(() => book.pages.map((p, i) => ({ p, i })).filter(({ p }) => !p.hidden), [book.pages]);
  const current = shown[Math.min(index, Math.max(0, shown.length - 1))];
  const page = current?.p ?? book.pages[0];
  const total = shown.length;
  const realIndex = current?.i ?? 0;
  const deck = useMemo(() => shown.map(({ p, i }) => ({ ...p.slide, position: i, duration_sec: p.durationSec })), [shown]);

  const settings: DeckSettings = useMemo(
    () => ({
      language: book.language,
      narrator: !muted,
      captions: true,
      music: false,
      aspect: "16:9",
      ttsEngine: "neural",
      voiceRate: 1,
    }),
    [book.language, muted]
  );

  // cek layanan suara sekali saat buku dibuka
  useEffect(() => {
    let alive = true;
    neuralStatus().then((ok) => {
      if (!alive) return;
      if (ok) setVoice("neural");
      else setVoice(Narrator.isSupported() ? "perangkat" : "mati");
    });
    return () => {
      alive = false;
    };
  }, []);

  // pastikan potret avatar sudah termuat sebelum frame pertama digambar
  useEffect(() => {
    let alive = true;
    preloadPixarAvatar(book.avatar?.preset).then(() => {
      if (alive) setAvatarReady((v) => v + 1);
    });
    return () => {
      alive = false;
    };
  }, [book.avatar?.preset]);

  const stop = useCallback(() => {
    handleRef.current?.stop();
    handleRef.current = null;
    setPlaying(false);
    setTalking(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  /** Putar video halaman `i` (satu halaman saja). */
  const playPage = useCallback(
    (i: number) => {
      const cv = canvasRef.current;
      if (!cv) return;
      stop();
      indexRef.current = i;
      cv.width = 1280;
      cv.height = 720;
      // Gambar halaman dimuat lebih dulu: `autoplay` menggambar frame pertama
      // secara sinkron, jadi tanpa ini halaman bergambar tampil kosong (dan
      // gerakan Ken Burns baru mulai setelah setengah video).
      const target = shown[i]?.p;
      if (target) preloadBookImages({ ...book, pages: [target] });
      handleRef.current = autoplay(
        cv,
        {
          slides: [deck[i]],
          theme: book.theme,
          avatar: book.avatar,
          settings,
          projectTitle: book.title,
          loop: false,
          ttsEngine: "neural",
        },
        {
          onTalking: setTalking,
          onSlide: () => setIndex(i),
          onProgress: (p) => setProgress(p),
          onVoice: (info) => {
            if (/gagal|tidak tersedia/i.test(info.name)) {
              setVoice("mati");
              if (!warnedRef.current) {
                warnedRef.current = true;
                push("Suara tidak dapat diputar di peramban ini. Coba Chrome/Edge terbaru, atau tekan Putar sekali lagi.", "err");
              }
            } else if (/perangkat|server suara tidak/i.test(info.name)) {
              setVoice("perangkat");
            } else {
              setVoice("neural");
            }
          },
          onEnd: () => {
            setPlaying(false);
            setTalking(false);
            setProgress(0);
            // lanjut ke halaman berikutnya bila putar otomatis aktif
            if (autoAdvance && indexRef.current < total - 1) {
              const next = indexRef.current + 1;
              setDir(1);
              setIndex(next);
              // beri jeda singkat agar transisi halaman terlihat
              window.setTimeout(() => playPage(next), 350);
            }
          },
        }
      );
      setPlaying(true);
    },
    [autoAdvance, book, deck, push, settings, shown, stop, total]
  );

  // hentikan pemutaran saat halaman diganti manual
  useEffect(() => {
    indexRef.current = index;
  }, [index]);

  useEffect(() => () => stop(), [stop]);

  const goto = useCallback(
    (i: number) => {
      const next = Math.max(0, Math.min(total - 1, i));
      if (next === index) return;
      stop();
      setProgress(0);
      setDir(next > index ? 1 : -1);
      setIndex(next);
    },
    [index, stop, total]
  );

  // halaman berubah dari luar (mis. setelah editor menyimpan) → jaga posisi
  useEffect(() => {
    if (index > total - 1) setIndex(Math.max(0, total - 1));
  }, [index, total]);

  // papan tombol: panah kiri/kanan membalik halaman
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowRight") goto(index + 1);
      if (e.key === "ArrowLeft") goto(index - 1);
      if (e.key === " ") {
        e.preventDefault();
        if (playing) {
          handleRef.current?.toggle();
          setTalking((t) => !t);
        } else playPage(index);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goto, index, playPage, playing]);



  /** Unduh halaman ini sebagai gambar (untuk dicetak/dibagikan). */
  async function downloadPage() {
    const cv = canvasRef.current;
    if (!cv) return;
    try {
      // gambar satu frame tanpa animasi agar hasilnya bersih
      const off = document.createElement("canvas");
      off.width = 1600;
      off.height = 900;
      const { SlideRenderer } = await import("@/lib/renderer");
      const { animateState } = await import("@/lib/avatar");
      new SlideRenderer().drawSlide(
        off.getContext("2d")!,
        page.slide,
        {
          theme: book.theme,
          avatar: book.avatar,
          settings: { captions: true, narrator: true },
          time: 1.2,
          progress: 0.4,
          state: animateState(1.2, { talking: false }) as any,
          narration: page.narration,
          slideIndex: realIndex,
          slideTotal: book.pages.length,
          projectTitle: book.title,
        },
        1600,
        900
      );
      const url = off.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `${book.title.replace(/[^\w-]+/g, "-").toLowerCase()}-halaman-${realIndex + 1}.png`;
      a.click();
      push(`Halaman ${index + 1} diunduh.`, "ok");
    } catch {
      push("Gagal mengunduh halaman.", "err");
    }
  }

  /** Rekam seluruh buku menjadi video memakai mesin ekspor yang sama. */
  async function recordBook() {
    if (recording !== null) return;
    setRecording(0);
    try {
      await recordPresentation({
        slides: deck,
        theme: book.theme,
        avatar: book.avatar,
        settings: { ...settings, narrator: true, ttsEngine: "neural" },
        projectTitle: book.title,
        fps: 30,
        onProgress: (p) => setRecording(p),
        onDone: (blob, ext) => {
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `${book.title.replace(/[^\w-]+/g, "-").toLowerCase()}.${ext}`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 4000);
          push("Video buku selesai direkam.", "ok");
        },
        onError: (e) => push(e.message || "Perekaman gagal.", "err"),
      });
    } catch (e: any) {
      push(e?.message || "Perekaman gagal.", "err");
    } finally {
      setRecording(null);
    }
  }

  return (
    <div
      className={clsx(
        "flex flex-col gap-3",
        fullscreen && "fixed inset-0 z-[80] overflow-auto bg-ink-950 p-4"
      )}
    >
      {/* bilah alat */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={() => goto(index - 1)}
            disabled={index === 0}
            className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5 disabled:opacity-30"
            aria-label="Halaman sebelumnya"
          >
            <ChevronLeft size={16} />
          </button>
          <button
            onClick={() => (playing ? (handleRef.current?.toggle(), setTalking((t) => !t)) : playPage(index))}
            className="rounded-lg bg-brand-500 px-3 py-2 text-xs font-semibold text-white"
          >
            {playing ? <Pause size={14} className="inline" /> : <Play size={14} className="inline" />}
            <span className="ml-1.5">{playing ? "Jeda" : "Putar video halaman"}</span>
          </button>
          <button
            onClick={() => goto(index + 1)}
            disabled={index === total - 1}
            className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5 disabled:opacity-30"
            aria-label="Halaman berikutnya"
          >
            <ChevronRight size={16} />
          </button>
          {playing && (
            <button
              onClick={() => stop()}
              className="rounded-lg border border-white/10 px-2.5 py-2 text-xs text-slate-300 hover:bg-white/5"
            >
              <RotateCcw size={14} className="inline" />
            </button>
          )}
        </div>

        <label className="flex items-center gap-1.5 rounded-lg border border-white/10 px-2 py-1.5 text-[11px] text-slate-300">
          <input
            type="checkbox"
            checked={autoAdvance}
            onChange={(e) => setAutoAdvance(e.target.checked)}
            className="accent-brand-500"
          />
          lanjut otomatis
        </label>

        <button
          onClick={() => {
            stop();
            setMuted((m) => !m);
          }}
          className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5"
          title={muted ? "Nyalakan suara" : "Senyapkan suara"}
        >
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>

        <div className="ml-auto flex items-center gap-2">
          <span className="text-[11px] text-slate-500">
            halaman {index + 1} / {total}
          </span>
          {canEdit && onEdit && (
            <button
              onClick={() => onEdit(realIndex)}
              className="rounded-lg border border-brand-500/40 bg-brand-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-brand-200 hover:bg-brand-500/20"
            >
              Sunting halaman
            </button>
          )}
          <button
            onClick={downloadPage}
            className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/5"
          >
            <Download size={13} className="inline" /> <span className="ml-1">Halaman</span>
          </button>
          <button
            onClick={recordBook}
            disabled={recording !== null}
            className="rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/5 disabled:opacity-50"
          >
            {recording !== null ? `Merekam ${Math.round(recording)}%` : "Rekam buku"}
          </button>
          <button
            onClick={() => setFullscreen((f) => !f)}
            className="rounded-lg border border-white/10 p-2 text-slate-300 hover:bg-white/5"
            title="Layar penuh"
          >
            {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
        </div>
      </div>

      {/* halaman + video */}
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="relative overflow-hidden rounded-2xl border border-white/10">
          {/*
            Halaman teks diberi tinggi minimum (bukan h-full): di layar sempit
            halaman lebih tinggi daripada kolom video, dan dengan h-full isinya
            terpotong oleh bingkai yang tinggi-nya ikut kolom.
          */}
          <div
            key={page.id}
            className={clsx(
              "min-h-[440px]",
              dir === 1 ? "animate-pageflip-next" : "animate-pageflip-prev"
            )}
          >
            <BookPageView book={book} page={page} pageNo={index + 1} total={total} />
          </div>
          {/* latihan singkat dari titik sentuh halaman (bila ada) */}
          {page.image?.url && page.hotspots?.length ? (
            <div className="border-t border-white/10 bg-ink-900/40 p-2">
              <HotspotActivity
                pageId={page.id}
                url={page.image.url}
                caption={page.image.caption}
                hotspots={page.hotspots}
                accent={book.theme.accent || "#12cf90"}
                lang={book.language}
                early={isEarlyLevel(book.level)}
              />
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-ink-950/60 p-2">
          <div className="relative overflow-hidden rounded-xl bg-black">
            {/* bilah kemajuan video halaman ini */}
            {playing && (
              <div className="absolute inset-x-0 top-0 z-10 h-1 bg-black/40">
                <div
                  className="h-full transition-[width] duration-200"
                  style={{ width: `${Math.round(progress * 100)}%`, background: book.theme.accent }}
                />
              </div>
            )}
            <SlideCanvas
              slide={page.slide}
              theme={book.theme}
              avatar={book.avatar}
              index={realIndex}
              total={book.pages.length}
              projectTitle={book.title}
              narration={playing ? page.narration : undefined}
              captions={playing}
              talking={talking}
              width={640}
              className="w-full"
              avatarReady={avatarReady}
            />
            {/* overlay canvas tempat autoplay menggambar saat diputar */}
            <canvas
              ref={canvasRef}
              className={clsx("absolute inset-0 h-full w-full", playing ? "block" : "hidden")}
            />
            {/* titik sentuh tetap bisa diklik saat video diputar */}
            {page.image?.url && page.hotspots?.length ? (
              <HotspotOverlay
                url={page.image.url}
                hotspots={page.hotspots}
                accent={book.theme.accent || "#12cf90"}
                lang={book.language}
                speak={!muted}
              />
            ) : null}
            {!playing && (
              <button
                onClick={() => playPage(index)}
                className="absolute inset-0 flex items-center justify-center bg-black/40 text-white transition hover:bg-black/25"
                aria-label="Putar video halaman ini"
              >
                <span className="flex items-center gap-2 rounded-full bg-white/15 px-4 py-2 text-xs font-semibold backdrop-blur">
                  <Play size={16} /> Tonton video halaman {index + 1}
                </span>
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 px-2 pb-1 text-[11px] leading-relaxed text-slate-500">
            <span>
              {BOOK_KIND_LABEL[page.kind]} · durasi video ±{page.durationSec}s ·{" "}
              {book.avatar?.name || "narator"} membacakan naskah halaman ini
            </span>
            {!!page.hotspots?.length && (
              <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[10px] font-semibold text-brand-200">
                {page.hotspots.length} bagian bisa disentuh
              </span>
            )}
            <span
              className={clsx(
                "chip !px-2 !py-0.5",
                voice === "neural" && "border-brand-500/30 text-brand-200",
                voice === "perangkat" && "border-amber-400/30 text-amber-200",
                voice === "mati" && "border-rose-500/30 text-rose-200"
              )}
              title={
                voice === "neural"
                  ? "Suara dewasa dari layanan suara server"
                  : voice === "perangkat"
                    ? "Server suara tidak terjangkau — memakai suara bawaan peramban"
                    : "Suara tidak tersedia"
              }
            >
              <Volume2 size={11} />
              {voice === "belum"
                ? "memeriksa suara…"
                : voice === "neural"
                  ? "suara neural"
                  : voice === "perangkat"
                    ? "suara perangkat"
                    : "suara mati"}
            </span>
            <button
              onClick={() => playPage(index)}
              className="rounded-md border border-white/10 px-2 py-0.5 text-[10px] text-slate-300 hover:bg-white/5"
              title="Putar narasi halaman ini (uji dengar)"
            >
              uji dengar
            </button>
          </div>
        </div>
      </div>

      {/* pemilih halaman */}
      <div className="flex flex-wrap gap-1.5">
        {shown.map(({ p, i }, vi) => (
          <button
            key={p.id}
            onClick={() => goto(vi)}
            title={`${vi + 1}. ${p.title}`}
            className={clsx(
              "h-7 min-w-7 rounded-md border px-1.5 text-[10px] font-semibold transition",
              vi === index
                ? "border-transparent text-ink-950"
                : p.kind === "latihan"
                  ? "border-white/10 bg-white/[0.06] text-slate-300 hover:bg-white/10"
                  : "border-white/10 text-slate-400 hover:bg-white/5"
            )}
            style={vi === index ? { background: book.theme.accent } : undefined}
          >
            {vi + 1}
          </button>
        ))}
        {book.pages.some((p) => p.hidden) && (
          <span className="self-center pl-1 text-[10px] text-slate-500">
            {book.pages.length - shown.length} halaman disembunyikan
          </span>
        )}
      </div>
    </div>
  );
}
