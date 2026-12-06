"use client";

import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Captions,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  Film,
  FolderOpen,
  Globe2,
  Hand,
  Image as ImageIcon,
  Keyboard,
  Layers,
  Lightbulb,
  Link2,
  Mic,
  Palette,
  Presentation,
  Sparkles,
  UploadCloud,
  Users,
  Wand2,
} from "lucide-react";

const STEPS = [
  {
    n: "01",
    icon: UploadCloud,
    title: "Siapkan bahan",
    body: "Kumpulkan PDF laporan, slide lama (ekspor ke PDF), foto/scan dokumen, atau tautan artikel. Dokumen dengan struktur judul (H1/H2) menghasilkan slide paling rapi.",
    tips: [
      "PDF hasil scan tetap bisa dipakai — teks dibaca lewat OCR, gambar dipakai sebagai visual slide.",
      "Beberapa file sekaligus boleh: seluruh isinya digabung menjadi satu presentasi.",
    ],
  },
  {
    n: "02",
    icon: Wand2,
    title: "Biarkan mesin menyusun",
    body: "Videostudio memecah dokumen menjadi bagian, menulis judul, mengambil poin penting, mendeteksi angka/grafik, lalu menambahkan sampul, agenda, dan penutup otomatis.",
    tips: [
      "Angka seperti “45%” atau “Rp 4,8 miliar” otomatis jadi kartu statistik atau grafik.",
      "Gunakan “Susun Ulang Semua Slide” setelah menambah sumber baru.",
    ],
  },
  {
    n: "03",
    icon: Users,
    title: "Pilih avatar & tema",
    body: "Pilih satu dari 6 karakter ilustrasi, atur ekspresi, warna aksen, dan rasio (16:9, 9:16 untuk Reels, atau 1:1).",
    tips: [
      "Avatar bergaya ilustrasi bergerak: berkedip, menoleh, dan menggerakkan mulut mengikuti narasi.",
      "Nama pembawa acara muncul di sampul agar presentasi terasa personal.",
    ],
  },
  {
    n: "04",
    icon: Mic,
    title: "Rapikan narasi",
    body: "Setiap slide punya narasi otomatis. Klik “Gunakan narasi ini” untuk memakai versi mesin, atau tulis sendiri. Klik “Sesuaikan narasi” agar durasi slide mengikuti panjang kalimat.",
    tips: [
      "Narasi juga menjadi caption di video, sehingga tetap jelas tanpa suara.",
      "Bahasa narasi bisa Indonesia atau Inggris.",
    ],
  },
  {
    n: "05",
    icon: Sparkles,
    title: "Jalankan agen (opsional)",
    body:
      "Tombol “Agen” di Studio menjalankan lima agen berurutan: Naskah menyusun voice-over, Suara menghitung durasi bicara, " +
      "Animasi mengkalibrasi tempo bibir, Tata Letak menyamakan durasi slide, lalu Penjaga Kualitas memeriksa semuanya.",
    tips: [
      "Setiap agen hanya menulis bagiannya sendiri — tidak ada yang saling menimpa, jadi hasilnya bisa ditebak.",
      "Temuan Penjaga Kualitas punya tombol perbaikan; tidak ada yang berubah sebelum Anda menekan “Terapkan”.",
    ],
  },
  {
    n: "06",
    icon: BookOpen,
    title: "Jadikan buku pelajaran",
    body:
      "Tombol “Buku” di Studio (atau /buku) mengubah materi menjadi buku: sampul, daftar isi, materi per bab, latihan tiap bab, " +
      "ringkasan, dan penutup. Setiap halaman punya video pembelajaran sendiri — slide 16:9 dengan narasi yang diucapkan sang narator.",
    tips: [
      "Balik halaman dengan panah, tombol ← / →, atau pemilih halaman. “Lanjut otomatis” membalik halaman begitu videonya selesai.",
      "Pilih jenjang TK/PAUD untuk buku anak: halaman lebih ringkas, narasi ±40 kata, dan soal yang bisa dijawab dengan menunjuk benda di sekitar.",
      "Mode “Studio buku” menambah editor halaman: ubah teks, unggah gambar, pilih animasi (zoom/geser/masuk), dan atur durasi video.",
      "Tombol “Paket ajar” mengunduh satu ZIP berisi rencana ajar, bank soal CSV, subtitle SRT/VTT, dan PNG tiap halaman.",
      "Video tiap halaman bisa diunduh sebagai PNG, atau seluruh buku direkam menjadi satu video.",
    ],
  },
  {
    n: "07",
    icon: Film,
    title: "Rekam & bagikan",
    body: "Rekam video langsung di browser, unduh PDF/PowerPoint/gambar, ekspor script narasi, atau buat tautan publik untuk diputar kapan saja.",
    tips: [
      "Perekaman memakai Chrome/Edge terbaru selama 1× durasi presentasi; jangan tutup tab.",
      "Tautan publik mencatat jumlah tayangan untuk evaluasi.",
    ],
  },
];

