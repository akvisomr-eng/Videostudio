import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Ambil & bersihkan teks artikel dari sebuah URL (gratis, tanpa API key). */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("url");
  if (!raw) return NextResponse.json({ error: "Parameter url wajib diisi." }, { status: 400 });

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return NextResponse.json({ error: "URL tidak valid." }, { status: 400 });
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
        accept: "text/html,application/xhtml+xml",
        "accept-language": "id,en;q=0.8",
      },
    });
    clearTimeout(timer);

    const ct = res.headers.get("content-type") || "";
    if (!res.ok) {
      return NextResponse.json({ error: `Situs menolak permintaan (${res.status}).` }, { status: 502 });
    }

    if (ct.includes("application/pdf")) {
      return NextResponse.json({ error: "URL berupa PDF — unduh lalu unggah sebagai sumber PDF." }, { status: 415 });
    }
    const html = await res.text();
    const extracted = extractReadable(html, url.toString());
    return NextResponse.json(extracted);
  } catch (e: any) {
    const msg = e?.name === "AbortError" ? "Waktu pengambilan habis (15 detik)." : e?.message || "Gagal mengambil halaman.";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

function extractReadable(html: string, baseUrl: string) {
  const meta = (re: RegExp) => (html.match(re)?.[1] || "").trim();
  const title =
    meta(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    meta(/<title[^>]*>([\s\S]*?)<\/title>/i) ||
    "";
  const siteName = meta(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i);
  const description = meta(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);

  // kumpulkan gambar og
  const images: string[] = [];
  const ogImg = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/gi) || [];
  for (const tag of ogImg) {
    const m = tag.match(/content=["']([^"']+)["']/i);
    if (m) images.push(absolutize(m[1], baseUrl));
  }

  let body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<aside[\s\S]*?<\/aside>/gi, " ");

  // pertahankan struktur heading & paragraf
  body = body
    .replace(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/gi, (_m, inner) => `\n\n## ${strip(inner)}\n\n`)
    .replace(/<\/(p|div|li|tr|section|article)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "\n• ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  body = decodeEntities(body)
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n\s*\n+/g, "\n\n")
    .trim();

  // fokus ke bagian artikel bila terdeteksi (heuristik: paragraf >= 60 char)
  const blocks = body
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  const good = blocks.filter((b) => b.length > 60 || b.startsWith("##"));
  const text = (good.length > 3 ? good : blocks).join("\n\n");

  return {
    title: decodeEntities(title),
    siteName: decodeEntities(siteName),
    description: decodeEntities(description),
    images: images.slice(0, 4),
    text: text.slice(0, 60000),
    chars: text.length,
  };
}

function strip(s: string) {
  return decodeEntities(s.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim());
}

function absolutize(src: string, base: string) {
  try {
    return new URL(src, base).toString();
  } catch {
    return src;
  }
}

function decodeEntities(s: string) {
  const map: Record<string, string> = {
    "&nbsp;": " ",
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#39;": "'",
    "&apos;": "'",
    "&mdash;": "—",
    "&ndash;": "–",
    "&hellip;": "…",
    "&rsquo;": "’",
    "&lsquo;": "‘",
    "&ldquo;": "“",
    "&rdquo;": "”",
  };
  return s
    .replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&[a-z]+;/gi, (m) => map[m.toLowerCase()] ?? m);
}
