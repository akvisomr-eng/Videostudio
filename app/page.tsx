"use client";

import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  BarChart3,
  Captions,
  Clapperboard,
  Download,
  FileText,
  Globe2,
  Image as ImageIcon,
  Layers,
  Mic,
  Play,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Wand2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { AvatarStage, Pixar3DStage } from "@/components/AvatarStage";
import { PIXAR_AVATARS, PIXAR_PREFIX } from "@/lib/pixar";
import { AVATAR_PRESETS } from "@/lib/avatar";
import { supabaseBrowser } from "@/lib/supabase/client";

const FEATURES = [
  {
    icon: Upload,
    title: "Unggah apa pun",
    desc: "PDF, DOCX, gambar/scan, URL artikel, atau tempel teks — semuanya jadi bahan presentasi.",
  },
  {
    icon: Wand2,
    title: "Susun slide otomatis",
    desc: "Mesin kami memecah dokumen jadi bab, poin, statistik, grafik, timeline, dan penutup.",
  },
  {
    icon: Users,
    title: "Avatar ilustrasi bergerak",
    desc: "Avatar 2D bergaya ilustrasi yang berkedip, menoleh, dan menggerakkan mulut sesuai narasi.",
  },
  {
    icon: Mic,
    title: "Narasi & voice-over",
    desc: "Script narasi dibuat otomatis per slide, dibacakan dengan suara bawaan perangkat.",
  },
  {
    icon: Captions,
    title: "Caption & subtitle",
    desc: "Teks narasi tampil sebagai subtitle sehingga presentasi tetap jelas tanpa suara.",
  },
  {
    icon: BarChart3,
    title: "Grafik dari data",
    desc: "Angka dan persentase di dokumen diubah menjadi bar, garis, dan kartu KPI.",
  },
  {
    icon: Download,
    title: "Ekspor multi-format",
    desc: "Rekam jadi video, unduh PDF, PowerPoint (.pptx), atau script narasi siap baca.",
  },
  {
    icon: Globe2,
    title: "Bagikan lewat tautan",
    desc: "Tautan publik untuk memutar presentasi langsung di browser, lengkap dengan statistik tontonan.",
  },
];

const FLOW = [
  { n: "01", t: "Unggah bahan", d: "PDF laporan, gambar, atau tautan artikel." },
  { n: "02", t: "Pilih avatar", d: "Ilustrasi karakter + ekspresi + tema warna." },
  { n: "03", t: "Tinjau slide", d: "Sunting judul, poin, durasi, dan narasi." },
  { n: "04", t: "Rekam & bagikan", d: "Unduh video/PDF/PPTX atau bagikan tautan." },
];

