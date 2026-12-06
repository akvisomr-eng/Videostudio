"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Bot,
  Captions,
  CheckCircle2,
  Clapperboard,
  Clock,
  Download,
  FileText,
  Film,
  Globe2,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Mic,
  MonitorPlay,
  Palette,
  Pause,
  Play,
  Plus,
  Presentation,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  Copy,
  Check,
  Keyboard,
  ImagePlus,
  Trash2,
  Type,
  UploadCloud,
  Users,
  UserRound,
  Wand2,
  X,
} from "lucide-react";

import { AvatarAny, AvatarStage, PixarBadge } from "@/components/AvatarStage";
import { SlideCanvas } from "@/components/SlideCanvas";
import { VideoEditor } from "@/components/VideoEditor";
import { Modal, Progress, Spinner, Tabs, useToast } from "@/components/ui";
import { AgentPanel } from "@/components/AgentPanel";
import { ReviewPanel } from "@/components/ReviewPanel";
import { Brain, } from "lucide-react";
import { AVATAR_EXPRESSIONS, AVATAR_PRESETS, animateState, type ExpressionKey } from "@/lib/avatar";
import {
  generateFromPhoto,
  generatorStatus,
  listLocalCustom,
  saveCustomAvatar,
  stylizeLocally,
  type LocalCustomAvatar,
} from "@/lib/avatarGen";
import { PortraitAvatar } from "@/components/PortraitAvatar";
import {
  PIXAR_AVATARS,
  PIXAR_PREFIX,
  PIXAR_PROMPT_TEMPLATE,
  PIXAR_PROMPT_VARIABLES,
  getPixarAvatar,
  isPixarAvatar,
  isPortraitAvatar,
} from "@/lib/pixar";
import { generateDeck } from "@/lib/engine";
import { extractFromFile, extractUrl, guessKind, fileToDataUrl } from "@/lib/ingest";
import { fullScript, slideNarration } from "@/lib/narasi";
import { neededSlideSeconds } from "@/lib/playback";
import {
  Narrator,
  genderFromPreset,
  loadVoices,
  normalizeForSpeech,
  voicesForLang,
  voiceSupportInfo,
  hasGenderVoice,
  guessVoiceGender,
  type VoicePickOptions,
} from "@/lib/speech";
import {
  NEURAL_VOICES,
  NeuralNarrator,
  neuralStatus,
  neuralVoiceById,
  pickNeuralVoice,
} from "@/lib/ttsNeural";
import { autoplay } from "@/lib/autorun";
import {
  downloadBlob,
  exportImages,
  exportPdf,
  exportPptx,
  exportScript,
  recordPresentation,
} from "@/lib/export";
import {
  createProject,
  createRenderRecord,
  createShareLink,
  finishRenderRecord,
  loadLocal,
  logActivity,
  saveDeck,
  saveLocal,
  saveSources,
  uploadAsset,
  uploadRenderBlob,
  uploadSourceFile,
  currentUser,
} from "@/lib/store";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  THEME_PRESETS,
  aspectSize,
  fmtDuration,
  totalDuration,
  type AvatarConfig,
  type DeckSettings,
  type Slide,
  type SlideKind,
  type Source,
  type SourceKind,
  type Theme,
} from "@/lib/types";

const SOURCE_ICON: Record<string, any> = {
  pdf: FileText,
  docx: FileText,
  image: ImageIcon,
  url: Globe2,
  text: Type,
};

const LAYOUT_LABEL: Record<SlideKind, string> = {
  cover: "Sampul",
  agenda: "Agenda",
  bullets: "Poin",
  stats: "Statistik",
  quote: "Kutipan",
  compare: "Perbandingan",
  chart: "Grafik",
  image: "Gambar",
  video: "Video",
  timeline: "Timeline",
  closing: "Penutup",
};