const KEYCAPS = [
  ["← / →", "Slide sebelumnya / berikutnya"],
  ["Spasi", "Putar / berhenti"],
  ["Ctrl / ⌘ + S", "Simpan"],
  ["Shift + /", "Pintasan"],
];

const FAQ = [
  {
    q: "Kenapa memakai ilustrasi, bukan wajah realistis?",
    a: "Gaya ilustrasi lebih jujur (bukan deepfake), ringan diproses, dan tidak memerlukan GPU. Mesin avatar lain bisa dipasang tanpa mengubah alur kerja.",
  },
  {
    q: "Format apa yang bisa diunggah?",
    a: "PDF, DOCX, TXT, MD, CSV, dan gambar (PNG/JPG/WebP). URL artikel juga didukung.",
  },
  {
    q: "Bagaimana data saya disimpan?",
    a: "Proyek, slide, sumber, dan hasil rekaman disimpan di workspace Supabase LSI Enterprise dengan Row Level Security — hanya akun Anda yang bisa membacanya. Mode demo menyimpan data di perangkat Anda saja.",
  },
  {
    q: "Apakah tersedia buku untuk TK/PAUD?",
    a: "Ya. Di /buku pilih jenjang TK/PAUD: halaman dibatasi 3 poin dengan narasi ±40 kata, sampul dan penutup bergaya ajakan anak, serta soal latihan yang bisa dijawab dengan menunjuk benda di sekitar — bukan pertanyaan “Apa itu …?”.",
  },
  {
    q: "Bagaimana cara membuat gambar buku yang beranimasi saat disentuh?",
    a: "Di Studio buku, pilih halaman → tab Sentuh. Klik area gambar (misalnya apel), lalu tulis prompt seperti “apel memantul pelan” atau pilih template animasi. Animasi dihitung dari gambar diam sehingga ringan, deterministik, dan ikut terekam di video. Isi “kalimat saat disentuh” bila ingin suara ikut berbunyi. Halaman itu otomatis mendapat latihan “temukan bagian” di pembaca buku: siswa diminta menyentuh bagian yang disebutkan, lengkap dengan progres dan suara untuk TK/PAUD.",
  },
  {
    q: "Kenapa durasi slide tidak bisa saya pendekkan sesuka hati?",
    a: "Setiap slide punya durasi minimum agar narasinya selesai sebelum slide berganti: panjang bicara + jeda antar kalimat + 1,4 detik. Angka ini dipakai sama oleh pratinjau, agen Tata Letak, dan rekaman, jadi video tidak pernah terpotong. Untuk mempersingkat, ringkas dulu narasinya.",
  },
  {
    q: "Bagaimana buku video memastikan suara tidak terpotong?",
    a: "Durasi setiap halaman selalu dihitung ulang dari panjang naskah: durasi bicara + jeda antar kalimat + 1,4 detik. Halaman yang terlalu padat dipecah oleh agen Scene pada batas poin atau soal, jadi tidak ada kalimat yang terputus di tengah. Di Studio buku, tombol Agen menampilkan temuan dan perbaikan yang bisa Anda terapkan sendiri.",
  },
  {
    q: "Bisakah hasilnya diedit di PowerPoint?",
    a: "Ekspor .pptx menghasilkan tiap slide sebagai gambar resolusi tinggi plus catatan pembicara di panel notes, sehingga bisa langsung dipresentasikan atau ditambahi anotasi.",
  },
];

