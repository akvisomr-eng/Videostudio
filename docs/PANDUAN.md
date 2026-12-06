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
- Dua mesin suara: **Neural (dewasa)** — disarankan — dan **Perangkat**.
  - *Neural* memakai pembicara dewasa sungguhan dari server: **Ardi** (pria Indonesia),
    **Gadis** (wanita Indonesia), **Osman**/**Yasmin** (Melayu), plus pilihan Inggris
    (Guy, Brian, Ryan, Aria, Sonia). Suara pria dan wanita berasal dari pembicara berbeda,
    bukan sekadar nada dinaikkan/diturunkan.
  - *Perangkat* memakai suara bawaan peramban; karakternya bergantung pada paket suara
    yang terpasang di HP/laptop.
- Karakter suara otomatis mengikuti gender avatar (mis. Pak Dirga → suara pria, Bu Ayu → suara wanita).
- Bisa dipaksa manual: *Ikuti avatar / Pria / Wanita*; pilihan ini selalu dihormati.
- Kecepatan bicara dapat diatur 0,75×–1,30×; gunakan tombol **Tes suara** sebelum merekam.
  Tombol itu menyebutkan nama suara yang benar-benar dipakai.
- Halaman **/uji-suara** memutar contoh tiap suara neural untuk membandingkan pria vs wanita.
  Audio diputar langsung dari browser Anda; status "siap" dan nama provider
  (edge/google) tampil di halaman itu untuk memastikan suara pria benar-benar aktif.
- Narasi neural juga ikut **terekam ke video** saat mengekspor (durasi slide menyesuaikan
  panjang audionya). Bila layanan suara tidak dapat dihubungi, aplikasi otomatis memakai
  suara perangkat agar presentasi tetap berjalan.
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

## 6. Buku pelajaran video

Tombol **Buku** di Studio (atau menu **Buku Pelajaran** di beranda) mengubah materi
menjadi buku yang bisa dibalik halaman per halaman.

| Bagian | Isi |
| --- | --- |
| Masukan | tempel teks, tarik PDF/DOCX/TXT/MD, atau ambil materi deck Studio |
| Pengaturan | judul, mata pelajaran, jenjang, narator (avatar), tema |
| Jenjang | TK/PAUD, SD kelas 1–3, SD kelas 4–6, SMP, SMA, Kuliah, Umum |
| Struktur | sampul → daftar isi → materi per bab → latihan per bab → ringkasan → penutup |
| Tiap halaman | teks yang bisa dipilih/dicetak + video 16:9 dengan narasi sang narator |

Aturan pembentukan halaman (deterministik, tanpa model AI berbayar):

- satu bagian dokumen = satu bab, dipecah maksimal `pagesPerChapter` halaman (±110 kata/halaman, maksimal 4 poin);
- jenjang **TK/PAUD** dan **SD kelas 1–3** otomatis memakai halaman lebih ringkas: maksimal 3 poin,
  narasi ±40 kata, sampul bergaya ajakan ("Halo teman-teman!"), dan soal latihan yang bisa dijawab
  dengan menunjuk/menyebut benda di sekitar anak — bukan "Apa itu …?";
- judul bab dibersihkan dari label "BAB 1"/"Chapter 1" lalu dirapikan hurufnya;
- daftar isi maksimal 4 bab per halaman, sisanya jadi halaman "Daftar Isi (lanjutan)";
- narasi halaman maksimal ±62 kata, dipotong di batas kalimat;
- latihan berisi 3 soal "Apa itu <kata kunci>?" + 1 soal penerapan.

Di pembaca buku: panah `←`/`→` atau tombol samping untuk membalik halaman, spasi untuk
memutar/menjeda video halaman, **lanjut otomatis** membalik halaman begitu videonya
selesai, dan **Rekam buku** merekam semua halaman menjadi satu video memakai mesin
ekspor yang sama dengan Studio.

## 7. Studio buku (editorial)

Tombol **Studio buku** di `/buku` membuka ruang kerja tiga kolom: struktur bab di
kiri, pratinjau buku di tengah, editor halaman di kanan.

