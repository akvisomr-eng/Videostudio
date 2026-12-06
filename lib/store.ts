"use client";

import { supabaseBrowser } from "./supabase/client";
import type { AvatarConfig, DeckSettings, Project, Slide, Source, Theme } from "./types";

export const DEMO_KEY = "vs_demo_project";

export type WorkspaceDeck = {
  project: Partial<Project> & { id?: string };
  slides: Slide[];
  sources: Source[];
  local?: boolean;
  summary?: string;
  createdAt?: string;
  updatedAt?: string;
};

/* ------------------------------------------------------------------ */
/* Lokal (tanpa login) — agar aplikasi tetap terpakai di mode gratis   */
/* ------------------------------------------------------------------ */

export function loadLocal(): WorkspaceDeck | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(DEMO_KEY);
    return raw ? (JSON.parse(raw) as WorkspaceDeck) : null;
  } catch {
    return null;
  }
}

export function saveLocal(deck: WorkspaceDeck) {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify({ ...deck, updatedAt: new Date().toISOString() }));
  } catch {
    /* kuota penuh — abaikan */
  }
}

export function clearLocal() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(DEMO_KEY);
}

/* ------------------------------------------------------------------ */
/* Supabase                                                            */
/* ------------------------------------------------------------------ */

export async function currentUser() {
  const sb = supabaseBrowser();
  const { data } = await sb.auth.getUser();
  return data.user;
}

