# Videostudio — LSI Enterprise

Studio presentasi otomatis: unggah **PDF, DOCX, gambar/scan, URL artikel, atau tempel teks** → Videostudio
menyusun slide, menulis narasi, menampilkan **avatar ilustrasi bergerak**, lalu merekamnya menjadi video yang
siap dibagikan.

> Dibangun dengan anggaran **Rp 0,-**: seluruh proses inti (ekstraksi dokumen, penyusunan slide, avatar, sampai
> perekaman video) berjalan di peramban. Tidak ada API berbayar. Ketika proyek mulai menghasilkan, mesin avatar
> dapat diganti ke penyedia pihak ketiga tanpa mengubah alur kerja.

| Avatar ilustrasi | Slide otomatis |
| --- | --- |
| ![avatar](docs/preview-avatar.png) | ![slides](docs/preview-slides.png) |

| Avatar 3D stylized (Pixar-like) di dalam slide |
| --- |
| ![avatar 3d](docs/preview-avatar-3d.png) |

## Fitur

**Penyerapan sumber (ingest)**
- PDF — ekstraksi teks per halaman + pratinjau halaman pertama
- DOCX — struktur judul & paragraf
- Gambar / scan — OCR di peramban + dipakai sebagai slide visual
- URL artikel — ekstraksi teks utama lewat route server (`/api/extract-url`)
- Teks tempel / naskah — langsung jadi deck
- Drag & drop beberapa file sekaligus

**Mesin presentasi**
- Pemecahan dokumen menjadi bagian (heading-aware) → sampul, agenda, poin, kutipan, statistik, grafik,
  timeline, pembanding, penutup
- Deteksi metrik (`45%`, `Rp 4,8 miliar`, `320 klien`) → kartu KPI
- Deteksi deret angka/persentase → grafik batang & garis
- Narasi otomatis per slide (ID/EN) + estimasi durasi baca
- **Suara sesuai gender avatar** (pria/wanita/otomatis) + pilih suara perangkat + kecepatan bicara
- **Normalisasi teks untuk TTS**: `**`, `#`, `/`, `%`, `&`, tautan, emoji, dan singkatan seperti `dst.`
  dibaca sebagai kalimat biasa
- Caption/subtitle otomatis

**Avatar**
- **6 template 3D stylized (Pixar-like)** siap pakai: guru TK, eksekutif, analis data, presenter, dokter, dosen
  — dilengkapi prompt lengkap untuk membuat karakter baru ([docs/AVATAR_PROMPTS.md](docs/AVATAR_PROMPTS.md))
- 6 karakter ilustrasi canvas (bob, short, ponytail, bun, curly, hijab) yang berkedip, menoleh, dan menggerakkan mulut
- 4 ekspresi: hangat, ramah, fokus, formal
- Digambar murni dengan Canvas 2D — 60 fps, tanpa dependensi AI, tanpa biaya
- Posisi avatar kontekstual: besar di sampul, kecil di sudut pada slide isi

**Tampilan**
- 6 preset tema + pemilih warna aksen
- Rasio 16:9 (presentasi), 9:16 (Reels/TikTok), 1:1 (feed)
- Latar beranimasi (orb, grid, vignette) tanpa file video

**Ekspor & distribusi**
- Rekam video di peramban (MediaRecorder) → `.webm`
- PDF slide resolusi cetak
- PowerPoint `.pptx` (slide gambar + catatan pembicara)
- PNG tiap slide 1920px
- Script narasi `.txt`
- Tautan publik `/s/<token>` + statistik tayangan

**Produktivitas**
- Autosave (Supabase, atau localStorage di mode demo)
- Pintasan keyboard (`←/→`, `Spasi`, `⌘/Ctrl+S`, `Shift+/`)
- Duplikat slide, ubah urutan, unggah gambar per slide
- Mode demo tanpa akun: `/studio?demo=1`
- Panduan penggunaan: `/panduan`

## Tumpukan teknologi

- Next.js 15 (App Router) + TypeScript + Tailwind CSS
- Supabase: Auth, Postgres (RLS), Storage, Edge Function
- `pdfjs-dist`, `mammoth`, `jspdf`, `pptxgenjs`
- Canvas 2D untuk avatar dan renderer slide; MediaRecorder + Web Speech API untuk video & narasi

## Menjalankan

```bash
npm install
cp .env.example .env.local   # isi URL & anon key Supabase
npm run dev                  # http://localhost:3000
```

### Variabel lingkungan

| Nama | Keterangan |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon/publishable key |

## Struktur proyek

```
app/
  page.tsx              landing page
  login/                masuk / daftar / magic link
  dashboard/            daftar proyek, statistik, avatar aktif
  studio/               inti: sumber → slide → avatar → ekspor
  panduan/              dokumentasi penggunaan
  s/[token]/            halaman tonton publik
  api/extract-url/      ekstraksi teks artikel (server)
  api/health/           health check
components/
  AvatarStage.tsx       avatar canvas animasi
  SlideCanvas.tsx       pratinjau slide
  ui.tsx                toast, modal, tabs, progress
lib/
  ingest.ts             ekstraksi PDF/DOCX/gambar/URL
  engine.ts             analisis teks → struktur deck
  narasi.ts             generator narasi & caption
  speech.ts             normalisasi teks TTS + pemilihan suara (gender/bahasa)
  renderer.ts           renderer slide 1600×900 (canvas)
  avatar.ts             ilustrasi & animasi avatar
  pixar.ts              galeri template avatar 3D + prompt
  export.ts             rekaman video, PDF, PPTX, PNG, script
  autorun.ts            pemutar otomatis + TTS
  store.ts              akses Supabase & penyimpanan lokal
  types.ts              tipe & preset tema/rasio
supabase/functions/
  videostudio-api/      edge function (queue render, ekstraksi server)
```

## Basis data Supabase

Tabel: `profiles`, `projects`, `sources`, `decks`, `slides`, `avatars`, `renders`, `assets`,
`share_links`, `deck_views`, `activity_log`. Semua dilindungi RLS berbasis `user_id`.
Bucket storage: `sources` (privat), `renders` / `avatars` / `assets` (publik baca).

Trigger `handle_new_user()` membuat profil otomatis (500 kredit awal). Fungsi `spend_credits(n)` tersedia
untuk metering bila nanti ada fitur berbayar.

## Catatan teknis

- **Video**: MediaRecorder merekam canvas + track audio senyap (wajib oleh sebagian encoder). Audio
  `speechSynthesis` tidak dapat ditangkap langsung oleh peramban, sehingga video mengandalkan caption;
  perekaman berjalan selama durasi deck (jangan tutup tab).
- **PDF worker**: `pdfjs-dist` memakai worker dari CDN sesuai versi paket.
- **OCR**: Tesseract.js dimuat dinamis dari CDN; bila gagal, gambar tetap dipakai sebagai slide visual.
- **Rasio non 16:9**: desain 1600×900 dipusatkan (letterbox berbingkai) agar tidak ada elemen terpotong.

## Roadmap

1. **Avatar pihak ketiga berbayar** (mis. HeyGen/D-ID) — antarmuka `drawAvatar`/`autoRun` sudah dipisah agar
   mudah ditukar.
2. Render server-side (queue di tabel `renders` + edge function sudah tersedia).
3. Kolaborasi tim & komentar per slide.
4. Template korporat LSI Enterprise (warna, logo, tipografi) yang bisa disimpan sebagai preset.

---

© LSI Enterprise. Dibuat dengan dana Rp 0,- dan tanpa kompromi pada hasil.