export default function PanduanPage() {
  return (
    <div className="min-h-screen bg-ink-950">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 glow-ring" />
      <header className="relative z-10 border-b border-white/8">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-5">
          <Link href="/" className="btn-ghost !px-2.5 !py-2">
            <ArrowLeft size={16} />
          </Link>
          <div className="flex items-center gap-2.5">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-brand-500/15 ring-1 ring-brand-500/30">
              <BookOpen size={17} className="text-brand-300" />
            </div>
            <div className="leading-tight">
              <p className="text-sm font-bold text-white">Panduan Videostudio</p>
              <p className="text-[10px] uppercase tracking-[0.2em] text-slate-500">LSI Enterprise</p>
            </div>
          </div>
          <Link href="/studio?demo=1" className="btn-primary ml-auto !py-2 text-xs">
            Coba demo <ArrowRight size={14} />
          </Link>
        </div>
      </header>

      <main className="relative z-10 mx-auto max-w-5xl px-5 py-10">
        <div className="max-w-2xl">
          <p className="chip mb-3">
            <Sparkles size={12} /> Panduan singkat
          </p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            Dari dokumen ke presentasi video dalam 7 langkah
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-400">
            Panduan ini disusun untuk tim LSI Enterprise. Tidak perlu pelatihan khusus: setiap langkah punya
            tombol yang jelas dan bisa dibatalkan.
          </p>
        </div>

        <div className="mt-10 space-y-3">
          {STEPS.map((s) => (
            <div key={s.n} className="card p-6">
              <div className="flex items-start gap-4">
                <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-500/12 text-brand-300">
                  <s.icon size={19} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline gap-2">
                    <span className="font-display text-sm font-extrabold text-brand-500/50">{s.n}</span>
                    <h2 className="text-base font-semibold text-white">{s.title}</h2>
                  </div>
                  <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{s.body}</p>
                  <ul className="mt-3 space-y-1.5">
                    {s.tips.map((t) => (
                      <li key={t} className="flex items-start gap-2 text-[12px] text-slate-400">
                        <Lightbulb size={13} className="mt-0.5 shrink-0 text-amber-300/80" />
                        <span>{t}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* format & fitur */}
        <section className="mt-10 grid gap-3 sm:grid-cols-2">
          <div className="card p-5">
            <p className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
              <Layers size={13} /> Sumber yang didukung
            </p>
            <ul className="space-y-2 text-xs text-slate-400">
              {[
                [FileText, "PDF — teks per halaman + pratinjau halaman"],
                [FileText, "DOCX — struktur judul & paragraf"],
                [ImageIcon, "PNG/JPG/WebP — OCR + slide visual"],
                [Globe2, "URL artikel — ekstraksi teks utama"],
                [Layers, "Teks tempel — langsung jadi deck"],
              ].map(([Icon, t]: any) => (
                <li key={t} className="flex items-center gap-2">
                  <Icon size={14} className="text-brand-300/80" /> {t}
                </li>
              ))}
            </ul>
          </div>
          <div className="card p-5">
            <p className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
              <Download size={13} /> Hasil yang bisa diambil
            </p>
            <ul className="space-y-2 text-xs text-slate-400">
              {[
                [Film, "Video presentasi (.webm) — direkam di browser"],
                [FileText, "PDF slide resolusi cetak"],
                [Presentation, "PowerPoint (.pptx) + catatan pembicara"],
                [ImageIcon, "Gambar PNG tiap slide (1920px)"],
                [Link2, "Tautan publik dengan statistik tayangan"],
              ].map(([Icon, t]: any) => (
                <li key={t} className="flex items-center gap-2">
                  <Icon size={14} className="text-brand-300/80" /> {t}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* buku interaktif */}
        <section className="card mt-10 overflow-hidden">
          <div className="p-5">
            <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
              <Hand size={13} /> Buku interaktif: gambar yang bisa disentuh
            </p>
            <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
              Tandai bagian gambar (misalnya apel pada halaman “Huruf A”), tulis prompt seperti
              <span className="text-brand-300"> “apel memantul pelan”</span>, atau pilih template animasi. Saat siswa
              menyentuh apel — di halaman buku maupun saat video diputar — bagian itu beranimasi. Animasi dihitung
              dari gambar diam, jadi ringan, deterministik, dan ikut terekam di video.
            </p>
            <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {[
                "10 template animasi: membesar, memantul, berdenyut, berputar, bergoyang, mengapung, menggigil, mengecil, berkilau, perbesar & tahan",
                "Prompt bahasa bebas: kata kunci memilih efek + durasi (mis. “berputar cepat 0,6 detik”)",
                "Kalimat yang diucapkan saat bagian disentuh — buku ramah anak yang belum bisa membaca",
                "Latihan “temukan bagian” otomatis di pembaca buku, lengkap dengan progres",
                "Waktu animasi di video: manual per titik atau “atur otomatis” tanpa melewati durasi halaman",
                "Agen Interaktif memeriksa dan merapikan titik sentuh serta waktu animasinya",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2 text-[12px] leading-relaxed text-slate-400">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-brand-300/80" />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/docs/interaktif-demo.png"
            alt="Tiga potongan video: apel sebelum disentuh, saat memantul dengan cincin sorotan, lalu kembali tenang"
            className="w-full border-t border-white/8 bg-ink-950"
          />
          <p className="border-t border-white/8 px-5 py-2 text-[10px] text-slate-500">
            Tangkapan nyata dari renderer: apel memantul pada detik ke-4 halaman, lalu kembali tenang. Pratinjau di
            editor, pemutar buku, dan rekaman video memakai perhitungan yang sama.
          </p>
        </section>

        {/* locker & hapus */}
        <section className="card mt-3 p-5">
          <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
            <FolderOpen size={13} /> Locker proyek & menghapus
          </p>
          <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
            <Link href="/locker" className="text-brand-300 underline">Locker</Link> memuat semua yang pernah dibuat —
            buku pelajaran dan presentasi — dengan keterangan berkasnya: <span className="text-brand-300">tentang</span>,
            tanggal dibuat, terakhir diubah, jumlah halaman/slide, durasi video, dan ukuran data. Bisa dicari, diurutkan
            (terakhir diubah, tanggal dibuat, judul, ukuran, durasi), dibuka, disalin, diekspor, dan dihapus.
          </p>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {[
              "Hapus buku: tombol “Hapus buku” di Studio buku (dengan konfirmasi + opsi unduh JSON dulu)",
              "Hapus halaman dari daftar struktur (ikon tempat sampah per halaman) — sampul & penutup kini boleh dihapus",
              "Minimal satu halaman tetap dilindungi; penghapusan bisa dibatalkan dengan Undo",
              "Rak buku di /buku juga punya tombol hapus per buku",
              "Hapus presentasi dari Locker (data di akun/Storage ikut terhapus)",
            ].map((t) => (
              <li key={t} className="flex items-start gap-2 text-[12px] leading-relaxed text-slate-400">
                <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-brand-300/80" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* video */}
        <section className="card mt-3 p-5">
          <p className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
            <Film size={13} /> Video di slide & Studio Video
          </p>
          <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
            Slide tidak harus teks. Unggah video (MP4/WebM) atau tempel tautan YouTube/Vimeo lewat tombol{" "}
            <span className="text-brand-300">Video</span> di editor slide — video ikut terekam beserta suaranya. Butuh
            klip baru? Buka <Link href="/video" className="text-brand-300 underline">Studio Video</Link>: setiap slide
            menjadi satu adegan dengan prompt siap tempel untuk generator video maupun image-to-video.
          </p>
          <ul className="mt-3 grid gap-1.5 sm:grid-cols-2">
            {[
              "Prompt lengkap otomatis: subjek, aksi, latar, gaya, kamera, durasi, rasio, dan larangan kualitas",
              "Image → video: poster slide dipakai sebagai frame awal, identitas gambar dijaga",
              "Video mulai dari detik 0 tiap slide, poster dipakai untuk PNG/PDF",
              "Suara video ikut masuk ke rekaman; narasi tidak bertabrakan",
              "YouTube/Vimeo tampil di pratinjau, rekaman memakai poster (iframe tidak bisa direkam)",
              "Tanpa kunci API — pilih generator sendiri, termasuk yang gratis",
            ].map((t) => (
              <li key={t} className="flex items-start gap-2 text-[12px] leading-relaxed text-slate-400">
                <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-brand-300/80" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* pintasan */}
        <section className="card mt-3 p-5">
          <p className="mb-3 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
            <Keyboard size={13} /> Pintasan keyboard
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {KEYCAPS.map(([k, v]) => (
              <div key={k} className="flex items-center justify-between rounded-lg border border-white/8 bg-white/[0.02] px-3 py-2">
                <kbd className="rounded-md border border-white/15 bg-ink-950 px-2 py-0.5 text-[11px] font-semibold text-slate-300">{k}</kbd>
                <span className="text-xs text-slate-400">{v}</span>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section className="mt-10">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-[0.14em] text-slate-400">Pertanyaan umum</h2>
          <div className="space-y-2">
            {FAQ.map((f) => (
              <details key={f.q} className="card group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-semibold text-white">
                  {f.q}
                  <span className="text-brand-300 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 text-xs leading-relaxed text-slate-400">{f.a}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="card mt-10 flex flex-col items-center gap-4 p-8 text-center">
          <div className="flex gap-2 text-brand-300">
            <Palette size={18} />
            <Captions size={18} />
            <Clock size={18} />
          </div>
          <h2 className="text-lg font-bold text-white">Siap mencoba dengan dokumen Anda sendiri?</h2>
          <p className="max-w-md text-xs text-slate-400">
            Gunakan mode demo untuk mencoba tanpa akun, atau masuk untuk menyimpan proyek di workspace LSI Enterprise.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Link href="/studio?demo=1" className="btn-ghost">
              <Wand2 size={15} /> Mode demo
            </Link>
            <Link href="/login?mode=signup" className="btn-primary">
              Mulai dengan akun <ArrowRight size={15} />
            </Link>
          </div>
        </section>

        <div className="mt-8 flex items-center justify-center gap-2 text-[11px] text-slate-600">
          <CheckCircle2 size={12} /> Ekstraksi dokumen, avatar, dan perekaman video berjalan langsung di peramban.
        </div>
      </main>
    </div>
  );
}