| Tab editor | Yang bisa diubah |
| --- | --- |
| Teks | judul, subjudul, paragraf, poin (maks 4), soal latihan + petunjuk |
| Gambar | unggah (maks 6 MB), tempel tautan, keterangan gambar, kartu teks pengganti |
| Video | animasi halaman, naskah narasi, durasi, catatan guru |

Aturan penting: editor mengubah **isi halaman**, lalu `composeSlide()` membangun
ulang slide 16:9. Jadi teks yang dibaca siswa, narasi, caption, dan PDF tidak
mungkin berbeda. Perubahan ditahan sampai **Simpan** ditekan.

### Animasi dari gambar (tanpa AI berbayar)

Pilihan gerakan di tab Video — semuanya deterministik, jadi pratinjau = rekaman:

| Gerakan | Efek |
| --- | --- |
| Zoom halus (Ken Burns) | gambar diperbesar & menyusur perlahan |
| Geser mendatar | pan sinematik tanpa zoom |
| Teks masuk berurutan | kartu poin masuk satu per satu |
| Kartu muncul membesar | kartu poin skala 96% → 100% |
| Tenang | tanpa gerak, untuk halaman padat teks |

### Paket ajar (enterprise)

Tombol **Paket ajar** / **Paket + PNG** menghasilkan satu ZIP:

```
buku.json          data lengkap (bisa diimpor kembali lewat tombol Impor)
naskah.md          naskah semua halaman untuk guru
rencana-ajar.md    tujuan pembelajaran + tabel alur pertemuan
soal-latihan.csv   bank soal (siap Google Forms/Quizizz)
subtitle.srt/.vtt  subtitle bertimestamp
halaman-XX.png     (opsional) gambar tiap halaman 1600×900
```

Tersedia juga ekspor **JSON** (data buku), **SRT** (subtitle), dan rak buku di
`/buku` untuk membuka kembali buku yang tersimpan di perangkat.

### Suara

Pembaca menampilkan status suara: **suara neural** (server), **suara perangkat**
(cadangan bila server tidak terjangkau), atau **suara mati** (dengan peringatan).
Tombol **uji dengar** memutar narasi halaman ini saja. Bila server suara tidak
bisa dihubungi, narasi otomatis dialihkan ke suara peramban — tidak lagi diam
tanpa penjelasan.

### Menyunting struktur buku
Di **Studio buku**, kolom kiri adalah struktur buku:

- **Klik halaman** untuk mengeditnya di panel kanan.
- Arahkan kursor ke halaman → muncul tombol **naik, turun, duplikat, sembunyikan,
  edit, hapus**. Semuanya juga tersedia sebagai tombol berlabel di kepala panel
  editor (Naik / Turun / Duplikat / Sembunyikan / Hapus).
- **Per bab**: klik judul bab untuk melipat/membuka, ikon **+** menambah halaman
  langsung di akhir bab itu.
- Ubah **Bab** dan **Jenis halaman** langsung di kepala editor (keduanya
  memengaruhi daftar isi, tata letak, dan saran narasi).
- **Hapus** meminta konfirmasi; pembatalan tersedia lewat tombol **Undo** di
  bilah atas. Buku selalu menyisakan minimal dua halaman (sampul & penutup).

### Locker proyek (riwayat berkas)
`/locker` (tautan juga di beranda, dashboard, dan Studio buku) memuat semua yang
pernah dibuat dalam satu daftar:

| kolom | isi |
| --- | --- |
| Judul | nama buku/presentasi |
| Tentang | ringkasan singkat (dari subjudul, ringkasan guru, atau judul bab pertama) |
| Dibuat | tanggal pertama dibuat (tidak berubah saat disimpan ulang) |
| Diubah | kapan terakhir diubah ("2 jam lalu") |
| Isi | jumlah halaman/slide + jumlah kata naskah |
| Video | total durasi + ukuran data (KB/MB) |
| Sumber | nama berkas PDF/DOCX asal, jenjang, mata pelajaran, status |

