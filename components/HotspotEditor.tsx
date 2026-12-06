"use client";

/**
 * Editor titik sentuh (hotspot) halaman buku interaktif.
 *
 * Alur kerja guru — sengaja sesederhana mungkin:
 *  1. klik gambar untuk menaruh area (atau geser titik yang sudah ada);
 *  2. tulis prompt: "apel memantul pelan" → efek + durasi dipilih otomatis;
 *  3. atau pilih template animasi dari daftar (tanpa menulis apa pun);
 *  4. tentukan kapan animasi berjalan di video (opsional, atau "atur otomatis").
 *
 * Pratinjau langsung memakai fungsi animasi yang sama dengan video
 * (`hotspotFrame`), jadi yang dilihat guru = yang direkam.
 */

import { useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Check, Clock, MousePointerClick, Play, Plus, Sparkles, Trash2, Wand2 } from "lucide-react";
import {
  DEFAULT_HOTSPOT_MS,
  HOTSPOT_EFFECTS,
  newHotspotId,
  promptToEffect,
  spreadCues,
  suggestPrompt,
  type Hotspot,
  type HotspotEffect,
} from "@/lib/book/hotspot";
import { BookHotspotImage } from "@/components/BookHotspotImage";

const field =
  "w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-brand-500/60";
const labelCls = "text-[11px] font-semibold uppercase tracking-wide text-slate-400";

