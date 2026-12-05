import { NextRequest, NextResponse } from "next/server";

/**
 * Diagnostik layanan suara neural. Karena server aplikasi bisa saja tidak
 * punya akses internet (mis. saat pengembangan di sandbox), halaman uji
 * memutar audio langsung dari browser. Route ini hanya untuk debug.
 *
 * GET /api/tts-probe            -> status layanan
 * GET /api/tts-probe?voice=...  -> audio uji (diteruskan apa adanya)
 */
export const dynamic = "force-dynamic";

const BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/tts-neural`;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export async function GET(req: NextRequest) {
  const voice = req.nextUrl.searchParams.get("voice");
  const debug = req.nextUrl.searchParams.has("debug");
  const target = debug
    ? `${BASE}?debug=1&voice=${encodeURIComponent(voice || "id-ID-ArdiNeural")}`
    : voice
      ? `${BASE}?probe=1&voice=${encodeURIComponent(voice)}`
      : BASE;

  try {
    const res = await fetch(target, {
      headers: { apikey: KEY, authorization: `Bearer ${KEY}` },
      cache: "no-store",
    });
    const type = res.headers.get("content-type") || "";
    if (type.includes("audio")) {
      const buf = await res.arrayBuffer();
      return new NextResponse(buf, {
        status: res.status,
        headers: {
          "content-type": "audio/mpeg",
          "x-voice": res.headers.get("x-voice") || "",
          "x-provider": res.headers.get("x-provider") || "",
        },
      });
    }
    const text = await res.text();
    return NextResponse.json({ status: res.status, body: text.slice(0, 2000) }, { status: res.status });
  } catch (e: any) {
    return NextResponse.json(
      {
        error: String(e?.message || e),
        hint: "Server aplikasi tidak dapat menjangkau internet. Buka /uji-suara dari browser Anda (audio diputar langsung dari browser).",
      },
      { status: 502 }
    );
  }
}
