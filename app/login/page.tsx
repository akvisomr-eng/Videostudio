"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Clapperboard, Mail, Sparkles } from "lucide-react";
import { AvatarStage } from "@/components/AvatarStage";
import { Spinner } from "@/components/ui";
import { supabaseBrowser } from "@/lib/supabase/client";

function LoginInner() {
  const router = useRouter();
  const params = useSearchParams();
  const initialMode = params.get("mode") === "signup" ? "signup" : "signin";
  const next = params.get("next") || "/dashboard";

  const [mode, setMode] = useState<"signin" | "signup">(initialMode as any);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ kind: "err" | "ok"; text: string } | null>(null);

  useEffect(() => {
    supabaseBrowser()
      .auth.getUser()
      .then(({ data }) => data.user && router.replace(next));
  }, [router, next]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMsg(null);
    const sb = supabaseBrowser();
    try {
      if (mode === "signup") {
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            data: { full_name: fullName },
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
          },
        });
        if (error) throw error;
        if (data.session) {
          router.replace(next);
        } else {
          setMsg({
            kind: "ok",
            text: "Akun dibuat. Silakan cek email untuk konfirmasi, lalu masuk kembali.",
          });
          setMode("signin");
        }
      } else {
        const { data, error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (data.session) router.replace(next);
      }
    } catch (err: any) {
      const raw = String(err?.message || "Gagal masuk");
      const friendly = /invalid login credentials/i.test(raw)
        ? "Email atau kata sandi salah."
        : /already registered/i.test(raw)
        ? "Email sudah terdaftar. Silakan masuk."
        : /Email not confirmed/i.test(raw)
        ? "Email belum dikonfirmasi. Cek kotak masuk Anda."
        : raw;
      setMsg({ kind: "err", text: friendly });
    } finally {
      setLoading(false);
    }
  }

  async function magicLink() {
    if (!email) {
      setMsg({ kind: "err", text: "Isi email dulu untuk tautan masuk." });
      return;
    }
    setLoading(true);
    const sb = supabaseBrowser();
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    setLoading(false);
    setMsg(
      error
        ? { kind: "err", text: error.message }
        : { kind: "ok", text: "Tautan masuk sudah dikirim ke email Anda." }
    );
  }

  return (
    <main className="relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 grid-bg opacity-50" />
      <div className="pointer-events-none absolute -top-32 right-1/4 h-[520px] w-[720px] glow-ring" />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl items-center px-6 py-10">
        <div className="grid w-full items-center gap-12 lg:grid-cols-2">
          {/* kiri */}
          <div className="hidden lg:block">
            <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
              <ArrowLeft size={15} /> Kembali ke beranda
            </Link>
            <div className="flex items-center gap-2.5">
              <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/15 ring-1 ring-brand-500/30">
                <Clapperboard size={18} className="text-brand-300" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">Videostudio</p>
                <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">LSI Enterprise</p>
              </div>
            </div>
            <h1 className="mt-8 font-display text-4xl font-extrabold leading-tight tracking-tight text-white">
              Presentasi video dari dokumen, dalam hitungan menit.
            </h1>
            <p className="mt-4 max-w-md text-sm text-slate-400">
              Masuk untuk menyimpan proyek, avatar, dan hasil rekaman Anda di workspace LSI Enterprise.
            </p>
            <div className="mt-10 flex items-end gap-6">
              <AvatarStage size={180} preset="narrator" talking />
              <div className="pb-6">
                <p className="text-xs text-slate-500">Naya · Narrator</p>
                <p className="text-sm text-slate-300">“Siap membawakan presentasi Anda.”</p>
              </div>
            </div>
          </div>

          {/* form */}
          <div className="mx-auto w-full max-w-md">
            <div className="card p-7">
              <div className="mb-6 flex rounded-xl border border-white/10 bg-ink-950/60 p-1">
                {(["signin", "signup"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setMode(m)}
                    className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                      mode === m ? "bg-white/10 text-white" : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {m === "signin" ? "Masuk" : "Daftar"}
                  </button>
                ))}
              </div>

              <h2 className="text-xl font-bold text-white">
                {mode === "signin" ? "Selamat datang kembali" : "Buat akun Videostudio"}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                {mode === "signin"
                  ? "Masuk untuk melanjutkan proyek Anda."
                  : "Gratis. Tanpa kartu kredit. Mulai dari dokumen apa pun."}
              </p>

              <form onSubmit={submit} className="mt-6 space-y-4">
                {mode === "signup" && (
                  <div>
                    <label className="label">Nama lengkap</label>
                    <input
                      className="input"
                      placeholder="Nama Anda"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      autoComplete="name"
                    />
                  </div>
                )}
                <div>
                  <label className="label">Email</label>
                  <input
                    className="input"
                    type="email"
                    required
                    placeholder="nama@lsi.co.id"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                  />
                </div>
                <div>
                  <label className="label">Kata sandi</label>
                  <input
                    className="input"
                    type="password"
                    required
                    minLength={6}
                    placeholder="Minimal 6 karakter"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  />
                </div>

                {msg && (
                  <p className={`rounded-lg px-3 py-2 text-xs ${msg.kind === "err" ? "bg-rose-500/10 text-rose-300" : "bg-brand-500/10 text-brand-200"}`}>
                    {msg.text}
                  </p>
                )}

                <button type="submit" disabled={loading} className="btn-primary w-full">
                  {loading ? <Spinner /> : mode === "signin" ? "Masuk" : "Daftar sekarang"}
                  {!loading && <ArrowRight size={16} />}
                </button>
              </form>

              <div className="my-5 flex items-center gap-3 text-[10px] uppercase tracking-[0.2em] text-slate-600">
                <span className="h-px flex-1 bg-white/8" /> atau <span className="h-px flex-1 bg-white/8" />
              </div>

              <button onClick={magicLink} disabled={loading} className="btn-ghost w-full">
                <Mail size={16} /> Kirim tautan masuk (magic link)
              </button>

              <p className="mt-6 text-center text-xs text-slate-500">
                Ingin mencoba tanpa akun?{" "}
                <Link href="/studio?demo=1" className="font-semibold text-brand-300 hover:text-brand-200">
                  Mode demo
                </Link>
              </p>
            </div>

            <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[11px] text-slate-600">
              <Sparkles size={12} /> Data Anda tersimpan aman di Supabase workspace LSI Enterprise.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center text-slate-500">Memuat…</div>}>
      <LoginInner />
    </Suspense>
  );
}
