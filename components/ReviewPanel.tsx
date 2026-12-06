"use client";

/**
 * Panel tinjauan kualitas sebelum ekspor.
 *
 * Dipasang di Studio. Dua keputusan penting:
 *  - tidak ada yang diubah otomatis; setiap temuan hanya *menunjuk* slide;
 *  - pemeriksaan berjalan lokal (lib/review.ts), jadi hasilnya bisa diuji dan
 *    tetap tersedia tanpa jaringan.
 */

import { useMemo, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, ChevronRight, Info, ShieldCheck, X } from "lucide-react";
import { reviewSlides } from "@/lib/review";
import type { Slide } from "@/lib/types";

export function ReviewPanel({
  slides,
  narrations,
  onJump,
  onClose,
}: {
  slides: Slide[];
  narrations: string[];
  onJump: (index: number) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<"semua" | "error" | "warn" | "info">("semua");
  const report = useMemo(() => reviewSlides(slides, narrations), [slides, narrations]);
  const shown = report.findings.filter((f) => filter === "semua" || f.severity === filter);
  const tone =
    report.score >= 90 ? "text-brand-300" : report.score >= 70 ? "text-amber-300" : "text-rose-300";

  return (
    <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/60 p-3 backdrop-blur-sm sm:items-center">
      <div className="w-full max-w-2xl rounded-2xl border border-white/12 bg-ink-900 shadow-2xl">
        <header className="flex items-center gap-2 border-b border-white/8 px-4 py-3">
          <ShieldCheck size={16} className="text-brand-300" />
          <h2 className="text-sm font-semibold text-white">Tinjauan kualitas</h2>
          <span className={clsx("text-xs font-bold", tone)}>{report.score}/100</span>
          <span className="text-[11px] text-slate-500">
            {slides.length} slide · {Math.floor(report.totalSec / 60)}m {report.totalSec % 60}d · {report.words} kata
          </span>
          <button onClick={onClose} className="ml-auto rounded-lg border border-white/10 p-1 text-slate-300">
            <X size={14} />
          </button>
        </header>

        <div className="flex gap-1 border-b border-white/8 px-3 py-2">
          {(["semua", "error", "warn", "info"] as const).map((k) => (
            <button
              key={k}
              onClick={() => setFilter(k)}
              className={clsx(
                "rounded-md px-2 py-1 text-[11px] capitalize",
                filter === k ? "bg-white/10 text-white" : "text-slate-400 hover:bg-white/5"
              )}
            >
              {k === "semua" ? "Semua" : k === "error" ? "Harus diperbaiki" : k === "warn" ? "Saran" : "Info"}
              <span className="ml-1 text-slate-500">
                {k === "semua"
                  ? report.findings.length
                  : k === "error"
                    ? report.counts.error
                    : k === "warn"
                      ? report.counts.warn
                      : report.counts.info}
              </span>
            </button>
          ))}
        </div>

        <div className="max-h-[52vh] overflow-y-auto p-2">
          {!shown.length && (
            <p className="flex items-center gap-2 px-3 py-8 text-sm text-slate-300">
              <CheckCircle2 size={16} className="text-brand-400" /> Tidak ada temuan di kategori ini.
            </p>
          )}
          {shown.map((f, i) => (
            <button
              key={`${f.slide}-${f.code}-${i}`}
              onClick={() => onJump(f.slide)}
              className="mb-1 flex w-full items-start gap-2 rounded-xl border border-white/8 bg-white/[0.02] px-3 py-2 text-left hover:bg-white/[0.05]"
            >
              {f.severity === "error" ? (
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-rose-300" />
              ) : f.severity === "warn" ? (
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-300" />
              ) : (
                <Info size={14} className="mt-0.5 shrink-0 text-slate-400" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-[11px] font-semibold text-slate-200">
                  Slide {f.slide + 1} · {f.message}
                </span>
                {f.fix && <span className="block text-[11px] text-slate-400">{f.fix}</span>}
              </span>
              <ChevronRight size={13} className="mt-0.5 shrink-0 text-slate-500" />
            </button>
          ))}
        </div>

        <footer className="border-t border-white/8 px-4 py-2 text-[11px] text-slate-500">
          Pemeriksaan berjalan di perangkat Anda. Tidak ada yang diubah otomatis — klik temuan untuk
          membuka slide-nya.
        </footer>
      </div>
    </div>
  );
}
