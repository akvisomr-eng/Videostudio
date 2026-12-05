"use client";

/**
 * Generator avatar: foto asli → avatar 3D stylized.
 *
 * Proses di server (Supabase Edge Function `avatar-studio`) yang menyimpan
 * kredensial penyedia gambar. Bila server belum dikonfigurasi, pengguna tetap
 * mendapat:
 *  - hasil "portrait stilasi lokal" (foto diproses di peramban) sebagai
 *    fallback yang jujur, dan
 *  - prompt siap pakai untuk generator gambar AI favoritnya.
 */

import { supabaseBrowser, SUPABASE_URL } from "./supabase/client";
import { estimateLandmarks, type FaceLandmarks } from "./face";
import { CUSTOM_PREFIX } from "./pixar";

export type GenerateAvatarInput = {
  file: File | Blob;
  role?: string;
  background?: string;
  gender?: "male" | "female" | "auto";
  name?: string;
};

export type GeneratedAvatar = {
  id: string;
  dataURL: string;
  /** render mulut terbuka (mouth-swap lipsync) */
  openURL?: string;
  landmarks?: FaceLandmarks;
  provider: string;
  prompt?: string;
  name?: string;
  gender?: "male" | "female" | "auto";
};

export function fileToDataURL(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Gagal membaca berkas"));
    r.readAsDataURL(file);
  });
}

/** Perkecil gambar agar hemat kuota & cepat diunggah. */
export async function downscale(dataURL: string, maxW = 1024, maxH = 1536): Promise<string> {
  const img = await loadImage(dataURL);
  const scale = Math.min(1, maxW / img.naturalWidth, maxH / img.naturalHeight);
  const w = Math.round(img.naturalWidth * scale);
  const h = Math.round(img.naturalHeight * scale);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(img, 0, 0, w, h);
  return c.toDataURL("image/jpeg", 0.92);
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Gambar tidak dapat dibaca"));
    img.src = src;
  });
}

/** Pangkas ke rasio 2:3 dengan fokus di bagian atas (kepala). */
export async function cropToPortrait(dataURL: string): Promise<string> {
  const img = await loadImage(dataURL);
  const target = 2 / 3;
  const ratio = img.naturalWidth / img.naturalHeight;
  let sx = 0,
    sy = 0,
    sw = img.naturalWidth,
    sh = img.naturalHeight;
  if (ratio > target) {
    sw = Math.round(img.naturalHeight * target);
    sx = Math.round((img.naturalWidth - sw) / 2);
  } else if (ratio < target) {
    sh = Math.round(img.naturalWidth / target);
    sy = 0; // ambil dari atas agar kepala tidak terpotong
  }
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1536;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 1024, 1536);
  return c.toDataURL("image/png");
}

