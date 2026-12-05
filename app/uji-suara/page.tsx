"use client";

import { useEffect, useRef, useState } from "react";
import { NEURAL_VOICES } from "@/lib/ttsNeural";

/** Halaman uji: dengarkan langsung suara pria & wanita dewasa. */
export default function UjiSuaraPage() {
  const [voice, setVoice] = useState("id-ID-ArdiNeural");
  const [status, setStatus] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      audioRef.current?.pause();
    };
  }, []);

  async function play(v: string) {
    setBusy(true);
    setStatus("Menghubungi layanan suara…");
    try {
      const res = await fetch(
        `/api/tts-probe?voice=${encodeURIComponent(v)}&t=${Date.now()}`
      );
      if (!res.ok) {
        const t = await res.text();
        setStatus(`Gagal: ${t.slice(0, 300)}`);
        return;
      }
      const blob = await res.blob();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(blob);
      urlRef.current = url;
      const el = audioRef.current || new Audio();
      audioRef.current = el;
      el.onerror = () => setStatus("Audio tidak dapat diputar.");
      el.onended = () => setStatus("Selesai.");
      el.src = url;
      await el.play();
      setStatus(`Memutar ${v} — ${Math.round(blob.size / 1024)} KB`);
    } catch (e: any) {
      setStatus(`Gagal: ${String(e?.message || e)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-xl px-5 py-10 text-slate-200">
      <h1 className="text-xl font-semibold">Uji Suara Neural</h1>
      <p className="mt-1 text-sm text-slate-400">
        Pilih suara lalu tekan Putar. Pria dan wanita memakai pembicara yang benar-benar berbeda
        (dewasa), bukan perubahan nada.
      </p>

      <div className="mt-6 space-y-3">
        <select
          value={voice}
          onChange={(e) => setVoice(e.target.value)}
          className="w-full rounded-lg border border-white/10 bg-ink-950 px-3 py-2 text-sm"
        >
          {NEURAL_VOICES.map((v) => (
            <option key={v.id} value={v.id}>
              {v.gender === "male" ? "♂" : "♀"} {v.name} — {v.tone}
            </option>
          ))}
        </select>
        <button
          onClick={() => play(voice)}
          disabled={busy}
          className="w-full rounded-lg bg-brand-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {busy ? "Memuat…" : "Putar"}
        </button>
        <p className="min-h-6 text-xs text-slate-400">{status}</p>
      </div>

      <p className="mt-8 text-xs leading-relaxed text-slate-500">
        Jika muncul pesan gagal, kirimkan teksnya — itu menunjukkan provider mana yang menolak
        permintaan (edge / streamelements / google).
      </p>
    </main>
  );
}