export async function createProject(input: {
  title: string;
  summary?: string;
  theme?: Partial<Theme>;
  avatar?: Partial<AvatarConfig>;
  settings?: Partial<DeckSettings>;
  thumbnail_url?: string | null;
}): Promise<Project | null> {
  const sb = supabaseBrowser();
  const user = await currentUser();
  if (!user) return null;
  const { data, error } = await sb
    .from("projects")
    .insert({
      user_id: user.id,
      title: input.title || "Presentasi Baru",
      summary: input.summary || null,
      thumbnail_url: input.thumbnail_url || null,
      theme: input.theme || undefined,
      avatar: input.avatar || undefined,
      settings: input.settings || undefined,
      status: "draft",
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as Project;
}

export async function listProjects(): Promise<Project[]> {
  const sb = supabaseBrowser();
  const { data, error } = await sb
    .from("projects")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(100);
  if (error) return [];
  return (data || []) as Project[];
}

export async function getProject(id: string): Promise<Project | null> {
  const sb = supabaseBrowser();
  const { data } = await sb.from("projects").select("*").eq("id", id).maybeSingle();
  return (data as Project) || null;
}

export async function updateProject(id: string, patch: Partial<Project>) {
  const sb = supabaseBrowser();
  const { error } = await sb.from("projects").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteProject(id: string) {
  const sb = supabaseBrowser();
  const { error } = await sb.from("projects").delete().eq("id", id);
  if (error) throw error;
}

/** Simpan deck + slides. Deck terakhir dipakai ulang agar tidak menumpuk. */
export async function saveDeck(projectId: string, slides: Slide[], deckTitle = "Draft Presentasi") {
  const sb = supabaseBrowser();
  const user = await currentUser();
  if (!user) throw new Error("Belum login");

  const { data: existing } = await sb
    .from("decks")
    .select("id, version")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(1);
  const prev = (existing || [])[0];

  let deckId: string;
  if (prev?.id) {
    deckId = prev.id;
    await sb.from("slides").delete().eq("deck_id", deckId);
    await sb
      .from("decks")
      .update({
        title: deckTitle,
        slide_count: slides.length,
        version: (prev.version || 1) + 1,
        updated_at: new Date().toISOString(),
      })
      .eq("id", deckId);
  } else {
    const { data: deck, error: dErr } = await sb
      .from("decks")
      .insert({ project_id: projectId, user_id: user.id, title: deckTitle, slide_count: slides.length })
      .select("*")
      .single();
    if (dErr) throw dErr;
    deckId = deck.id;
  }

  if (slides.length) {
    const rows = slides.map((s, i) => ({
      deck_id: deckId,
      project_id: projectId,
      user_id: user.id,
      position: i,
      layout: s.layout,
      title: s.title,
      subtitle: s.subtitle || null,
      bullets: s.bullets || [],
      notes: s.notes || null,
      chart: s.chart || null,
      image_url: s.image_url || null,
      image_prompt: s.image_prompt || null,
      duration_sec: s.duration_sec || 15,
      // kolom jsonb untuk data slide yang tidak punya kolom sendiri:
      // video, storyboard, animasi halaman, dan hotspot buku interaktif.
      // Tanpa ini, semua fitur itu hilang begitu proyek dimuat ulang.
      meta: {
        video: s.video || null,
        scene: s.scene || null,
        motion: s.motion || null,
        bookMotion: s.bookMotion || null,
        pageKind: s.pageKind || null,
        hotspots: s.hotspots || null,
        hotspotCues: s.hotspotCues || null,
      },
    }));
    const { error: sErr } = await sb.from("slides").insert(rows);
    if (sErr) throw sErr;
  }

  await sb.from("projects").update({ slide_count: slides.length, status: "ready" }).eq("id", projectId);
  return { id: deckId };
}

export async function loadDeck(projectId: string): Promise<{ slides: Slide[]; deckId?: string }> {
  const sb = supabaseBrowser();
  const { data: decks } = await sb
    .from("decks")
    .select("*")
    .eq("project_id", projectId)
    .order("created_at", { ascending: false })
    .limit(1);
  const deck = (decks || [])[0];
  if (!deck) return { slides: [] };
  const { data } = await sb.from("slides").select("*").eq("deck_id", deck.id).order("position");
  const slides = (data || []).map((row: any) => {
    const meta = row.meta && typeof row.meta === "object" ? row.meta : {};
    return {
      ...row,
      video: meta.video || null,
      scene: meta.scene || null,
      motion: meta.motion || undefined,
      bookMotion: meta.bookMotion || undefined,
      pageKind: meta.pageKind || undefined,
      hotspots: meta.hotspots || undefined,
      hotspotCues: meta.hotspotCues || undefined,
    } as Slide;
  });
  return { slides, deckId: deck.id };
}

export async function saveSources(projectId: string, sources: Source[]) {
  const sb = supabaseBrowser();
  const user = await currentUser();
  if (!user) return;
  const rows = sources.map((s) => ({
    project_id: projectId,
    user_id: user.id,
    kind: s.kind,
    name: s.name,
    storage_path: s.storage_path || null,
    source_url: s.source_url || null,
    page_count: s.page_count || null,
    char_count: s.char_count || 0,
    extracted_text: (s.extracted_text || "").slice(0, 400000),
    meta: s.meta || {},
    status: "ready",
  }));
  if (!rows.length) return;
  await sb.from("sources").delete().eq("project_id", projectId);
  const { error } = await sb.from("sources").insert(rows);
  if (error) throw error;
}

export async function listSources(projectId: string): Promise<Source[]> {
  const sb = supabaseBrowser();
  const { data } = await sb.from("sources").select("*").eq("project_id", projectId).order("created_at");
  return (data || []) as Source[];
}

/** Unggah file asli ke storage bucket `sources` */
export async function uploadSourceFile(projectId: string, file: File): Promise<string | null> {
  const sb = supabaseBrowser();
  const user = await currentUser();
  if (!user) return null;
  const safe = file.name.replace(/[^\w.\-]+/g, "_");
  const path = `${user.id}/${projectId}/${Date.now()}-${safe}`;
  const { error } = await sb.storage.from("sources").upload(path, file, { upsert: false, contentType: file.type });
  if (error) return null;
  return path;
}

export async function createRenderRecord(projectId: string, deckId: string | null, format: string) {
  const sb = supabaseBrowser();
  const user = await currentUser();
  if (!user) return null;
  const { data } = await sb
    .from("renders")
    .insert({ project_id: projectId, deck_id: deckId, user_id: user.id, format, status: "rendering" })
    .select("*")
    .single();
  return data;
}

export async function finishRenderRecord(
  id: string,
  patch: { status: string; duration_sec?: number; frames?: number; output_path?: string; output_url?: string; error?: string; meta?: any }
) {
  const sb = supabaseBrowser();
  await sb
    .from("renders")
    .update({ ...patch, finished_at: new Date().toISOString(), progress: patch.status === "done" ? 100 : 0 })
    .eq("id", id);
}

export async function uploadRenderBlob(userId: string, projectId: string, blob: Blob, ext = "webm") {
  const sb = supabaseBrowser();
  const path = `${userId}/${projectId}/${Date.now()}-render.${ext}`;
  const { error } = await sb.storage.from("renders").upload(path, blob, { contentType: blob.type || "video/webm" });
  if (error) return null;
  const { data } = sb.storage.from("renders").getPublicUrl(path);
  return { path, url: data.publicUrl };
}

/**
 * Unggah aset media (video/poster) untuk slide.
 *
 * Login  → Supabase Storage `assets` (URL publik, proyek tetap ringan).
 * Demo   → data URL perangkat, dibatasi agar localStorage tidak penuh/rusak.
 * Mengembalikan `null` bila gagal supaya pemanggil bisa menampilkan pesan jujur
 * (lebih baik daripada menyimpan slide dengan video yang tidak ada).
 */
export async function uploadAsset(
  file: File,
  kind: "video" | "image" = "video"
): Promise<{ url: string; path?: string } | null> {
  const sb = supabaseBrowser();
  const user = await currentUser();
  const clean = (file.name || kind).replace(/[^\w.-]+/g, "-").slice(-60);
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name || "") || [])[1] || (kind === "video" ? "mp4" : "png");

  if (user) {
    const path = `${user.id}/${kind}/${Date.now().toString(36)}-${clean}`;
    const { error } = await sb.storage.from("assets").upload(path, file, {
      contentType: file.type || (kind === "video" ? "video/mp4" : "image/png"),
      upsert: false,
    });
    if (error) return null;
    return { url: sb.storage.from("assets").getPublicUrl(path).data.publicUrl, path };
  }

  // mode demo: batas 24 MB supaya tidak menghabiskan kuota perangkat
  if (file.size > 24 * 1024 * 1024) return null;
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Gagal membaca berkas"));
    r.readAsDataURL(file);
  }).catch(() => null);
  return data ? { url: data } : null;
}

export async function listRenders(projectId: string) {
  const sb = supabaseBrowser();
  const { data } = await sb.from("renders").select("*").eq("project_id", projectId).order("created_at", { ascending: false });
  return data || [];
}

export async function logActivity(action: string, projectId?: string, detail: any = {}) {
  const sb = supabaseBrowser();
  const user = await currentUser();
  if (!user) return;
  await sb.from("activity_log").insert({ user_id: user.id, project_id: projectId || null, action, detail });
}

export async function createShareLink(projectId: string, deckId?: string | null, mode: "slides" | "video" = "slides") {
  const sb = supabaseBrowser();
  const user = await currentUser();
  if (!user) return null;
  const { data, error } = await sb
    .from("share_links")
    .insert({ project_id: projectId, deck_id: deckId || null, user_id: user.id, mode })
    .select("*")
    .single();
  if (error) return null;
  return data;
}

export async function getSharedDeck(token: string) {
  const sb = supabaseBrowser();
  const { data: link } = await sb.from("share_links").select("*").eq("token", token).maybeSingle();
  if (!link) return null;
  const project = await getProject(link.project_id);
  if (!project) return null;
  const { slides } = await loadDeck(link.project_id);
  return { link, project, slides };
}