export function HotspotEditor({
  imageUrl,
  caption,
  hotspots,
  cues,
  durationSec,
  accent,
  onChange,
}: {
  imageUrl?: string;
  caption?: string;
  hotspots?: Hotspot[];
  cues?: number[];
  durationSec: number;
  accent: string;
  onChange: (patch: { hotspots?: Hotspot[]; hotspotCues?: number[] }) => void;
}) {
  const list = hotspots || [];
  const [sel, setSel] = useState(0);
  const [prompt, setPrompt] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; matched: boolean } | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  // Titik yang sedang digeser disimpan lokal supaya gerakan halus; perubahan
  // baru disimpan ke buku saat jari/mouse dilepas (tidak membanjiri riwayat).
  const [drag, setDrag] = useState<{ index: number; x: number; y: number } | null>(null);

  const current = list[Math.min(sel, Math.max(0, list.length - 1))];

  const commit = (next: Hotspot[], nextCues?: number[]) => {
    onChange({
      hotspots: next.length ? next : undefined,
      // cue lama dipertahankan bila hotspot tidak berubah jumlahnya
      hotspotCues: nextCues ?? (cues?.length === next.length ? cues : undefined),
    });
  };

  const update = (patch: Partial<Hotspot>) => {
    if (!current) return;
    commit(list.map((h, i) => (i === sel ? { ...h, ...patch } : h)));
  };

  function addAt(evt: React.MouseEvent<HTMLDivElement>) {
    if (!imageUrl) return;
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const x = Math.max(0, Math.min(100, ((evt.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((evt.clientY - rect.top) / rect.height) * 100));
    const next: Hotspot = {
      id: newHotspotId(),
      label: caption ? caption.slice(0, 30) : "bagian gambar",
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      size: 26,
      effect: "pop",
      ms: DEFAULT_HOTSPOT_MS,
    };
    const updated = [...list, next];
    setSel(updated.length - 1);
    commit(updated, cues ? [...cues, spreadCues([next], durationSec)[0]] : undefined);
  }

  function remove(index: number) {
    const next = list.filter((_, i) => i !== index);
    setSel(Math.max(0, index - 1));
    commit(
      next,
      cues ? next.map((_, i) => cues[i] ?? spreadCues(next, durationSec)[i]) : undefined
    );
  }

  /** Prompt → efek. Tidak ada panggilan jaringan: aturan & template lokal. */
  function applyPrompt() {
    if (!current) return;
    const res = promptToEffect(prompt);
    update({ effect: res.effect, ms: res.ms });
    setFeedback({
      text: res.matched
        ? `Dipakai: ${HOTSPOT_EFFECTS.find((e) => e.id === res.effect)?.label} · ${res.ms} ms`
        : `Belum ada kata kunci yang cocok — dipakai “Membesar” 900 ms. Coba kata seperti “memantul”, “berputar”, “berkilau”.`,
      matched: res.matched,
    });
  }

  const autoCues = useMemo(() => spreadCues(list, durationSec), [list, durationSec]);

  /** posisi pointer dalam persen terhadap kotak gambar */
  function pct(evt: { clientX: number; clientY: number }) {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return null;
    return {
      x: Math.max(0, Math.min(100, ((evt.clientX - rect.left) / rect.width) * 100)),
      y: Math.max(0, Math.min(100, ((evt.clientY - rect.top) / rect.height) * 100)),
    };
  }

  function startDrag(e: React.PointerEvent, index: number) {
    e.stopPropagation();
    e.preventDefault();
    setSel(index);
    const p = pct(e);
    if (!p) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setDrag({ index, x: p.x, y: p.y });
  }

  function moveDrag(e: React.PointerEvent) {
    if (!drag) return;
    const p = pct(e);
    if (p) setDrag({ index: drag.index, x: p.x, y: p.y });
  }

  function endDrag() {
    if (!drag) return;
    const next = list.map((h, i) =>
      i === drag.index
        ? { ...h, x: Math.round(drag.x * 10) / 10, y: Math.round(drag.y * 10) / 10 }
        : h
    );
    setDrag(null);
    commit(next);
  }

  return (
    <div className="space-y-3">
      {!imageUrl ? (
        <p className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-[11px] leading-relaxed text-slate-400">
          Unggah gambar dulu di tab <span className="text-slate-200">Gambar</span>. Setelah ada gambar, klik area
          gambar (misalnya apel) untuk membuat titik sentuh, lalu pilih animasinya.
        </p>
      ) : (
        <>
          {/* kanvas pemilihan area */}
          <div>
            <p className={clsx(labelCls, "mb-1")}>
              <MousePointerClick size={10} className="mr-1 inline" /> klik gambar untuk menaruh titik sentuh · geser
              bulatan untuk memindahkan
            </p>
            <div ref={boxRef} onClick={addAt} className="relative cursor-crosshair">
              <img
                src={imageUrl}
                alt={caption || "gambar halaman"}
                className="block w-full rounded-lg border border-white/10"
                draggable={false}
              />
              {list.map((h, i) => {
                const pos = drag?.index === i ? drag : h;
                return (
                <button
                  key={h.id}
                  onPointerDown={(e) => startDrag(e, i)}
                  onPointerMove={moveDrag}
                  onPointerUp={endDrag}
                  onPointerCancel={endDrag}
                  onClick={(e) => e.stopPropagation()}
                  className={clsx(
                    "absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 text-[10px] font-bold text-white",
                    i === sel ? "border-white" : "border-white/40"
                  )}
                  style={{
                    left: `${pos.x}%`,
                    top: `${pos.y}%`,
                    width: `${h.size}%`,
                    height: `${h.size}%`,
                    background: i === sel ? `${accent}33` : "rgba(0,0,0,0.25)",
                    cursor: drag?.index === i ? "grabbing" : "grab",
                    touchAction: "none",
                  }}
                  title={`${h.label} — geser untuk memindahkan`}
                >
                  {i + 1}
                </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button onClick={() => setSel(list.length)} className="btn-ghost !px-2.5 !py-1 text-[11px]" disabled={!imageUrl}>
              <Plus size={11} /> Titik baru: klik gambar
            </button>
            {current && (
              <button onClick={() => remove(sel)} className="btn-ghost !px-2.5 !py-1 text-[11px] text-rose-200">
                <Trash2 size={11} /> Hapus titik {sel + 1}
              </button>
            )}
            <span className="ml-auto text-[10px] text-slate-500">{list.length} titik sentuh</span>
          </div>

          {current && (
            <div className="space-y-2.5 rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Nama bagian</label>
                  <input
                    value={current.label}
                    onChange={(e) => update({ label: e.target.value })}
                    placeholder="mis. Apel"
                    className={clsx(field, "mt-1")}
                  />
                </div>
                <div>
                  <label className={labelCls}>Kalimat saat disentuh (opsional)</label>
                  <input
                    value={current.say || ""}
                    onChange={(e) => update({ say: e.target.value || undefined })}
                    placeholder="mis. Ini apel, huruf A"
                    className={clsx(field, "mt-1")}
                  />
                </div>
              </div>

              {/* prompt generator */}
              <div>
                <label className={labelCls}>
                  <Wand2 size={10} className="mr-1 inline" /> prompt animasi (bahasa bebas)
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") applyPrompt();
                    }}
                    placeholder={suggestPrompt(current.label, current.effect)}
                    className={field}
                  />
                  <button onClick={applyPrompt} className="rounded-lg bg-brand-500 px-2.5 text-[11px] font-semibold text-white">
                    Buat
                  </button>
                </div>
                {feedback && (
                  <p className={clsx("mt-1 text-[10px] leading-relaxed", feedback.matched ? "text-brand-300" : "text-amber-300")}>
                    {feedback.text}
                  </p>
                )}
              </div>

              {/* template animasi */}
              <div>
                <label className={labelCls}>template animasi</label>
                <div className="mt-1 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                  {HOTSPOT_EFFECTS.map((e) => (
                    <button
                      key={e.id}
                      onClick={() => update({ effect: e.id as HotspotEffect })}
                      title={e.hint}
                      className={clsx(
                        "rounded-lg border px-2 py-1.5 text-left text-[11px]",
                        current.effect === e.id
                          ? "border-brand-500/50 bg-brand-500/10 text-brand-200"
                          : "border-white/10 text-slate-300 hover:bg-white/5"
                      )}
                    >
                      {current.effect === e.id && <Check size={10} className="mr-1 inline" />}
                      {e.label}
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[10px] text-slate-500">
                posisi {Math.round(current.x)}% , {Math.round(current.y)}% dari kiri-atas gambar
              </p>

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>durasi animasi (ms)</label>
                  <input
                    type="number"
                    min={200}
                    max={6000}
                    step={50}
                    value={current.ms || DEFAULT_HOTSPOT_MS}
                    onChange={(e) => update({ ms: Number(e.target.value) || DEFAULT_HOTSPOT_MS })}
                    className={clsx(field, "mt-1")}
                  />
                </div>
                <div>
                  <label className={labelCls}>ukuran area ({Math.round(current.size)}%)</label>
                  <input
                    type="range"
                    min={8}
                    max={90}
                    value={current.size}
                    onChange={(e) => update({ size: Number(e.target.value) })}
                    className="mt-2 w-full accent-brand-400"
                  />
                </div>
              </div>

              {/* pratinjau langsung */}
              <div>
                <p className={clsx(labelCls, "mb-1")}>
                  <Play size={10} className="mr-1 inline" /> pratinjau (sama dengan video)
                </p>
                <BookHotspotImage
                  url={imageUrl}
                  hotspots={list.length ? [{ ...current, size: Math.max(current.size, 26) }] : undefined}
                  accent={accent}
                  speak={false}
                />
              </div>

              {/* waktu animasi di video */}
              <div>
                <label className={labelCls}>
                  <Clock size={10} className="mr-1 inline" /> animasi otomatis di video pada detik
                </label>
                <div className="mt-1 flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, durationSec - 1)}
                    step={0.5}
                    value={cues?.[sel] ?? ""}
                    placeholder="—"
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      const next = [...(cues || [])];
                      while (next.length < list.length) next.push(0);
                      next[sel] = Number.isFinite(v) ? Math.max(0, v) : 0;
                      onChange({ hotspotCues: next });
                    }}
                    className={clsx(field, "w-24")}
                  />
                  <button
                    onClick={() => onChange({ hotspotCues: autoCues })}
                    className="btn-ghost !px-2 !py-1 text-[11px]"
                    title="Sebar otomatis di seluruh durasi halaman"
                  >
                    <Sparkles size={11} /> atur otomatis
                  </button>
                  {cues?.length ? (
                    <button onClick={() => onChange({ hotspotCues: undefined })} className="text-[10px] text-slate-400 underline">
                      hanya saat disentuh
                    </button>
                  ) : (
                    <span className="text-[10px] text-slate-500">kosong = hanya saat disentuh siswa</span>
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
