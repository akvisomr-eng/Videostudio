/**
 * Galeri avatar bergaya 3D stylized (Pixar-like) yang dirender sebagai
 * portrait AI. Berbeda dengan avatar ilustrasi canvas, template ini memakai
 * gambar PNG di /public/avatars dan dianimasikan ringan (napas, parallax).
 *
 * Semua prompt disimpan di sini agar bisa dipakai ulang untuk menghasilkan
 * karakter baru dengan gaya yang konsisten.
 */

export type PixarAvatar = {
  id: string;
  name: string;
  role: string;
  file: string;
  accent: string;
  bg: string;
  /** gender untuk pemilihan suara narasi */
  gender: "male" | "female";
  prompt: string;
  tags: string[];
};

export const PIXAR_AVATARS: PixarAvatar[] = [
  {
    id: "guru-tk",
    gender: "female",
    name: "Bu Ayu",
    role: "Guru TK / Edukasi",
    file: "/avatars/guru-tk.png",
    accent: "#7fb2e5",
    bg: "#f3e3c8",
    tags: ["ramah", "edukasi", "perempuan"],
    prompt:
      "3D stylized Pixar-style character portrait of a friendly Indonesian kindergarten teacher woman, hair in a neat bun, round glasses, light blue collared blouse, warm smile, upper body only, centered, plain soft cream pastel background, soft studio lighting, clean edges, high detail, polished 3D render",
  },
  {
    id: "eksekutif",
    gender: "male",
    name: "Pak Dirga",
    role: "Eksekutif / Korporasi",
    file: "/avatars/eksekutif.png",
    accent: "#3b6fd4",
    bg: "#0d2a5c",
    tags: ["formal", "bisnis", "laki-laki"],
    prompt:
      "3D stylized Pixar-style character portrait of a confident Indonesian male business executive, short neat black hair, navy blue suit with tie, friendly authoritative smile, upper body only, centered, plain deep navy gradient background, soft studio lighting, clean edges, high detail, polished 3D render",
  },
  {
    id: "analis",
    gender: "female",
    name: "Mbak Kirana",
    role: "Analis Data / Riset",
    file: "/avatars/analis.png",
    accent: "#8b7bd8",
    bg: "#e6e1f7",
    tags: ["analitis", "riset", "perempuan"],
    prompt:
      "3D stylized Pixar-style character portrait of a smart Indonesian female data analyst, shoulder-length black hair, thin gold frame glasses, dark purple turtleneck blouse, confident subtle smile, upper body only, centered, plain soft lavender pastel background, soft studio lighting, clean edges, high detail, polished 3D render",
  },
  {
    id: "presenter",
    gender: "male",
    name: "Mas Bagas",
    role: "Presenter / Konten",
    file: "/avatars/presenter.png",
    accent: "#2fb695",
    bg: "#dff3ea",
    tags: ["energik", "konten", "laki-laki"],
    prompt:
      "3D stylized Pixar-style character portrait of an energetic young Indonesian male presenter, short wavy black hair, light stubble, white shirt with rolled sleeves and teal accent lanyard, big friendly grin, upper body only, centered, plain soft mint green pastel background, soft studio lighting, clean edges, high detail, polished 3D render",
  },
  {
    id: "dokter",
    gender: "female",
    name: "dr. Nabila",
    role: "Kesehatan / Medis",
    file: "/avatars/dokter.png",
    accent: "#1f9d7a",
    bg: "#cdeee4",
    tags: ["medis", "tepercaya", "hijab"],
    prompt:
      "3D stylized Pixar-style character portrait of a caring Indonesian female doctor wearing a neat emerald green hijab, white lab coat over a blouse, stethoscope around neck, calm warm smile, upper body only, centered, plain soft teal pastel background, soft studio lighting, clean edges, high detail, polished 3D render",
  },
  {
    id: "dosen",
    gender: "male",
    name: "Pak Wisnu",
    role: "Dosen / Pembicara",
    file: "/avatars/dosen.png",
    accent: "#b98a4e",
    bg: "#f2e6d3",
    tags: ["akademik", "berpengalaman", "laki-laki"],
    prompt:
      "3D stylized Pixar-style character portrait of a warm Indonesian male university lecturer, salt-and-pepper short hair, rectangular glasses, brown blazer over cardigan, thoughtful friendly smile, upper body only, centered, plain soft warm beige pastel background, soft studio lighting, clean edges, high detail, polished 3D render",
  },
];

