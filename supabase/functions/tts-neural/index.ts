// Videostudio — TTS Neural (gratis, tanpa API key)
//
// Suara narasi DEWASA sungguhan (bukan manipulasi pitch), berlapis provider:
//   1. Microsoft Edge "Read Aloud"  → id-ID-ArdiNeural (pria), id-ID-GadisNeural (wanita)
//   2. StreamElements (Amazon Polly) → Polly.Andika (pria dewasa Indonesia)
//   3. Google Translate TTS          → selalu tersedia (wanita)
//
// POST { text | segments[], voice?, lang?, gender?, rate?, pitch? }  → audio/mpeg
//   header balasan: x-voice, x-voice-gender, x-provider
// GET  → { service, voices[], format }
// GET ?probe=1[&voice=…] → audio uji (untuk memastikan layanan hidup)

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "x-voice, x-voice-gender, x-provider",
};

type Voice = { id: string; lang: string; gender: "male" | "female"; name: string; tone: string };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json; charset=utf-8" },
  });

const VOICES: Voice[] = [
  { id: "id-ID-ArdiNeural", lang: "id-ID", gender: "male", name: "Ardi", tone: "pria dewasa, hangat" },
  { id: "id-ID-GadisNeural", lang: "id-ID", gender: "female", name: "Gadis", tone: "wanita dewasa, ramah" },
  { id: "ms-MY-OsmanNeural", lang: "ms-MY", gender: "male", name: "Osman", tone: "pria dewasa, tenang" },
  { id: "ms-MY-YasminNeural", lang: "ms-MY", gender: "female", name: "Yasmin", tone: "wanita dewasa, jelas" },
  { id: "en-US-GuyNeural", lang: "en-US", gender: "male", name: "Guy", tone: "adult male, warm" },
  { id: "en-US-BrianNeural", lang: "en-US", gender: "male", name: "Brian", tone: "adult male, narration" },
  { id: "en-GB-RyanNeural", lang: "en-GB", gender: "male", name: "Ryan", tone: "adult male, British" },
  { id: "en-US-AriaNeural", lang: "en-US", gender: "female", name: "Aria", tone: "adult female" },
  { id: "en-GB-SoniaNeural", lang: "en-GB", gender: "female", name: "Sonia", tone: "adult female, British" },
];

const byId = new Map(VOICES.map((v) => [v.id.toLowerCase(), v]));

/** Hormati id eksplisit; kalau tidak ada pakai bahasa + gender. */
function chooseVoice(voiceId: string | undefined, lang: string, gender: string): Voice {
  if (voiceId) {
    const hit = byId.get(voiceId.toLowerCase());
    if (hit) return hit;
  }
  const wantLang = (lang || "id").toLowerCase().startsWith("en") ? "en" : "id";
  const pool = VOICES.filter((v) =>
    wantLang === "en" ? v.lang.startsWith("en") : v.lang.startsWith("id") || v.lang.startsWith("ms"),
  );
  const byGender = pool.filter((v) => (gender === "auto" ? true : v.gender === gender));
  const list = (byGender.length ? byGender : pool).slice();
  list.sort((a, b) => Number(b.lang.startsWith("id")) - Number(a.lang.startsWith("id")));
  return list[0] || VOICES[0];
}