function StudioInner() {
  const router = useRouter();
  const params = useSearchParams();
  const demo = params.get("demo") === "1";
  const projectIdParam = params.get("project");
  const toast = useToast();

  const [ready, setReady] = useState(false);
  const [isDemo, setIsDemo] = useState(demo);
  const [user, setUser] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  const [title, setTitle] = useState("Presentasi Baru");
  const [sources, setSources] = useState<Source[]>([]);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [summary, setSummary] = useState("");
  const [projectId, setProjectId] = useState<string | null>(projectIdParam);

  const [theme, setTheme] = useState<Theme>({ preset: "aurora", accent: "#12cf90", background: "#0b1220", font: "Inter" });
  const [avatar, setAvatar] = useState<AvatarConfig>({ preset: "pixar:eksekutif", illustration: true, expression: "warm", name: "Pak Dirga" });
  const [settings, setSettings] = useState<DeckSettings>({ language: "id", narrator: true, captions: true, music: false, aspect: "16:9", ttsEngine: "neural" });

  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [talking, setTalking] = useState(false);
  const [tab, setTab] = useState<"sumber" | "slide" | "avatar" | "avatar3d" | "tampilan">("sumber");
  const [urlInput, setUrlInput] = useState("");
  const [pasted, setPasted] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [previewSlide, setPreviewSlide] = useState<Slide | null>(null);
  const [exportModal, setExportModal] = useState(false);
  const [recording, setRecording] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [autoSavedAt, setAutoSavedAt] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [testingVoice, setTestingVoice] = useState(false);
  const [neuralReady, setNeuralReady] = useState<boolean | null>(null);
  const [lipRate, setLipRate] = useState(1);
  /** tempo bibir hasil kalibrasi agen animasi (menimpa nilai sesaat dari tes suara) */
  const [agentLipRate, setAgentLipRate] = useState<number | null>(null);
  const [lipText, setLipText] = useState("");
  const [lipStart, setLipStart] = useState(0);
  // generator avatar dari foto
  const [photoBusy, setPhotoBusy] = useState<string | null>(null);
  const [genReady, setGenReady] = useState<boolean | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const [customList, setCustomList] = useState<LocalCustomAvatar[]>([]);
  const [genPreview, setGenPreview] = useState<{
    dataURL: string;
    openURL?: string;
    landmarks?: any;
    provider: string;
    name?: string;
  } | null>(null);
  const [photoRole, setPhotoRole] = useState("guru TK");
  const [photoBg, setPhotoBg] = useState("soft cream pastel");
  const [photoGender, setPhotoGender] = useState<"male" | "female" | "auto">("auto");
  const [photoName, setPhotoName] = useState("");
  const photoInput = useRef<HTMLInputElement | null>(null);
  const testNarrator = useRef<Narrator | null>(null);
  const testNeural = useRef<NeuralNarrator | null>(null);
  const [promptVars, setPromptVars] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    for (const v of PIXAR_PROMPT_VARIABLES) init[v.key] = v.options[0];
    return init;
  });
  const slideImageInput = useRef<HTMLInputElement | null>(null);

  const playerCanvas = useRef<HTMLCanvasElement | null>(null);
  const startPlayRef = useRef<() => void>(() => {});
  const saveNowRef = useRef<() => void>(() => {});
  const playHandle = useRef<any>(null);
  const recordHandle = useRef<any>(null);
  const fileInput = useRef<HTMLInputElement | null>(null);

  /* ------------------------------- init ------------------------------- */
  useEffect(() => {
    let mounted = true;
    (async () => {
      if (demo) {
        setIsDemo(true);
        const local = loadLocal();
        if (local && mounted) {
          if (local.project?.title) setTitle(local.project.title);
          if (local.project?.theme) setTheme(local.project.theme as Theme);
          if (local.project?.avatar) setAvatar(local.project.avatar as AvatarConfig);
          if (local.project?.settings) setSettings(local.project.settings as DeckSettings);
          if (local.slides?.length) setSlides(local.slides);
          if (local.sources?.length) setSources(local.sources);
          if (local.summary) setSummary(local.summary);
        }
        setReady(true);
        return;
      }
      try {
        const sb = supabaseBrowser();
        const { data } = await sb.auth.getUser();
        if (!data.user) {
          router.replace("/login?next=/studio" + (projectIdParam ? `?project=${projectIdParam}` : ""));
          return;
        }
        setUser(data.user);
        if (projectIdParam) {
          const { data: pr } = await sb.from("projects").select("*").eq("id", projectIdParam).maybeSingle();
          if (pr) {
            setTitle(pr.title);
            setTheme(pr.theme as Theme);
            setAvatar({ ...(pr.avatar as AvatarConfig), illustration: true });
            setSettings(pr.settings as DeckSettings);
            const { data: decks } = await sb
              .from("decks")
              .select("*")
              .eq("project_id", pr.id)
              .order("created_at", { ascending: false })
              .limit(1);
            const deck = (decks || [])[0];
            if (deck) {
              const { data: sl } = await sb.from("slides").select("*").eq("deck_id", deck.id).order("position");
              // `meta` menyimpan video/scene/animasi/hotspot — tanpa digabung di
              // sini, membuka proyek dari Locker kehilangan fitur-fitur tersebut.
              setSlides(
                ((sl || []) as any[]).map((row) => {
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
                })
              );
            }
            const { data: sr } = await sb.from("sources").select("*").eq("project_id", pr.id).order("created_at");
            setSources((sr || []) as Source[]);
            setProjectId(pr.id);
          }
        }
      } catch (e: any) {
        toast.push("Gagal memuat workspace: " + (e?.message || e), "err");
      } finally {
        if (mounted) setReady(true);
      }
    })();
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // deck hasil "Salin" di Locker: tempel otomatis bila workspace masih kosong
  useEffect(() => {
    if (!ready || slides.length) return;
    pasteCopiedDeck();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  /* daftar suara perangkat */
  useEffect(() => {
    setCustomList(listLocalCustom());
    generatorStatus().then((st) => setGenReady(st.ready));
    loadVoices().then((v) => setVoices(v));
    const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
    if (synth) {
      const on = () => setVoices(synth.getVoices() || []);
      synth.addEventListener("voiceschanged", on);
      return () => synth.removeEventListener("voiceschanged", on);
    }
  }, []);

  /* pintasan keyboard */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement;
      if (el && /input|textarea|select/i.test(el.tagName)) return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        setActive((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setActive((i) => Math.max(0, i - 1));
      } else if (e.key === " ") {
        e.preventDefault();
        startPlayRef.current?.();
      } else if (e.key.toLowerCase() === "s" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        saveNowRef.current?.();
      } else if (e.key === "?" || (e.key === "/" && e.shiftKey)) {
        setShortcutsOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [slides.length]);

  /* autosave (mode demo: lokal; login: Supabase) */
  useEffect(() => {
    if (!ready || !slides.length) return;
    const id = setTimeout(async () => {
      if (isDemo) {
        persistLocal();
        setAutoSavedAt(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }));
        return;
      }
      if (!user) return;
      try {
        setSaving(true);
        let pid = projectId;
        if (!pid) {
          const pr = await createProject({ title, summary, theme, avatar, settings });
          pid = pr?.id || null;
          if (pid) {
            setProjectId(pid);
            const url = new URL(window.location.href);
            url.searchParams.set("project", pid);
            window.history.replaceState({}, "", url.toString());
          }
        }
        if (pid) {
          const sb = supabaseBrowser();
          await sb.from("projects").update({ title, summary, theme, avatar, settings, slide_count: slides.length }).eq("id", pid);
          await saveDeck(pid, slides, title);
          setAutoSavedAt(new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }));
        }
      } catch {
        /* diamkan, simpan manual tetap tersedia */
      } finally {
        setSaving(false);
      }
    }, 1400);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides, theme, avatar, settings, title, ready]);

  const activeSlide = slides[active] || null;
  const total = useMemo(() => totalDuration(slides as any), [slides]);

  const persistLocal = useCallback(
    (nextSlides = slides, nextSources = sources, extra: any = {}) => {
      if (!isDemo) return;
      saveLocal({
        project: { title, theme, avatar, settings, ...extra },
        slides: nextSlides,
        sources: nextSources,
        summary,
      });
    },
    [isDemo, title, theme, avatar, settings, slides, sources, summary]
  );

  useEffect(() => {
    if (isDemo && ready) persistLocal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides, sources, title, theme, avatar, settings, ready]);

  /* ------------------------------ sumber ------------------------------ */

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    setBusy("Mengekstrak dokumen…");
    setProgress(0);
    const newSources: Source[] = [];
    const texts: string[] = [];

    for (const file of list) {
      try {
        const { kind, result } = await extractFromFile(file, (p) => setProgress(p * 100));
        if (kind === "unsupported") {
          toast.push(`${file.name}: format belum didukung.`, "err");
          continue;
        }
        let storagePath: string | null = null;
        if (!isDemo && projectId) {
          storagePath = await uploadSourceFile(projectId, file);
        }
        newSources.push({
          kind: kind as SourceKind,
          name: file.name,
          storage_path: storagePath,
          page_count: result.pageCount || null,
          char_count: result.text.length,
          extracted_text: result.text,
          meta: result.meta || {},
        });
        if (result.text) texts.push(result.text);
        else if (result.images?.length) {
          // gambar tanpa OCR → tetap bisa jadi slide visual
          texts.push(`[[GAMBAR:${file.name}]]`);
        }
      } catch (e: any) {
        toast.push(`${file.name}: ${e?.message || "gagal diekstrak"}`, "err");
      }
    }

    setProgress(0);
    setBusy(null);
    if (!newSources.length) return;

    const merged = [...sources, ...newSources];
    setSources(merged);
    toast.push(`${newSources.length} sumber berhasil dibaca.`, "ok");

    await buildDeck(texts.join("\n\n"), merged);
  }

  async function addUrl() {
    const raw = urlInput.trim();
    if (!raw) return;
    if (!/^https?:\/\//i.test(raw)) {
      toast.push("URL harus dimulai dengan http:// atau https://", "err");
      return;
    }
    setBusy("Mengambil isi halaman…");
    try {
      const res = await extractUrl(raw);
      const src: Source = {
        kind: "url",
        name: res.meta?.title || raw,
        source_url: raw,
        char_count: res.text.length,
        extracted_text: res.text,
        meta: { siteName: res.meta?.siteName, images: res.meta?.images },
      };
      const merged = [...sources, src];
      setSources(merged);
      setUrlInput("");
      toast.push("Halaman berhasil diambil.", "ok");
      await buildDeck([...sources.map((s) => s.extracted_text || ""), res.text].join("\n\n"), merged);
    } catch (e: any) {
      toast.push(e?.message || "Gagal mengambil URL", "err");
    } finally {
      setBusy(null);
    }
  }

  async function addPasted() {
    const text = pasted.trim();
    if (text.length < 40) {
      toast.push("Tempel teks minimal 40 karakter.", "err");
      return;
    }
    const src: Source = {
      kind: "text",
      name: text.slice(0, 48).replace(/\s+/g, " ") + "…",
      char_count: text.length,
      extracted_text: text,
      meta: {},
    };
    const merged = [...sources, src];
    setSources(merged);
    setPasted("");
    await buildDeck([...sources.map((s) => s.extracted_text || ""), text].join("\n\n"), merged);
  }

  async function buildDeck(fullText: string, activeSources = sources) {
    if (!fullText || fullText.replace(/\[\[.*?\]\]/g, "").trim().length < 60) {
      toast.push("Teks terlalu pendek untuk dijadikan presentasi.", "err");
      return;
    }
    setBusy("Menyusun slide & narasi…");
    await new Promise((r) => setTimeout(r, 260));

    const { slides: deck, summary: sm } = generateDeck(fullText, {
      title: title !== "Presentasi Baru" ? title : undefined,
      language: settings.language,
      maxBullets: 4,
    });

    // sisipkan gambar dari sumber gambar ke slide akhir (visual)
    const imageSources = activeSources.filter((s) => s.kind === "image" && s.meta?.imageUrl);
    imageSources.slice(0, 3).forEach((img, i) => {
      deck.splice(Math.min(deck.length - 1, 2 + i), 0, {
        id: `img_${Date.now()}_${i}`,
        position: 0,
        layout: "image",
        title: img.name.replace(/\.[a-z0-9]+$/i, ""),
        subtitle: null,
        bullets: img.extracted_text
          ? img.extracted_text.split(/[.;]/).slice(0, 3).map((t) => ({ text: t.trim() })).filter((b) => b.text.length > 8)
          : [{ text: "Visual pendukung dari dokumen Anda." }],
        notes: img.extracted_text?.slice(0, 400) || null,
        chart: null,
        image_url: img.meta?.imageUrl || null,
        image_prompt: img.name,
        duration_sec: 14,
      });
    });

    deck.forEach((s, i) => (s.position = i));
    const newTitle =
      title !== "Presentasi Baru"
        ? title
        : deck[0]?.title?.slice(0, 70) || "Presentasi Baru";

    setSlides(deck);
    setTitle(newTitle);
    setSummary(sm);
    setActive(0);
    setTab("slide");
    setBusy(null);
    toast.push(`${deck.length} slide berhasil dibuat.`, "ok");

    // simpan ke Supabase bila login
    if (!isDemo && user) {
      try {
        let pid = projectId;
        if (!pid) {
          const pr = await createProject({ title: newTitle, summary: sm, theme, avatar, settings });
          if (pr) {
            pid = pr.id;
            setProjectId(pr.id);
            const url = new URL(window.location.href);
            url.searchParams.set("project", pr.id);
            window.history.replaceState({}, "", url.toString());
          }
        }
        if (pid) {
          await saveDeck(pid, deck, newTitle);
          await saveSources(
            pid,
            activeSources.map((s) => ({
              ...s,
              extracted_text: (s.extracted_text || "").slice(0, 200000),
              meta: { ...(s.meta || {}), imageUrl: s.meta?.imageUrl?.slice(0, 512000) },
            }))
          );
          await logActivity("generate_deck", pid, { slides: deck.length });
        }
      } catch (e: any) {
        toast.push("Tersimpan lokal, tapi gagal sinkron ke Supabase: " + (e?.message || e), "err");
        saveLocal({ project: { title: newTitle, theme, avatar, settings }, slides: deck, sources: activeSources, summary: sm });
      }
    }
  }

  /* ------------------------- edit slide ------------------------- */

  /**
   * Terapkan suntingan slide. Dua hal dijaga otomatis:
   *  1. naskah mengikuti isi slide bila guru tidak sedang menyunting naskahnya
   *     sendiri — dulu poin yang diubah bisa tidak ikut dinarasikan;
   *  2. durasi tidak pernah lebih pendek dari kebutuhan bicara + jeda, sehingga
   *     slide tidak berganti di tengah kalimat.
   */
  function patchSlide(idx: number, patch: Partial<Slide>) {
    setSlides((prev) =>
      prev.map((s, i) => {
        if (i !== idx) return s;
        let next: Slide = { ...s, ...patch };
        const narrationEdited = "notes" in patch;
        const contentChanged = ["title", "subtitle", "bullets", "layout", "chart"].some((k) => k in patch);
        if (contentChanged && !narrationEdited) {
          const auto = slideNarration(next, i, prev.length, settings.language);
          // catatan pembicara buatan pengguna tidak ditimpa
          const old = (s.notes || "").trim();
          const wasAuto = !old || old === (slideNarration(s, i, prev.length, settings.language) || "").trim();
          if (wasAuto) next = { ...next, notes: auto };
        }
        const narration = (next.notes || "").trim() || slideNarration(next, i, prev.length, settings.language);
        // minimum bicara (tanpa durasi pilihan pengguna) vs durasi yang diminta.
        // Pengguna boleh MENDEKATKAN durasi, tapi tidak boleh di bawah kebutuhan
        // bicara — dulu angka yang terlalu kecil langsung memotong narasi.
        const speechNeed = neededSlideSeconds(narration, 0);
        const requested = Number(next.duration_sec || 0) || 6;
        next = { ...next, duration_sec: Math.max(speechNeed, requested) };
        return next;
      })
    );
  }

  function moveSlide(idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= slides.length) return;
    const next = [...slides];
    [next[idx], next[j]] = [next[j], next[idx]];
    next.forEach((s, i) => (s.position = i));
    setSlides(next);
    setActive(j);
  }

  function removeSlide(idx: number) {
    const next = slides.filter((_, i) => i !== idx);
    next.forEach((s, i) => (s.position = i));
    setSlides(next);
    setActive(Math.max(0, Math.min(active, next.length - 1)));
  }

  function addSlide() {
    const s: Slide = {
      id: `new_${Date.now()}`,
      position: slides.length,
      layout: "bullets",
      title: "Slide Baru",
      subtitle: null,
      bullets: [{ text: "Tulis poin pertama di sini." }],
      notes: null,
      chart: null,
      image_url: null,
      image_prompt: null,
      duration_sec: 14,
    };
    setSlides([...slides, s]);
    setActive(slides.length);
  }

  function duplicateSlide(idx: number) {
    const src = slides[idx];
    if (!src) return;
    const copy: Slide = { ...src, id: `cp_${Date.now()}`, position: idx + 1 };
    const next = [...slides];
    next.splice(idx + 1, 0, copy);
    next.forEach((s2, i) => (s2.position = i));
    setSlides(next);
    setActive(idx + 1);
    toast.push("Slide diduplikasi.", "ok");
  }

  async function attachImageToSlide(file: File) {
    try {
      const data = await fileToDataUrl(file);
      patchSlide(active, { image_url: data, layout: activeSlide?.layout === "cover" ? "image" : (activeSlide?.layout || "image") });
      toast.push("Gambar ditambahkan ke slide.", "ok");
    } catch {
      toast.push("Gagal membaca gambar.", "err");
    }
  }

  /**
   * Samakan durasi slide dengan panjang narasi + 1,4 detik jeda. Ini satu-satunya
   * tombol "sesuaikan durasi"; perhitungannya sama dengan agen Tata Letak supaya
   * angka di editor, hasil agen, dan hasil rekaman selalu identik.
   */
  function matchNarrationDuration(index: number) {
    const slide = slides[index];
    if (!slide) return;
    const narration = narrationFor(slide, index);
    patchSlide(index, { duration_sec: neededSlideSeconds(narration, 6) });
  }

  /** Naskah yang benar-benar diucapkan: catatan pembicara bila ada, jika tidak hasil generator. */
  function narrationFor(slide: Slide, index: number) {
    const notes = (slide.notes || "").trim();
    return notes.length >= 40 ? notes : slideNarration(slide, index, slides.length, settings.language);
  }

  function regenerateNarration() {
    const updated = slides.map((s, i) => ({
      ...s,
      notes: slideNarration(s, i, slides.length, settings.language),
    }));
    setSlides(updated);
    toast.push("Narasi diperbarui untuk semua slide.", "ok");
  }

  async function regenerateAll() {
    const text = sources.map((s) => s.extracted_text || "").join("\n\n");
    if (!text.trim()) {
      toast.push("Belum ada sumber teks.", "err");
      return;
    }
    await buildDeck(text, sources);
  }

  /**
   * Tempel isi presentasi hasil "Salin" di Locker sebagai deck baru.
   * Tanpa ini, tombol salin di Locker hanya menumpuk data tanpa cara memakainya.
   */
  async function pasteCopiedDeck(): Promise<boolean> {
    let raw: string | null = null;
    try {
      raw = sessionStorage.getItem("vs_copy_slides");
    } catch {
      return false;
    }
    if (!raw) return false;
    try {
      const list = JSON.parse(raw) as Slide[];
      if (!Array.isArray(list) || !list.length) return false;
      const fresh = list.map((s, i) => ({ ...s, id: `cp_${Date.now()}_${i}`, position: i }));
      setSlides(fresh);
      setActive(0);
      setTab("slide");
      sessionStorage.removeItem("vs_copy_slides");
      toast.push(
        `${fresh.length} slide ditempel dari Locker. Simpan sebagai proyek baru agar permanen.`,
        "info"
      );
      return true;
    } catch {
      return false;
    }
  }

  async function saveNow() {
    if (isDemo) {
      persistLocal();
      toast.push("Tersimpan di perangkat ini.", "ok");
      return;
    }
    if (!user) return;
    setBusy("Menyimpan…");
    try {
      let pid = projectId;
      if (!pid) {
        const pr = await createProject({ title, summary, theme, avatar, settings });
        pid = pr?.id || null;
        if (pid) {
          setProjectId(pid);
          const url = new URL(window.location.href);
          url.searchParams.set("project", pid);
          window.history.replaceState({}, "", url.toString());
        }
      }
      if (!pid) throw new Error("Gagal membuat proyek");
      const sb = supabaseBrowser();
      await sb.from("projects").update({ title, summary, theme, avatar, settings, slide_count: slides.length }).eq("id", pid);
      await saveDeck(pid, slides, title);
      await saveSources(pid, sources);
      toast.push("Proyek tersimpan di Supabase.", "ok");
    } catch (e: any) {
      toast.push(e?.message || "Gagal menyimpan", "err");
    } finally {
      setBusy(null);
    }
  }

  /* ------------------------------ putar ------------------------------ */

  function startPlay() {
    if (!slides.length) return;
    if (playing) {
      if (playHandle.current?.toggle) {
        playHandle.current.toggle();
        setTalking(!playHandle.current.paused);
        return;
      }
      stopPlay();
      return;
    }
    setPlaying(true);
  }

  function stopPlay() {
    playHandle.current?.stop();
    playHandle.current = null;
    setPlaying(false);
    setTalking(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }

  // mulai autoplay setelah canvas pemutar ter-mount
  useEffect(() => {
    if (!playing) return;
    const cv = playerCanvas.current;
    if (!cv) return;
    const aspect = aspectSize(settings.aspect);
    cv.width = 1280;
    cv.height = Math.round((1280 * aspect.h) / aspect.w);
    playHandle.current = autoplay(
      cv,
      {
        slides,
        theme,
        avatar,
        settings,
        projectTitle: title,
        loop: false,
        // suara mengikuti pilihan pengguna, bukan hanya preset avatar
        voiceURI: settings.voiceURI || undefined,
        voiceGender: effectiveGender(),
        voiceRate: settings.voiceRate ?? 1,
        // pakai neural hanya bila layanan sudah terverifikasi siap
        ttsEngine: neuralOn() && neuralReady ? "neural" : "device",
        neuralVoice: activeNeuralVoice().id,
        // hasil kalibrasi Agen Animasi dipakai sampai audio asli terukur
        lipRate: agentLipRate ?? undefined,
      },
      {
        onSlide: (i) => setActive(i),
        onTalking: (t) => setTalking(t),
        onVoice: (info) => {
          if (!info.matchesGender && !neuralOn()) {
            toast.push(
              `Suara "${info.name}" bukan karakter ${effectiveGender() === "male" ? "pria" : "wanita"}. Nada disesuaikan — pilih suara lain di panel Suara agar lebih pas.`,
              "info"
            );
          }
        },
        onEnd: () => {
          setPlaying(false);
          setTalking(false);
        },
      }
    );
    return () => {
      playHandle.current?.stop();
      playHandle.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  useEffect(() => {
    return () => {
      playHandle.current?.stop();
      recordHandle.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  /* ------------------------------ ekspor ------------------------------ */

  async function doExport(kind: "video" | "pdf" | "pptx" | "png" | "script" | "share") {
    if (!slides.length) {
      toast.push("Belum ada slide untuk diekspor.", "err");
      return;
    }
    if (kind === "script") {
      exportScript(fullScript(slides, settings.language), title);
      toast.push("Script narasi diunduh.", "ok");
      return;
    }
    if (kind === "pdf") {
      setBusy("Menghasilkan PDF…");
      try {
        await exportPdf(slides, theme, avatar, settings, title);
        toast.push("PDF siap.", "ok");
      } catch (e: any) {
        toast.push("Gagal membuat PDF: " + (e?.message || e), "err");
      } finally {
        setBusy(null);
      }
      return;
    }
    if (kind === "pptx") {
      setBusy("Menghasilkan PowerPoint…");
      try {
        await exportPptx(slides, theme, avatar, settings, title);
        toast.push("PowerPoint siap.", "ok");
      } catch (e: any) {
        toast.push("Gagal membuat PPTX: " + (e?.message || e), "err");
      } finally {
        setBusy(null);
      }
      return;
    }
    if (kind === "png") {
      setBusy("Merender gambar tiap slide…");
      try {
        await exportImages(slides, theme, avatar, settings, title);
        toast.push("Gambar slide diunduh.", "ok");
      } finally {
        setBusy(null);
      }
      return;
    }
    if (kind === "share") {
      if (isDemo || !projectId) {
        toast.push("Bagikan tautan perlu login & proyek tersimpan.", "err");
        return;
      }
      const link = await createShareLink(projectId, null, "slides");
      if (!link) {
        toast.push("Gagal membuat tautan.", "err");
        return;
      }
      const url = `${window.location.origin}/s/${link.token}`;
      setShareUrl(url);
      await navigator.clipboard?.writeText(url).catch(() => {});
      toast.push("Tautan publik dibuat & disalin.", "ok");
      return;
    }

    // video
    setRecording(true);
    setExportModal(true);
    setProgress(0);
    const render = !isDemo && projectId ? await createRenderRecord(projectId, null, "webm") : null;
    recordHandle.current = await recordPresentation({
      slides,
      theme,
      avatar,
      settings,
      projectTitle: title,
      fps: 30,
      // video memakai suara neural dewasa bila tersedia (audio ikut terekam)
      ttsEngine: neuralOn() && neuralReady !== false ? "neural" : "device",
      neuralVoice: activeNeuralVoice().id,
      voiceGender: effectiveGender(),
      onProgress: (p) => setProgress(p),
      onSlide: (i) => setActive(i),
      onDone: async (blob, ext) => {
        downloadBlob(blob, `${title.replace(/[^\w]+/g, "-").toLowerCase()}.${ext}`);
        if (render && !isDemo && user) {
          const up = await uploadRenderBlob(user.id, projectId!, blob, ext);
          await finishRenderRecord(render.id, {
            status: "done",
            duration_sec: totalDuration(slides as any),
            frames: slides.length,
            output_path: up?.path,
            output_url: up?.url,
            meta: { mime: blob.type, size: blob.size },
          });
        }
        setRecording(false);
        toast.push("Video berhasil direkam & diunduh.", "ok");
        logActivity("render_video", projectId || undefined, { slides: slides.length });
      },
      onError: (e) => {
        setRecording(false);
        toast.push(e.message, "err");
      },
    });
  }

  async function handlePhotoToAvatar(file: File) {
    setGenPreview(null);
    const name = photoName.trim() || file.name.replace(/\.[a-z0-9]+$/i, "");
    const useServer = genReady !== false;
    setPhotoBusy(useServer ? "Membuat avatar 3D dari foto…" : "Menstilasi foto…");
    try {
      let result;
      if (useServer) {
        try {
          result = await generateFromPhoto({ file, role: photoRole, background: photoBg, gender: photoGender, name });
        } catch (err: any) {
          // server belum dikonfigurasi / gagal -> fallback lokal
          toast.push(err?.hint || "Generator server belum aktif, memakai stilasi lokal.", "info");
          result = await stylizeLocally(file, "#e9dcc6");
        }
      } else {
        result = await stylizeLocally(file, "#e9dcc6");
      }
      setGenPreview({
        dataURL: result.dataURL,
        openURL: result.openURL,
        landmarks: result.landmarks,
        provider: result.provider,
        name,
      });
      setPhotoBusy(null);
      toast.push("Avatar dibuat. Periksa hasilnya, lalu simpan.", "ok");
    } catch (e: any) {
      setPhotoBusy(null);
      toast.push(e?.message || "Gagal membuat avatar", "err");
    }
  }

  async function saveGeneratedAvatar() {
    if (!genPreview) return;
    setPhotoBusy("Menyimpan avatar…");
    try {
      const saved = await saveCustomAvatar({
        dataURL: genPreview.dataURL,
        openURL: (genPreview as any).openURL,
        name: genPreview.name || "Avatar Saya",
        landmarks: genPreview.landmarks,
        gender: photoGender,
      });
      setPhotoBusy(null);
      if (saved) {
        setCustomList(listLocalCustom());
        setAvatar({
          ...avatar,
          preset: saved.preset,
          name: genPreview.name || "Avatar Saya",
          landmarks: genPreview.landmarks,
          gender: photoGender,
        });
        setGenPreview(null);
        toast.push("Avatar disimpan & dipakai.", "ok");
      }
    } catch (e: any) {
      setPhotoBusy(null);
      toast.push(e?.message || "Gagal menyimpan avatar", "err");
    }
  }

  // ketersediaan suara neural (dewasa sungguhan)
  useEffect(() => {
    let alive = true;
    neuralStatus().then((ok) => {
      if (alive) setNeuralReady(ok);
    });
    return () => {
      alive = false;
    };
  }, []);

  /** Suara neural yang sedang dipakai (selalu sesuai bahasa + gender). */
  function activeNeuralVoice() {
    const chosen = neuralVoiceById(settings.neuralVoice);
    const lang = settings.language === "en" ? "en" : "id";
    const g = effectiveGender();
    if (chosen && (lang === "en" ? chosen.lang.startsWith("en") : !chosen.lang.startsWith("en"))) {
      // bahasa cocok; pastikan gender cocok bila pengguna memilih pria/wanita
      if (g === "auto" || chosen.gender === g) return chosen;
    }
    return pickNeuralVoice(lang, g === "auto" ? "auto" : g);
  }

  function neuralOn() {
    return (settings.ttsEngine || "neural") === "neural";
  }

  function effectiveGender() {
    return settings.voiceGender && settings.voiceGender !== "auto"
      ? settings.voiceGender
      : genderFromPreset(avatar.preset);
  }

  function voiceLangWarning(): string | null {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return "Peramban ini tidak mendukung suara narasi.";
    if (!voices.length) return "Belum ada suara narasi di perangkat ini.";
    return voiceSupportInfo(voices, settings.language).message;
  }

  function genderWarning(): string | null {
    const want = effectiveGender();
    if (want === "auto" || !voices.length) return null;
    if (hasGenderVoice(voices, settings.language, want)) return null;
    const opposite = voices.some(
      (v) => v.lang?.toLowerCase().startsWith(settings.language) && guessVoiceGender(v) !== want
    );
    if (!opposite) return null;
    return want === "male"
      ? "Perangkat ini belum punya suara pria untuk bahasa tersebut. Suara yang ada akan dinaikkan/turunkan nadanya agar mendekati suara pria — untuk hasil terbaik, pilih suara pria pada daftar di bawah atau pasang paket suara pria."
      : "Perangkat ini belum punya suara wanita untuk bahasa tersebut. Nada akan disesuaikan agar mendekati suara wanita.";
  }

  /** Pilih suara pria/wanita terbaik yang tersedia di perangkat. */
  function bestVoiceFor(gender: "male" | "female") {
    const list = voicesForLang(voices, settings.language);
    const pick = list.find((v) => (v.gender || guessVoiceGender(v.voice)) === gender);
    return pick?.voice.voiceURI || null;
  }

  function testVoice() {
    const sample =
      settings.language === "id"
        ? "Halo, saya akan membawakan presentasi Anda hari ini. Pertumbuhan usaha mencapai dua puluh empat persen pada kuartal terakhir, dan kami siap memperluas pasar tahun depan."
        : "Hello, I will be presenting for you today. Growth reached twenty four percent last quarter, and we are ready to expand next year.";

    testNarrator.current?.cancel();
    testNeural.current?.cancel();

    // ---- mesin neural (dewasa sungguhan) ----
    if (neuralOn()) {
      const nv = activeNeuralVoice();
      const n = new NeuralNarrator({
        voice: nv.id,
        lang: settings.language === "en" ? "en" : "id",
        gender: effectiveGender(),
        rate: settings.voiceRate ?? 1,
      });
      testNeural.current = n;
      setTestingVoice(true);
      setTalking(true);
      toast.push(`Suara: ${nv.name} — ${nv.tone}`, "ok");
      n.speak(sample, {
        onSpeak: (info) => setLipRate(info.rate || 1),
        onProgress: (sec) => setLipStart(performance.now() / 1000 - sec),
        onMeta: (m) => {
          if (m.provider === "google") {
            // Google Indonesia hanya punya suara wanita — jangan diamkan
            toast.push(
              "Layanan suara utama sedang tidak tersedia; audio darurat ini bukan suara pria.",
              "err"
            );
          }
        },
        onChunk: (chunk) => {
          setLipText(chunk);
          setLipStart(performance.now() / 1000);
        },
        onEnd: () => {
          setTestingVoice(false);
          setTalking(false);
          setLipText("");
        },
        onError: (e) => {
          setTestingVoice(false);
          setTalking(false);
          setLipText("");
          setNeuralReady(false);
          toast.push(`Suara neural gagal: ${e.message}. Beralih ke suara perangkat.`, "err");
        },
      });
      return;
    }

    // ---- mesin perangkat (cadangan) ----
    if (!("speechSynthesis" in window)) {
      toast.push("Peramban ini tidak mendukung suara narasi.", "err");
      return;
    }
    setTestingVoice(true);
    setTalking(true);
    const n = new Narrator({
      lang: settings.language,
      gender: effectiveGender(),
      voiceURI: settings.voiceURI || undefined,
      rate: settings.voiceRate ?? 1,
    });
    testNarrator.current = n;
    n.init().then(() => {
      const v = n.getVoice();
      if (!v) {
        toast.push("Tidak ada suara di perangkat ini.", "err");
        return;
      }
      toast.push(`Suara perangkat: ${v.name} (${v.lang})`, "ok");
    });
    n.speak(sample, {
      onChunk: (chunk) => {
        setLipText(chunk);
        setLipStart(performance.now() / 1000);
      },
      onEnd: () => {
        setTestingVoice(false);
        setTalking(false);
        setLipText("");
      },
    });
  }

  function buildPrompt() {
    return Object.entries(promptVars).reduce(
      (acc, [k, v]) => acc.replace(`{${k}}`, v),
      PIXAR_PROMPT_TEMPLATE
    );
  }

  startPlayRef.current = startPlay;
  saveNowRef.current = saveNow;

  if (!ready) {
    return (
      <div className="grid min-h-screen place-items-center bg-ink-950">
        <div className="flex items-center gap-3 text-sm text-slate-400">
          <Spinner /> Memuat studio…
        </div>
      </div>
    );
  }

  /* ------------------------------- UI ------------------------------- */

  return (
    <div className="flex min-h-screen flex-col bg-ink-950">
      {/* TOPBAR */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-ink-950/85 backdrop-blur-xl">
        <div className="flex h-14 items-center gap-3 px-3 sm:px-5">
          <Link href={isDemo ? "/" : "/dashboard"} className="btn-ghost !px-2.5 !py-2">
            <ArrowLeft size={16} />
          </Link>
          <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-500/15 ring-1 ring-brand-500/30">
            <Clapperboard size={16} className="text-brand-300" />
          </div>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1.5 text-sm font-semibold text-white outline-none transition hover:border-white/10 focus:border-brand-500/50 focus:bg-ink-900"
          />
          <span className="hidden shrink-0 items-center gap-1.5 text-[11px] text-slate-500 sm:flex">
            <Layers size={13} /> {slides.length} slide
          </span>
          <span className="hidden shrink-0 items-center gap-1.5 text-[11px] text-slate-500 sm:flex">
            <Clock size={13} /> {fmtDuration(total)}
          </span>
          {saving ? (
            <span className="hidden shrink-0 items-center gap-1.5 text-[10px] text-slate-500 sm:flex">
              <Loader2 size={11} className="animate-spin" /> menyimpan…
            </span>
          ) : autoSavedAt ? (
            <span className="hidden shrink-0 items-center gap-1.5 text-[10px] text-brand-400/80 sm:flex">
              <CheckCircle2 size={11} /> {autoSavedAt}
            </span>
          ) : null}
          {isDemo && <span className="chip shrink-0 border-amber-400/30 bg-amber-400/10 text-amber-200">Demo</span>}
          <Link
            href="/buku?from=studio"
            className="btn-ghost shrink-0 !px-3 !py-2 text-xs"
            title="Susun deck ini menjadi buku pelajaran video (halaman + video per halaman)"
          >
            <BookOpen size={14} /> <span className="hidden sm:inline">Buku</span>
          </Link>
          <button
            onClick={() => setAgentsOpen(true)}
            className="btn-ghost shrink-0 !px-3 !py-2 text-xs"
            title="Jalankan alur multi-agent (naskah, suara, animasi, tata letak, QC)"
          >
            <Brain size={14} /> <span className="hidden sm:inline">Agen</span>
          </button>
          <button onClick={saveNow} className="btn-ghost shrink-0 !px-3 !py-2 text-xs" disabled={!!busy}>
            <Save size={14} /> <span className="hidden sm:inline">Simpan</span>
          </button>
          <button onClick={() => setExportModal(true)} className="btn-primary shrink-0 !px-3 !py-2 text-xs">
            <Download size={14} /> <span className="hidden sm:inline">Ekspor</span>
          </button>
        </div>
        {busy && (
          <div className="flex items-center gap-3 border-t border-white/8 bg-brand-500/5 px-5 py-2 text-xs text-brand-200">
            <Spinner size={13} /> {busy}
            {progress > 0 && progress < 100 && <Progress value={progress} className="ml-2 max-w-xs" />}
          </div>
        )}
      </header>

      <div className="flex flex-1 flex-col lg:flex-row">
        {/* SIDEBAR */}
        <aside className="w-full shrink-0 border-b border-white/8 lg:w-[330px] lg:border-b-0 lg:border-r">
          <div className="p-3">
            <Tabs
              value={tab}
              onChange={(k) => setTab(k as any)}
              tabs={[
                { key: "sumber", label: "Sumber", icon: <UploadCloud size={13} /> },
                { key: "slide", label: "Slide", icon: <Presentation size={13} /> },
                { key: "avatar", label: "Ilustrasi", icon: <Users size={13} /> },
                { key: "avatar3d", label: "Foto→Avatar", icon: <UserRound size={13} /> },
                { key: "tampilan", label: "Tema", icon: <Palette size={13} /> },
              ]}
            />
          </div>

          <div className="max-h-none overflow-y-auto px-3 pb-6 lg:max-h-[calc(100vh-8rem)]">
            {/* ---------------- SUMBER ---------------- */}
            {tab === "sumber" && (
              <div className="space-y-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(true);
                  }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    handleFiles(e.dataTransfer.files);
                  }}
                  onClick={() => fileInput.current?.click()}
                  className={`cursor-pointer rounded-2xl border-2 border-dashed p-6 text-center transition ${
                    dragOver ? "border-brand-400 bg-brand-500/10" : "border-white/12 bg-white/[0.02] hover:border-brand-500/40 hover:bg-white/[0.04]"
                  }`}
                >
                  <UploadCloud size={26} className="mx-auto mb-2 text-brand-300" />
                  <p className="text-sm font-semibold text-white">Letakkan file di sini</p>
                  <p className="mt-1 text-[11px] text-slate-500">PDF · DOCX · TXT · MD · PNG/JPG (scan)</p>
                  <input
                    ref={fileInput}
                    type="file"
                    multiple
                    accept=".pdf,.docx,.txt,.md,.csv,image/*"
                    className="hidden"
                    onChange={(e) => e.target.files && handleFiles(e.target.files)}
                  />
                </div>

                <div>
                  <label className="label">Dari URL artikel</label>
                  <div className="flex gap-2">
                    <input
                      className="input"
                      placeholder="https://..."
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addUrl()}
                    />
                    <button onClick={addUrl} className="btn-ghost shrink-0 !px-3">
                      <Link2 size={16} />
                    </button>
                  </div>
                </div>

                <div>
                  <label className="label">Tempel teks / naskah</label>
                  <textarea
                    className="input min-h-[110px] resize-y"
                    placeholder="Tempel isi dokumen atau poin-poin penting di sini…"
                    value={pasted}
                    onChange={(e) => setPasted(e.target.value)}
                  />
                  <button onClick={addPasted} className="btn-primary mt-2 w-full !py-2 text-xs">
                    <Wand2 size={14} /> Buat Slide dari Teks
                  </button>
                </div>

                {sources.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="label !mb-0">Sumber ({sources.length})</p>
                      <button
                        onClick={() => {
                          setSources([]);
                          toast.push("Daftar sumber dikosongkan.", "info");
                        }}
                        className="text-[11px] text-slate-500 hover:text-rose-300"
                      >
                        Kosongkan
                      </button>
                    </div>
                    {sources.map((s, i) => {
                      const Icon = SOURCE_ICON[s.kind] || FileText;
                      return (
                        <div key={i} className="flex items-start gap-2.5 rounded-xl border border-white/8 bg-white/[0.02] p-2.5">
                          <div className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-brand-500/10 text-brand-300">
                            <Icon size={14} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-medium text-slate-200">{s.name}</p>
                            <p className="text-[10px] text-slate-500">
                              {s.kind.toUpperCase()}
                              {s.page_count ? ` · ${s.page_count} hlm` : ""}
                              {s.char_count ? ` · ${Math.round(s.char_count / 1000)}k karakter` : ""}
                            </p>
                          </div>
                          <button
                            onClick={() => setSources(sources.filter((_, j) => j !== i))}
                            className="rounded p-1 text-slate-600 hover:text-rose-300"
                          >
                            <X size={13} />
                          </button>
                        </div>
                      );
                    })}
                    <button onClick={regenerateAll} className="btn-ghost w-full !py-2 text-xs">
                      <RefreshCw size={13} /> Susun Ulang Semua Slide
                    </button>
                  </div>
                )}

                {summary && (
                  <div className="rounded-xl border border-brand-500/20 bg-brand-500/[0.06] p-3">
                    <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold text-brand-200">
                      <Sparkles size={12} /> Ringkasan otomatis
                    </p>
                    <p className="text-[11px] leading-relaxed text-slate-400">{summary}</p>
                  </div>
                )}
              </div>
            )}

            {/* ---------------- SLIDE ---------------- */}
            {tab === "slide" && (
              <div className="space-y-2">
                {slides.length === 0 && (
                  <div className="rounded-xl border border-dashed border-white/12 p-6 text-center">
                    <Presentation size={22} className="mx-auto mb-2 text-slate-600" />
                    <p className="text-xs text-slate-500">Belum ada slide. Unggah sumber dulu.</p>
                    <button onClick={() => setTab("sumber")} className="btn-ghost mt-3 !py-1.5 text-xs">
                      <UploadCloud size={13} /> Tambah sumber
                    </button>
                  </div>
                )}
                {slides.map((s, i) => (
                  <button
                    key={s.id || i}
                    onClick={() => setActive(i)}
                    className={`group flex w-full items-center gap-2.5 rounded-xl border p-2 text-left transition ${
                      active === i
                        ? "border-brand-500/50 bg-brand-500/[0.08]"
                        : "border-white/8 bg-white/[0.02] hover:border-white/15"
                    }`}
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-white/5 text-[10px] font-bold text-slate-400">
                      {i + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[11px] font-medium text-slate-200">{s.title || "(tanpa judul)"}</p>
                      <p className="text-[9px] uppercase tracking-wider text-slate-500">
                        {LAYOUT_LABEL[s.layout]} · {Math.round(s.duration_sec)}s
                      </p>
                    </div>
                    <div className="hidden gap-0.5 group-hover:flex">
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          moveSlide(i, -1);
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-white"
                      >
                        ↑
                      </span>
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          moveSlide(i, 1);
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-white/10 hover:text-white"
                      >
                        ↓
                      </span>
                      <span
                        onClick={(e) => {
                          e.stopPropagation();
                          removeSlide(i);
                        }}
                        className="rounded p-1 text-slate-500 hover:bg-rose-500/20 hover:text-rose-300"
                      >
                        <Trash2 size={11} />
                      </span>
                    </div>
                  </button>
                ))}
                <button onClick={addSlide} className="btn-ghost w-full !py-2 text-xs">
                  <Plus size={13} /> Tambah slide kosong
                </button>
                {slides.length > 0 && (
                  <button onClick={regenerateNarration} className="btn-ghost w-full !py-2 text-xs">
                    <Mic size={13} /> Buat Narasi Otomatis
                  </button>
                )}
              </div>
            )}

            {/* ---------------- AVATAR ---------------- */}
            {tab === "avatar" && (
              <div className="space-y-4">
                <div>
                  <p className="label">Karakter ilustrasi</p>
                  <div className="grid grid-cols-2 gap-2">
                    {Object.values(AVATAR_PRESETS).map((p) => (
                      <button
                        key={p.key}
                        onClick={() =>
                          setAvatar({
                            ...avatar,
                            preset: p.key,
                            name: p.name.split(" — ")[0],
                            gender: genderFromPreset(p.key),
                          })
                        }
                        className={`rounded-xl border p-2 text-center transition ${
                          avatar.preset === p.key
                            ? "border-brand-500/60 bg-brand-500/10"
                            : "border-white/8 bg-white/[0.02] hover:border-white/20"
                        }`}
                      >
                        <AvatarStage size={72} preset={p.key} bust ring={false} accent={p.palette.accent} />
                        <p className="mt-1 truncate text-[10px] font-semibold text-slate-200">
                          {p.name.split(" — ")[0]}
                        </p>
                        <p className="truncate text-[8px] uppercase tracking-wider text-slate-500">
                          {p.name.split(" — ")[1]}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="label">Ekspresi</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.keys(AVATAR_EXPRESSIONS) as ExpressionKey[]).map((k) => (
                      <button
                        key={k}
                        onClick={() => setAvatar({ ...avatar, expression: k })}
                        className={`chip ${
                          avatar.expression === k ? "border-brand-500/50 bg-brand-500/15 text-brand-200" : ""
                        }`}
                      >
                        {AVATAR_EXPRESSIONS[k].label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="label">Nama pembawa acara (di sampul)</label>
                  <input
                    className="input"
                    placeholder={AVATAR_PRESETS[avatar.preset]?.name || ""}
                    value={avatar.name || ""}
                    onChange={(e) => setAvatar({ ...avatar, name: e.target.value })}
                  />
                </div>

                <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
                  <p className="mb-2 text-[11px] font-semibold text-slate-300">Pratinjau langsung</p>
                  <div className="flex justify-center">
                    {isPortraitAvatar(avatar.preset) ? (
                      <PortraitAvatar
                        size={168}
                        avatar={avatar}
                        talking={talking || playing}
                        accent={theme.accent}
                        words={lipText || undefined}
                        wordStart={lipStart}
                        rate={agentLipRate ?? (lipRate || settings.voiceRate || 1)}
                      />
                    ) : (
                      <AvatarAny
                        size={168}
                        preset={avatar.preset}
                        talking={talking || playing}
                        accent={theme.accent}
                      />
                    )}
                  </div>
                  <div className="mt-2 flex items-center justify-between rounded-lg bg-ink-950/60 px-3 py-2">
                    <span className="text-[10px] text-slate-500">Gaya</span>
                    <span className="text-[10px] font-semibold text-brand-300">
                      {isPortraitAvatar(avatar.preset) ? "Portrait 3D" : "Ilustrasi bergerak"}
                    </span>
                  </div>
                  <p className="mt-2 text-center text-[10px] leading-relaxed text-slate-500">
                    {AVATAR_PRESETS[avatar.preset]?.tagline}
                  </p>
                </div>

                <div className="space-y-2.5 rounded-xl border border-white/8 bg-white/[0.02] p-3">
                  <label className="flex items-center justify-between text-xs text-slate-300">
                    <span className="flex items-center gap-2"><Mic size={13} /> Narasi suara</span>
                    <input
                      type="checkbox"
                      checked={settings.narrator}
                      onChange={(e) => setSettings({ ...settings, narrator: e.target.checked })}
                      className="h-4 w-4 accent-brand-500"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-300">
                    <span className="flex items-center gap-2"><Captions size={13} /> Caption di video</span>
                    <input
                      type="checkbox"
                      checked={settings.captions}
                      onChange={(e) => setSettings({ ...settings, captions: e.target.checked })}
                      className="h-4 w-4 accent-brand-500"
                    />
                  </label>
                  <label className="flex items-center justify-between text-xs text-slate-300">
                    <span className="flex items-center gap-2"><Globe2 size={13} /> Bahasa narasi</span>
                    <select
                      value={settings.language}
                      onChange={(e) => setSettings({ ...settings, language: e.target.value as any })}
                      className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1 text-xs text-slate-200"
                    >
                      <option value="id">Indonesia</option>
                      <option value="en">English</option>
                    </select>
                  </label>

                  {/* ---- pemilihan suara ---- */}
                  <div className="mt-1 space-y-2 border-t border-white/8 pt-2.5">
                    {/* mesin suara */}
                    <div>
                      <p className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        <span>Mesin suara</span>
                        <span className={`normal-case ${neuralReady === false ? "text-amber-300" : "text-emerald-300"}`}>
                          {neuralReady === null ? "memeriksa…" : neuralReady ? "neural siap" : "perangkat"}
                        </span>
                      </p>
                      <div className="flex gap-1.5">
                        {([
                          ["neural", "Neural (dewasa)"],
                          ["device", "Perangkat"],
                        ] as const).map(([k, label]) => (
                          <button
                            key={k}
                            onClick={() => setSettings({ ...settings, ttsEngine: k })}
                            className={`chip flex-1 justify-center ${
                              (settings.ttsEngine || "neural") === k
                                ? "border-brand-500/50 bg-brand-500/15 text-brand-200"
                                : ""
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                      <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                        {neuralOn()
                          ? "Suara dewasa dari server — pria dan wanita jelas berbeda, intonasi & jeda alami."
                          : "Memakai suara bawaan peramban. Karakter pria/wanita bergantung pada suara yang terpasang."}
                      </p>
                    </div>

                    <div>
                      <p className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                        <span>Karakter suara</span>
                        <span className="normal-case text-brand-300">
                          {effectiveGender() === "male" ? "pria" : effectiveGender() === "female" ? "wanita" : "otomatis"}
                        </span>
                      </p>
                      <div className="flex gap-1.5">
                        {([ 
                          ["auto", "Ikuti avatar"],
                          ["male", "Pria"],
                          ["female", "Wanita"],
                        ] as const).map(([k, label]) => (
                          <button
                            key={k}
                            onClick={() =>
                              setSettings({
                                ...settings,
                                voiceGender: k,
                                // untuk mesin perangkat pilih langsung suara yang cocok
                                voiceURI:
                                  k === "auto" || !neuralOn()
                                    ? k === "auto"
                                      ? null
                                      : bestVoiceFor(k as "male" | "female") || null
                                    : settings.voiceURI,
                                // untuk mesin neural pilih id suara dewasa yang cocok
                                neuralVoice:
                                  neuralOn() && k !== "auto"
                                    ? pickNeuralVoice(settings.language === "en" ? "en" : "id", k as "male" | "female").id
                                    : neuralOn()
                                      ? pickNeuralVoice(settings.language === "en" ? "en" : "id", "auto").id
                                      : settings.neuralVoice,
                              })
                            }
                            className={`chip flex-1 justify-center ${
                              (settings.voiceGender || "auto") === k
                                ? "border-brand-500/50 bg-brand-500/15 text-brand-200"
                                : ""
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* daftar suara neural */}
                    {neuralOn() ? (
                      <div>
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Suara neural</p>
                        <select
                          value={activeNeuralVoice().id}
                          onChange={(e) => setSettings({ ...settings, neuralVoice: e.target.value })}
                          className="w-full rounded-lg border border-white/10 bg-ink-950 px-2 py-1.5 text-[11px] text-slate-200"
                        >
                          {NEURAL_VOICES.filter((v) =>
                            settings.language === "en"
                              ? v.lang.startsWith("en")
                              : v.lang.startsWith("id") || v.lang.startsWith("ms")
                          ).map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.gender === "male" ? "♂" : "♀"} {v.name} — {v.tone}
                            </option>
                          ))}
                        </select>
                        <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                          Dipakai: <span className="text-slate-300">{activeNeuralVoice().name}</span> ·{" "}
                          {activeNeuralVoice().gender === "male" ? "pria dewasa" : "wanita dewasa"}
                        </p>
                        {neuralReady === false && (
                          <p className="mt-1 rounded-lg border border-amber-400/25 bg-amber-400/10 px-2 py-1.5 text-[10px] leading-relaxed text-amber-200/90">
                            Layanan suara neural belum merespons. Narasi otomatis memakai suara perangkat sampai layanan siap.
                          </p>
                        )}
                      </div>
                    ) : (
                      <div>
                        <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Suara perangkat</p>
                        <select
                          value={settings.voiceURI || ""}
                          onChange={(e) => setSettings({ ...settings, voiceURI: e.target.value || null })}
                          className="w-full rounded-lg border border-white/10 bg-ink-950 px-2 py-1.5 text-[11px] text-slate-200"
                        >
                          <option value="">Otomatis (paling sesuai)</option>
                          {voicesForLang(voices, settings.language).map((v) => (
                            <option key={v.voice.voiceURI} value={v.voice.voiceURI}>
                              {v.gender === "male" ? "♂" : v.gender === "female" ? "♀" : "•"} {v.label}
                            </option>
                          ))}
                        </select>
                        {voiceLangWarning() && (
                          <p className="mt-1 text-[10px] leading-relaxed text-amber-300/80">{voiceLangWarning()}</p>
                        )}
                        {genderWarning() && (
                          <p className="mt-1 rounded-lg border border-amber-400/25 bg-amber-400/10 px-2 py-1.5 text-[10px] leading-relaxed text-amber-200/90">
                            {genderWarning()}
                          </p>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] uppercase tracking-wider text-slate-500">Kecepatan</span>
                      <input
                        type="range"
                        min={0.75}
                        max={1.3}
                        step={0.05}
                        value={settings.voiceRate ?? 1}
                        onChange={(e) => setSettings({ ...settings, voiceRate: Number(e.target.value) })}
                        className="h-1 flex-1 accent-brand-500"
                      />
                      <span className="w-8 text-right text-[10px] text-slate-400">{(settings.voiceRate ?? 1).toFixed(2)}×</span>
                    </div>

                    <button onClick={testVoice} disabled={testingVoice} className="btn-ghost w-full !py-1.5 text-[11px]">
                      {testingVoice ? <Spinner size={12} /> : <Play size={12} />} Tes suara
                    </button>
                    <p className="text-[10px] leading-relaxed text-slate-500">
                      Simbol seperti **, #, /, % dan singkatan (dst., dsb.) otomatis dibaca sebagai kalimat biasa.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* ---------------- GENERATOR AVATAR ---------------- */}
            {tab === "avatar3d" && (
              <div className="space-y-4">
                <div className="rounded-xl border border-accent-400/25 bg-accent-400/[0.07] p-3">
                  <p className="flex items-center gap-1.5 text-[11px] font-semibold text-accent-400">
                    <UserRound size={12} /> Avatar dari foto
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                    Unggah foto (guru, dosen, eksekutif, dsb.) — wajah dipertahankan, gayanya diubah menjadi portrait 3D.
                  </p>
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                    <input
                      className="input !py-1.5 text-[11px]"
                      placeholder="Profesi (guru TK)"
                      value={photoRole}
                      onChange={(e) => setPhotoRole(e.target.value)}
                    />
                    <input
                      className="input !py-1.5 text-[11px]"
                      placeholder="Nama tampil"
                      value={photoName}
                      onChange={(e) => setPhotoName(e.target.value)}
                    />
                    <select
                      className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1.5 text-[11px] text-slate-200"
                      value={photoBg}
                      onChange={(e) => setPhotoBg(e.target.value)}
                    >
                      <option value="soft cream pastel">Latar cream</option>
                      <option value="deep navy gradient">Latar navy</option>
                      <option value="soft lavender pastel">Latar lavender</option>
                      <option value="soft mint green pastel">Latar mint</option>
                      <option value="soft teal pastel">Latar teal</option>
                      <option value="warm beige pastel">Latar beige</option>
                    </select>
                    <select
                      className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1.5 text-[11px] text-slate-200"
                      value={photoGender}
                      onChange={(e) => setPhotoGender(e.target.value as any)}
                    >
                      <option value="auto">Gender: otomatis</option>
                      <option value="female">Wanita</option>
                      <option value="male">Pria</option>
                    </select>
                  </div>
                  <button
                    onClick={() => photoInput.current?.click()}
                    disabled={!!photoBusy}
                    className="btn-primary mt-2 w-full !py-2 text-xs"
                  >
                    {photoBusy ? <Spinner size={12} /> : <UploadCloud size={13} />}
                    {photoBusy || "Pilih foto & buat avatar"}
                  </button>
                  <input
                    ref={photoInput}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => e.target.files?.[0] && handlePhotoToAvatar(e.target.files[0])}
                  />
                  {genReady === false && (
                    <div className="mt-1.5 rounded-lg border border-white/10 bg-white/[0.02] p-2">
                      <p className="text-[10px] leading-relaxed text-slate-400">
                        Avatar 3D (server) belum aktif. Foto tetap diproses di perangkat menjadi portrait ilustratif —
                        hasilnya sudah bisa dipakai sebagai avatar. Untuk render 3D penuh, aktifkan generator server.
                      </p>
                      <details className="mt-1">
                        <summary className="cursor-pointer text-[10px] font-semibold text-brand-300">
                          Cara mengaktifkan (untuk admin sekolah)
                        </summary>
                        <ol className="mt-1 list-decimal space-y-0.5 pl-4 text-[10px] leading-relaxed text-slate-400">
                          <li>
                            Dapatkan kunci gambar dari Google AI Studio, lalu simpan sebagai secret{" "}
                            <span className="font-mono text-slate-300">GEMINI_API_KEY</span> di project Supabase
                            (Edge Functions → Secrets).
                          </li>
                          <li>
                            Pastikan Edge Function <span className="font-mono text-slate-300">avatar-studio</span> sudah
                            terdeploy dan mengembalikan <span className="font-mono">ready: true</span>.
                          </li>
                          <li>Muat ulang halaman Studio — tombol ini otomatis memakai server.</li>
                        </ol>
                      </details>
                    </div>
                  )}
                </div>

                {genPreview && (
                  <div className="rounded-xl border border-brand-500/30 bg-brand-500/[0.07] p-3">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-brand-200">
                      Hasil ({genPreview.provider})
                    </p>
                    <div className="flex justify-center">
                      <PortraitAvatar
                        avatar={{ preset: "custom:preview", illustration: false, expression: "warm", landmarks: genPreview.landmarks }}
                        size={150}
                        accent={theme.accent}
                        round={false}
                      />
                    </div>
                    <div className="mt-2 flex gap-1.5">
                      <button onClick={saveGeneratedAvatar} className="btn-primary flex-1 !py-1.5 text-[11px]">
                        <Check size={12} /> Simpan & pakai
                      </button>
                      <button onClick={() => setGenPreview(null)} className="btn-ghost !py-1.5 text-[11px]">
                        <X size={12} /> Batal
                      </button>
                    </div>
                  </div>
                )}

                {customList.length > 0 && (
                  <div>
                    <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      Avatar saya ({customList.length})
                    </p>
                    <div className="grid grid-cols-3 gap-1.5">
                      {customList.map((c) => (
                        <button
                          key={c.id}
                          onClick={() =>
                            setAvatar({
                              ...avatar,
                              preset: `custom:${c.id}`,
                              name: c.name,
                              landmarks: c.landmarks,
                              gender: c.gender,
                            })
                          }
                          className={`overflow-hidden rounded-lg border p-1 text-left transition ${
                            avatar.preset === `custom:${c.id}`
                              ? "border-brand-500/70 ring-2 ring-brand-500/25"
                              : "border-white/8 hover:border-white/25"
                          }`}
                        >
                          <div className="flex justify-center">
                            <PortraitAvatar
                              avatar={{ preset: `custom:${c.id}`, illustration: false, expression: "warm", landmarks: c.landmarks }}
                              size={68}
                              round={false}
                              showWave={false}
                              paused
                              stage={false}
                            />
                          </div>
                          <p className="mt-0.5 truncate px-0.5 text-[9px] text-slate-300">{c.name}</p>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <div className="h-px flex-1 bg-white/10" />
                  <span className="text-[9px] uppercase tracking-wider text-slate-600">atau pilih template</span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {PIXAR_AVATARS.map((p) => {
                    const activeSel = avatar.preset === PIXAR_PREFIX + p.id;
                    return (
                      <button
                        key={p.id}
                        onClick={() =>
                          setAvatar({ ...avatar, preset: PIXAR_PREFIX + p.id, name: p.name, landmarks: undefined, gender: p.gender })
                        }
                        className={`overflow-hidden rounded-xl border text-left transition ${
                          activeSel ? "border-brand-500/70 ring-2 ring-brand-500/25" : "border-white/8 hover:border-white/25"
                        }`}
                        style={{ background: `linear-gradient(160deg, ${p.bg}, rgba(11,18,32,.9))` }}
                      >
                        <div className="flex justify-center pt-2">
                          <PortraitAvatar
                            avatar={{ preset: PIXAR_PREFIX + p.id, illustration: false, expression: "warm" }}
                            size={92}
                            round={false}
                            showWave={false}
                            paused
                            stage={false}
                          />
                        </div>
                        <div className="px-2 pb-2 pt-1">
                          <p className="truncate text-[11px] font-bold text-white">{p.name}</p>
                          <p className="truncate text-[9px] uppercase tracking-wider" style={{ color: p.accent }}>
                            {p.role}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* prompt generator untuk karakter baru */}
                <details className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
                  <summary className="cursor-pointer list-none text-[11px] font-semibold text-slate-300">
                    <Wand2 size={12} className="mr-1 inline" /> Prompt untuk generator gambar AI
                  </summary>
                  <div className="mt-2 grid grid-cols-2 gap-1.5">
                    {PIXAR_PROMPT_VARIABLES.map((v) => (
                      <label key={v.key} className="block">
                        <span className="mb-0.5 block text-[9px] uppercase tracking-wider text-slate-500">{v.label}</span>
                        <select
                          value={(promptVars as any)[v.key]}
                          onChange={(e) => setPromptVars({ ...promptVars, [v.key]: e.target.value })}
                          className="w-full rounded-lg border border-white/10 bg-ink-950 px-1.5 py-1 text-[10px] text-slate-200"
                        >
                          {v.options.map((o) => (
                            <option key={o} value={o}>
                              {o}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                  <p className="mt-2 max-h-20 overflow-y-auto rounded-lg bg-ink-950/70 p-2 text-[10px] leading-relaxed text-slate-400">
                    {buildPrompt()}
                  </p>
                  <button
                    onClick={() => {
                      navigator.clipboard?.writeText(buildPrompt());
                      toast.push("Prompt disalin.", "ok");
                    }}
                    className="btn-ghost mt-2 w-full !py-1.5 text-[10px]"
                  >
                    <Copy size={11} /> Salin prompt
                  </button>
                </details>

                <div className="rounded-xl border border-white/8 bg-white/[0.02] p-3">
                  <p className="mb-2 text-[11px] font-semibold text-slate-300">Pratinjau langsung</p>
                  <div className="flex justify-center">
                    <PortraitAvatar
                      avatar={avatar}
                      size={180}
                      talking={talking || playing}
                      accent={theme.accent}
                    />
                  </div>
                  <div className="mt-2 flex items-center justify-between rounded-lg bg-ink-950/60 px-2.5 py-1.5">
                    <span className="flex items-center gap-1.5 text-[10px] text-slate-400">
                      <Mic size={11} />
                      Suara: {effectiveGender() === "male" ? "pria" : effectiveGender() === "female" ? "wanita" : "otomatis"}
                    </span>
                    <button onClick={testVoice} className="text-[10px] font-semibold text-brand-300 hover:text-brand-200">
                      {testingVoice ? "memutar…" : "tes"}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* ---------------- TEMA ---------------- */}
            {tab === "tampilan" && (
              <div className="space-y-4">
                <div>
                  <p className="label">Preset tema</p>
                  <div className="grid grid-cols-2 gap-2">
                    {Object.entries(THEME_PRESETS).map(([k, t]) => (
                      <button
                        key={k}
                        onClick={() => setTheme({ ...theme, preset: k, accent: t.accent, background: t.background })}
                        className={`overflow-hidden rounded-xl border p-0 text-left transition ${
                          theme.preset === k ? "border-brand-500/60" : "border-white/8 hover:border-white/20"
                        }`}
                      >
                        <div className="h-10 w-full" style={{ background: `linear-gradient(135deg, ${t.background}, ${t.soft})` }}>
                          <div className="ml-2 mt-2 h-2 w-8 rounded-full" style={{ background: t.accent }} />
                        </div>
                        <p className="px-2 py-1.5 text-[10px] font-semibold text-slate-300">{t.name}</p>
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="label">Warna aksen</label>
                  <div className="flex flex-wrap gap-2">
                    {["#12cf90", "#63b3ff", "#a78bfa", "#ffb347", "#f472b6", "#34d399", "#facc15", "#f87171"].map((c) => (
                      <button
                        key={c}
                        onClick={() => setTheme({ ...theme, accent: c })}
                        className={`h-7 w-7 rounded-full ring-2 transition ${theme.accent === c ? "ring-white" : "ring-transparent"}`}
                        style={{ background: c }}
                      />
                    ))}
                    <input
                      type="color"
                      value={theme.accent}
                      onChange={(e) => setTheme({ ...theme, accent: e.target.value })}
                      className="h-7 w-9 cursor-pointer rounded border border-white/10 bg-transparent"
                    />
                  </div>
                </div>
                <div>
                  <label className="label">Rasio</label>
                  <div className="flex gap-1.5">
                    {["16:9", "9:16", "1:1"].map((a) => (
                      <button
                        key={a}
                        onClick={() => setSettings({ ...settings, aspect: a as any })}
                        className={`chip flex-1 justify-center ${
                          settings.aspect === a ? "border-brand-500/50 bg-brand-500/15 text-brand-200" : ""
                        }`}
                      >
                        {a}
                      </button>
                    ))}
                  </div>
                </div>
                <button onClick={() => setTab("slide")} className="btn-ghost w-full !py-2 text-xs">
                  <Presentation size={13} /> Kembali ke daftar slide
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* MAIN */}
        <main className="flex min-w-0 flex-1 flex-col">
          {/* stage */}
          <div className="relative flex flex-1 items-center justify-center bg-ink-950 p-4 sm:p-6">
            <div className="pointer-events-none absolute inset-0 grid-bg opacity-40" />
            <div className="relative w-full max-w-4xl">
              {slides.length === 0 ? (
                <div className="card flex flex-col items-center justify-center p-14 text-center">
                  <div className="mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-brand-500/10 text-brand-300">
                    <Wand2 size={28} />
                  </div>
                  <h2 className="text-lg font-bold text-white">Mulai dari dokumen Anda</h2>
                  <p className="mt-1.5 max-w-md text-sm text-slate-400">
                    Unggah PDF, DOCX, gambar, atau tautan. Videostudio akan menyusun slide, narasi, dan menampilkan
                    avatar ilustrasi untuk membawakan presentasi.
                  </p>
                  <div className="mt-6 flex gap-2">
                    <button onClick={() => fileInput.current?.click()} className="btn-primary">
                      <UploadCloud size={16} /> Unggah file
                    </button>
                    <button onClick={() => setTab("sumber")} className="btn-ghost">
                      <Link2 size={16} /> Dari URL
                    </button>
                  </div>
                </div>
              ) : playing ? (
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl">
                  <canvas ref={playerCanvas} className="block w-full" />
                  <div className="flex items-center justify-between gap-3 border-t border-white/8 bg-ink-900/90 px-4 py-2.5">
                    <div className="flex items-center gap-1.5">
                      <button onClick={startPlay} className="btn-ghost !py-1.5 text-xs">
                        <Pause size={13} /> Jeda / lanjut
                      </button>
                      <button onClick={stopPlay} className="btn-ghost !py-1.5 text-xs">
                        <Square size={13} /> Berhenti
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Memutar slide {active + 1}/{slides.length} · narasi {settings.narrator ? "aktif" : "nonaktif"}
                    </p>
                  </div>
                </div>
              ) : activeSlide ? (
                <div className="overflow-hidden rounded-2xl border border-white/10 bg-black shadow-2xl">
                  <SlideCanvas
                    slide={activeSlide}
                    theme={theme}
                    avatar={avatar}
                    index={active}
                    total={slides.length}
                    projectTitle={title}
                    progress={0.75}
                    time={Date.now() / 1000}
                    talking={talking}
                    captions={settings.captions}
                    narration={activeSlide.notes || activeSlide.subtitle || undefined}
                    width={Math.min(880, 1280)}
                    className="block w-full"
                  />
                </div>
              ) : null}

              {/* toolbar stage */}
              {slides.length > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setActive(Math.max(0, active - 1))}
                      className="btn-ghost !px-2.5 !py-1.5"
                      disabled={active === 0}
                    >
                      <ArrowLeft size={14} />
                    </button>
                    <span className="rounded-lg bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300">
                      {active + 1} / {slides.length}
                    </span>
                    <button
                      onClick={() => setActive(Math.min(slides.length - 1, active + 1))}
                      className="btn-ghost !px-2.5 !py-1.5"
                      disabled={active === slides.length - 1}
                    >
                      <ArrowRight size={14} />
                    </button>
                    <button onClick={() => setPreviewSlide(activeSlide)} className="btn-ghost !px-2.5 !py-1.5 text-xs">
                      <MonitorPlay size={14} /> Layar penuh
                    </button>
                    <button onClick={() => duplicateSlide(active)} className="btn-ghost !px-2.5 !py-1.5" title="Duplikat slide">
                      <Copy size={14} />
                    </button>
                    <button onClick={() => setShortcutsOpen(true)} className="btn-ghost !px-2.5 !py-1.5" title="Pintasan keyboard">
                      <Keyboard size={14} />
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button onClick={startPlay} className="btn-primary !py-1.5 text-xs">
                      {playing ? <Pause size={14} /> : settings.narrator && typeof window !== "undefined" && "speechSynthesis" in window ? <Mic size={14} /> : <Play size={14} />}
                      {playing ? "Jeda / lanjut" : "Putar otomatis"}
                    </button>
                    {playing && (
                      <button onClick={stopPlay} className="btn-ghost !py-1.5 text-xs">
                        <Square size={13} /> Berhenti
                      </button>
                    )}
                    <button
                      onClick={() => setReviewOpen(true)}
                      className="btn-ghost !py-1.5 text-xs"
                      title="Periksa kualitas slide sebelum merekam"
                    >
                      <ShieldCheck size={14} /> Tinjau
                    </button>
                    <button onClick={() => doExport("video")} className="btn-ghost !py-1.5 text-xs">
                      <Film size={14} /> Rekam video
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* editor bawah */}
          {activeSlide && (
            <div className="border-t border-white/8 bg-ink-900/50 p-4">
              <div className="grid gap-3 lg:grid-cols-[1.4fr_1fr]">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2">
                    <select
                      value={activeSlide.layout}
                      onChange={(e) => patchSlide(active, { layout: e.target.value as SlideKind })}
                      className="rounded-lg border border-white/10 bg-ink-950 px-2 py-1.5 text-[11px] text-slate-300"
                    >
                      {(Object.keys(LAYOUT_LABEL) as SlideKind[]).map((k) => (
                        <option key={k} value={k}>
                          {LAYOUT_LABEL[k]}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-ink-950 px-2 py-1">
                      <Clock size={12} className="text-slate-500" />
                      <input
                        type="number"
                        min={4}
                        max={120}
                        value={Math.round(activeSlide.duration_sec)}
                        onChange={(e) => patchSlide(active, { duration_sec: Math.max(4, Number(e.target.value) || 4) })}
                        className="w-12 bg-transparent text-[11px] text-slate-200 outline-none"
                      />
                      <span className="text-[10px] text-slate-500">detik</span>
                    </div>
                    <button
                      onClick={() => matchNarrationDuration(active)}
                      className="chip hover:border-brand-500/40 hover:text-brand-200"
                      title="Sesuaikan durasi dengan panjang narasi"
                    >
                      <Sparkles size={11} /> Sesuaikan narasi
                    </button>
                    <button onClick={() => slideImageInput.current?.click()} className="chip hover:border-brand-500/40 hover:text-brand-200">
                      <ImagePlus size={11} /> Gambar
                    </button>
                    <input
                      ref={slideImageInput}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => e.target.files?.[0] && attachImageToSlide(e.target.files[0])}
                    />
                    <button onClick={() => setVideoOpen(true)} className="chip hover:border-brand-500/40 hover:text-brand-200">
                      <Film size={11} /> Video
                    </button>
                    {activeSlide.image_url && (
                      <button onClick={() => patchSlide(active, { image_url: null })} className="chip hover:border-rose-400/40 hover:text-rose-200">
                        <X size={11} /> Hapus gambar
                      </button>
                    )}
                  </div>
                  <input
                    className="input !py-2 text-sm font-semibold"
                    value={activeSlide.title}
                    onChange={(e) => patchSlide(active, { title: e.target.value })}
                    placeholder="Judul slide"
                  />
                  <textarea
                    className="input min-h-[76px] resize-y !py-2 text-xs"
                    value={activeSlide.bullets?.map((b) => (b.metric ? `${b.metric} | ${b.text}` : b.text)).join("\n") || ""}
                    onChange={(e) =>
                      patchSlide(active, {
                        bullets: e.target.value
                          .split("\n")
                          .filter((l) => l.trim())
                          .map((line) => {
                            const [a, ...rest] = line.split("|");
                            if (rest.length && /^[\dRp.,%+\-x ]+$/i.test(a.trim())) {
                              return { metric: a.trim(), text: rest.join("|").trim() };
                            }
                            return { text: line.trim() };
                          }),
                      })
                    }
                    placeholder="Satu poin per baris. Untuk kartu statistik gunakan format: 24% | Pertumbuhan pendapatan"
                  />
                  <textarea
                    className="input min-h-[56px] resize-y !py-2 text-xs"
                    value={activeSlide.notes || ""}
                    onChange={(e) => patchSlide(active, { notes: e.target.value })}
                    placeholder="Narasi yang diucapkan avatar…"
                  />
                </div>
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-white/8 bg-ink-950/60 p-3">
                    <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      <Mic size={11} /> Narasi otomatis
                    </p>
                    <p className="max-h-20 overflow-y-auto text-[11px] leading-relaxed text-slate-400">
                      {slideNarration(activeSlide, active, slides.length, settings.language) || "—"}
                    </p>
                    <button
                      onClick={() => patchSlide(active, { notes: slideNarration(activeSlide, active, slides.length, settings.language) })}
                      className="mt-2 text-[10px] font-semibold text-brand-300 hover:text-brand-200"
                    >
                      Gunakan narasi ini →
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => setExportModal(true)} className="btn-ghost !py-2 text-[11px]">
                      <Download size={13} /> Ekspor
                    </button>
                    <button onClick={() => doExport("share")} className="btn-ghost !py-2 text-[11px]">
                      <Link2 size={13} /> Bagikan
                    </button>
                  </div>
                  {shareUrl && (
                    <div className="rounded-lg border border-brand-500/25 bg-brand-500/10 p-2">
                      <p className="text-[10px] text-brand-200">Tautan publik:</p>
                      <a href={shareUrl} target="_blank" className="break-all text-[10px] text-brand-300 underline">
                        {shareUrl}
                      </a>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* MODAL: layar penuh */}
      <Modal open={!!previewSlide} onClose={() => setPreviewSlide(null)} title={previewSlide?.title} wide>
        {previewSlide && (
          <SlideCanvas
            slide={previewSlide}
            theme={theme}
            avatar={avatar}
            index={active}
            total={slides.length}
            projectTitle={title}
            progress={0.8}
            time={Date.now() / 1000}
            talking
            captions={settings.captions}
            narration={previewSlide.notes || undefined}
            width={1100}
            className="w-full rounded-xl border border-white/10"
          />
        )}
      </Modal>

      {/* MODAL: video slide */}
      <Modal open={videoOpen} onClose={() => setVideoOpen(false)} title={activeSlide ? `Video slide ${active + 1}` : "Video slide"} wide>
        {activeSlide && (
          <VideoEditor
            slide={activeSlide}
            language={settings.language}
            aspect={settings.aspect}
            accent={theme.accent}
            onPatch={(patch) => patchSlide(active, patch)}
            onUpload={async (file) => {
              const up = await uploadAsset(file, "video");
              return up ? { url: up.url, kind: "file" as const } : null;
            }}
          />
        )}
        <div className="mt-3 flex justify-end">
          <button onClick={() => setVideoOpen(false)} className="btn-primary !py-2 text-xs">
            Selesai
          </button>
        </div>
      </Modal>

      {/* MODAL: pintasan */}
      <Modal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} title="Pintasan keyboard">
        <div className="space-y-2 text-sm">
          {[
            ["← / →", "Slide sebelumnya / berikutnya"],
            ["Spasi", "Putar / berhenti presentasi"],
            ["Ctrl / ⌘ + S", "Simpan proyek"],
            ["Shift + /", "Buka daftar pintasan ini"],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2">
              <kbd className="rounded-md border border-white/15 bg-ink-950 px-2 py-0.5 text-[11px] font-semibold text-slate-300">{k}</kbd>
              <span className="text-xs text-slate-400">{v}</span>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
          Proyek disimpan otomatis 1,4 detik setelah perubahan terakhir. Di mode demo, data disimpan di perangkat
          Anda (localStorage).
        </p>
      </Modal>

      {/* MODAL: ekspor */}
      {reviewOpen && (
      <ReviewPanel
        slides={slides}
        narrations={slides.map((sl, i) => slideNarration(sl, i, slides.length, settings.language))}
        onJump={(i) => {
          setActive(i);
          setReviewOpen(false);
        }}
        onClose={() => setReviewOpen(false)}
      />
      )}

      <AgentPanel
        open={agentsOpen}
        onClose={() => setAgentsOpen(false)}
        slides={slides}
        theme={theme}
        avatar={avatar}
        settings={settings}
        brief={sources.map((s) => s.extracted_text || "").join("\n\n")}
        title={title}
        onApply={({ slides: next, lipsyncRate }) => {
          setSlides(next);
          setActive((i) => Math.min(i, Math.max(0, next.length - 1)));
          setAgentLipRate(lipsyncRate);
        }}
      />

      <Modal open={exportModal} onClose={() => !recording && setExportModal(false)} title="Ekspor & bagikan" wide>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { k: "video", icon: Film, t: "Rekam video", d: "Merekam presentasi + avatar jadi file video (.webm) di browser." },
            { k: "pdf", icon: FileText, t: "PDF slide", d: "Semua slide resolusi cetak dalam satu file PDF." },
            { k: "pptx", icon: Presentation, t: "PowerPoint (.pptx)", d: "Slide gambar + catatan pembicara, siap diedit di Office." },
            { k: "png", icon: ImageIcon, t: "Gambar PNG", d: "Unduh tiap slide sebagai gambar 1920px." },
            { k: "script", icon: Type, t: "Script narasi", d: "Naskah voice-over lengkap dalam .txt." },
            { k: "share", icon: Link2, t: "Tautan publik", d: "Bagikan deck untuk diputar langsung di browser." },
          ].map((x) => (
            <button
              key={x.k}
              onClick={() => doExport(x.k as any)}
              disabled={!!busy || recording}
              className="group flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-3.5 text-left transition hover:border-brand-500/40 hover:bg-brand-500/[0.06]"
            >
              <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/5 text-brand-300 group-hover:bg-brand-500/15">
                <x.icon size={17} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white">{x.t}</p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400">{x.d}</p>
              </div>
            </button>
          ))}
        </div>

        {recording && (
          <div className="mt-4 rounded-xl border border-brand-500/25 bg-brand-500/[0.07] p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-brand-200">
              <Loader2 size={14} className="animate-spin" /> Merekam… jangan tutup tab ini
            </div>
            <Progress value={progress * 100} />
            <p className="mt-2 text-[11px] text-slate-400">
              {Math.round(progress * 100)}% · slide {active + 1}/{slides.length}
            </p>
          </div>
        )}

        {shareUrl && (
          <div className="mt-4 rounded-xl border border-white/10 bg-ink-950 p-3">
            <p className="mb-1 text-[11px] text-slate-400">Tautan presentasi publik</p>
            <div className="flex gap-2">
              <input readOnly value={shareUrl} className="input !py-1.5 text-xs" />
              <button
                onClick={() => {
                  navigator.clipboard?.writeText(shareUrl);
                  toast.push("Disalin.", "ok");
                }}
                className="btn-ghost shrink-0 !px-3"
              >
                Salin
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export default function StudioPage() {
  return (
    <Suspense fallback={<div className="grid min-h-screen place-items-center bg-ink-950 text-slate-500">Memuat…</div>}>
      <StudioInner />
    </Suspense>
  );
}
