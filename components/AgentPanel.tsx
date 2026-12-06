"use client";

import { useEffect, useRef, useState } from "react";
import { Brain, CheckCircle2, XCircle, MinusCircle, Loader2 } from "lucide-react";
import { Modal, Progress, useToast } from "@/components/ui";
import { runAgents, emptyData, planOrder, validateAgents, AGENTS } from "@/lib/agents/orchestrator";
import type { AgentData, AgentRun, Finding } from "@/lib/agents/types";
import type { AvatarConfig, DeckSettings, Slide, Theme } from "@/lib/types";
import { generateDeck } from "@/lib/engine";

/**
 * Panel Multi-Agent.
 *
 * Menjalankan rangkaian agen (Naskah -> Suara -> Animasi -> Tata Letak ->
 * Penjaga Kualitas) atas deck yang sedang terbuka, memperlihatkan siapa
 * mengerjakan apa, dan menerapkan hasilnya ke Studio hanya setelah pengguna
 * menekan "Terapkan".
 *
 * Penting: panel ini TIDAK menyimpan state deck sendiri. Ia menerima salinan,
 * bekerja pada salinan itu, lalu mengembalikan hasil final lewat `onApply`.
 */

const SEV_STYLE: Record<Finding["severity"], string> = {
  masalah: "border-rose-400/30 bg-rose-500/10 text-rose-200",
  peringatan: "border-amber-400/30 bg-amber-500/10 text-amber-200",
  info: "border-sky-400/30 bg-sky-500/10 text-sky-200",
};

const SEV_LABEL: Record<Finding["severity"], string> = {
  masalah: "Masalah",
  peringatan: "Peringatan",
  info: "Info",
};

const STATUS_STYLE: Record<AgentRun["status"], string> = {
  menunggu: "text-slate-500 border-white/10",
  jalan: "text-sky-200 border-sky-400/40 bg-sky-500/10",
  selesai: "text-emerald-200 border-emerald-400/40 bg-emerald-500/10",
  lewat: "text-slate-400 border-white/10 bg-white/5",
  gagal: "text-rose-200 border-rose-400/40 bg-rose-500/10",
};

const STATUS_LABEL: Record<AgentRun["status"], string> = {
  menunggu: "menunggu",
  jalan: "bekerja",
  selesai: "selesai",
  lewat: "dilewati",
  gagal: "gagal",
};

type LogLine = { agentId: string; message: string; detail?: string };

