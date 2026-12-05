import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    ok: true,
    app: "videostudio",
    time: new Date().toISOString(),
    capabilities: {
      ingest: ["pdf", "docx", "image", "url", "text"],
      avatar: "illustration-canvas",
      export: ["webm", "mp4-compatible", "pdf", "pptx", "script"],
    },
  });
}