Daftar bisa dicari, disaring (buku/presentasi), dan diurutkan: terakhir diubah,
**tanggal dibuat**, judul A–Z, ukuran berkas, atau durasi video. Setiap baris bisa
**dibuka, disalin, diunduh sebagai JSON, atau dihapus permanen** (dengan konfirmasi).

### Menghapus buku & halaman
- **Hapus buku**: tombol merah *Hapus buku* di bilah atas Studio buku → konfirmasi,
  plus pintasan *Unduh JSON dulu*. Buku dikeluarkan dari perangkat dan rak buku.
  Tombol hapus per buku juga ada di rak buku `/buku` dan di Locker.
- **Hapus halaman**: ikon tempat sampah per halaman di daftar struktur, atau
  tombol *Hapus* berlabel di kepala editor halaman. **Sampul dan penutup kini boleh
  dihapus** — sebelumnya keduanya dikunci karena aturan lama "minimal dua
  halaman", sehingga tombol hapus terasa tidak berfungsi. Yang tetap dilindungi
  hanya halaman terakhir (buku tidak boleh kosong), dan setiap penghapusan bisa
  dibatalkan lewat **Undo**.

### Mengedit naskah avatar
Naskah ada di tab pertama editor halaman, **Naskah**:

- Tulis bebas — naskah inilah yang diucapkan avatar dan menjadi subtitle.
- Penanda **“naskah Anda (tidak ditimpa otomatis)”** muncul setelah Anda
  menyunting. Sebelum ini, mengubah judul/poin akan menghasilkan ulang naskah
  dan menghapus tulisan guru; sekarang tulisan Anda dipertahankan.
- **buat ulang dari isi** menghasilkan naskah baru dari judul, paragraf, dan
  poin halaman (dengan konfirmasi karena mengganti tulisan Anda).
- **samakan ke Ns** menyelaraskan durasi halaman dengan panjang naskah; tombol
  −/+ tetap tersedia bila ingin menyesuaikan sendiri.

### Buku interaktif (gambar yang bisa disentuh)

Halaman buku bisa dibuat interaktif: siswa menyentuh bagian gambar (misalnya
apel pada halaman “Huruf A”) dan bagian itu langsung beranimasi.

1. Buka **Studio buku → pilih halaman → tab Gambar**, unggah/tempel gambar.
2. Pindah ke tab **Sentuh**, lalu klik area gambar yang ingin dijadikan titik
   sentuh (bisa lebih dari satu per halaman).
3. Tulis prompt animasi, misalnya *“apel memantul pelan”* — sistem memilih
   efek dan durasinya. Contoh lain: *“berputar cepat 0,6 detik”*,
   *“berdenyut tiga kali”*, *“berkilau”*, *“zoom ke gambar”*.
   Tidak mau menulis? Pilih **template animasi**: membesar, memantul,
   berdenyut, berputar, bergoyang, mengapung, menggigil, mengecil, berkilau,
   atau perbesar & tahan.
4. Opsional: isi **kalimat saat disentuh** (diucapkan saat area disentuh) dan
   **waktu animasi di video** — atau tekan *atur otomatis* agar animasi
   tersebar merata tanpa melewati durasi halaman.

Animasi dihitung dari gambar diam (potongan gambar dipotong bulat di area titik
sentuh, lalu diskalakan/diputar) — **deterministik**: pratinjau di editor,
pemutar buku, PNG paket ajar, dan rekaman video menampilkan gerak yang sama.
Tidak ada model AI berbayar dan tidak ada berkas video tambahan, jadi buku tetap
ringan dan bisa dipakai sekolah dengan koneksi terbatas.

**Aktivitas siswa otomatis.** Setiap halaman yang punya titik sentuh langsung
mendapat latihan “temukan bagian” di pembaca buku: sistem menyebut satu nama
(misalnya “Sentuh apel”), siswa menyentuh area yang benar, dan progresnya
tercatat (0/3, 1/3, …). Untuk TK/PAUD instruksinya juga diucapkan. Guru tidak
perlu menyiapkan apa pun lagi — cukup menandai bagian pada gambar.

