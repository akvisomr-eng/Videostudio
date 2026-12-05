# Panduan singkat Videostudio

## 1. Menyiapkan bahan
- **PDF**: hasil ekspor dari Word/Canva/Google Slides. PDF dengan heading jelas menghasilkan slide terbaik.
- **DOCX**: gunakan gaya Heading 1/2 agar bagian terbaca.
- **Gambar/scan**: di-OCR; jika teks tidak terbaca, gambar tetap dipakai sebagai slide visual.
- **URL**: artikel berita/blog. Halaman yang butuh login tidak bisa diambil.
- **Teks**: tempel langsung ke panel "Tempel teks / naskah".

Beberapa file bisa sekaligus — semuanya digabung menjadi satu presentasi.

## 2. Menyusun slide
- Setelah sumber ditambahkan, deck dibuat otomatis (sampul → agenda → isi → penutup).
- "Susun Ulang Semua Slide" dipakai setelah menambah sumber baru.
- Semua slide bisa disunting: judul, poin (satu baris satu poin), durasi, narasi, gambar.

### Format poin statistik
```
24% | Pertumbuhan pendapatan
320 | Klien aktif
```
Baris dengan format `nilai | label` otomatis menjadi kartu KPI pada layout Statistik.

## 3. Avatar & tema
- **Tab "3D Pixar"**: 6 portrait 3D stylized siap pakai (guru TK, eksekutif, analis, presenter, dokter, dosen)
  dengan prompt lengkap yang bisa disalin untuk membuat karakter baru. Lihat `docs/AVATAR_PROMPTS.md`.
- **Tab "Ilustrasi"**: 6 karakter canvas yang bisa berkedip & menggerakkan mulut, plus 4 ekspresi.
- Nama pembawa acara tampil di sampul.
- Tema: 6 preset + warna aksen bebas.
- Rasio: 16:9 (presentasi), 9:16 (Reels), 1:1 (feed). Untuk 9:16 desain dipusatkan.

## 4. Narasi & suara
- Narasi otomatis tersedia per slide; klik "Gunakan narasi ini".
- "Sesuaikan narasi" menyetel durasi slide sesuai panjang kalimat (≈150 kata/menit).
- Caption di video mengikuti narasi; bisa dimatikan.

**Suara**
- Karakter suara otomatis mengikuti gender avatar (mis. Pak Dirga → suara pria, Bu Ayu → suara wanita).
- Bisa dipaksa manual: *Ikuti avatar / Pria / Wanita*, lalu pilih suara perangkat tertentu.
- Kecepatan bicara dapat diatur 0,75×–1,30×; gunakan tombol **Tes suara** sebelum merekam.
- Simbol (** # / % & ± →), tautan, email, emoji, dan singkatan (dst., dsb., dll., yth.) otomatis dibaca
  sebagai kalimat manusia biasa, bukan nama simbol.

## 5. Ekspor
| Tombol | Hasil |
| --- | --- |
| Rekam video | `.webm` direkam di peramban (jangan tutup tab) |
| PDF slide | satu PDF resolusi cetak |
| PowerPoint | `.pptx`, tiap slide gambar + catatan pembicara |
| Gambar PNG | tiap slide 1920px |
| Script narasi | `.txt` |
| Tautan publik | `/s/<token>`, dengan statistik tayangan |

## Pintasan
| Tombol | Fungsi |
| --- | --- |
| ← / → | slide sebelumnya / berikutnya |
| Spasi | putar / berhenti |
| Ctrl/⌘ + S | simpan |
| Shift + / | daftar pintasan |

## Penyimpanan
- **Login**: proyek, sumber, slide, dan hasil rekaman disimpan di Supabase (RLS per akun).
- **Mode demo** (`/studio?demo=1`): data disimpan di localStorage perangkat.
