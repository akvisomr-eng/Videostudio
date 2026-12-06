"use client";

import clsx from "clsx";
import { BookHotspotImage } from "@/components/BookHotspotImage";
import type { Book, BookPage } from "@/lib/book/types";
import { BOOK_KIND_LABEL } from "@/lib/book/types";

/**
 * Tampilan satu halaman buku (bagian teks).
 *
 * Sengaja dirender sebagai HTML, bukan canvas: teks halaman harus bisa dipilih,
 * dicari, dibaca pembaca layar, dan dicetak — hal yang hilang kalau semuanya
 * digambar ke canvas. Video halaman memakai canvas terpisah (SlideCanvas).
 */
export function BookPageView({
  book,
  page,
  pageNo,
  total,
  className,
}: {
  book: Book;
  page: BookPage;
  pageNo: number;
  total: number;
  className?: string;
}) {
  const accent = book.theme.accent || "#12cf90";
  const cover = page.kind === "sampul" || page.kind === "penutup";

  return (
    <article
      className={clsx(
        "relative flex h-full flex-col overflow-hidden bg-[#0d1420] px-6 py-5 sm:px-9 sm:py-7",
        className
      )}
      aria-label={`${BOOK_KIND_LABEL[page.kind]} halaman ${pageNo} dari ${total}`}
    >
      {/* garis tepi seperti buku pelajaran */}
      <div className="pointer-events-none absolute inset-3 rounded-lg border border-white/8" />
      <div className="pointer-events-none absolute inset-x-3 top-3 h-1 rounded-t-lg" style={{ background: accent, opacity: 0.5 }} />

      <header className="relative flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em]" style={{ color: accent }}>
            {page.chapter || BOOK_KIND_LABEL[page.kind]}
          </p>
          {page.kind !== "sampul" && (
            <p className="mt-0.5 text-[11px] text-slate-500">{book.title}</p>
          )}
        </div>
        <span className="shrink-0 rounded-md border border-white/10 px-2 py-0.5 text-[10px] text-slate-400">
          {pageNo} / {total}
        </span>
      </header>

      <div className={clsx("relative flex-1 overflow-y-auto", cover ? "flex flex-col justify-center text-center" : "mt-4")}>
        {page.kind === "sampul" ? (
          <>
            <h1 className="text-balance text-2xl font-extrabold leading-tight text-white sm:text-3xl">{page.title}</h1>
            {page.subtitle && <p className="mt-2 text-sm text-slate-300">{page.subtitle}</p>}
            <p className="mt-4 text-[11px] text-slate-500">
              {[book.subject, book.level].filter(Boolean).join(" · ") || "Buku Pelajaran Video"}
            </p>
            <p className="mt-6 text-[11px] text-slate-500">
              {total} halaman · {book.avatar?.name || "Narator"} membacakan tiap halaman
            </p>
          </>
        ) : page.kind === "penutup" ? (
          <>
            <h1 className="text-2xl font-extrabold text-white">{page.title}</h1>
            {page.subtitle && <p className="mt-2 text-sm text-slate-300">{page.subtitle}</p>}
          </>
        ) : (
          <>
            <h1 className="text-xl font-bold leading-snug text-white sm:text-2xl">{page.title}</h1>
            {page.subtitle && <p className="mt-1 text-xs text-slate-400">{page.subtitle}</p>}

            {/* gambar halaman: bisa disentuh bila ada hotspot (buku interaktif) */}
            {page.image?.url && (
              <BookHotspotImage
                url={page.image.url}
                caption={page.image.caption}
                hotspots={page.hotspots}
                accent={accent}
                lang={book.language}
                className="mt-3"
              />
            )}

            {page.body.map((par, i) => (
              <p key={i} className="mt-3 text-[13px] leading-relaxed text-slate-300">
                {par}
              </p>
            ))}

            {page.points.length > 0 && (
              <ul className="mt-4 space-y-2">
                {page.points.map((p, i) => (
                  <li key={i} className="flex gap-2 text-[13px] leading-relaxed text-slate-200">
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                      style={{ background: accent }}
                    />
                    <span>{p.text}</span>
                  </li>
                ))}
              </ul>
            )}

            {page.questions && page.questions.length > 0 && (
              <ol className="mt-4 space-y-3">
                {page.questions.map((q, i) => (
                  <li key={i} className="rounded-lg border border-white/8 bg-white/[0.02] p-3">
                    <p className="text-[13px] leading-relaxed text-slate-200">
                      <span className="mr-1.5 font-semibold" style={{ color: accent }}>
                        {i + 1}.
                      </span>
                      {q.question}
                    </p>
                    {q.hint && <p className="mt-1 text-[11px] text-slate-500">{q.hint}</p>}
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </div>

      <footer className="relative mt-3 flex items-center justify-between border-t border-white/8 pt-2 text-[10px] text-slate-500">
        <span>{BOOK_KIND_LABEL[page.kind]}</span>
        <span className="tabular-nums">video {page.durationSec}s</span>
      </footer>
    </article>
  );
}