export function AgentPanel({
  open,
  onClose,
  slides,
  theme,
  avatar,
  settings,
  brief,
  title,
  onApply,
}: {
  open: boolean;
  onClose: () => void;
  slides: Slide[];
  theme: Theme;
  avatar: AvatarConfig;
  settings: DeckSettings;
  brief: string;
  title: string;
  onApply: (result: { slides: Slide[]; lipsyncRate: number; narration: string[] }) => void;
}) {
  const { push } = useToast();
  const [runs, setRuns] = useState<AgentRun[]>([]);
  const [logs, setLogs] = useState<Record<string, LogLine[]>>({});
  const [findings, setFindings] = useState<Finding[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [result, setResult] = useState<AgentData | null>(null);
  const cancelRef = useRef(false);
  const problems = validateAgents(AGENTS);

  useEffect(() => {
    if (!open) {
      cancelRef.current = true;
    }
  }, [open]);

  async function start() {
    setBusy(true);
    setDone(false);
    setResult(null);
    setLogs({});
    setFindings([]);
    cancelRef.current = false;

    const data = emptyData({
      brief,
      title,
      language: settings.language,
      // kalau belum ada slide, agen naskah butuh bahan: buat kerangka dari brief
      slides: slides.length ? slides : baseSlides(brief, settings, title),
      theme,
      avatar,
      settings,
    });

    const out = await runAgents(data, {
      shouldCancel: () => cancelRef.current,
      onEvent: (e) => {
        if (e.type === "status") setRuns(e.runs);
        if (e.type === "log") {
          setLogs((prev) => ({
            ...prev,
            [e.agentId]: [...(prev[e.agentId] || []), { agentId: e.agentId, message: e.message, detail: e.detail }],
          }));
        }
      },
    });

    setRuns(out.runs);
    setFindings(out.data.findings);
    setResult(out.data);
    setBusy(false);
    setDone(true);
    if (out.runs.some((r) => r.status === "gagal")) push("Sebagian agen gagal — lihat detail di panel.", "err");
  }

  function apply() {
    if (!result) return;
    onApply({
      slides: result.slides,
      lipsyncRate: result.lipsync.rate,
      narration: result.narration,
    });
    push("Hasil agen diterapkan ke Studio.", "ok");
    onClose();
  }

  function applyFix(f: Finding) {
    if (!result || !f.fix) return;
    // kerjakan pada salinan, supaya bisa dibatalkan dengan menutup panel
    const next: AgentData = {
      ...result,
      slides: result.slides.map((s) => ({ ...s })),
    };
    f.fix.apply(next);
    setResult(next);
    setFindings((prev) => prev.filter((x) => x !== f));
    push(`Perbaikan dijalankan: ${f.fix.label}`, "ok");
  }

  const finished = runs.filter((r) => r.status === "selesai").length;
  const total = runs.length || AGENTS.length;

  return (
    <Modal open={open} onClose={onClose} title="Multi-Agent Produksi" wide>
      <p className="text-xs leading-relaxed text-slate-400">
        Lima agen bekerja berurutan dengan tugas yang tidak tumpang tindih: naskah, durasi suara,
        tempo bibir, durasi slide, lalu pemeriksaan. Hasilnya baru masuk ke Studio setelah Anda
        menekan <span className="text-slate-200">Terapkan</span>.
      </p>

      {problems.length > 0 && (
        <div className="mt-3 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          <strong className="font-semibold">Konfigurasi agen bermasalah:</strong>
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          onClick={start}
          disabled={busy || problems.length > 0}
          className="rounded-lg bg-brand-500 px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Menjalankan…" : done ? "Jalankan ulang" : "Jalankan semua agen"}
        </button>
        {busy && (
          <button
            onClick={() => {
              cancelRef.current = true;
            }}
            className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"
          >
            Batalkan
          </button>
        )}
        {done && result && (
          <button onClick={apply} className="rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-semibold text-white">
            Terapkan ke Studio
          </button>
        )}
        <span className="ml-auto text-[11px] text-slate-500">
          {finished}/{total} agen selesai
        </span>
      </div>

      {(busy || done) && <Progress value={finished / Math.max(1, total)} className="mt-3" />}

      <div className="mt-4 space-y-2">
        {(runs.length ? runs : AGENTS.map((a) => ({ id: a.id, name: a.name, role: a.role, status: "menunggu" as const }))).map(
          (r) => (
            <div key={r.id} className={`rounded-xl border p-3 ${STATUS_STYLE[r.status] || STATUS_STYLE.menunggu}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <StatusIcon status={r.status} />
                    <span className="text-xs font-semibold text-white">{r.name}</span>
                    <span className="rounded-md border border-current/30 px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                      {STATUS_LABEL[r.status] || r.status}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{r.role}</p>
                  {r.note && <p className="mt-1 text-[11px] text-slate-400">{r.note}</p>}
                  {r.error && <p className="mt-1 text-[11px] text-rose-300">Gagal: {r.error}</p>}
                  {(logs[r.id] || []).map((l, i) => (
                    <p key={i} className="mt-1 text-[11px] text-slate-300">
                      · {l.message}
                      {l.detail && <span className="text-slate-500"> — {l.detail}</span>}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )
        )}
      </div>

      {findings.length > 0 && (
        <div className="mt-5">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">
            Temuan Penjaga Kualitas ({findings.length})
          </h4>
          <div className="mt-2 space-y-2">
            {findings.map((f, i) => (
              <div key={i} className={`rounded-xl border p-2.5 text-[11px] ${SEV_STYLE[f.severity]}`}>
                <div className="flex items-start gap-2">
                  <span className="rounded bg-black/20 px-1.5 py-0.5 text-[10px] uppercase">{SEV_LABEL[f.severity]}</span>
                  <span className="flex-1 leading-relaxed">{f.message}</span>
                  {f.fix && (
                    <button
                      onClick={() => applyFix(f)}
                      className="shrink-0 rounded-md bg-white/10 px-2 py-1 text-[10px] font-semibold text-white hover:bg-white/20"
                    >
                      {f.fix.label}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {done && result && (
        <div className="mt-5 rounded-xl border border-white/10 bg-ink-950/60 p-3">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Ringkasan hasil</h4>
          <dl className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-4">
            <div>
              <dt className="text-slate-500">Slide</dt>
              <dd className="text-slate-200">{result.slides.length}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Total durasi</dt>
              <dd className="text-slate-200">
                {Math.floor(result.durations.reduce((a, b) => a + b, 0) / 60)}m{" "}
                {Math.round(result.durations.reduce((a, b) => a + b, 0) % 60)}d
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Tempo bibir</dt>
              <dd className="text-slate-200">{result.lipsync.rate.toFixed(2)}×</dd>
            </div>
            <div>
              <dt className="text-slate-500">Kata narasi</dt>
              <dd className="text-slate-200">
                {result.narration.join(" ").split(/\s+/).filter(Boolean).length}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            Urutan kerja: {planOrder().map((a) => a.name.replace("Agen ", "")).join(" → ")}
          </p>
        </div>
      )}
    </Modal>
  );
}

function StatusIcon({ status }: { status: AgentRun["status"] }) {
  if (status === "jalan") return <Loader2 size={13} className="animate-spin text-sky-300" />;
  if (status === "selesai") return <CheckCircle2 size={13} className="text-emerald-300" />;
  if (status === "gagal") return <XCircle size={13} className="text-rose-300" />;
  if (status === "lewat") return <MinusCircle size={13} className="text-slate-400" />;
  return <Brain size={13} className="text-slate-500" />;
}

/** Kerangka slide minimal saat deck masih kosong; isinya tetap dari generator. */
function baseSlides(brief: string, settings: DeckSettings, title: string): Slide[] {
  const text = brief.trim();
  if (!text) {
    return [
      {
        id: "agen-cover",
        position: 0,
        layout: "cover",
        title: title || "Presentasi",
        subtitle: settings.language === "en" ? "Add your material first" : "Tambahkan materi terlebih dahulu",
        bullets: [],
        duration_sec: 12,
      },
    ];
  }
  return generateDeck(text, { title, language: settings.language }).slides;
}