/* ------------------------- 1. Edge Read Aloud ------------------------- */

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CHROMIUM_FULL_VERSION = "130.0.2849.68";
const SEC_MS_GEC_VERSION = `1-${CHROMIUM_FULL_VERSION}`;
const WSS_URL =
  `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1` +
  `?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

function sha256Hex(bytes: Uint8Array): Promise<string> {
  return crypto.subtle.digest("SHA-256", bytes).then((buf) =>
    Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase(),
  );
}

/** Token keamanan Edge: SHA256 dari Windows-ticks (dibulatkan 5 menit) + token. */
async function secMsGec() {
  const ticks = (BigInt(Date.now()) + 11644473600000n) * 10000n; // 100 ns per tick
  const rounded = ticks - (ticks % 3000000000n); // 5 menit
  return sha256Hex(new TextEncoder().encode(`${rounded}${TRUSTED_CLIENT_TOKEN}`));
}

function escapeXml(s: string) {
  return s.replace(/[<>&'"]/g, (c) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c] as string,
  );
}

function ssml(voiceId: string, text: string, rate: number, pitch: number) {
  const delta = Math.round((rate - 1) * 100);
  const pct = `${delta >= 0 ? "+" : ""}${delta}%`;
  const p = `${pitch >= 0 ? "+" : ""}${Math.round(pitch)}Hz`;
  return (
    `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>` +
    `<voice name='${voiceId}'><prosody pitch='${p}' rate='${pct}' volume='+0%'>` +
    `${escapeXml(text)}</prosody></voice></speak>`
  );
}

async function synthEdge(o: { voiceId: string; text: string; rate: number; pitch: number }) {
  const gec = await secMsGec();
  const url = `${WSS_URL}&Sec-MS-GEC=${gec}`;

  return await new Promise<Uint8Array>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      return reject(e instanceof Error ? e : new Error(String(e)));
    }
    ws.binaryType = "arraybuffer";

    const requestId = crypto.randomUUID().replace(/-/g, "");
    let settled = false;
    const fail = (e: unknown) => {
      if (settled) return;
      settled = true;
      try {
        ws.close();
      } catch {
        /* ignore */
      }
      reject(e instanceof Error ? e : new Error(String(e)));
    };
    const timer = setTimeout(() => fail(new Error("timeout sintesis")), 25000);

    ws.onopen = () => {
      ws.send(
        `X-Timestamp:${new Date().toString()}\r\n` +
          `Content-Type:application/json; charset=utf-8\r\n` +
          `Path:speech.config\r\n\r\n` +
          JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: { sentenceBoundaryEnabled: false, wordBoundaryEnabled: false },
                  outputFormat: "audio-24khz-48kbitrate-mono-mp3",
                },
              },
            },
          }),
      );
      ws.send(
        `X-RequestId:${requestId}\r\n` +
          `Content-Type:application/ssml+xml\r\n` +
          `X-Timestamp:${new Date().toString()}Z\r\n` +
          `Path:ssml\r\n\r\n` +
          ssml(o.voiceId, o.text, o.rate, o.pitch),
      );
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data === "string") {
        if (ev.data.includes("Path:turn.end")) {
          settled = true;
          clearTimeout(timer);
          try {
            ws.close();
          } catch {
            /* ignore */
          }
          if (!chunks.length) return reject(new Error("audio kosong"));
          const total = chunks.reduce((n, c) => n + c.length, 0);
          const out = new Uint8Array(total);
          let off = 0;
          for (const c of chunks) {
            out.set(c, off);
            off += c.length;
          }
          resolve(out);
        }
        return;
      }
      // frame biner: 2 byte panjang header (big endian) + header + audio
      const buf = new Uint8Array(ev.data as ArrayBuffer);
      if (buf.length < 2) return;
      const headerLen = (buf[0] << 8) | buf[1];
      const start = 2 + headerLen;
      if (buf.length > start) chunks.push(buf.slice(start));
    };

    ws.onerror = () => fail(new Error("koneksi ke layanan suara gagal"));
    ws.onclose = (e) => {
      if (!settled && !chunks.length) fail(new Error(`koneksi ditutup (${e.code})`));
    };
  });
}

/* --------------------- 2-3. Provider cadangan --------------------- */

const SE_VOICE: Record<string, string> = {
  "id-ID-ArdiNeural": "Polly.Andika", // pria dewasa Indonesia
  "id-ID-GadisNeural": "Polly.Andika",
  "ms-MY-OsmanNeural": "Polly.Andika",
  "ms-MY-YasminNeural": "Polly.Andika",
  "en-US-GuyNeural": "Polly.Matthew",
  "en-US-BrianNeural": "Polly.Matthew",
  "en-GB-RyanNeural": "Polly.Brian",
  "en-US-AriaNeural": "Polly.Joanna",
  "en-GB-SoniaNeural": "Polly.Amy",
};

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
  "Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0";

async function fetchBytes(url: string, ms = 12000): Promise<Uint8Array> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: { "user-agent": UA, accept: "*/*", "accept-language": "id-ID,id;q=0.9,en;q=0.8" },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.length) throw new Error("audio kosong");
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

function synthStreamElements(voiceName: string, text: string) {
  const url =
    "https://api.streamelements.com/kappa/v2/speech?voice=" +
    encodeURIComponent(voiceName) +
    "&text=" +
    encodeURIComponent(text.slice(0, 480));
  return fetchBytes(url);
}

function synthGoogle(text: string, lang: string) {
  const tl = lang === "en" ? "en" : "id";
  const url =
    "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=" +
    tl +
    "&q=" +
    encodeURIComponent(text.slice(0, 190));
  return fetchBytes(url);
}

function synthEdgeLimited(o: { voiceId: string; text: string; rate: number; pitch: number }, ms = 9000) {
  return Promise.race([
    synthEdge(o),
    new Promise<Uint8Array>((_, reject) => setTimeout(() => reject(new Error("edge timeout")), ms)),
  ]);
}

const MALE_POLLY = new Set(["Polly.Andika", "Polly.Matthew", "Polly.Brian"]);

async function synthAny(o: {
  voice: Voice;
  text: string;
  rate: number;
  pitch: number;
  lang: string;
}): Promise<{ audio: Uint8Array; provider: string }> {
  const tries: { name: string; run: () => Promise<Uint8Array> }[] = [
    {
      name: "edge",
      run: () => synthEdgeLimited({ voiceId: o.voice.id, text: o.text, rate: o.rate, pitch: o.pitch }),
    },
    {
      name: "streamelements",
      run: () => synthStreamElements(SE_VOICE[o.voice.id] || "Polly.Andika", o.text),
    },
    { name: "google", run: () => synthGoogle(o.text, o.lang) },
  ];

  // suara wanita tidak boleh diganti suara pria oleh provider cadangan
  const seVoice = SE_VOICE[o.voice.id] || "";
  const usable = tries.filter(
    (t) => !(t.name === "streamelements" && o.voice.gender === "female" && MALE_POLLY.has(seVoice)),
  );

  const errors: string[] = [];
  for (const t of usable) {
    try {
      const audio = await t.run();
      if (audio.length > 1000) return { audio, provider: t.name };
      errors.push(`${t.name}: audio terlalu pendek`);
    } catch (e) {
      errors.push(`${t.name}: ${String((e as Error)?.message || e)}`);
    }
  }
  throw new Error(errors.join(" | "));
}

/* ------------------------------ HTTP ------------------------------ */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  if (req.method === "GET") {
    const url = new URL(req.url);
    if (url.searchParams.get("probe")) {
      const voice = chooseVoice(url.searchParams.get("voice") || undefined, "id", "auto");
      try {
        const { audio, provider } = await synthAny({
          voice,
          text: "Halo, ini uji suara pria dewasa. Pertumbuhan mencapai dua puluh empat persen.",
          rate: 1,
          pitch: 0,
          lang: "id",
        });
        return new Response(audio as unknown as BodyInit, {
          headers: {
            ...CORS,
            "content-type": "audio/mpeg",
            "cache-control": "no-store",
            "x-voice": voice.id,
            "x-voice-gender": voice.gender,
            "x-provider": provider,
          },
        });
      } catch (e) {
        return json({ ok: false, voice: voice.id, error: String((e as Error)?.message || e) }, 502);
      }
    }
    return json({ service: "tts-neural", voices: VOICES, format: "audio/mpeg" });
  }

  if (req.method !== "POST") return json({ error: "method tidak didukung" }, 405);

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    return json({ error: "body bukan JSON" }, 400);
  }

  const text = String(body.text || "").trim().slice(0, 1200);
  const rawSegments = Array.isArray(body.segments) && body.segments.length ? body.segments : null;
  if (!text && !rawSegments) return json({ error: "field 'text' wajib" }, 400);

  const segments: { text: string; rate: number; pitch: number }[] = rawSegments
    ? rawSegments.slice(0, 24).map((s: any) => ({
        text: String(s.text || "").slice(0, 600),
        rate: Number(s.rate ?? 1),
        pitch: Number(s.pitch ?? 0),
      }))
    : [{ text, rate: Number(body.rate ?? 1), pitch: Number(body.pitch ?? 0) }];

  const voice = chooseVoice(body.voice, String(body.lang || "id"), String(body.gender || "auto"));

  try {
    const parts: Uint8Array[] = [];
    let provider = "";
    for (const seg of segments) {
      if (!seg.text.trim()) continue;
      const r = await synthAny({
        voice,
        text: seg.text,
        rate: Math.max(0.6, Math.min(1.6, seg.rate)),
        pitch: Math.max(-40, Math.min(40, seg.pitch)),
        lang: String(body.lang || "id"),
      });
      provider = r.provider;
      parts.push(r.audio);
    }
    if (!parts.length) return json({ error: "tidak ada teks untuk disintesis" }, 400);

    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) {
      out.set(p, off);
      off += p.length;
    }

    return new Response(out as unknown as BodyInit, {
      headers: {
        ...CORS,
        "content-type": "audio/mpeg",
        "cache-control": "public, max-age=86400",
        "x-voice": voice.id,
        "x-voice-gender": voice.gender,
        "x-provider": provider,
      },
    });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 502);
  }
});
