"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Library,
  Clapperboard,
  Clock,
  Film,
  FolderOpen,
  FileText,
  Layers,
  LogOut,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
} from "lucide-react";
import { AvatarAny, AvatarBadge } from "@/components/AvatarStage";
import { PortraitAvatar } from "@/components/PortraitAvatar";
import { isPortraitAvatar } from "@/lib/pixar";
import { Modal, Spinner, useToast } from "@/components/ui";
import { deleteProject, listProjects } from "@/lib/store";
import { supabaseBrowser } from "@/lib/supabase/client";
import { THEME_PRESETS, fmtDate, type Project } from "@/lib/types";

export default function DashboardPage() {
  const router = useRouter();
  const toast = useToast();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [q, setQ] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [profile, setProfile] = useState<any>(null);

  useEffect(() => {
    (async () => {
      const sb = supabaseBrowser();
      const { data } = await sb.auth.getUser();
      if (!data.user) {
        router.replace("/login?next=/dashboard");
        return;
      }
      setUser(data.user);
      const { data: pr } = await sb.from("profiles").select("*").eq("id", data.user.id).maybeSingle();
      setProfile(pr);
      setProjects(await listProjects());
      setLoading(false);
    })();
  }, [router]);

  async function signOut() {
    await supabaseBrowser().auth.signOut();
    router.replace("/");
  }

  async function remove(id: string) {
    setConfirmId(null);
    try {
      await deleteProject(id);
      setProjects((p) => p.filter((x) => x.id !== id));
      toast.push("Proyek dihapus.", "ok");
    } catch (e: any) {
      toast.push("Gagal menghapus: " + (e?.message || e), "err");
    }
  }

  const filtered = projects.filter((p) => (p.title || "").toLowerCase().includes(q.toLowerCase()));

  if (loading) {
    return (
      <div className="grid min-h-screen place-items-center bg-ink-950 text-sm text-slate-400">
        <span className="flex items-center gap-3">
          <Spinner /> Memuat dashboard…
        </span>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink-950">
      <div className="pointer-events-none fixed inset-x-0 top-0 h-64 glow-ring" />

      {/* NAV */}
      <header className="relative z-20 border-b border-white/8">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/15 ring-1 ring-brand-500/30">
              <Clapperboard size={17} className="text-brand-300" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold text-white">Videostudio</p>
              <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">LSI Enterprise</p>
            </div>
          </Link>
          <div className="ml-4 hidden flex-1 items-center gap-2 rounded-xl border border-white/10 bg-ink-900/60 px-3 py-2 md:flex">
            <Search size={15} className="text-slate-500" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Cari proyek…"
              className="w-full bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-500"
            />
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="chip hidden sm:inline-flex">
              <Sparkles size={12} className="text-brand-300" />
              {profile?.credits ?? 0} kredit
            </span>
            <Link href="/buku" className="btn-ghost !px-2.5 !py-2 text-xs">
              <Library size={14} /> <span className="hidden sm:inline">Buku</span>
            </Link>
            <Link href="/locker" className="btn-ghost !px-2.5 !py-2 text-xs">
              <FolderOpen size={13} /> Locker
            </Link>
            <Link href="/video" className="btn-ghost !px-2.5 !py-2 text-xs">
              <Film size={13} /> Video
            </Link>
            <Link href="/panduan" className="btn-ghost !px-2.5 !py-2 text-xs">
              <BookOpen size={14} /> <span className="hidden sm:inline">Panduan</span>
            </Link>
            <button onClick={signOut} className="btn-ghost !px-2.5 !py-2 text-xs">
              <LogOut size={14} /> <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-7xl px-5 py-8">
        {/* HERO */}
        <section className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
          <div className="card relative overflow-hidden p-7">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(18,207,144,.14),transparent_55%)]" />
            <div className="relative">
              <p className="chip mb-3">Workspace</p>
              <h1 className="font-display text-3xl font-extrabold tracking-tight text-white">
                Selamat datang{profile?.full_name ? `, ${String(profile.full_name).split(" ")[0]}` : ""} 👋
              </h1>
              <p className="mt-2 max-w-lg text-sm text-slate-400">
                Ubah dokumen menjadi presentasi video dengan avatar ilustrasi. Mulai dari sumber apa pun.
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                <Link href="/studio" className="btn-primary">
                  <Plus size={16} /> Proyek baru
                </Link>
                <Link href="/studio?demo=1" className="btn-ghost">
                  <Wand2 size={16} /> Coba demo
                </Link>
              </div>
            </div>
          </div>

          <div className="card flex items-center gap-4 p-6">
            {isPortraitAvatar(profile?.avatar_preset) ? (
              <PortraitAvatar
                avatar={{ preset: profile?.avatar_preset || "", illustration: false, expression: "warm" }}
                size={128}
                talking
              />
            ) : (
              <AvatarAny size={128} preset={profile?.avatar_preset || "narrator"} talking />
            )}
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">Avatar aktif</p>
              <p className="mt-1 text-sm font-semibold text-white">Ilustrasi & 3D Pixar</p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                Dua gaya tersedia: ilustrasi canvas dan portrait 3D stylized Pixar-like.
              </p>
              <Link href="/studio" className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-brand-300">
                Ganti karakter <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        </section>

        {/* STATS */}
        <section className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { icon: Layers, k: "Proyek", v: projects.length },
            { icon: FileText, k: "Slide total", v: projects.reduce((n, p) => n + (p.slide_count || 0), 0) },
            { icon: Clock, k: "Diperbarui", v: projects[0] ? fmtDate(projects[0].updated_at) : "—" },
            { icon: Sparkles, k: "Kredit", v: profile?.credits ?? 0 },
          ].map((s) => (
            <div key={s.k} className="card p-4">
              <s.icon size={16} className="text-brand-300" />
              <p className="mt-2 text-xl font-bold text-white">{s.v}</p>
              <p className="text-[10px] uppercase tracking-wider text-slate-500">{s.k}</p>
            </div>
          ))}
        </section>

        {/* PROYEK */}
        <section className="mt-8">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-slate-400">Proyek Anda</h2>
            <Link href="/studio" className="text-xs font-semibold text-brand-300 hover:text-brand-200">
              + Buat baru
            </Link>
          </div>

          {filtered.length === 0 ? (
            <div className="card flex flex-col items-center justify-center p-14 text-center">
              <div className="mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-brand-500/10 text-brand-300">
                <UploadCloud size={26} />
              </div>
              <h3 className="text-base font-semibold text-white">Belum ada presentasi</h3>
              <p className="mt-1.5 max-w-sm text-sm text-slate-400">
                Unggah PDF, gambar, atau tautan artikel. Semua slide dan narasi akan dibuat otomatis.
              </p>
              <Link href="/studio" className="btn-primary mt-6">
                <Plus size={16} /> Buat presentasi pertama
              </Link>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {filtered.map((p) => {
                const t = THEME_PRESETS[p.theme?.preset] || THEME_PRESETS.aurora;
                return (
                  <div key={p.id} className="card card-hover group relative overflow-hidden p-0">
                    <Link href={`/studio?project=${p.id}`} className="block">
                      <div
                        className="relative h-36 w-full overflow-hidden"
                        style={{ background: `linear-gradient(135deg, ${p.theme?.background || t.background}, ${t.soft})` }}
                      >
                        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(255,255,255,.08),transparent_60%)]" />
                        <div className="absolute left-3 top-3 flex items-center gap-1.5">
                          <AvatarBadge preset={p.avatar?.preset || "narrator"} size={26} />
                          <span className="rounded-full bg-black/30 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-white/80 backdrop-blur">
                            {p.status}
                          </span>
                        </div>
                        <div className="absolute bottom-3 left-3 right-3">
                          <div
                            className="mb-2 h-1 w-10 rounded-full"
                            style={{ background: p.theme?.accent || t.accent }}
                          />
                          <p className="line-clamp-2 text-sm font-bold leading-tight text-white">{p.title}</p>
                        </div>
                      </div>
                      <div className="p-3.5">
                        <p className="line-clamp-2 min-h-[30px] text-[11px] leading-relaxed text-slate-400">
                          {p.summary || "Belum ada ringkasan."}
                        </p>
                        <div className="mt-2.5 flex items-center justify-between text-[10px] text-slate-500">
                          <span className="flex items-center gap-1">
                            <Layers size={11} /> {p.slide_count} slide
                          </span>
                          <span>{fmtDate(p.updated_at)}</span>
                        </div>
                      </div>
                    </Link>
                    <button
                      onClick={() => setConfirmId(p.id)}
                      className="absolute right-2 top-2 rounded-lg bg-black/40 p-1.5 text-white/70 opacity-0 backdrop-blur transition hover:bg-rose-500/60 hover:text-white group-hover:opacity-100"
                      title="Hapus"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <Modal open={!!confirmId} onClose={() => setConfirmId(null)} title="Hapus proyek?">
          <p className="text-sm text-slate-400">
            Proyek, seluruh slide, sumber, dan hasil rekamannya akan dihapus permanen. Tindakan ini tidak bisa dibatalkan.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button onClick={() => setConfirmId(null)} className="btn-ghost">
              Batal
            </button>
            <button onClick={() => confirmId && remove(confirmId)} className="btn-danger">
              <Trash2 size={15} /> Hapus permanen
            </button>
          </div>
        </Modal>

        <footer className="mt-12 border-t border-white/6 py-6 text-center text-[11px] text-slate-600">
          Videostudio · LSI Enterprise ·{" "}
          <Link href="/studio?demo=1" className="text-slate-500 hover:text-slate-300">
            mode demo
          </Link>
        </footer>
      </main>
    </div>
  );
}
