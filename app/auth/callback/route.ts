import { NextRequest, NextResponse } from "next/server";

/**
 * Penanganan callback OAuth/magic-link.
 * Kami memakai PKCE flow dari browser (@supabase/ssr) sehingga token sudah
 * ditangani di klien. Route ini hanya meneruskan pengguna ke tujuan.
 */
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const next = url.searchParams.get("next") || "/dashboard";
  const error = url.searchParams.get("error_description") || url.searchParams.get("error");

  if (error) {
    return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(error)}`, url.origin));
  }

  // Teruskan hash (access_token) ke halaman tujuan agar klien bisa memproses.
  return NextResponse.redirect(new URL(next, url.origin));
}
