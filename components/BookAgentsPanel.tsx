"use client";

/**
 * Panel multi-agen buku.
 *
 * Panel ini BUKAN label: setiap agen benar-benar bekerja saat panel dibuka —
 * menulis ulang naskah yang usang, memecah halaman padat pada batas poin/soal,
 * menghitung durasi bicara, menyelaraskan durasi halaman, lalu memeriksa hasilnya.
 *
 * Aturan proyek: agen tidak pernah mengubah buku diam-diam. Panel menampilkan
 * temuan beserta tombol terapkan; guru yang memutuskan.
 */

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Bot, Check, Info, ShieldAlert, Sparkles, TriangleAlert, Wand2, X } from "lucide-react";
import { runBookAgents, findingCounts, bookChanges, type BookAgentId, type BookFinding } from "@/lib/agents/book";
import type { Book } from "@/lib/book/types";

const AGENT_INFO: Record<BookAgentId, { label: string; job: string }> = {
  "naskah-buku": { label: "Naskah", job: "menulis naskah dari isi halaman" },
  scene: { label: "Scene", job: "memecah halaman padat pada batas poin/soal" },
  "suara-buku": { label: "Suara", job: "menghitung durasi bicara tiap naskah" },
  sinkron: { label: "Sinkron", job: "menyelaraskan durasi halaman + jeda" },
  interaktif: { label: "Interaktif", job: "menyiapkan titik sentuh & waktu animasinya" },
  "penjaga-buku": { label: "Penjaga", job: "memeriksa teks/suara/video terpotong" },
};

const SEVERITY = {
  masalah: { icon: ShieldAlert, cls: "border-rose-400/30 bg-rose-400/5 text-rose-100", chip: "bg-rose-500/20 text-rose-200" },
  peringatan: { icon: TriangleAlert, cls: "border-amber-400/30 bg-amber-400/5 text-amber-100", chip: "bg-amber-500/20 text-amber-200" },
  info: { icon: Info, cls: "border-sky-400/25 bg-sky-400/5 text-sky-100", chip: "bg-sky-500/20 text-sky-200" },
} as const;

export function BookAgentsPanel({
  book,
  onApply,
  onClose,
}: {
  book: Book;
  onApply: (next: Book) => void;
  onClose: () => void;
}) {
  const [applied, setApplied] = useState(0);
  const [touched, setTouched] = useState<Book | null>(null);
  const work = touched ?? book;
  const result = useMemo(() => runBookAgents(work), [work]);
  const counts = findingCounts(result.findings);
  const delta = useMemo(() => bookChanges(work, result.book), [work, result.book]);

  /** Terapkan satu temuan pada buku kerja, lalu jalankan ulang agen. */
  function applyFix(f: BookFinding) {
    if (!f.fix) return;
    const next = f.fix(work);
    setTouched(next);
    setApplied((n) => n + 1);
    onApply(next);
  }

  function applyAll() {
    let next = work;
    for (const f of result.findings) if (f.fix) next = f.fix(next);
    setTouched(next);
    setApplied((n) => n + result.findings.filter((f) => f.fix).length);
    onApply(next);
  }

  return (
    <div className="rounded-2xl border border-brand-500/25 bg-ink-900/80 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-white">
          <Bot size={14} className="text-brand-300" /> Agen buku
        </p>
        <p className="text-[10px] text-slate-400">
          {result.stats.before} → {result.stats.pages} halaman · {result.stats.splits} scene baru ·{" "}
          {result.stats.totalSec}s video · {result.stats.words} kata
        </p>
        <div className="ml-auto flex items-center gap-1.5">
          {counts.fixable > 0 && (
            <button onClick={applyAll} className="btn-primary !px-2.5 !py-1.5 text-[11px]">
              <Wand2 size={12} /> Terapkan {counts.fixable} perbaikan
            </button>
          )}
          <button onClick={onClose} className="btn-ghost !px-2 !py-1.5 text-[11px]" title="Tutup panel">
            <X size={13} />
          </button>
        </div>
      </div>

      {/* alur kerja tiap agen */}
      <div className="mt-2 grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
        {result.log.map((l, i) => (
          <div key={i} className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5">
            <p className="text-[10px] font-semibold text-brand-300">{AGENT_INFO[l.agent]?.label || l.agent}</p>
            <p className="text-[10px] leading-relaxed text-slate-300">{l.message}</p>
            {l.detail && <p className="text-[9px] text-slate-500">{l.detail}</p>}
          </div>
        ))}
      </div>

      {/* ringkasan */}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[10px]">
        <span className="rounded-full bg-rose-500/15 px-2 py-0.5 text-rose-200">{counts.masalah} masalah</span>
        <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-200">{counts.peringatan} peringatan</span>
        <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-sky-200">{counts.info} info</span>
        {applied > 0 && (
          <span className="flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-200">
            <Check size={10} /> {applied} diterapkan
          </span>
        )}
        {delta.changed > 0 && (
          <button
            onClick={() => {
              setTouched(result.book);
              onApply(result.book);
              setApplied((n) => n + 1);
            }}
            className="ml-auto btn-ghost !px-2.5 !py-1 text-[10px]"
            title={delta.detail.join("\n")}
          >
            <Sparkles size={11} /> Pakai {delta.changed} perubahan agen
          </button>
        )}
      </div>

      {/* temuan */}
      <div className="mt-2 max-h-64 space-y-1.5 overflow-y-auto pr-1">
        {result.findings.length === 0 && (
          <p className="rounded-lg border border-emerald-400/25 bg-emerald-400/5 px-2 py-2 text-[11px] text-emerald-100">
            Semua halaman utuh: naskah selesai sebelum halaman berganti, tidak ada kalimat terpotong.
          </p>
        )}
        {result.findings.map((f, i) => {
          const s = SEVERITY[f.severity];
          const Icon = s.icon;
          return (
            <div key={i} className={clsx("flex items-start gap-2 rounded-lg border px-2 py-1.5", s.cls)}>
              <Icon size={12} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] leading-relaxed">{f.message}</p>
                <p className="mt-0.5 text-[9px] uppercase tracking-wide text-white/40">
                  {AGENT_INFO[f.agent]?.label} · halaman {f.pageNo ?? "-"}
                </p>
              </div>
              {f.fix && f.fixLabel && (
                <button onClick={() => applyFix(f)} className="btn-ghost shrink-0 !px-2 !py-1 text-[10px]">
                  {f.fixLabel}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