export default function LandingPage() {
  const [checking, setChecking] = useState(true);
  const [hasUser, setHasUser] = useState(false);

  useEffect(() => {
    const sb = supabaseBrowser();
    sb.auth.getUser().then(({ data }) => {
      setHasUser(!!data.user);
      setChecking(false);
    });
  }, []);

  return (
    <main className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 grid-bg opacity-60" />
      <div className="pointer-events-none absolute -top-40 left-1/2 h-[620px] w-[1100px] -translate-x-1/2 glow-ring" />

      {/* NAV */}
      <header className="relative z-20 mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/15 ring-1 ring-brand-500/30">
            <Clapperboard size={18} className="text-brand-300" />
          </div>
          <div className="leading-tight">
            <p className="text-sm font-bold tracking-tight text-white">Videostudio</p>
            <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">LSI Enterprise</p>
          </div>
        </div>
        <nav className="hidden items-center gap-7 text-sm text-slate-400 md:flex">
          <a href="#fitur" className="transition hover:text-white">Fitur</a>
          <a href="#alur" className="transition hover:text-white">Cara Kerja</a>
          <a href="#avatar" className="transition hover:text-white">Avatar</a>
          <a href="#avatar-3d" className="transition hover:text-white">Avatar 3D</a>
          <a href="#harga" className="transition hover:text-white">Biaya</a>
          <Link href="/panduan" className="transition hover:text-white">Panduan</Link>
        </nav>
        <div className="flex items-center gap-2">
          {!checking && hasUser ? (
            <Link href="/dashboard" className="btn-primary text-sm">
              Buka Studio <ArrowRight size={16} />
            </Link>
          ) : (
            <>
              <Link href="/login" className="btn-ghost hidden text-sm sm:inline-flex">
                Masuk
              </Link>
              <Link href="/login?mode=signup" className="btn-primary text-sm">
                Mulai Gratis <ArrowRight size={16} />
              </Link>
            </>
          )}
        </div>
      </header>

      {/* HERO */}
      <section className="relative z-10 mx-auto grid max-w-7xl items-center gap-10 px-6 pb-16 pt-10 lg:grid-cols-[1.05fr_.95fr] lg:pt-16">
        <div>
          <div className="chip mb-5 border-brand-500/25 bg-brand-500/10 text-brand-200">
            <Sparkles size={13} /> Rp 0,- — semua berjalan di browser Anda
          </div>
          <h1 className="font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-white sm:text-5xl lg:text-6xl">
            Dari dokumen jadi{" "}
            <span className="bg-gradient-to-r from-brand-300 via-brand-400 to-accent-400 bg-clip-text text-transparent">
              presentasi video
            </span>{" "}
            dengan avatar ilustrasi bergerak.
          </h1>
          <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-slate-400">
            Unggah PDF, gambar, atau tautan. Videostudio menyusun slide, menulis narasi, menampilkan avatar
            pembawa acara, lalu merekamnya menjadi video yang siap dibagikan. Tanpa langganan, tanpa API berbayar.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/login?mode=signup" className="btn-primary">
              <Play size={16} /> Buat Presentasi Pertama
            </Link>
            <Link href="/studio?demo=1" className="btn-ghost">
              <Wand2 size={16} /> Coba Mode Demo
            </Link>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5"><BadgeCheck size={14} className="text-brand-400" /> Tanpa kartu kredit</span>
            <span className="inline-flex items-center gap-1.5"><ShieldCheck size={14} className="text-brand-400" /> Data tersimpan di Supabase Anda</span>
            <span className="inline-flex items-center gap-1.5"><Layers size={14} className="text-brand-400" /> PDF · DOCX · Gambar · URL</span>
          </div>
        </div>

        {/* preview kartu */}
        <div className="relative">
          <div className="absolute -inset-6 rounded-[36px] bg-gradient-to-tr from-brand-500/15 via-transparent to-accent-500/15 blur-2xl" />
          <div className="card relative overflow-hidden p-4 shadow-2xl">
            <div className="mb-3 flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-400/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
              <span className="h-2.5 w-2.5 rounded-full bg-brand-400/70" />
              <span className="ml-2 text-[10px] uppercase tracking-[0.18em] text-slate-500">Studio preview</span>
            </div>
            <div className="relative overflow-hidden rounded-2xl border border-white/8 bg-ink-950">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_10%,rgba(18,207,144,.18),transparent_55%)]" />
              <div className="relative flex items-center gap-4 p-5">
                <AvatarStage size={158} preset="narrator" talking />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-brand-300">Laporan Triwulan</p>
                  <h3 className="mt-1.5 text-lg font-bold leading-tight text-white">
                    Pertumbuhan 24% di Kuartal Ketiga
                  </h3>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-400">
                    “Halo, hari ini saya akan membahas performa kuartal ketiga dan rencana ekspansi wilayah.”
                  </p>
                  <div className="mt-3 flex gap-1.5">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span
                        key={i}
                        className={`h-1 w-6 rounded-full ${i < 2 ? "bg-brand-400" : "bg-white/15"}`}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-white/8 p-3">
                {[
                  { k: "Slide", v: "14" },
                  { k: "Durasi", v: "4m 12s" },
                  { k: "Format", v: "16:9" },
                ].map((s) => (
                  <div key={s.k} className="rounded-lg bg-white/[0.04] px-3 py-2">
                    <p className="text-[9px] uppercase tracking-wider text-slate-500">{s.k}</p>
                    <p className="text-sm font-semibold text-white">{s.v}</p>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {["narrator", "presenter", "analyst"].map((k) => (
                <div key={k} className="flex items-center gap-2 rounded-xl border border-white/8 bg-white/[0.02] p-2">
                  <AvatarStage size={38} preset={k} bust ring={false} />
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-semibold text-slate-200">{AVATAR_PRESETS[k].name.split(" — ")[0]}</p>
                    <p className="truncate text-[9px] text-slate-500">{AVATAR_PRESETS[k].name.split(" — ")[1]}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* SUMBER */}
      <section className="relative z-10 mx-auto max-w-7xl px-6 py-10">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { icon: FileText, t: "PDF & DOCX", d: "Ekstraksi teks per halaman" },
            { icon: ImageIcon, t: "Gambar / Scan", d: "OCR + slide visual" },
            { icon: Globe2, t: "URL Artikel", d: "Ambil teks utama" },
            { icon: Layers, t: "Teks Tempel", d: "Langsung jadi deck" },
          ].map((s) => (
            <div key={s.t} className="card card-hover flex items-center gap-3 p-4">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-500/10 text-brand-300">
                <s.icon size={18} />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">{s.t}</p>
                <p className="text-[11px] text-slate-500">{s.d}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* FITUR */}
      <section id="fitur" className="relative z-10 mx-auto max-w-7xl px-6 py-16">
        <div className="max-w-2xl">
          <p className="chip mb-4">Fitur</p>
          <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Semua yang dibutuhkan untuk presentasi otomatis
          </h2>
          <p className="mt-3 text-sm text-slate-400">
            Dirancang sesuai kebutuhan LSI Enterprise: cepat, rapi, dan bisa dipakai tim tanpa pelatihan panjang.
          </p>
        </div>
        <div className="mt-9 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="card card-hover group p-5">
              <div className="mb-4 grid h-11 w-11 place-items-center rounded-xl bg-white/[0.05] text-brand-300 transition group-hover:bg-brand-500/15">
                <f.icon size={19} />
              </div>
              <h3 className="text-sm font-semibold text-white">{f.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ALUR */}
      <section id="alur" className="relative z-10 mx-auto max-w-7xl px-6 py-12">
        <div className="card overflow-hidden p-8">
          <p className="chip mb-3">Cara kerja</p>
          <h2 className="font-display text-2xl font-extrabold text-white sm:text-3xl">Empat langkah, selesai.</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FLOW.map((f) => (
              <div key={f.n} className="relative rounded-xl border border-white/8 bg-white/[0.02] p-5">
                <span className="font-display text-3xl font-extrabold text-brand-500/30">{f.n}</span>
                <p className="mt-2 text-sm font-semibold text-white">{f.t}</p>
                <p className="mt-1 text-xs text-slate-400">{f.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* AVATAR */}
      <section id="avatar" className="relative z-10 mx-auto max-w-7xl px-6 py-16">
        <div className="grid items-center gap-10 lg:grid-cols-[.9fr_1.1fr]">
          <div>
            <p className="chip mb-4">Avatar ilustrasi bergerak</p>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Bukan wajah palsu. Ilustrasi yang hidup.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-400">
              Kami sengaja memakai gaya <span className="text-brand-300">ilustrasi bergerak</span> — hangat, jujur,
              dan jelas bukan deepfake. Avatar berkedip, menoleh, dan menggerakkan mulut mengikuti narasi yang
              sedang diucapkan. Semua digambar langsung dengan canvas, sehingga 100% gratis dan bisa dipakai
              offline.
            </p>
            <ul className="mt-6 space-y-2.5 text-sm text-slate-300">
              {[
                "6 karakter bawaan siap pakai + kustomisasi warna",
                "Sinkronisasi mulut dengan narasi per kalimat",
                "Ekspresi: hangat, ramah, fokus, formal",
                "Nanti bisa diganti ke avatar pihak ketiga berbayar tanpa ubah alur kerja",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2.5">
                  <BadgeCheck size={16} className="mt-0.5 shrink-0 text-brand-400" />
                  <span className="text-slate-400">{t}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {Object.values(AVATAR_PRESETS).map((p) => (
              <div key={p.key} className="card card-hover flex flex-col items-center p-4 text-center">
                <AvatarStage size={104} preset={p.key} bust ring={false} accent={p.palette.accent} />
                <p className="mt-1 text-[11px] font-semibold text-white">{p.name.split(" — ")[0]}</p>
                <p className="text-[9px] uppercase tracking-wider text-slate-500">{p.name.split(" — ")[1]}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* AVATAR 3D PIXAR */}
      <section id="avatar-3d" className="relative z-10 mx-auto max-w-7xl px-6 pb-16">
        <div className="card overflow-hidden p-8">
          <div className="grid items-center gap-8 lg:grid-cols-[.85fr_1.15fr]">
            <div>
              <p className="chip mb-3 border-accent-400/30 bg-accent-400/10 text-accent-400">
                <Sparkles size={12} /> Gaya 3D stylized
              </p>
              <h2 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                Template avatar 3D ala Pixar
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-400">
                Enam portrait 3D siap pakai — guru TK, eksekutif, analis data, presenter, dokter, dan dosen — dengan
                pencahayaan studio dan latar pastel bersih. Setiap template menyertakan prompt lengkap sehingga Anda
                bisa membuat karakter baru dengan gaya yang sama di generator gambar AI mana pun.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <span className="chip">Upper body portrait</span>
                <span className="chip">Soft studio lighting</span>
                <span className="chip">Prompt siap tempel</span>
              </div>
              <Link href="/studio?demo=1" className="btn-primary mt-6">
                Coba di Studio <ArrowRight size={16} />
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {PIXAR_AVATARS.map((a) => (
                <div
                  key={a.id}
                  className="overflow-hidden rounded-2xl border border-white/8 p-1.5"
                  style={{ background: `linear-gradient(160deg, ${a.bg}, rgba(11,18,32,.85))` }}
                >
                  <div className="flex justify-center">
                    <Pixar3DStage preset={PIXAR_PREFIX + a.id} size={96} round={false} showWave={false} paused />
                  </div>
                  <p className="mt-1 truncate px-1 text-[10px] font-bold text-white">{a.name}</p>
                  <p className="truncate px-1 pb-1 text-[8px] uppercase tracking-wider" style={{ color: a.accent }}>
                    {a.role.split(" / ")[0]}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* HARGA / BIAYA */}
      <section id="harga" className="relative z-10 mx-auto max-w-7xl px-6 py-16">
        <div className="card relative overflow-hidden p-10 text-center">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(18,207,144,.16),transparent_65%)]" />
          <div className="relative">
            <p className="chip mx-auto mb-4">Biaya</p>
            <h2 className="font-display text-3xl font-extrabold text-white sm:text-4xl">
              Rp 0,- untuk mulai.
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-sm text-slate-400">
              Seluruh pemrosesan—ekstraksi dokumen, penyusunan slide, avatar, hingga perekaman video—berjalan di
              perangkat Anda. Tidak ada tagihan bulanan dan tidak ada batas render.
            </p>
            <div className="mx-auto mt-8 grid max-w-3xl gap-3 sm:grid-cols-3">
              {[
                { k: "Ekstraksi & susun slide", v: "Gratis" },
                { k: "Avatar ilustrasi", v: "Gratis" },
                { k: "Ekspor video/PDF/PPTX", v: "Gratis" },
              ].map((x) => (
                <div key={x.k} className="rounded-xl border border-white/8 bg-white/[0.03] p-4">
                  <p className="text-[11px] text-slate-500">{x.k}</p>
                  <p className="mt-1 text-base font-bold text-brand-300">{x.v}</p>
                </div>
              ))}
            </div>
            <Link href="/login?mode=signup" className="btn-primary mx-auto mt-8">
              Mulai sekarang <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/6 px-6 py-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 text-xs text-slate-500 sm:flex-row">
          <p>© {new Date().getFullYear()} LSI Enterprise — Videostudio. Dibuat dengan dana Rp 0,-.</p>
          <p className="flex items-center gap-4">
            <Link href="/login" className="hover:text-slate-300">Masuk</Link>
            <Link href="/studio?demo=1" className="hover:text-slate-300">Demo</Link>
            <Link href="/panduan" className="hover:text-slate-300">Panduan</Link>
            <a href="#fitur" className="hover:text-slate-300">Fitur</a>
          </p>
        </div>
      </footer>
    </main>
  );
}