/** Cek kesiapan server generator. */
export async function generatorStatus(): Promise<{ ready: boolean; providers?: any; error?: string }> {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/avatar-studio`, {
      headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "" },
    });
    if (!res.ok) return { ready: false, error: `status ${res.status}` };
    const j = await res.json();
    return { ready: !!j.ready, providers: j.providers };
  } catch (e: any) {
    return { ready: false, error: e?.message || "tidak dapat menghubungi server" };
  }
}

/** Panggil server untuk satu varian render (netral / berbicara). */
async function requestVariant(prepared: string, input: GenerateAvatarInput, variant: "neutral" | "speaking") {
  const sb = supabaseBrowser();
  const { data: sess } = await sb.auth.getSession();

  const res = await fetch(`${SUPABASE_URL}/functions/v1/avatar-studio`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
      authorization: `Bearer ${sess?.session?.access_token || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""}`,
    },
    body: JSON.stringify({
      image: prepared,
      role: input.role || "",
      background: input.background || "",
      gender: input.gender || "auto",
      variant,
    }),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.image) {
    const err: any = new Error(json?.error || `Server menolak (${res.status})`);
    err.hint = json?.hint;
    err.prompt = json?.prompt;
    err.status = res.status;
    throw err;
  }
  return json as { image: string; provider?: string; prompt?: string };
}

/**
 * Kirim ke server untuk diubah menjadi avatar 3D stylized.
 * Meminta dua render sekaligus: mulut tertutup + mulut terbuka, supaya
 * lipsync memakai mouth-swap (bukan melukis mulut di atas foto).
 */
export async function generateFromPhoto(input: GenerateAvatarInput): Promise<GeneratedAvatar> {
  const raw = await fileToDataURL(input.file);
  const prepared = await downscale(raw);

  const neutral = await requestVariant(prepared, input, "neutral");
  const cropped = await cropToPortrait(neutral.image);
  const img = await loadImage(cropped);

  // render mulut terbuka bersifat opsional: kalau gagal, avatar tetap dipakai
  // (lipsync jatuh ke mode prosedural).
  let openURL: string | undefined;
  try {
    const speaking = await requestVariant(prepared, input, "speaking");
    openURL = await cropToPortrait(speaking.image);
  } catch {
    openURL = undefined;
  }

  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    dataURL: cropped,
    openURL,
    landmarks: estimateLandmarks(img),
    provider: neutral.provider || "server",
    prompt: neutral.prompt,
    name: input.name,
    gender: input.gender,
  };
}

/**
 * Fallback di peramban: stylisasi foto menjadi portrait ilustratif
 * (kuantisasi warna + tepi lembut + latar pastel). Tidak mengklaim sebagai
 * hasil 3D, tetapi membuat foto tetap layak tampil sebagai avatar.
 */
export async function stylizeLocally(file: Blob, background = "#e9dcc6"): Promise<GeneratedAvatar> {
  const raw = await fileToDataURL(file);
  const portrait = await cropToPortrait(raw);
  const img = await loadImage(portrait);
  const w = 768;
  const h = 1152;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);

  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const levels = 7; // kuantisasi -> kesan ilustrasi
  const step = 255 / (levels - 1);

  for (let i = 0; i < px.length; i += 4) {
    const r = px[i],
      g = px[i + 1],
      b = px[i + 2];
    // saturasi lembut + kuantisasi poster
    const avg = (r + g + b) / 3;
    const sat = 1.12;
    const nr = avg + (r - avg) * sat;
    const ng = avg + (g - avg) * sat;
    const nb = avg + (b - avg) * sat;
    px[i] = Math.round(Math.round(nr / step) * step);
    px[i + 1] = Math.round(Math.round(ng / step) * step);
    px[i + 2] = Math.round(Math.round(nb / step) * step);
  }
  ctx.putImageData(data, 0, 0);

  // lapisan hangat
  ctx.globalCompositeOperation = "soft-light";
  const warm = ctx.createLinearGradient(0, 0, 0, h);
  warm.addColorStop(0, "rgba(255,235,200,0.35)");
  warm.addColorStop(1, "rgba(120,150,190,0.25)");
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";

  // latar pastel di area luar wajah (sudut atas & samping)
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0, background);
  grad.addColorStop(1, background);
  ctx.globalAlpha = 0.18;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h * 0.18);
  ctx.globalAlpha = 1;

  const out = c.toDataURL("image/png");
  return {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
    dataURL: out,
    landmarks: estimateLandmarks(img),
    provider: "local-stylize",
  };
}

/** Simpan avatar kustom (data URL) ke Supabase Storage + catat di tabel. */
export async function saveCustomAvatar(params: {
  dataURL: string;
  openURL?: string;
  name: string;
  landmarks?: FaceLandmarks;
  gender?: "male" | "female" | "auto";
  sourceURL?: string;
}): Promise<{ preset: string; url?: string } | null> {
  const sb = supabaseBrowser();
  const { data: userRes } = await sb.auth.getUser();
  const user = userRes?.user;

  const blob = await (await fetch(params.dataURL)).blob();
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

  if (!user) {
    // mode demo: hanya tersedia di perangkat ini
    saveLocalCustom(id, { ...params, id });
    return { preset: CUSTOM_PREFIX + id };
  }

  const path = `${user.id}/${id}.png`;
  const { error } = await sb.storage.from("avatars").upload(path, blob, { contentType: "image/png", upsert: true });
  let url: string | undefined;
  if (!error) {
    url = sb.storage.from("avatars").getPublicUrl(path).data.publicUrl;
  }

  // unggah render mulut terbuka bila ada (untuk mouth-swap)
  let openURL: string | undefined;
  if (params.openURL) {
    try {
      const openBlob = await (await fetch(params.openURL)).blob();
      const openPath = `${user.id}/${id}-open.png`;
      const { error: oErr } = await sb.storage
        .from("avatars")
        .upload(openPath, openBlob, { contentType: "image/png", upsert: true });
      if (!oErr) openURL = sb.storage.from("avatars").getPublicUrl(openPath).data.publicUrl;
    } catch {
      /* abaikan */
    }
  }

  // catat di tabel (abaikan bila tabel belum dimigrasi)
  try {
    await sb.from("avatars").insert({
      user_id: user.id,
      name: params.name || "Avatar Saya",
      preset_key: CUSTOM_PREFIX + id,
      config: {
        landmarks: params.landmarks,
        gender: params.gender,
        genderVoice: params.gender,
        hasOpenMouth: !!params.openURL,
        sourceURL: params.sourceURL,
        path,
        url,
        openPath: openURL ? `${user.id}/${id}-open.png` : undefined,
        openURL,
      },
      is_default: false,
    });
  } catch {
    /* offline / tabel belum ada */
  }

  saveLocalCustom(id, { ...params, id, url, openURL: openURL || params.openURL });
  return { preset: CUSTOM_PREFIX + id, url };
}

/* ---------------- penyimpanan lokal (mode demo) ---------------- */

const LOCAL_KEY = "vs_custom_avatars";

export type LocalCustomAvatar = {
  id: string;
  dataURL: string;
  /** render mulut terbuka untuk mouth-swap */
  openURL?: string;
  name: string;
  landmarks?: FaceLandmarks;
  gender?: "male" | "female" | "auto";
  url?: string;
};

export function listLocalCustom(): LocalCustomAvatar[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(LOCAL_KEY) || "[]");
  } catch {
    return [];
  }
}

export function saveLocalCustom(id: string, data: LocalCustomAvatar) {
  if (typeof window === "undefined") return;
  try {
    const all = listLocalCustom().filter((a) => a.id !== id);
    all.unshift({ ...data, id });
    localStorage.setItem(LOCAL_KEY, JSON.stringify(all.slice(0, 12)));
  } catch {
    /* kuota penuh */
  }
}

export function deleteLocalCustom(id: string) {
  if (typeof window === "undefined") return;
  const all = listLocalCustom().filter((a) => a.id !== id);
  localStorage.setItem(LOCAL_KEY, JSON.stringify(all));
}

export function getLocalCustom(id: string): LocalCustomAvatar | undefined {
  return listLocalCustom().find((a) => a.id === id);
}
