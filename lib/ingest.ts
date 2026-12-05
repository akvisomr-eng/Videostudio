"use client";

/**
 * Ekstraksi konten dari berbagai sumber — semuanya berjalan di browser
 * (tanpa biaya server): PDF, DOCX, gambar (OCR ringan), URL, teks tempel.
 */

export type ExtractResult = {
  text: string;
  pageCount?: number;
  meta?: Record<string, any>;
  images?: string[];
};

/* ----------------------------- PDF ----------------------------- */

export async function extractPdf(file: File, onProgress?: (p: number) => void): Promise<ExtractResult> {
  const pdfjs: any = await import("pdfjs-dist");
  // Worker dari CDN yang sama versinya dengan paket
  try {
    pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjs.version || "4.6.82"}/build/pdf.worker.min.mjs`;
  } catch {
    /* biarkan default */
  }

  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf), useSystemFonts: true }).promise;
  const pages: string[] = [];
  const images: string[] = [];
  const total = doc.numPages;

  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const items = (content.items || []) as any[];
    // rekonstruksi baris berdasar posisi y
    const rows = new Map<number, { x: number; s: string }[]>();
    for (const it of items) {
      if (!it.str || !it.str.trim()) continue;
      const y = Math.round((it.transform?.[5] || 0) / 3) * 3;
      if (!rows.has(y)) rows.set(y, []);
      rows.get(y)!.push({ x: it.transform?.[4] || 0, s: it.str });
    }
    const ys = [...rows.keys()].sort((a, b) => b - a);
    const text = ys
      .map((y) =>
        rows
          .get(y)!
          .sort((a, b) => a.x - b.x)
          .map((r) => r.s)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim()
      )
      .filter(Boolean)
      .join("\n");
    pages.push(`[[page ${i}]]\n${text}`);

    // ambil gambar halaman pertama sebagai thumbnail
    if (i <= 3) {
      try {
        const viewport = page.getViewport({ scale: 1.35 });
        const canvas = document.createElement("canvas");
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        const c2d = canvas.getContext("2d")!;
        await page.render({ canvasContext: c2d, viewport } as any).promise;
        images.push(canvas.toDataURL("image/jpeg", 0.72));
      } catch {
        /* render opsional */
      }
    }
    onProgress?.(i / total);
  }

  return {
    text: pages.join("\n\n"),
    pageCount: total,
    meta: { pages: total, firstPageImage: images[0] || null },
    images,
  };
}

/* ----------------------------- DOCX ----------------------------- */

export async function extractDocx(file: File): Promise<ExtractResult> {
  const mammoth: any = await import("mammoth/mammoth.browser");
  const buf = await file.arrayBuffer();
  const res = await (mammoth.default || mammoth).convertToHtml({ arrayBuffer: buf });
  const html: string = res.value || "";
  const div = document.createElement("div");
  div.innerHTML = html;
  // jaga struktur heading
  div.querySelectorAll("h1,h2,h3,h4,h5").forEach((h) => {
    h.textContent = `\n${(h.textContent || "").toUpperCase()}\n`;
  });
  div.querySelectorAll("p,li").forEach((p) => {
    p.textContent = `${p.textContent || ""}\n`;
  });
  const text = (div.textContent || "").replace(/\n{3,}/g, "\n\n").trim();
  return { text, meta: { words: text.split(/\s+/).length } };
}

/* ----------------------------- URL ----------------------------- */

export async function extractUrl(url: string): Promise<ExtractResult> {
  const res = await fetch(`/api/extract-url?url=${encodeURIComponent(url)}`);
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    throw new Error(j.error || `Gagal mengambil halaman (${res.status})`);
  }
  const data = await res.json();
  return { text: data.text || "", meta: { title: data.title, siteName: data.siteName, images: data.images } };
}

/* ----------------------------- Gambar ----------------------------- */

/**
 * OCR ringan tanpa server: gunakan Tesseract.js dari CDN bila tersedia,
 * jika tidak ada teks terdeteksi, tetap buat slide visual dari gambar.
 */
export async function extractImage(file: File): Promise<ExtractResult> {
  const dataUrl = await fileToDataUrl(file);
  let text = "";
  try {
    const t = await loadTesseract();
    if (t) {
      const { data } = await t.recognize(dataUrl, "eng+ind");
      text = (data?.text || "").replace(/\s+/g, " ").trim();
    }
  } catch {
    /* OCR opsional */
  }
  return {
    text,
    meta: { imageUrl: dataUrl, width: 0, height: 0, ocr: !!text },
    images: [dataUrl],
  };
}

function loadTesseract(): Promise<any | null> {
  return new Promise((resolve) => {
    if (typeof window === "undefined") return resolve(null);
    const w = window as any;
    if (w.Tesseract) return resolve(w.Tesseract);
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js";
    s.onload = () => resolve((window as any).Tesseract || null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });
}

/* ----------------------------- Umum ----------------------------- */

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsDataURL(file);
  });
}

export function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = reject;
    r.readAsText(file);
  });
}

export async function extractFromFile(
  file: File,
  onProgress?: (p: number) => void
): Promise<{ kind: "pdf" | "docx" | "image" | "text" | "unsupported"; result: ExtractResult }> {
  const name = file.name.toLowerCase();
  const type = file.type;

  if (type === "application/pdf" || name.endsWith(".pdf")) {
    return { kind: "pdf", result: await extractPdf(file, onProgress) };
  }
  if (name.endsWith(".docx") || type.includes("wordprocessingml")) {
    return { kind: "docx", result: await extractDocx(file) };
  }
  if (type.startsWith("image/")) {
    return { kind: "image", result: await extractImage(file) };
  }
  if (
    type.startsWith("text/") ||
    name.endsWith(".txt") ||
    name.endsWith(".md") ||
    name.endsWith(".csv")
  ) {
    const text = await readTextFile(file);
    return { kind: "text", result: { text, meta: { chars: text.length } } };
  }
  return { kind: "unsupported", result: { text: "" } };
}

/** Deteksi jenis sumber dari URL atau nama file */
export function guessKind(value: string): "url" | "pdf" | "image" | "docx" | "text" {
  const v = value.toLowerCase();
  if (/^https?:\/\//.test(v)) return "url";
  if (v.endsWith(".pdf")) return "pdf";
  if (/\.(png|jpe?g|webp|gif|avif|heic)$/.test(v)) return "image";
  if (v.endsWith(".docx") || v.endsWith(".doc")) return "docx";
  return "text";
}
