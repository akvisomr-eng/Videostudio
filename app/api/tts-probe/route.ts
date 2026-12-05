import { NextRequest, NextResponse } from "next/server";

/**
 * Uji cepat layanan suara neural dari sisi server.
 * GET /api/tts-probe             -> daftar suara
 * GET /api/tts-probe?voice=...   -> unduh audio uji
 */
export const dynamic = "force-dynamic";

const BASE = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/tts-neural`;
const KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export async function GET(req: NextRequest) {
  const voice = req.nextUrl.searchParams.get("voice");
  const probe = req.nextUrl.searchParams.has("probe") || !!voice;
  const target = probe
    ? `${BASE}?probe=1&voice=${encodeURIComponent(voice || "id-ID-ArdiNeural")}`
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
        headers: { "content-type": "audio/mpeg", "x-voice": res.headers.get("x-voice") || "" },
      });
    }
    const text = await res.text();
    return NextResponse.json(
      { status: res.status, body: text.slice(0, 2000) },
      { status: res.status }
    );
  } catch (e: any) {
    return NextResponse.json({ error: String(e?.message || e) }, { status: 502 });
  }
}