Agen **Interaktif** ikut memeriksa hasilnya: titik sentuh tanpa gambar
dibersihkan, dan waktu animasi yang kosong atau melewati durasi halaman diisi
ulang otomatis (bisa juga diterapkan manual dari panel Agen).

### Agen buku (otomatis, bisa dibatalkan)

Tombol **Agen** di Studio buku menjalankan lima agen yang benar-benar bekerja,
bukan sekadar label:

| Agen | Tugas |
| --- | --- |
| Naskah | menulis ulang naskah yang kosong/usang dari judul + poin + soal |
| Scene | memecah halaman padat pada **batas poin atau soal** — kalimat tidak pernah dipotong |
| Suara | menghitung durasi bicara nyata tiap naskah |
| Sinkron | menetapkan durasi halaman = bicara + jeda (1,4 detik), tidak pernah lebih pendek |
| Interaktif | membersihkan titik sentuh yang tidak bernilai & menyiapkan waktu animasinya |
| Penjaga | memeriksa teks/suara/video terpotong, memberi temuan + tombol perbaikan |

Agen tidak pernah mengubah buku diam-diam: hasilnya tampil sebagai temuan, dan
guru menekan **Terapkan** (satu per temuan atau sekaligus). Semua perubahan bisa
dibatalkan dengan **Undo**. Naskah yang sengaja disunting guru tidak ditimpa.

Aturan anti-potong yang dipakai seluruh aplikasi:

- durasi halaman/slide = `max(durasi minimum, durasi bicara + jeda antar kalimat + 1,4 detik)`;
- naskah dibatasi 62 kata (42 kata untuk TK/kelas awal) dan dipotong di **batas kalimat**;
- slide hanya berganti lebih cepat dari jadwal bila suaranya memang tidak ada —
  bila mesin suara berhenti jauh lebih awal dari perkiraan, itu dianggap gagal
  bersuara, bukan "selesai", sehingga narasi tidak dilompati.

Uji otomatis: `npx esbuild scripts/check-book-agents.mjs --bundle --platform=node --format=esm --outfile=/tmp/check-book.mjs && node /tmp/check-book.mjs`
(atau `scripts/check-agents.mjs` untuk alur presentasi Studio).

## 8. Tinjauan kualitas (Studio)

Tombol **Tinjau** di Studio memeriksa slide sebelum direkam: judul kosong,
narasi kosong/terlalu panjang, poin berisiko terpotong, durasi terlalu pendek,
**durasi lebih pendek daripada narasi (narasi terpotong)**, dan slide yang belum
punya gambar. Setiap temuan hanya menunjuk slide — tidak ada yang diubah
otomatis. Skor 0–100: error −20, saran −6, info −2.

Suntingan di Studio juga sudah aman: mengubah judul/poin menyusun ulang naskah
slide itu, dan durasi tidak bisa diturunkan di bawah kebutuhan bicara
(bicara + jeda antar kalimat + 1,4 detik). Menekan **Sesuaikan narasi** memakai
perhitungan yang sama dengan agen Tata Letak.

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

## Avatar dari foto
1. Buka tab **Foto→Avatar** di Studio.
2. Isi profesi (mis. *guru TK*), nama tampil, warna latar, dan gender suara.
3. Unggah foto setengah badan dengan wajah terlihat jelas.
4. Periksa hasil, lalu tekan **Simpan & pakai**.

**Bila muncul pesan “Generator server belum aktif”.** Itu artinya Edge Function
`avatar-studio` tidak menemukan kunci penyedia gambar, jadi foto diproses di
perangkat menjadi portrait ilustratif (hasil tetap bisa disimpan & dipakai).
Untuk render 3D penuh: simpan kunci gambar dari Google AI Studio sebagai secret
`GEMINI_API_KEY` pada project Supabase (Edge Functions → Secrets), pastikan
fungsi `avatar-studio` terdeploy, lalu muat ulang Studio. Pesan di aplikasi kini
memuat langkah ini secara ringkas.

