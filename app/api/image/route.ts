import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Proxy gambar untuk canvas + ekspor.
 *
 * Dua alasan modul ini ada:
 *
 *  1. Gambar lintas-origin membuat `<canvas>` menjadi "tainted", sehingga
 *     `toDataURL()` gagal. Akibatnya unduh halaman PNG dan perekaman video
 *     mati diam-diam begitu pengguna menempel URL gambar dari internet.
 *  2. Banyak CDN menolak permintaan tanpa referer yang benar.
 *
 * Yang TIDAK dilakukan: menyimpan gambar, menebak isi, atau menerima skema
 * selain http/https. Ukuran dibatasi agar tidak menjadi alat pengunduh besar.
 */

const MAX_BYTES = 12 * 1024 * 1024;
const ALLOWED = /^image\/(png|jpe?g|webp|gif|avif|svg\+xml)$/i;

export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("u");
  if (!raw) return NextResponse.json({ error: "Parameter u wajib diisi." }, { status: 400 });

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return NextResponse.json({ error: "URL gambar tidak valid." }, { status: 400 });
  }
  if (!/^https?:$/.test(url.protocol)) {
    return NextResponse.json({ error: "Hanya mendukung http/https." }, { status: 400 });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(url.toString(), {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "user-agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36",
        accept: "image/avif,image/webp,image/png,image/*;q=0.8",
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json({ error: `Gambar ditolak sumbernya (${res.status}).` }, { status: 502 });
    }
    const type = (res.headers.get("content-type") || "").split(";")[0].trim();
    if (!ALLOWED.test(type)) {
      return NextResponse.json(
        { error: `Bukan gambar (content-type: ${type || "tidak diketahui"}).` },
        { status: 415 }
      );
    }
    const len = Number(res.headers.get("content-length") || 0);
    if (len && len > MAX_BYTES) {
      return NextResponse.json({ error: "Gambar terlalu besar (maks 12 MB)." }, { status: 413 });
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) {
      return NextResponse.json({ error: "Gambar terlalu besar (maks 12 MB)." }, { status: 413 });
    }

    return new NextResponse(buf, {
      status: 200,
      headers: {
        "content-type": type,
        "cache-control": "public, max-age=86400",
        "content-length": String(buf.byteLength),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Gambar tidak dapat diambil. Periksa tautan atau unggah berkasnya langsung." },
      { status: 502 }
    );
  }
}
