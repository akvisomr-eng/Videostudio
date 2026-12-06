"use client";

/**
 * Aktivitas "temukan bagian" dari titik sentuh halaman.
 *
 * Guru sudah menandai bagian-bagian gambar (apel, daun, huruf A). Aktivitas ini
 * mengubah tanda itu menjadi latihan yang bisa dikerjakan siswa tanpa menyiapkan
 * apa pun lagi: sistem menyebut satu nama, siswa menyentuh area yang benar,
 * lalu mendapat umpan balik. Untuk jenjang awal, nama bagian juga diucapkan.
 *
 * Tanpa hotspot, komponen ini tidak dirender (tidak ada tombol kosong).
 */

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { CheckCircle2, RotateCcw, Sparkles, Target, XCircle } from "lucide-react";
import { BookHotspotImage } from "@/components/BookHotspotImage";
import type { Hotspot } from "@/lib/book/hotspot";
import { Narrator } from "@/lib/speech";

export function HotspotActivity({
  pageId,
  url,
  caption,
  hotspots,
  accent,
  lang,
  early,
}: {
  pageId: string;
  url: string;
  caption?: string;
  hotspots?: Hotspot[];
  accent: string;
  lang: "id" | "en";
  /** jenjang awal: setiap instruksi diucapkan */
  early?: boolean;
}) {
  const list = useMemo(() => hotspots || [], [hotspots]);
  const [found, setFound] = useState<string[]>([]);
  const [wrong, setWrong] = useState<string | null>(null);
  const [speak, setSpeak] = useState(false);

  // halaman berganti → aktivitas mulai dari awal
  useEffect(() => {
    setFound([]);
    setWrong(null);
  }, [pageId]);

  const target = list.find((h) => !found.includes(h.id));
  const done = list.length > 0 && !target;

  useEffect(() => {
    if (!early || !target) return;
    try {
      new Narrator({ lang, rate: 0.95 }).speak(
        lang === "id" ? `Sentuh ${target.label}` : `Touch the ${target.label}`,
        {}
      );
    } catch {
      /* suara perangkat tidak tersedia — teks tetap tampil */
    }
    // sengaja hanya bergantung pada target, bukan seluruh daftar
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id, early, lang]);

  if (!list.length) return null;

  function onActivate(h: Hotspot) {
    if (h.id === target?.id) {
      setFound((f) => [...f, h.id]);
      setWrong(null);
    } else {
      setWrong(h.id);
    }
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-ink-900/70 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Target size={14} style={{ color: accent }} /> Aktivitas: temukan bagian
        </p>
        <p className="text-[10px] text-slate-400">
          {found.length}/{list.length} ditemukan
        </p>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            onClick={() => setSpeak((v) => !v)}
            className={clsx("btn-ghost !px-2 !py-1 text-[10px]", speak && "!text-brand-200")}
            title="Ucapkan nama bagian saat disentuh"
          >
            <Sparkles size={11} /> {speak ? "suara aktif" : "suara mati"}
          </button>
          <button
            onClick={() => {
              setFound([]);
              setWrong(null);
            }}
            className="btn-ghost !px-2 !py-1 text-[10px]"
          >
            <RotateCcw size={11} /> ulang
          </button>
        </div>
      </div>

      <p className="mt-1.5 text-[12px] text-slate-200">
        {done ? (
          <span className="flex items-center gap-1.5 font-semibold text-emerald-300">
            <CheckCircle2 size={13} /> Semua bagian sudah ditemukan. Hebat!
          </span>
        ) : (
          <>
            Sentuh <span className="font-semibold" style={{ color: accent }}>{target?.label}</span> pada gambar.
          </>
        )}
      </p>
      {wrong && (
        <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-300">
          <XCircle size={11} /> Itu {list.find((h) => h.id === wrong)?.label || "bagian lain"}. Coba lagi.
        </p>
      )}

      <div className="mt-2">
        <BookHotspotImage
          url={url}
          caption={caption}
          hotspots={list}
          accent={accent}
          lang={lang}
          speak={speak}
          onActivate={onActivate}
        />
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {list.map((h) => (
          <span
            key={h.id}
            className={clsx(
              "rounded-full px-2 py-0.5 text-[10px]",
              found.includes(h.id) ? "bg-emerald-500/15 text-emerald-200" : "bg-white/5 text-slate-400"
            )}
          >
            {found.includes(h.id) ? "✓ " : ""}
            {h.label}
          </span>
        ))}
      </div>
    </div>
  );
}