Avatar hasil generator tetap berkedip, menggerakkan kepala, dan lipsync seperti template bawaan.
Generator berjalan lewat Supabase Edge Function `avatar-studio` yang memegang kredensial penyedia
gambar; tambahkan secret `GEMINI_API_KEY` pada project Supabase untuk mengaktifkannya. Bila secret
belum ada, foto tetap diolah menjadi portrait ilustratif langsung di perangkat.

## Video di slide (dan generator prompt video)
Presentasi tidak harus berisi teks saja. Ada dua cara menambahkan video:

1. **Video yang sudah ada** — di Studio, buka slide → tombol **Video**.
   - **Unggah berkas** MP4/WebM: disimpan ke Storage `assets` (login) atau di
     perangkat (mode demo). Poster diambil otomatis dari frame pertama.
   - **Tempel tautan**: YouTube, Vimeo, atau URL berkas video langsung.
2. **Buat video baru** — buka **Studio Video** (`/video`). Setiap slide menjadi
   satu adegan dengan **prompt video siap tempel** (subjek, aksi, latar, gaya,
   gerak kamera, durasi, rasio, plus larangan kualitas). Salin prompt ke
   generator video / **image-to-video** pilihan Anda, unduh klipnya, lalu unggah
   kembali ke adegan tersebut.

Yang perlu diketahui:

- **Video ikut terekam.** Saat merekam presentasi, frame video digambar ke
  kanvas dan **suaranya disalurkan ke hasil rekaman** (narasi tetap berjalan di
  speaker). PNG/PDF memakai poster slide.
- **YouTube/Vimeo tidak bisa direkam.** Piksel iframe tidak dapat diambil
  peramban, jadi rekaman memakai poster dan pemutar video ditampilkan di
  pratinjau/halaman share. Untuk rekaman berisi videonya, unggah berkasnya.
- **Video mulai dari detik 0 tiap slide.** Waktu video mengikuti detik di dalam
  slide (`localTime`), sama seperti animasi titik sentuh — bukan waktu global.
- **Mode layar penuh atau panel kiri.** Video bisa menggantikan panel gambar
  (default) atau tampil penuh dengan teks di atasnya.
- **Tanpa kunci API.** Prompt disusun di perangkat dan deterministik, sehingga
  fitur ini tidak pernah "belum aktif" dan guru bebas memilih generator
  (termasuk yang gratis).

## Suara narasi
- Teks dinormalisasi dulu (simbol, singkatan, angka) sebelum diucapkan.
- Narasi dipecah per frasa; koma dan titik menjadi jeda, kalimat tanya naik di akhir, angka
  dan kata kunci diberi penekanan — supaya terdengar seperti pembicara manusia, bukan TTS datar.
- Suara selalu dicocokkan dengan bahasa narasi. Jika perangkat belum punya paket suara Indonesia,
  aplikasi memberi peringatan dan memakai suara Melayu terdekat (bukan suara Inggris).
- Gender suara mengikuti avatar; bisa diganti manual di panel **Suara**.

## Animasi wajah avatar portrait
Avatar portrait memakai **mouth-swap**: setiap karakter punya dua render — mulut tertutup
(`<id>.png`) dan mulut terbuka (`<id>-open.png`). Saat narasi berjalan, area mulut
disilangkan mengikuti suku kata yang benar-benar diucapkan.

- **Lipsync per suku kata** (`lib/viseme.ts`): teks dinormalisasi → dipecah per suku kata →
  setiap vokal/konsonan memberi bentuk mulut (lebar, bulat, bukaan). Contoh: `ma` menutup bibir,
  `o` membulat, `a` melebar. Jumlah buka-tutup mulut sepadan dengan jumlah suku kata.
- **Gerak kepala** memakai noise berlapis (bukan sinus berulang) dengan amplitudo kecil
  (±1° miring, ±1 px ayun) supaya terasa seperti orang duduk, bukan animasi kartun.
