"use client";

/**
 * Panel editorial satu halaman buku.
 *
 * Aturan yang dijaga: editor mengubah HATI halaman (teks, gambar, gerakan),
 * bukan slide-nya. Simpan → `composeSlide()` membangun ulang video 16:9, jadi
 * yang dilihat siswa di halaman teks selalu sama dengan yang dinarasikan.
 *
 * Semua medan punya pratinjau langsung di samping kanan (canvas), sehingga
 * guru bisa memastikan gambar tidak menutupi judul atau poin terpotong.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  EyeOff,
  Image as ImageIcon,
  ImagePlus,
  Link2,
  Mic,
  MousePointerClick,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  X,
} from "lucide-react";
import type { Book, BookMotion, BookPage, BookPoint, BookQuestion } from "@/lib/book/types";
import { BOOK_KIND_LABEL, BOOK_MOTION_LABEL } from "@/lib/book/types";
import { composeSlide, loadImage } from "@/lib/book/compose";
import { isUsableImageUrl } from "@/lib/book/media";
import { estimateSpeechDuration } from "@/lib/book/timing";
import { narrationForPage, isEarlyLevel } from "@/lib/book/narrate";
import { SlideCanvas } from "@/components/SlideCanvas";
import { HotspotEditor } from "@/components/HotspotEditor";
import { useToast } from "@/components/ui";

const MOTIONS: BookMotion[] = ["none", "kenburns", "pan", "rise", "pop"];

export function BookPageEditor({
  book,
  page,
  index,
  onChange,
  onDelete,
  onMove,
  onDuplicate,
  onClose,
}: {
  book: Book;
  page: BookPage;
  index: number;
  onChange: (patch: Partial<BookPage>) => void;
  onDelete: () => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onClose: () => void;
}) {
  const { push } = useToast();
  const [tab, setTab] = useState<"naskah" | "teks" | "gambar" | "interaktif" | "video">("naskah");
  const [imgUrl, setImgUrl] = useState(page.image?.url || "");
  const [imgState, setImgState] = useState<"kosong" | "memuat" | "siap" | "gagal">(
    page.image?.url ? "memuat" : "kosong"
  );
  const fileRef = useRef<HTMLInputElement | null>(null);
  // hapus halaman = tindakan merusak; minta konfirmasi supaya tidak terklik
  const [confirmDelete, setConfirmDelete] = useState(false);

  // pratinjau slide mengikuti perubahan yang belum disimpan? Tidak — simpan
  // eksplisit lebih aman, tapi pratinjau memakai nilai form agar guru melihat
  // akibatnya sebelum menekan simpan.
  const draft: BookPage = useMemo(
    () => ({ ...page, image: page.image, motion: page.motion }),
    [page]
  );
  const slide = useMemo(() => composeSlide(draft, index), [draft, index]);

  // Perkiraan durasi dari panjang narasi + jeda. `estimateSpeechDuration` sudah
  // memuat jeda 2 detik; ditambah 1,4 detik ekor supaya angka di editor sama
  // dengan yang dipakai agen dan pemutaran (tidak ada dua kebenaran).
  const autoSec = useMemo(
    () => Math.max(6, Math.ceil(estimateSpeechDuration(page.narration, book.language) + 1.4)),
    [page.narration, book.language]
  );

  useEffect(() => {
    setImgUrl(page.image?.url || "");
    setImgState(page.image?.url ? "memuat" : "kosong");
  }, [page.id, page.image?.url]);

  async function applyImage(next: { url?: string; name?: string; fallbackText?: string }) {
    const url = next.url?.trim();
    if (url && !isUsableImageUrl(url)) {
      push("Tautan gambar harus diawali http(s):// atau berupa unggahan.", "err");
      return;
    }
    onChange({
      image: url || next.fallbackText ? { url, name: next.name, fallbackText: next.fallbackText, caption: page.image?.caption } : undefined,
    });
    if (!url) {
      setImgState("kosong");
      return;
    }
    setImgState("memuat");
    const img = await loadImage(url);
    setImgState(img ? "siap" : "gagal");
    if (!img) push("Gambar tidak dapat dimuat. Periksa tautannya atau unggah berkas.", "err");
  }

  function pickFile(file: File) {
    if (!file.type.startsWith("image/")) {
      push("Berkas itu bukan gambar.", "err");
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      push("Gambar lebih dari 6 MB — kompres dulu agar buku tetap ringan.", "err");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const url = String(reader.result || "");
      onChange({ image: { url, name: file.name, caption: page.image?.caption } });
      setImgUrl(url);
      setImgState("siap");
      push("Gambar halaman diperbarui.", "ok");
    };
    reader.onerror = () => push("Gagal membaca berkas gambar.", "err");
    reader.readAsDataURL(file);
  }

  const field = "w-full rounded-lg border border-white/10 bg-ink-950 px-2.5 py-2 text-xs text-slate-200 outline-none focus:border-brand-500/60";
  const label = "text-[11px] font-semibold uppercase tracking-wide text-slate-400";

  return (
    <section className="rounded-2xl border border-white/10 bg-ink-900/70">
      {/* kepala */}
      <header className="flex flex-wrap items-center gap-2 border-b border-white/8 px-3 py-2">
        <span className="chip !px-2 !py-0.5 text-[10px]">{BOOK_KIND_LABEL[page.kind]}</span>
        <span className="text-xs font-semibold text-slate-200">
          Halaman {index + 1} dari {book.pages.length}
        </span>
        <input
          value={page.chapter || ""}
          onChange={(e) => onChange({ chapter: e.target.value || undefined })}
          placeholder="Bab (opsional)"
          title="Nama bab — dipakai untuk pengelompokan di daftar isi"
          className="w-32 rounded-md border border-white/10 bg-ink-950 px-2 py-1 text-[11px] text-slate-200 outline-none focus:border-brand-500/60"
        />
        <select
          value={page.kind}
          onChange={(e) => onChange({ kind: e.target.value as BookPage["kind"] })}
          title="Jenis halaman: memengaruhi tata letak & saran narasi"
          className="rounded-md border border-white/10 bg-ink-950 px-2 py-1 text-[11px] text-slate-200"
        >
          {(Object.keys(BOOK_KIND_LABEL) as BookPage["kind"][]).map((k) => (
            <option key={k} value={k}>
              {BOOK_KIND_LABEL[k]}
            </option>
          ))}
        </select>
        <div className="ml-auto flex items-center gap-1">
          <button
            onClick={() => onMove(-1)}
            disabled={index === 0}
            className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-300 disabled:opacity-30"
            title="Naikkan halaman (tukar dengan halaman sebelumnya)"
          >
            <ArrowUp size={12} /> <span className="hidden sm:inline">Naik</span>
          </button>
          <button
            onClick={() => onMove(1)}
            disabled={index === book.pages.length - 1}
            className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-300 disabled:opacity-30"
            title="Turunkan halaman (tukar dengan halaman berikutnya)"
          >
            <ArrowDown size={12} /> <span className="hidden sm:inline">Turun</span>
          </button>
          <button
            onClick={onDuplicate}
            className="flex items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-300"
            title="Duplikat halaman ini (salinan diletakkan setelahnya)"
          >
            <Copy size={12} /> <span className="hidden sm:inline">Duplikat</span>
          </button>
          <button
            onClick={() => onChange({ hidden: !page.hidden })}
            className={clsx(
              "flex items-center gap-1 rounded-md border px-2 py-1 text-[11px]",
              page.hidden ? "border-rose-400/30 text-rose-200" : "border-white/10 text-slate-300"
            )}
            title={page.hidden ? "Tampilkan lagi halaman ini" : "Sembunyikan dari pembaca & video (data tetap ada)"}
          >
            {page.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
            <span className="hidden sm:inline">{page.hidden ? "Tersembunyi" : "Sembunyikan"}</span>
          </button>
          <button
            onClick={() => setConfirmDelete(true)}
            className="flex items-center gap-1 rounded-md border border-rose-500/30 px-2 py-1 text-[11px] text-rose-200 hover:bg-rose-500/10"
            title="Hapus halaman ini dari buku"
          >
            <Trash2 size={12} /> <span className="hidden sm:inline">Hapus</span>
          </button>
          <button onClick={onClose} className="rounded-md border border-white/10 p-1 text-slate-300" title="Tutup editor">
            <X size={13} />
          </button>
        </div>
      </header>

      {/* tab */}
      <div className="flex gap-1 border-b border-white/8 px-2 py-1.5">
        {(["naskah", "teks", "gambar", "interaktif", "video"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={clsx(
              "rounded-md px-2.5 py-1 text-[11px] font-medium capitalize",
              tab === t ? "bg-brand-500/15 text-brand-200" : "text-slate-400 hover:bg-white/5"
            )}
          >
            {t === "naskah" ? (
              <Mic size={11} className="mr-1 inline" />
            ) : t === "teks" ? (
              <Type size={11} className="mr-1 inline" />
            ) : t === "gambar" ? (
              <ImageIcon size={11} className="mr-1 inline" />
            ) : t === "interaktif" ? (
              <MousePointerClick size={11} className="mr-1 inline" />
            ) : (
              <Sparkles size={11} className="mr-1 inline" />
            )}
            {t === "interaktif" ? "sentuh" : t === "naskah" ? "naskah" : t}
          </button>
        ))}
      </div>

      {confirmDelete && (
        <div className="mx-3 mt-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-2.5">
          <p className="text-[11px] font-semibold text-rose-100">
            Hapus halaman {index + 1} “{page.title || "(tanpa judul)"}”?
          </p>
          <p className="mt-0.5 text-[10px] leading-relaxed text-rose-100/70">
            Naskah, gambar, dan titik sentuh halaman ini ikut terhapus. Bisa dibatalkan lewat tombol Undo di bilah atas.
          </p>
          <div className="mt-1.5 flex gap-1.5">
            <button
              onClick={() => {
                setConfirmDelete(false);
                onDelete();
              }}
              className="rounded-md bg-rose-500 px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              Ya, hapus
            </button>
            <button onClick={() => setConfirmDelete(false)} className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] text-slate-300">
              Batal
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-3 p-3 lg:grid-cols-[1fr_320px]">
        {/* formulir */}
        <div className="space-y-3">
          {tab === "naskah" && (
            <>
              <div className="rounded-lg border border-brand-500/25 bg-brand-500/[0.06] p-2">
                <p className="text-[11px] leading-relaxed text-slate-300">
                  Ini yang <span className="font-semibold text-white">diucapkan avatar</span> dan menjadi subtitle.
                  Sunting bebas — durasi halaman ikut disarankan, bukan dipaksa.
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                  <span
                    className={clsx(
                      "rounded-full px-2 py-0.5 font-semibold",
                      page.narrationEdited ? "bg-brand-500/20 text-brand-200" : "bg-white/5 text-slate-400"
                    )}
                  >
                    {page.narrationEdited ? "naskah Anda (tidak ditimpa otomatis)" : "naskah otomatis"}
                  </span>
                  <span className="text-slate-500">sasaran 40–90 kata per halaman</span>
                </p>
              </div>

              <div>
                <label className={label}>Naskah narasi (yang diucapkan)</label>
                <textarea
                  value={page.narration}
                  onChange={(e) => onChange({ narration: e.target.value })}
                  rows={6}
                  className={clsx(field, "mt-1 leading-relaxed")}
                />
                <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="text-slate-500">
                    {page.narration.split(/\s+/).filter(Boolean).length} kata · ±{autoSec}s
                  </span>
                  <button
                    onClick={() => onChange({ durationSec: autoSec })}
                    className="text-brand-300 hover:text-brand-200"
                    title="Selaraskan durasi halaman dengan panjang naskah"
                  >
                    <AlignLeft size={10} className="mr-1 inline" /> samakan ke {autoSec}s
                  </button>
                  <button
                    onClick={() => {
                      if (
                        !confirm(
                          "Buat ulang naskah dari isi halaman? Kalimat yang Anda tulis sendiri akan diganti."
                        )
                      )
                        return;
                      // Tulis naskah otomatis + tandai "bukan lagi disunting
                      // manual", supaya perubahan judul berikutnya ikut
                      // memperbarui naskah (tapi tidak menimpa tulisan guru).
                      onChange({
                        narration: narrationForPage(page, book.language, isEarlyLevel(book.level)),
                        narrationEdited: false,
                      });
                    }}
                    className="text-slate-400 hover:text-brand-200"
                    title="Hasilkan ulang naskah dari judul, paragraf, dan poin halaman"
                  >
                    <RotateCcw size={10} className="mr-1 inline" /> buat ulang dari isi
                  </button>
                  <span className="text-slate-600">·</span>
                  <span className="text-slate-500">durasi halaman: {page.durationSec}s</span>
                  <button
                    onClick={() => onChange({ durationSec: Math.max(6, page.durationSec - 2) })}
                    className="rounded border border-white/10 px-1.5 text-slate-300"
                  >
                    −
                  </button>
                  <button
                    onClick={() => onChange({ durationSec: Math.min(90, page.durationSec + 2) })}
                    className="rounded border border-white/10 px-1.5 text-slate-300"
                  >
                    +
                  </button>
                </div>
              </div>

              <div>
                <label className={label}>Catatan guru (tidak tampil ke siswa)</label>
                <textarea
                  value={page.note || ""}
                  onChange={(e) => onChange({ note: e.target.value || undefined })}
                  rows={2}
                  placeholder="mis. “Siswa diminta menyiapkan baterai dan lampu untuk praktik.”"
                  className={clsx(field, "mt-1")}
                />
              </div>

              <button
                onClick={() => onChange({ narration: page.narration, durationSec: autoSec, motion: page.motion })}
                className="btn-ghost !px-2.5 !py-1 text-[11px]"
                title="Kembalikan durasi sesuai naskah"
              >
                <RotateCcw size={12} /> rapikan durasi
              </button>
            </>
          )}

          {tab === "teks" && (
            <>
              <div>
                <label className={label}>Judul halaman</label>
                <input value={page.title} onChange={(e) => onChange({ title: e.target.value })} className={clsx(field, "mt-1")} />
              </div>
              <div>
                <label className={label}>Subjudul (opsional)</label>
                <input
                  value={page.subtitle || ""}
                  onChange={(e) => onChange({ subtitle: e.target.value || undefined })}
                  placeholder="satu kalimat pengantar"
                  className={clsx(field, "mt-1")}
                />
              </div>

              <div>
                <label className={label}>Paragraf penjelasan</label>
                <textarea
                  value={page.body.join("\n\n")}
                  onChange={(e) => onChange({ body: e.target.value.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean) })}
                  rows={4}
                  placeholder="Pisahkan paragraf dengan satu baris kosong."
                  className={clsx(field, "mt-1 leading-relaxed")}
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className={label}>Poin kunci (maks 4)</label>
                  <button
                    onClick={() => onChange({ points: [...page.points, { text: "" }] })}
                    disabled={page.points.length >= 4}
                    className="text-[11px] text-brand-300 disabled:opacity-40"
                  >
                    + tambah poin
                  </button>
                </div>
                <div className="mt-1 space-y-1.5">
                  {page.points.map((p, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <span className="mt-2 text-[10px] text-slate-500">{String(i + 1).padStart(2, "0")}</span>
                      <textarea
                        value={p.text}
                        onChange={(e) => {
                          const next: BookPoint[] = page.points.map((x, k) => (k === i ? { ...x, text: e.target.value } : x));
                          onChange({ points: next });
                        }}
                        rows={2}
                        className={clsx(field, "leading-relaxed")}
                      />
                      <button
                        onClick={() => onChange({ points: page.points.filter((_, k) => k !== i) })}
                        className="mt-2 text-slate-500 hover:text-rose-300"
                        title="Hapus poin"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                  {!page.points.length && <p className="text-[11px] text-slate-500">Belum ada poin. Halaman akan tampil sebagai teks saja.</p>}
                </div>
              </div>

              {page.kind === "latihan" && (
                <div>
                  <div className="flex items-center justify-between">
                    <label className={label}>Soal latihan</label>
                    <button
                      onClick={() => onChange({ questions: [...(page.questions || []), { question: "" }] })}
                      className="text-[11px] text-brand-300"
                    >
                      + tambah soal
                    </button>
                  </div>
                  <div className="mt-1 space-y-1.5">
                    {(page.questions || []).map((q, i) => (
                      <div key={i} className="rounded-lg border border-white/8 bg-white/[0.02] p-2">
                        <textarea
                          value={q.question}
                          onChange={(e) => {
                            const next: BookQuestion[] = (page.questions || []).map((x, k) => (k === i ? { ...x, question: e.target.value } : x));
                            onChange({ questions: next });
                          }}
                          rows={2}
                          className={clsx(field, "leading-relaxed")}
                          placeholder={`Soal ${i + 1}`}
                        />
                        <div className="mt-1 flex items-center gap-1.5">
                          <input
                            value={q.hint || ""}
                            onChange={(e) => {
                              const next: BookQuestion[] = (page.questions || []).map((x, k) => (k === i ? { ...x, hint: e.target.value || undefined } : x));
                              onChange({ questions: next });
                            }}
                            placeholder="petunjuk / kata kunci"
                            className={clsx(field, "!py-1 text-[11px]")}
                          />
                          <button
                            onClick={() => onChange({ questions: (page.questions || []).filter((_, k) => k !== i) })}
                            className="text-slate-500 hover:text-rose-300"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "gambar" && (
            <>
              <div className="rounded-lg border border-dashed border-white/15 p-3 text-center">
                <ImagePlus size={18} className="mx-auto text-slate-500" />
                <p className="mt-1 text-[11px] text-slate-400">Unggah gambar (maks 6 MB, JPG/PNG/WebP)</p>
                <button onClick={() => fileRef.current?.click()} className="btn-ghost mt-1.5 !px-2.5 !py-1 text-[11px]">
                  Pilih berkas
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) pickFile(f);
                  }}
                />
              </div>

              <div>
                <label className={label}>
                  <Link2 size={10} className="mr-1 inline" /> atau tempel tautan gambar
                </label>
                <div className="mt-1 flex gap-1.5">
                  <input value={imgUrl} onChange={(e) => setImgUrl(e.target.value)} placeholder="https://…" className={field} />
                  <button onClick={() => applyImage({ url: imgUrl })} className="rounded-lg bg-brand-500 px-2.5 text-[11px] font-semibold text-white">
                    Pakai
                  </button>
                </div>
                <p
                  className={clsx(
                    "mt-1 text-[11px]",
                    imgState === "gagal" ? "text-rose-300" : imgState === "siap" ? "text-brand-300" : "text-slate-500"
                  )}
                >
                  {imgState === "kosong" && "Belum ada gambar. Halaman tetap tampil tanpa panel gambar."}
                  {imgState === "memuat" && "Memuat gambar…"}
                  {imgState === "siap" && "Gambar siap. Untuk tautan luar, gambar diambil lewat proxy agar bisa direkam."}
                  {imgState === "gagal" && "Gambar gagal dimuat — periksa tautannya."}
                </p>
              </div>

              <div>
                <label className={label}>Keterangan gambar</label>
                <input
                  value={page.image?.caption || ""}
                  onChange={(e) =>
                    onChange({ image: { ...(page.image || {}), caption: e.target.value } })
                  }
                  placeholder="mis. “Grafik konsumsi listrik 2020–2025”"
                  className={clsx(field, "mt-1")}
                />
                <p className="mt-1 text-[11px] text-slate-500">Keterangan ikut tampil di caption video, jadi selalu ada konteks untuk siswa tunanetra.</p>
              </div>

              <div>
                <label className={label}>Bila gambar tidak tersedia (kartu teks)</label>
                <input
                  value={page.image?.fallbackText || ""}
                  onChange={(e) => onChange({ image: { ...(page.image || {}), fallbackText: e.target.value || undefined } })}
                  placeholder="mis. “Diagram rangkaian seri”"
                  className={clsx(field, "mt-1")}
                />
              </div>

              {page.image?.url && (
                <button
                  onClick={() => {
                    onChange({ image: undefined });
                    setImgUrl("");
                    setImgState("kosong");
                  }}
                  className="btn-ghost !px-2.5 !py-1 text-[11px] text-rose-200"
                >
                  <Trash2 size={12} /> Hapus gambar halaman
                </button>
              )}
            </>
          )}

          {tab === "interaktif" && (
            <HotspotEditor
              imageUrl={page.image?.url}
              caption={page.image?.caption}
              hotspots={page.hotspots}
              cues={page.hotspotCues}
              durationSec={page.durationSec}
              accent={book.theme.accent || "#12cf90"}
              onChange={(patch) => onChange(patch)}
            />
          )}

          {tab === "video" && (
            <>
              <div>
                <label className={label}>Animasi halaman</label>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  {MOTIONS.map((m) => (
                    <button
                      key={m}
                      onClick={() => onChange({ motion: m })}
                      className={clsx(
                        "rounded-lg border px-2 py-1.5 text-left text-[11px]",
                        (page.motion || "none") === m
                          ? "border-brand-500/50 bg-brand-500/10 text-brand-200"
                          : "border-white/10 text-slate-300 hover:bg-white/5"
                      )}
                    >
                      {(page.motion || "none") === m && <Check size={10} className="mr-1 inline" />}
                      {BOOK_MOTION_LABEL[m]}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-slate-500">
                  Animasi ini dihitung dari gambar diam: zoom, geser, dan kemunculan kartu — deterministik, jadi
                  pratinjau dan hasil rekaman sama.
                </p>
              </div>


            </>
          )}
        </div>

        {/* pratinjau */}
        <aside className="space-y-1.5">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Pratinjau video halaman</p>
          <div className="overflow-hidden rounded-xl border border-white/10 bg-black">
            <SlideCanvas
              slide={slide}
              theme={book.theme}
              avatar={book.avatar}
              index={index}
              total={book.pages.length}
              projectTitle={book.title}
              width={320}
              className="w-full"
              captions={false}
            />
          </div>
          <p className="text-[10px] leading-relaxed text-slate-500">
            Pratinjau memakai renderer yang sama dengan video final. Perubahan langsung terlihat; tekan simpan
            pada panel buku untuk menetapkannya.
          </p>
        </aside>
      </div>
    </section>
  );
}
