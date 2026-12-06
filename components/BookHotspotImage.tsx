"use client";

/**
 * Gambar halaman yang bisa disentuh.
 *
 * Saat siswa menyentuh area hotspot, potongan gambar di sekitar area itu
 * beranimasi (membesar, memantul, berputar, dst). Tekniknya sama dengan yang
 * dipakai renderer video: gambar dasar tetap, lalu satu lapisan tambahan
 * dipotong bulat (clip-path) dan ditransformasi — jadi hanya objek yang
 * disentuh yang bergerak, sisa gambar tidak ikut bergeser.
 *
 * Bila hotspot punya `say`, kalimat itu diucapkan (suara perangkat) sehingga
 * buku juga ramah untuk anak yang belum bisa membaca.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Hand, Sparkles } from "lucide-react";
import { hotspotFrame, DEFAULT_HOTSPOT_MS, type Hotspot } from "@/lib/book/hotspot";
import { Narrator } from "@/lib/speech";

type Live = { index: number; startedAt: number };

export function BookHotspotImage({
  url,
  caption,
  hotspots,
  accent = "#12cf90",
  lang = "id",
  speak = false,
  className,
  onActivate,
}: {
  url: string;
  caption?: string;
  hotspots?: Hotspot[];
  accent?: string;
  lang?: "id" | "en";
  /** ucapkan `say` saat hotspot disentuh */
  speak?: boolean;
  className?: string;
  /** dipanggil setiap hotspot diaktifkan (dipakai untuk menghitung minat siswa) */
  onActivate?: (hotspot: Hotspot, index: number) => void;
}) {
  const [live, setLive] = useState<Live | null>(null);
  const viewport = useRef<HTMLDivElement | null>(null);
  const raf = useRef(0);
  const [tick, setTick] = useState(0);
  const narrator = useRef<Narrator | null>(null);

  const list = useMemo(() => (hotspots || []).filter((h) => h && h.effect !== undefined), [hotspots]);

  // animasi berbasis waktu: satu loop rAF selama ada hotspot aktif
  useEffect(() => {
    if (!live) return;
    const step = () => {
      setTick((t) => t + 1);
      const h = list[live.index];
      const dur = h?.ms || DEFAULT_HOTSPOT_MS;
      if (performance.now() - live.startedAt > dur + 850) {
        setLive(null);
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [live, list]);

  const activate = useCallback(
    (index: number) => {
      const h = list[index];
      if (!h) return;
      setLive({ index, startedAt: performance.now() });
      setTick((t) => t + 1);
      onActivate?.(h, index);
      if (speak && h.say?.trim()) {
        try {
          narrator.current = narrator.current || new Narrator({ lang, rate: 0.98 });
          narrator.current.speak(h.say, {});
        } catch {
          /* suara perangkat tidak tersedia — animasi tetap jalan */
        }
      }
    },
    [lang, list, onActivate, speak]
  );

  const active = live ? list[live.index] : null;
  const frame = active
    ? hotspotFrame(active.effect, performance.now() - live!.startedAt, active.ms || DEFAULT_HOTSPOT_MS)
    : null;

  // `tick` hanya memicu render ulang; nilainya tidak dipakai langsung
  void tick;

  return (
    <div className={clsx("relative overflow-hidden rounded-xl border border-white/10 bg-black/30", className)}>
      <div ref={viewport} className="relative">
        {/* lapisan dasar */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={caption || "ilustrasi halaman"} className="block w-full select-none" draggable={false} />

        {/* lapisan objek yang beranimasi */}
        {active && frame && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              clipPath: `circle(${(active.size / 2) * (frame.scale || 1)}% at ${active.x}% ${active.y}%)`,
              transform: `translate(${frame.dx / 6}%, ${frame.dy / 4}%) rotate(${frame.rotate}deg) scale(${frame.scale})`,
              transformOrigin: `${active.x}% ${active.y}%`,
              transition: "none",
              willChange: "transform",
            }}
            aria-hidden
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" className="block w-full select-none" draggable={false} />
            {frame.glow > 0.02 && (
              <div
                className="absolute inset-0"
                style={{
                  background: `radial-gradient(circle at ${active.x}% ${active.y}%, ${accent}, transparent 40%)`,
                  opacity: frame.glow * 0.55,
                  mixBlendMode: "screen",
                }}
              />
            )}
          </div>
        )}

        {/* area sentuh */}
        {list.map((h, i) => (
          <button
            key={h.id}
            onClick={() => activate(i)}
            aria-label={`Sentuh ${h.label || "gambar"}${h.say ? ` — ${h.say}` : ""}`}
            className={clsx(
              "group absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition",
              live?.index === i ? "border-white/70" : "border-white/25 hover:border-white/60"
            )}
            style={{
              left: `${h.x}%`,
              top: `${h.y}%`,
              width: `${h.size}%`,
              height: `${h.size}%`,
              boxShadow: live?.index === i ? `0 0 0 6px ${accent}33` : undefined,
            }}
            title={h.label}
          >
            <span
              className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold opacity-0 transition group-hover:opacity-100"
              style={{ background: `${accent}22`, color: accent }}
            >
              {h.label}
            </span>
            {live?.index !== i && (
              <span className="absolute inset-0 grid place-items-center">
                <Hand size={14} className="text-white/60" />
              </span>
            )}
          </button>
        ))}
      </div>

      {(caption || list.length > 0) && (
        <div className="flex flex-wrap items-center gap-2 border-t border-white/8 px-2.5 py-1.5">
          {caption && <p className="text-[11px] text-slate-400">{caption}</p>}
          {list.length > 0 && (
            <p className="ml-auto flex items-center gap-1 text-[10px] font-semibold" style={{ color: accent }}>
              <Sparkles size={10} /> {list.length} bagian bisa disentuh
            </p>
          )}
        </div>
      )}
    </div>
  );
}
