"use client";

import { useEffect, useRef, useState } from "react";
import { NEURAL_VOICES, NeuralNarrator, neuralStatus } from "@/lib/ttsNeural";

const SAMPLE_ID =
  "Halo, selamat pagi. Saya Ardi, dan ini adalah uji suara pria dewasa untuk presentasi Anda. Pertumbuhan usaha mencapai dua puluh empat persen pada kuartal terakhir.";

/**
 * Halaman uji: memutar suara neural LANGSUNG dari browser pengguna
 * (tidak lewat server aplikasi), supaya hasilnya persis seperti di Studio.
 */
export default function UjiSuaraPage() {
  const [voice, setVoice] = useState("id-ID-ArdiNeural");
  const [status, setStatus] = useState("");
  const [ready, setReady] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const narrator = useRef<NeuralNarrator | null>(null);

  useEffect(() => {
    neuralStatus(true).then(setReady);
    return () => narrator.current?.cancel();
  }, []);

  async function play(v: string) {
    const meta = NEURAL_VOICES.find((x) => x.id === v);
    if (!meta) return;
    setBusy(true);
    setStatus("Menghubungi layanan suara…");
    narrator.current?.cancel();
    const n = new NeuralNarrator({
      voice: v,
      lang: meta.lang.startsWith("en") ? "en" : "id",
      gender: meta.gender,
      rate: 1,
    });
    narrator.current = n;
    await n.speak(SAMPLE_ID, {
      onMeta: (m) => setStatus(`Memutar ${meta.name} · provider: ${m.provider} · suara: ${m.voice}`),
      onEnd: () => {
        setBusy(false);
        setStatus((s) => `${s} — selesai memutar.`);
      },
      onError: (e) => {
        setBusy(false);
        setReady(false);
        setStatus(`Gagal: ${e.message}`);
      },
    });
  }

  return (
    <main className="mx-auto max-w-xl px-5 py-10 text-slate-200">
      <h1 className="text-xl font-semibold">Uji Suara Neural</h1>
      <p className="mt-1 text-sm text-slate-400">
        Pilih suara lalu tekan Putar. Ardi = pria dewasa Indonesia, Gadis = wanita dewasa Indonesia.
        Keduanya pembicara berbeda, bukan sekadar nada diturunkan.
      </p>

      <p className="mt-3 text-xs">
        Status layanan:{" "}
        <span className={ready === false ? "text-amber-300" : ready ? "text-emerald-300" : "text-slate-400"}>
          {ready === null ? "memeriksa…" : ready ? "siap" : "tidak merespons"}
        </span>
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
          {busy ? "Memutar…" : "Putar"}
        </button>
        <p className="min-h-6 text-xs leading-relaxed text-slate-400">{status}</p>
      </div>
    </main>
  );
}
