"use client";

/**
 * Lapisan titik sentuh di atas VIDEO halaman (kanvas pemutar).
 *
 * Buku yang sedang diputar tetap bisa disentuh: siswa menekan apel pada video
 * dan potongan gambar itu beranimasi di atas kanvas — video tidak berhenti,
 * narasi tidak terputus. Kalimat `say` (bila diisi guru) diucapkan sekali.
 *
 * Geometri memakai persen terhadap kanvas, jadi tetap pas di layar kecil
 * maupun layar penuh.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { hotspotFrame, DEFAULT_HOTSPOT_MS, type Hotspot } from "@/lib/book/hotspot";
import { Narrator } from "@/lib/speech";

export function HotspotOverlay({
  url,
  hotspots,
  accent,
  lang,
  speak = true,
  className,
}: {
  url?: string;
  hotspots?: Hotspot[];
  accent: string;
  lang: "id" | "en";
  /** ucapkan `say` saat disentuh */
  speak?: boolean;
  className?: string;
}) {
  const [live, setLive] = useState<{ index: number; at: number } | null>(null);
  const [, force] = useState(0);
  const raf = useRef(0);
  const narrator = useRef<Narrator | null>(null);

  useEffect(() => {
    if (!live) return;
    const step = () => {
      force((n) => n + 1);
      const dur = (hotspots?.[live.index]?.ms || DEFAULT_HOTSPOT_MS) + 850;
      if (performance.now() - live.at > dur) {
        setLive(null);
        return;
      }
      raf.current = requestAnimationFrame(step);
    };
    raf.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf.current);
  }, [live, hotspots]);

  const activate = useCallback(
    (index: number) => {
      const h = hotspots?.[index];
      if (!h) return;
      setLive({ index, at: performance.now() });
      if (speak && h.say?.trim()) {
        try {
          narrator.current = narrator.current || new Narrator({ lang, rate: 0.98 });
          narrator.current.speak(h.say, {});
        } catch {
          /* tanpa suara pun animasi jalan */
        }
      }
    },
    [hotspots, lang, speak]
  );

  if (!hotspots?.length || !url) return null;
  const active = live ? hotspots[live.index] : null;
  const frame = active ? hotspotFrame(active.effect, performance.now() - live!.at, active.ms || DEFAULT_HOTSPOT_MS) : null;

  return (
    // pembungkus tidak menangkap klik (tombol putar/jeda tetap bisa ditekan),
    // hanya tombol titik sentuh yang aktif
    <div className={clsx("pointer-events-none absolute inset-0", className)}>
      {active && frame && (
        // potongan gambar yang beranimasi, dipotong bulat di area titik sentuh
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            clipPath: `circle(${(active.size / 2) * Math.max(1, frame.scale)}% at ${active.x}% ${active.y}%)`,
            transform: `translate(${frame.dx / 6}%, ${frame.dy / 4}%) rotate(${frame.rotate}deg) scale(${frame.scale})`,
            transformOrigin: `${active.x}% ${active.y}%`,
            willChange: "transform",
          }}
          aria-hidden
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={url} alt="" className="h-full w-full object-contain" draggable={false} />
          {frame.glow > 0.02 && (
            <div
              className="absolute inset-0"
              style={{
                background: `radial-gradient(circle at ${active.x}% ${active.y}%, ${accent}, transparent 42%)`,
                opacity: frame.glow * 0.5,
                mixBlendMode: "screen",
              }}
            />
          )}
        </div>
      )}

      {hotspots.map((h, i) => (
        <button
          key={h.id}
          onClick={() => activate(i)}
          aria-label={`Sentuh ${h.label}`}
          title={h.label}
          className={clsx(
            "pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 transition",
            live?.index === i ? "border-white/80" : "border-white/20 hover:border-white/60"
          )}
          style={{
            left: `${h.x}%`,
            top: `${h.y}%`,
            width: `${h.size}%`,
            height: `${h.size}%`,
            boxShadow: live?.index === i ? `0 0 0 5px ${accent}33` : undefined,
          }}
        />
      ))}
    </div>
  );
}
