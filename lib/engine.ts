import type { Bullet, ChartSpec, Slide, SlideKind } from "./types";

/* ------------------------------------------------------------------ */
/* Utilitas teks                                                        */
/* ------------------------------------------------------------------ */

export function cleanText(raw: string): string {
  return (raw || "")
    .replace(/\r/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\u00a0/g, " ")
    .trim();
}

const ROMAN = /^(i{1,3}|iv|v|vi{1,3}|ix|x{1,3}|xi{1,3})$/i;

export function sentenceCase(s: string) {
  const t = (s || "").trim();
  if (!t) return t;
  if (t === t.toUpperCase()) {
    return t
      .split(/\s+/)
      .map((w) => (ROMAN.test(w) ? w.toUpperCase() : w.toLowerCase()))
      .join(" ")
      .replace(/(^|[.!?]\s+|[(\[“"]\s*)([a-z])/g, (_m, p, c) => p + c.toUpperCase());
  }
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function titleCase(s: string, lang: "id" | "en" = "id") {
  const small =
    lang === "id"
      ? ["dan", "atau", "di", "ke", "dari", "untuk", "pada", "yang", "dengan", "the", "and", "of", "for", "per", "vs"]
      : ["the", "and", "of", "for", "to", "in", "on", "a", "an"];
  return (s || "")
    .trim()
    .split(/\s+/)
    .map((raw, i) => {
      const w = raw.toLowerCase();
      if (ROMAN.test(w)) return w.toUpperCase();
      if (small.includes(w) && i > 0) return w;
      return w.charAt(0).toUpperCase() + w.slice(1);
    })
    .join(" ")
    .slice(0, 96);
}

export function truncate(s: string, n: number) {
  const t = (s || "").trim();
  return t.length > n ? t.slice(0, n - 1).trimEnd() + "…" : t;
}

/** Pisahkan blok-blok paragraf */
export function paragraphs(text: string): string[] {
  return cleanText(text)
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

/** Pecah jadi kalimat */
export function sentences(text: string): string[] {
  const t = cleanText(text).replace(/\n+/g, " ");
  return t
    .split(/(?<=[.!?])\s+(?=[A-Z0-9“"('\u2018])/g)
    .map((s) => s.trim())
    .filter(Boolean);
}

const HEADING_HINTS =
  /^(bab|bagian|section|chapter|pendahuluan|introduction|latar belakang|background|ringkasan|summary|tujuan|objective|metode|method|hasil|result|pembahasan|discussion|kesimpulan|conclusion|rekomendasi|recommendation|strategi|strategy|analisis|analysis|profil|profile|visi|misi|timeline|roadmap|anggaran|budget|risiko|risk|dampak|impact|laporan|report|agenda|sasaran|target|insight|peluang|opportunity|tantangan|challenge|solusi|solution|produk|product|layanan|service|klien|client|pasar|market)\b/i;

/** Deteksi heading dari baris */
export function looksLikeHeading(line: string) {
  const l = line.trim();
  if (!l) return false;
  if (l.length > 96) return false;
  if (l.endsWith(".") && !l.endsWith("...")) return false;
  if (/^\d+(\.\d+)*[).]?\s+\S/.test(l)) return true;
  if (/^[A-Z][A-Z0-9 ,\-&:()/]{6,}$/.test(l)) return true;
  if (HEADING_HINTS.test(l) && l.split(/\s+/).length <= 8) return true;
  return false;
}

export type Section = { heading: string; body: string };

/** Ubah teks bebas (PDF/DOCX/artikel) menjadi bagian-bagian */
export function splitSections(text: string): Section[] {
  const lines = cleanText(text).split("\n");
  const sections: Section[] = [];
  let heading = "";
  let buf: string[] = [];

  const push = () => {
    const body = buf.join("\n").trim();
    if (heading || body) sections.push({ heading: heading || "", body });
    buf = [];
  };

  for (const line of lines) {
    const l = line.trim();
    if (!l) {
      buf.push("");
      continue;
    }
    if (looksLikeHeading(l)) {
      if (heading || buf.join("").trim().length > 120) push();
      heading = l.replace(/^#+\s*/, "").replace(/^(\d+(\.\d+)*)[).]?\s*/, "");
      buf = [];
    } else {
      buf.push(l);
    }
  }
  push();

  // Jika tidak ada struktur heading sama sekali, potong per kumpulan kalimat
  const meaningful = sections.filter((s) => s.body.length > 80 || s.heading);
  // Pecah ulang per paragraf HANYA bila dokumen sama sekali tanpa heading.
  // Dulu dokumen dengan satu heading ikut dipecah ulang, sehingga judulnya
  // hilang dan bab tampil tanpa nama.
  if (meaningful.length <= 1 && !meaningful.some((s) => s.heading)) {
    const paras = paragraphs(text);
    const chunks: Section[] = [];
    let current: string[] = [];
    for (const p of paras) {
      current.push(p);
      if (current.join(" ").length > 520) {
        chunks.push({ heading: "", body: current.join("\n") });
        current = [];
      }
    }
    if (current.length) chunks.push({ heading: "", body: current.join("\n") });
    return chunks.length ? chunks : [{ heading: "", body: text }];
  }
  return meaningful;
}

/* ------------------------------------------------------------------ */
/* Ekstraksi angka & metrik                                             */
/* ------------------------------------------------------------------ */

export type Metric = { value: string; label: string };

const METRIC_RE =
  /(?:Rp\.?\s?)?\d{1,3}(?:[.,]\d{3})*(?:[.,]\d+)?\s?(?:%|persen|juta|miliar|triliun|ribu|jt|rb|x|kali|orang|klien|proyek|tahun|bulan|hari)?/gi;

export function extractMetrics(text: string, max = 6): Metric[] {
  const out: Metric[] = [];
  const seen = new Set<string>();
  const NUM = /(?:Rp\.?\s?)?\d[\d.,]*(?:\s?(?:%|persen|juta|miliar|triliun|ribu|jt|rb|kali|orang|klien|proyek|tahun|bulan|hari|x))?/i;

  const sents = sentences(text);
  for (const sentence of sents) {
    let clean = sentence.replace(/\s+/g, " ").trim();
    if (clean.length < 18) continue;
    if (clean.length > 340) {
      const first = clean.match(NUM);
      if (!first || first.index === undefined) continue;
      const from = Math.max(0, first.index - 150);
      clean = clean.slice(from, Math.min(clean.length, first.index + 190)).trim();
    }
    const numericTokens = clean.match(/\d[\d.,]*/g) || [];
    if (numericTokens.length > 3) continue;
    const m = clean.match(NUM);
    if (!m || m.index === undefined) continue;

    const value = m[0].replace(/\s+/g, " ").trim();
    const digits = value.replace(/\D/g, "");
    if (digits.length < 1) continue;
    // lewati tahun tanpa satuan
    if (/^(19|20)\d{2}$/.test(value) && digits.length === 4) continue;
    if (/^\d{1,2}$/.test(digits) && !/[%xj]|juta|miliar|ribu/i.test(value) && digits.length < 2) continue;

    let label = (clean.slice(0, m.index) + " " + clean.slice(m.index + m[0].length))
      .replace(/\s+/g, " ")
      .replace(/\b(adalah|sebesar|sebanyak|mencapai|tercatat|yaitu|yakni|naik|turun|menjadi|berada di|di angka|sekitar)\b/gi, " ")
      .replace(/[\s,;:.–-]+$/g, "")
      .replace(/^[\s,;:.–-]+/g, "")
      .replace(/\s+/g, " ")
      .trim();

    // buang potongan yang terlalu pendek / tidak informatif
    if (label.length < 10) {
      label = clean.replace(m[0], "").replace(/\.$/, "").trim();
    }
    if (label.length < 8) continue;
    label = label.replace(/^[,.;:)\s]+/, "");
    const key = value.replace(/\s/g, "") + label.slice(0, 14).toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ value, label: truncate(sentenceCase(label), 62) });
    if (out.length >= max) break;
  }
  return out;
}

/** Deteksi deret angka untuk grafik */
export function extractChart(text: string): ChartSpec | null {
  const flat = cleanText(text).replace(/\n+/g, " ");
  // pola "Label 12%, Label2 30%"
  const pctRe = /([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\s/&-]{2,30}?)\s*[:=]?\s*(\d{1,3}(?:[.,]\d+)?)\s*%/g;
  const labels: string[] = [];
  const values: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = pctRe.exec(flat))) {
    const label = m[1]
      .trim()
      .replace(/^(dan|atau|dengan|pada|dari|di|ke)\s+/i, "")
      .replace(/^(a|an|the)\s+/i, "")
      .replace(/\s+/g, " ");
    if (label.split(/\s+/).length > 5) continue;
    if (label.length < 2) continue;
    const words = label.split(/\s+/);
    const short = words.length > 3 ? words.slice(-3).join(" ") : label;
    labels.push(titleCase(truncate(short, 26)));
    values.push(parseFloat(m[2].replace(",", ".")));
    if (labels.length >= 7) break;
  }
  if (labels.length >= 3) {
    return { type: "bar", labels, values, unit: "%", title: "Distribusi (%)" };
  }

  // pola "Q1: 120, Q2: 200"
  const numRe = /([A-Za-z0-9][A-Za-z0-9\s./-]{1,16}?)\s*[:=]\s*(?:Rp\.?\s?)?(\d[\d.,]*)\s?(juta|miliar|ribu|jt|rb|%)?/g;
  const l2: string[] = [];
  const v2: number[] = [];
  let unit = "";
  while ((m = numRe.exec(flat))) {
    const label = m[1].trim();
    if (label.split(/\s+/).length > 4) continue;
    let v = parseFloat(m[2].replace(/\./g, "").replace(",", "."));
    if (!isFinite(v)) continue;
    if (m[3]) unit = m[3];
    l2.push(truncate(label, 16));
    v2.push(v);
    if (l2.length >= 7) break;
  }
  if (l2.length >= 3) return { type: "line", labels: l2, values: v2, unit, title: "Tren Data" };
  return null;
}

/* ------------------------------------------------------------------ */
/* Generator deck                                                       */
/* ------------------------------------------------------------------ */

export type GenerateOptions = {
  title?: string;
  subtitle?: string;
  language?: "id" | "en";
  sourceName?: string;
  avatarName?: string;
  maxBullets?: number;
  includeAgenda?: boolean;
  includeStats?: boolean;
  includeClosing?: boolean;
};

function bulletsFromBody(body: string, max = 4): Bullet[] {
  const sents = sentences(body);
  const picked: Bullet[] = [];
  for (const s of sents) {
    if (s.length < 24) continue;
    picked.push({ text: truncate(sentenceCase(s.replace(/\s+/g, " ")), 130) });
    if (picked.length >= max) break;
  }
  if (picked.length === 0) {
    const chunks = body.split(/[;•·\n]/).map((c) => c.trim()).filter((c) => c.length > 12);
    for (const c of chunks.slice(0, max)) picked.push({ text: truncate(sentenceCase(c), 130) });
  }
  return picked;
}

let seq = 0;
function mkSlide(s: Partial<Slide> & { layout: SlideKind; title: string }): Slide {
  seq += 1;
  return {
    id: `sl_${Date.now().toString(36)}_${seq}`,
    position: 0,
    layout: s.layout,
    title: s.title,
    subtitle: s.subtitle ?? null,
    bullets: s.bullets ?? [],
    notes: s.notes ?? null,
    chart: s.chart ?? null,
    image_url: s.image_url ?? null,
    image_prompt: s.image_prompt ?? null,
    duration_sec: s.duration_sec ?? 18,
  };
}

export function estimateDuration(text: string, min = 10, per = 170): number {
  const words = (text || "").trim().split(/\s+/).filter(Boolean).length;
  return Math.max(min, Math.min(70, Math.round((words / per) * 60) + 4));
}

export function generateDeck(text: string, opts: GenerateOptions = {}): { slides: Slide[]; summary: string } {
  const lang = opts.language || "id";
  const maxBullets = opts.maxBullets ?? 4;
  const sections = splitSections(text);
  const fullText = cleanText(text);
  const docTitle =
    opts.title?.trim() ||
    sections.find((s) => s.heading && s.heading.length > 3)?.heading ||
    titleCase(truncate(sentences(fullText)[0] || "Presentasi", 70), lang) ||
    "Presentasi";

  const slides: Slide[] = [];

  // 1. Cover
  const firstSent = sentences(fullText)[0] || "";
  slides.push(
    mkSlide({
      layout: "cover",
      title: truncate(sentenceCase(docTitle), 88),
      subtitle: truncate(opts.subtitle || sentenceCase(firstSent), 150) || (lang === "id" ? "Disusun otomatis oleh Videostudio" : "Auto-generated by Videostudio"),
      notes:
        lang === "id"
          ? `Selamat datang. Hari ini saya akan memaparkan "${docTitle}".`
          : `Welcome. Today I will present "${docTitle}".`,
      duration_sec: 12,
    })
  );

  // 2. Agenda
  const contentSections = sections.filter((s) => s.body.trim().length > 60 || (s.heading && s.body.length > 0));
  if (opts.includeAgenda !== false && contentSections.length >= 2) {
    const agenda = contentSections
      .slice(0, 6)
      .map((s, i) => ({ text: truncate(s.heading || sentences(s.body)[0] || `Bagian ${i + 1}`, 74) }));
    slides.push(
      mkSlide({
        layout: "agenda",
        title: lang === "id" ? "Agenda" : "Agenda",
        subtitle: lang === "id" ? "Yang akan kita bahas hari ini" : "What we will cover today",
        bullets: agenda,
        duration_sec: Math.max(10, agenda.length * 3.5),
        notes: lang === "id" ? "Berikut alur pemaparan kita." : "Here is the flow of our presentation.",
      })
    );
  }

  // 3. Stats ringkas
  const metrics = extractMetrics(fullText, 4);
  if (opts.includeStats !== false && metrics.length >= 3) {
    slides.push(
      mkSlide({
        layout: "stats",
        title: lang === "id" ? "Angka Kunci" : "Key Numbers",
        subtitle: lang === "id" ? "Ringkasan data paling penting" : "The most important data points",
        bullets: metrics.slice(0, 4).map((m) => ({ text: truncate(m.label, 66), metric: m.value })),
        duration_sec: 20,
        notes: lang === "id" ? "Perhatikan angka-angka kunci berikut." : "Take a look at these key numbers.",
      })
    );
  }

  // 4. Isi
  for (const sec of contentSections) {
    const heading =
      sec.heading ||
      titleCase(truncate(sentences(sec.body)[0] || "Poin Penting", 62), lang);
    const bullets = bulletsFromBody(sec.body, maxBullets);
    if (!bullets.length && !sec.heading) continue;

    const chart = extractChart(sec.body);
    const secMetrics = extractMetrics(sec.body, 3);

    if (chart && bullets.length >= 1 && bullets.length <= 4) {
      slides.push(
        mkSlide({
          layout: "chart",
          title: truncate(sentenceCase(heading), 70),
          subtitle: truncate(sentences(sec.body)[0], 120),
          bullets,
          chart,
          duration_sec: estimateDuration(sec.body, 16),
          notes: bullets.map((b) => b.text).join(" "),
        })
      );
    } else if (secMetrics.length >= 3 && bullets.length <= 2) {
      slides.push(
        mkSlide({
          layout: "stats",
          title: truncate(sentenceCase(heading), 70),
          bullets: secMetrics.map((m) => ({ text: truncate(m.label, 62), metric: m.value })),
          duration_sec: 18,
        })
      );
    } else if (bullets.length <= 2 && sentences(sec.body).length <= 2 && !chart) {
      slides.push(
        mkSlide({
          layout: "quote",
          title: truncate(sentences(sec.body)[0] || heading, 140),
          subtitle: sec.heading || (lang === "id" ? "Kutipan kunci" : "Key quote"),
          duration_sec: 14,
          notes: sec.body,
        })
      );
    } else {
      slides.push(
        mkSlide({
          layout: "bullets",
          title: truncate(sentenceCase(heading), 72),
          subtitle: truncate(sec.body.split("\n")[0] !== heading ? sentences(sec.body)[0] : "", 120) || null,
          bullets,
          duration_sec: estimateDuration(sec.body, 14),
          notes: bullets.map((b) => b.text).join(" "),
        })
      );
    }

    // Slide pembanding jika ada dua kutub (opsional, hanya untuk bagian besar)
    if (sec.body.length > 900 && slides.length < 22) {
      const sents = sentences(sec.body);
      const half = Math.ceil(sents.length / 2);
      const left = sents.slice(0, 2).join(" ");
      const right = sents.slice(half, half + 2).join(" ");
      if (left && right && left !== right) {
        slides.push(
          mkSlide({
            layout: "compare",
            title: lang === "id" ? `Perbandingan: ${truncate(heading, 44)}` : `Comparison: ${truncate(heading, 44)}`,
            bullets: [
              { text: truncate(sentenceCase(left), 150) },
              { text: truncate(sentenceCase(right), 150) },
            ],
            duration_sec: 20,
          })
        );
      }
    }
  }

  // Gabungkan bagian yang terlalu pendek (mis. judul dokumen terpisah)
  const cleaned: Slide[] = [];
  for (const sl of slides) {
    const prev = cleaned[cleaned.length - 1];
    const isThin = (x: Slide) =>
      x.layout === "bullets" && (x.bullets?.length || 0) <= 1 && (x.title || "").length < 46;
    if (prev && isThin(sl) && prev.layout === "quote") {
      prev.subtitle = [prev.subtitle, sl.title].filter(Boolean).join(" · ");
      continue;
    }
    if (
      prev &&
      prev.layout === "quote" &&
      sl.layout === "quote" &&
      (prev.title || "").length < 70
    ) {
      // gabungkan dua kutipan pendek
      prev.title = truncate(`${prev.title} ${sl.title}`, 200);
      continue;
    }
    cleaned.push(sl);
  }
  slides.length = 0;
  slides.push(...cleaned);

  // 5. Timeline bila banyak bagian berurutan
  if (contentSections.length >= 4 && slides.length < 16) {
    slides.push(
      mkSlide({
        layout: "timeline",
        title: lang === "id" ? "Alur & Tahapan" : "Flow & Milestones",
        bullets: contentSections.slice(0, 5).map((s, i) => ({
          text: truncate(s.heading || sentences(s.body)[0] || `Tahap ${i + 1}`, 60),
        })),
        duration_sec: 22,
        notes: lang === "id" ? "Berikut tahapan pelaksanaannya." : "Here are the execution milestones.",
      })
    );
  }

  // 6. Closing
  if (opts.includeClosing !== false) {
    slides.push(
      mkSlide({
        layout: "closing",
        title: lang === "id" ? "Terima Kasih" : "Thank You",
        subtitle:
          lang === "id"
            ? "Mari kita diskusikan langkah berikutnya."
            : "Let's discuss the next step.",
        bullets: [
          { text: lang === "id" ? "Pertanyaan & diskusi" : "Q&A" },
          { text: lang === "id" ? "Rencana tindak lanjut" : "Next actions" },
        ],
        duration_sec: 10,
        notes: lang === "id" ? "Terima kasih atas perhatiannya. Saya siap menjawab pertanyaan." : "Thank you. I'm happy to take questions.",
      })
    );
  }

  slides.forEach((s, i) => (s.position = i));

  const summary =
    lang === "id"
      ? `Dokumen dipecah menjadi ${slides.length} slide: pembuka, ${Math.max(
          0,
          slides.length - 3
        )} slide isi, dan penutup. Estimasi durasi ${Math.round(
          slides.reduce((n, s) => n + s.duration_sec, 0) / 60
        )} menit.`
      : `The document was split into ${slides.length} slides.`;

  return { slides, summary };
}

/** Ringkas teks panjang untuk konteks/embedding sederhana */
export function summarize(text: string, maxSentences = 5): string {
  const sents = sentences(text).filter((s) => s.length > 40);
  if (!sents.length) return truncate(text, 300);
  const freq = new Map<string, number>();
  const words = cleanText(text)
    .toLowerCase()
    .replace(/[^a-z0-9à-ÿ\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 4);
  for (const w of words) freq.set(w, (freq.get(w) || 0) + 1);
  const scored = sents.map((s) => {
    const ws = s.toLowerCase().split(/\W+/).filter((w) => w.length > 4);
    const score = ws.reduce((n, w) => n + (freq.get(w) || 0), 0) / Math.sqrt(ws.length || 1);
    return { s, score };
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .map((x) => x.s)
    .join(" ");
}