- **Kedipan** memakai interval acak 2–6 detik dengan sesekali kedip ganda.
- **Tempo bibir mengikuti audio nyata**: durasi audio dari TTS diukur, lalu kecepatan
  animasi dikalibrasi (`calibrateRate`) supaya jumlah buka-tutup mulut sama dengan jumlah
  suku kata yang terdengar — bukan mengikuti jam dinding.
- **Kedua render wajib sejajar.** `lib/mouthswap.ts` menempelkan potongan gambar "open"
  di area mulut. Kalau render "open" beda ukuran/pembingkaian, mulut terlihat bergeser
  sendiri. Skrip `scripts/align-avatar-open.mjs` menyiapkan `<id>-open.png` seukuran gambar
  dasar dengan mencocokkan pita mata/hidung:

  ```bash
  # render open mentah (dari editor gambar) ditaruh di tmp-open-test/<id>.png
  npm i -D @napi-rs/canvas
  node scripts/align-avatar-open.mjs eksekutif guru-tk presenter analis dokter dosen
  ```

- Nadanya dinetralkan: render "open" punya bayangan di bawah bibir yang tidak ada di gambar
  dasar, jadi `drawMouthSwap` mengoreksi luminansi per baris. Tanpa ini muncul pita abu di dagu.
  Pengolahan piksel di-cache per gambar, jadi pemutaran tidak melambat.
- Untuk avatar hasil generator foto yang tidak punya render mulut-terbuka, `patchMouth`
  (`lib/facefx.ts`) menurunkan bibir bawah + dagu secara halus dan mengisi rongga mulut.
  Hasilnya lebih sederhana daripada mouth-swap, tetapi tetap sinkron dengan suku kata.

## Multi-agent produksi

Studio punya lapisan **agen** opsional (tombol **Agen** di header Studio). Tujuannya membagi
pekerjaan produksi secara eksplisit supaya tidak ada dua bagian yang mengerjakan hal sama
atau saling menimpa hasil.

| Agen | Menulis (hanya ini) | Tidak pernah menyentuh |
| --- | --- | --- |
| Naskah | `narration` (teks voice-over per slide) | durasi, tata letak, suara |
| Suara | `narrationSeconds` (perkiraan durasi audio) | pemilihan suara, lipsync |
| Animasi | `lipsync.rate` (tempo bibir) | naskah, durasi slide |
| Tata Letak | `durations` + `duration_sec` tiap slide | naskah, tempo bibir |
| Penjaga Kualitas | `findings` (temuan + usul perbaikan) | semua data produksi |

Aturan yang ditegakkan orkestrator (`lib/agents/orchestrator.ts`):

- agen hanya berjalan setelah semua `needs`-nya selesai;
- `produces` antar agen wajib saling lepas — divalidasi, bukan sekadar konvensi;
- Penjaga Kualitas hanya memeriksa; perbaikan baru jalan kalau Anda menekan tombolnya;
- hasil baru masuk ke Studio setelah menekan **Terapkan**.

Uji cepat (tanpa browser):

```bash
npx esbuild scripts/check-agents.mjs --bundle --platform=node --format=esm --outfile=/tmp/check-agents.mjs --log-level=error
node /tmp/check-agents.mjs
```

Skrip itu memverifikasi tidak ada tumpang tindih bidang, tidak ada siklus ketergantungan,
urutan eksekusi benar, durasi slide tidak memotong narasi, dan pembatalan benar-benar
menghentikan agen berikutnya.

### Status generator avatar (diagnosis cepat)
Buka `https://<project>.supabase.co/functions/v1/avatar-studio` dengan header
`apikey: <anon key>`. Balasannya menyebut `ready`, `providers`, dan `hint`:

- `ready: false` → secret `GEMINI_API_KEY` belum ada (foto masih diproses lokal).
- `ready: true` tetapi pembuatan gagal → pesan error sudah diterjemahkan menjadi
  langkah: kunci tidak valid, API belum aktif, atau kuota habis.

Fungsi versi terbaru mencoba beberapa nama model gambar Gemini secara berurutan
dan berhenti lebih awal saat masalahnya ada di kunci/kuota (tidak membuang waktu).
