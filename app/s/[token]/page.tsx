"use client";

import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Clapperboard, Link2Off, Loader2, Pause, Play, Square } from "lucide-react";
import Link from "next/link";
import { SlideCanvas } from "@/components/SlideCanvas";
import { autoplay } from "@/lib/autorun";
import { getSharedDeck } from "@/lib/store";
import { supabaseBrowser } from "@/lib/supabase/client";
import { aspectSize, type Project, type Slide } from "@/lib/types";
import { pauseAllVideos } from "@/lib/video";

export default function SharePage() {
  const { token } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [project, setProject] = useState<Project | null>(null);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [talking, setTalking] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handle = useRef<any>(null);

  // saat pindah slide / mulai memutar, hentikan video yang sedang berjalan
  // supaya tidak ada dua suara bersamaan
  useEffect(() => {
    pauseAllVideos();
  }, [active, playing]);

  useEffect(() => {
    (async () => {
      try {
        if (!token) return;
        const data = await getSharedDeck(String(token));
        if (!data) {
          setErr("Tautan tidak ditemukan atau sudah kedaluwarsa.");
          return;
        }
        setProject(data.project);
        setSlides(data.slides);
        // catat kunjungan
        try {
          await supabaseBrowser()
            .from("deck_views")
            .insert({ share_token: String(token), project_id: data.project.id, viewer_label: navigator.language });
        } catch {}
      } catch (e: any) {
        setErr(e?.message || "Gagal memuat presentasi.");
      } finally {
        setLoading(false);
      }
    })();
  }, [token]);

  const startPlay = useCallback(() => {
    if (!slides.length) return;
    if (playing) {
      // jeda / lanjutkan tanpa kehilangan posisi slide
      if (handle.current?.toggle) {
        handle.current.toggle();
        setTalking(handle.current.paused ? false : true);
      } else {
        handle.current?.stop();
        handle.current = null;
        setPlaying(false);
        setTalking(false);
      }
      return;
    }
    setPlaying(true);
  }, [slides.length, playing]);

  useEffect(() => {
    if (!playing || !project) return;
    const cv = canvasRef.current;
    if (!cv) return;
    const a = aspectSize(project.settings?.aspect || "16:9");
    cv.width = 1280;
    cv.height = Math.round((1280 * a.h) / a.w);
    handle.current = autoplay(
      cv,
      {
        slides,
        theme: project.theme,
        avatar: project.avatar,
        settings: project.settings,
        projectTitle: project.title,
        loop: false,
      },
      {
        onSlide: setActive,
        onTalking: setTalking,
        onEnd: () => {
          setPlaying(false);
          setTalking(false);
        },
      }
    );
    return () => {
      handle.current?.stop();
      handle.current = null;
    };
  }, [playing, project, slides]);

  useEffect(() => () => handle.current?.stop(), []);

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-ink-950 text-slate-400">
        <span className="flex items-center gap-3 text-sm">
          <Loader2 className="animate-spin" size={16} /> Memuat presentasi…
        </span>
      </div>
    );
  }

  if (err || !project) {
    return (
      <div className="grid min-h-screen place-items-center bg-ink-950 px-6">
        <div className="card max-w-md p-10 text-center">
          <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-rose-500/10 text-rose-300">
            <Link2Off size={24} />
          </div>
          <h1 className="text-lg font-bold text-white">Presentasi tidak tersedia</h1>
          <p className="mt-2 text-sm text-slate-400">{err}</p>
          <Link href="/" className="btn-primary mt-6">
            Buka Videostudio
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink-950">
      <header className="flex items-center gap-3 border-b border-white/8 px-5 py-3">
        <div className="grid h-8 w-8 place-items-center rounded-lg bg-brand-500/15 ring-1 ring-brand-500/30">
          <Clapperboard size={15} className="text-brand-300" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-white">{project.title}</p>
          <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">
            {slides.length} slide · diputar lewat tautan publik
          </p>
        </div>
        <Link href="/studio?demo=1" className="btn-ghost !py-2 text-xs">
          Buat punyamu
        </Link>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6">
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl">
          {playing ? (
            <canvas ref={canvasRef} className="block w-full" />
          ) : (
            slides[active] && (
              <SlideCanvas
                slide={slides[active]}
                theme={project.theme}
                avatar={project.avatar}
                index={active}
                total={slides.length}
                projectTitle={project.title}
                progress={0.8}
                time={Date.now() / 1000}
                talking={talking}
                captions={project.settings?.captions}
                narration={slides[active].notes || undefined}
                width={1100}
                className="block w-full"
              />
            )
          )}
        </div>

        {/* video slide dengan suara: pemutar sendiri agar penonton mendengar
            audionya (kanvas selalu bisu, sama seperti saat direkam) */}
        {!playing && slides[active]?.video &&
          (slides[active].video!.kind === "youtube" || slides[active].video!.kind === "vimeo") && (
            <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-black">
              <iframe
                src={
                  slides[active].video!.kind === "youtube"
                    ? `https://www.youtube-nocookie.com/embed/${slides[active].video!.providerId}?rel=0`
                    : `https://player.vimeo.com/video/${slides[active].video!.providerId}`
                }
                className="aspect-video w-full"
                allow="accelerometer; clipboard-write; encrypted-media; picture-in-picture"
                title={slides[active].video!.label || "Video slide"}
              />
            </div>
          )}
        {!playing && slides[active]?.video && slides[active].video!.kind !== "youtube" && slides[active].video!.kind !== "vimeo" && (
          <div className="mt-3 overflow-hidden rounded-xl border border-white/10 bg-black">
            <video
              src={slides[active].video!.url}
              poster={slides[active].video!.poster || undefined}
              controls
              playsInline
              className="w-full"
            />
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <button onClick={() => setActive(Math.max(0, active - 1))} className="btn-ghost !px-2.5 !py-2">
              <ArrowLeft size={15} />
            </button>
            <span className="rounded-lg bg-white/5 px-3 py-2 text-xs font-semibold text-slate-300">
              {active + 1} / {slides.length}
            </span>
            <button
              onClick={() => setActive(Math.min(slides.length - 1, active + 1))}
              className="btn-ghost !px-2.5 !py-2"
            >
              <ArrowRight size={15} />
            </button>
          </div>
          {playing && (
            <button
              onClick={() => {
                handle.current?.stop();
                handle.current = null;
                setPlaying(false);
                setTalking(false);
              }}
              className="btn-ghost !py-2 text-xs"
            >
              <Square size={13} /> Berhenti
            </button>
          )}
          <button onClick={startPlay} className="btn-primary !py-2 text-xs">
            {playing ? <Pause size={14} /> : <Play size={14} />} {playing ? "Jeda" : "Putar otomatis"}
          </button>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {slides.map((s, i) => (
            <button
              key={s.id || i}
              onClick={() => {
                handle.current?.stop();
                setPlaying(false);
                setActive(i);
              }}
              className={`rounded-lg border p-2 text-left transition ${
                active === i ? "border-brand-500/60 bg-brand-500/10" : "border-white/8 hover:border-white/20"
              }`}
            >
              <p className="text-[9px] font-bold text-slate-500">{String(i + 1).padStart(2, "0")}</p>
              <p className="line-clamp-2 text-[10px] text-slate-300">{s.title}</p>
            </button>
          ))}
        </div>
      </main>
    </div>
  );
}