export const PIXAR_PREFIX = "pixar:";

/** Gambar render "mulut terbuka" untuk mouth-swap lipsync. */
export function openMouthFile(presetOrId?: string | null) {
  if (!presetOrId) return null;
  const id = presetOrId.startsWith("pixar:") ? presetOrId.slice(6) : presetOrId;
  const avatar = PIXAR_AVATARS.find((a) => a.id === id);
  return avatar ? `/avatars/${avatar.id}-open.png` : null;
}
export const CUSTOM_PREFIX = "custom:";

/** preset untuk avatar hasil generator foto pengguna: custom:<id> */
export function customAvatarURL(preset?: string | null) {
  if (!preset || !preset.startsWith(CUSTOM_PREFIX)) return null;
  return `/avatars/custom/${preset.slice(CUSTOM_PREFIX.length)}.png`;
}

export function isCustomAvatar(preset?: string | null) {
  return !!preset && preset.startsWith(CUSTOM_PREFIX);
}

/** Semua preset portrait (3D bawaan + kustom) memakai renderer portrait. */
export function isPortraitAvatar(preset?: string | null) {
  return isPixarAvatar(preset) || isCustomAvatar(preset);
}

export function isPixarAvatar(preset?: string | null) {
  return !!preset && preset.startsWith(PIXAR_PREFIX);
}

export function getPixarAvatar(preset?: string | null): PixarAvatar | null {
  if (!isPixarAvatar(preset)) return null;
  const id = preset!.slice(PIXAR_PREFIX.length);
  return PIXAR_AVATARS.find((a) => a.id === id) || null;
}

/** Preload gambar avatar agar frame pertama video/ekspor tidak kosong. */
export async function preloadPixarAvatar(preset?: string | null): Promise<HTMLImageElement | null> {
  const a = getPixarAvatar(preset);
  if (!a || typeof window === "undefined") return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = a.file;
  });
}

/** Daftar template prompt siap-tempel untuk membuat karakter baru. */
export const PIXAR_PROMPT_TEMPLATE = `3D stylized Pixar-style character portrait of a {gender} {role}, {hair}, {outfit}, {expression}, upper body only, centered, plain {background} background, soft studio lighting, clean edges, high detail, polished 3D render`;

export const PIXAR_PROMPT_VARIABLES: { key: string; label: string; options: string[] }[] = [
  {
    key: "gender",
    label: "Gender",
    options: ["Indonesian woman", "Indonesian man", "young Indonesian woman", "young Indonesian man"],
  },
  {
    key: "role",
    label: "Peran",
    options: [
      "kindergarten teacher",
      "business executive",
      "data analyst",
      "news presenter",
      "doctor",
      "university lecturer",
      "startup founder",
      "government spokesperson",
      "sales manager",
      "HR trainer",
    ],
  },
  {
    key: "hair",
    label: "Rambut",
    options: [
      "hair in a neat bun",
      "short neat black hair",
      "shoulder-length black hair",
      "short wavy black hair",
      "salt-and-pepper short hair",
      "hair in a green hijab",
    ],
  },
  {
    key: "outfit",
    label: "Pakaian",
    options: [
      "light blue collared blouse",
      "navy blue suit with tie",
      "dark purple turtleneck blouse",
      "white shirt with rolled sleeves",
      "white lab coat with stethoscope",
      "brown blazer over cardigan",
    ],
  },
  {
    key: "expression",
    label: "Ekspresi",
    options: ["warm smile", "confident subtle smile", "big friendly grin", "friendly authoritative smile", "calm warm smile"],
  },
  {
    key: "background",
    label: "Latar",
    options: [
      "soft cream pastel",
      "deep navy gradient",
      "soft lavender pastel",
      "soft mint green pastel",
      "soft teal pastel",
      "warm beige pastel",
    ],
  },
];
