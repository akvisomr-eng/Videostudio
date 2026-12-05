# Template avatar 3D stylized (Pixar-like)

Enam portrait 3D siap pakai tersimpan di `public/avatars/`. Di Studio, buka tab **3D Pixar** untuk memilihnya.
Karakter ini bukan deepfake: semuanya ilustrasi 3D fiktif dengan latar pastel bersih.

| # | Karakter | Peran | Berkas | Aksen |
|---|---|---|---|---|
| 1 | Bu Ayu | Guru TK / Edukasi | `guru-tk.png` | `#7fb2e5` |
| 2 | Pak Dirga | Eksekutif / Korporasi | `eksekutif.png` | `#3b6fd4` |
| 3 | Mbak Kirana | Analis Data / Riset | `analis.png` | `#8b7bd8` |
| 4 | Mas Bima | Presenter / Konten | `presenter.png` | `#2fb695` |
| 5 | dr. Nabila | Kesehatan / Medis | `dokter.png` | `#1f9d7a` |
| 6 | Pak Hendra | Dosen / Pembicara | `dosen.png` | `#b98a4e` |

## Prompt lengkap

**1. Bu Ayu — Guru TK**
```
3D stylized Pixar-style character portrait of a friendly Indonesian kindergarten teacher woman, hair in a neat bun, round glasses, light blue collared blouse, warm smile, upper body only, centered, plain soft cream pastel background, soft studio lighting, clean edges, high detail, polished 3D render
```

**2. Pak Dirga — Eksekutif**
```
3D stylized Pixar-style character portrait of a confident Indonesian male business executive, short neat black hair, navy blue suit with tie, friendly authoritative smile, upper body only, centered, plain deep navy gradient background, soft studio lighting, clean edges, high detail, polished 3D render
```

**3. Mbak Kirana — Analis Data**
```
3D stylized Pixar-style character portrait of a smart Indonesian female data analyst, shoulder-length black hair, thin gold frame glasses, dark purple turtleneck blouse, confident subtle smile, upper body only, centered, plain soft lavender pastel background, soft studio lighting, clean edges, high detail, polished 3D render
```

**4. Mas Bima — Presenter**
```
3D stylized Pixar-style character portrait of an energetic young Indonesian male presenter, short wavy black hair, light stubble, white shirt with rolled sleeves and teal accent lanyard, big friendly grin, upper body only, centered, plain soft mint green pastel background, soft studio lighting, clean edges, high detail, polished 3D render
```

**5. dr. Nabila — Dokter**
```
3D stylized Pixar-style character portrait of a caring Indonesian female doctor wearing a neat emerald green hijab, white lab coat over a blouse, stethoscope around neck, calm warm smile, upper body only, centered, plain soft teal pastel background, soft studio lighting, clean edges, high detail, polished 3D render
```

**6. Pak Hendra — Dosen**
```
3D stylized Pixar-style character portrait of a warm Indonesian male university lecturer, salt-and-pepper short hair, rectangular glasses, brown blazer over cardigan, thoughtful friendly smile, upper body only, centered, plain soft warm beige pastel background, soft studio lighting, clean edges, high detail, polished 3D render
```

## Membuat karakter baru (jaga gaya tetap sama)

Pakai kerangka ini dan ganti bagian dalam `{...}`:

```
3D stylized Pixar-style character portrait of a {gender} {role}, {hair}, {outfit}, {expression}, upper body only, centered, plain {background} background, soft studio lighting, clean edges, high detail, polished 3D render
```

Contoh variabel:

| Variabel | Contoh |
|---|---|
| gender | `Indonesian woman`, `Indonesian man`, `young Indonesian woman` |
| role | `kindergarten teacher`, `business executive`, `data analyst`, `news presenter`, `doctor`, `university lecturer`, `startup founder`, `government spokesperson`, `sales manager`, `HR trainer` |
| hair | `hair in a neat bun`, `short neat black hair`, `shoulder-length black hair`, `hair in a green hijab` |
| outfit | `light blue collared blouse`, `navy blue suit with tie`, `white lab coat with stethoscope` |
| expression | `warm smile`, `confident subtle smile`, `big friendly grin` |
| background | `soft cream pastel`, `deep navy gradient`, `soft teal pastel` |

**Tips konsistensi**
- Selalu sertakan `3D stylized Pixar-style`, `upper body only, centered`, `soft studio lighting`, `clean edges`.
- Latar polos/pastel membuat crop melingkar di aplikasi tetap rapi.
- Hasil terbaik pada rasio **2:3** (1024×1536). Aplikasi melakukan *top-align crop*, jadi kepala harus berada di
  bagian atas gambar.

## Menambahkan ke aplikasi

1. Simpan gambar ke `public/avatars/<id>.png` (2:3, wajah di bagian atas).
2. Tambahkan entri di `lib/pixar.ts`:

```ts
{
  id: "founder",
  name: "Mas Reza",
  role: "Founder / Startup",
  file: "/avatars/founder.png",
  accent: "#e08f3a",
  bg: "#f6e7d2",
  tags: ["energik", "startup"],
  prompt: "3D stylized Pixar-style character portrait of ...",
}
```

3. Karakter langsung muncul di tab **3D Pixar** dan galeri landing page. Pilih lewat preset `pixar:<id>`.

## Animasi yang diterapkan

Karena ini gambar (bukan model 3D), gerakan dibuat halus dan tidak norak:

- **Napas & angguk** — skala 0,7% + translasi vertikal ±0,7% (loop 5 detik).
- **Parallax** — geser horizontal ±0,5% dan kemiringan ±0,35°.
- **Cincin aksen** — garis putus-putus berdenyut mengikuti warna tema.
- **Indikator bicara** — 4 bar ekualisasi muncul saat narasi aktif.

Saat pindah ke avatar pihak ketiga berbayar (video avatar sungguhan), cukup ganti `drawAvatarPortrait()` di
`lib/renderer.ts` dan `AvatarAny` di `components/AvatarStage.tsx` — alur kerja lain tidak berubah.
