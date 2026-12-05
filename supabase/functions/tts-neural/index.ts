// Videostudio — TTS Neural (gratis, tanpa API key)
//
// Membungkus Microsoft Edge "Read Aloud" neural voice, yang menyediakan
// suara Indonesia dan Melayu berkualitas tinggi — termasuk suara PRIA DEWASA
// yang jelas berbeda dari suara wanita, bukan manipulasi pitch.
//
// POST /functions/v1/tts-neural
//   { text: "Halo", voice?: "id-ID-ArdiNeural", rate?: 1, pitch?: 0, style?: "narration" }
// Balasan: audio/mpeg (MP3)
//
// GET /functions/v1/tts-neural            -> daftar suara yang dipakai aplikasi
// GET /functions/v1/tts-neural?probe=1    -> uji koneksi ke layanan suara

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json; charset=utf-8" },
  });

/**
 * Daftar suara dewasa. Semua nama di sini adalah suara neural Microsoft
 * (tersedia gratis lewat layanan Read Aloud).
 */
const VOICES = [
  // ---- Bahasa Indonesia ----
  { id: "id-ID-ArdiNeural", lang: "id-ID", gender: "male", name: "Ardi", tone: "pria dewasa, hangat" },
  { id: "id-ID-GadisNeural", lang: "id-ID", gender: "female", name: "Gadis", tone: "wanita dewasa, ramah" },
  // ---- Melayu (pengucapan sangat dekat dengan Indonesia) ----
  { id: "ms-MY-OsmanNeural", lang: "ms-MY", gender: "male", name: "Osman", tone: "pria dewasa, tenang" },
  { id: "ms-MY-YasminNeural", lang: "ms-MY", gender: "female", name: "Yasmin", tone: "wanita dewasa, jelas" },
  // ---- Inggris (untuk narasi bahasa Inggris) ----
  { id: "en-US-GuyNeural", lang: "en-US", gender: "male", name: "Guy", tone: "adult male, warm" },
  { id: "en-US-BrianNeural", lang: "en-US", gender: "male", name: "Brian", tone: "adult male, narration" },
  { id: "en-GB-RyanNeural", lang: "en-GB", gender: "male", name: "Ryan", tone: "adult male, British" },
  { id: "en-US-AriaNeural", lang: "en-US", gender: "female", name: "Aria", tone: "adult female" },
  { id: "en-GB-SoniaNeural", lang: "en-GB", gender: "female", name: "Sonia", tone: "adult female, British" },
];

const byId = new Map(VOICES.map((v) => [v.id.toLowerCase(), v]));

/** Pilih suara: hormati id eksplisit, kalau tidak ada pakai gender + bahasa. */
function chooseVoice(voiceId: string | undefined, lang: string, gender: string) {
  if (voiceId) {
    const hit = byId.get(voiceId.toLowerCase());
    if (hit) return hit;
  }
  const wantLang = (lang || "id").toLowerCase().startsWith("en") ? "en" : "id";
  const pool = VOICES.filter((v) =>
    wantLang === "en" ? v.lang.startsWith("en") : v.lang.startsWith("id") || v.lang.startsWith("ms"),
  );
  const byGender = pool.filter((v) => (gender === "auto" ? true : v.gender === gender));
  const list = byGender.length ? byGender : pool;
  // prioritaskan Indonesia, lalu Melayu
  list.sort((a, b) => Number(b.lang.startsWith("id")) - Number(a.lang.startsWith("id")));
  return list[0] || VOICES[0];
}

/* ---------------- protokol WebSocket Edge TTS ---------------- */

const TRUSTED_CLIENT_TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CHROMIUM_FULL_VERSION = "130.0.2849.68";
const SEC_MS_GEC_VERSION = `1-${CHROMIUM_FULL_VERSION}`;
const WSS_URL = `wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=${TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

function sha256Hex(bytes: Uint8Array) {
  return crypto.subtle.digest("SHA-256", bytes).then((buf) =>
    Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase(),
  );
}

/** Token keamanan Edge TTS: SHA256(WIN_EPOCH + token). */
async function secMsGec() {
  // Windows file time epoch (1601-01-01) dalam detik
  const ticks = (BigInt(Date.now()) + 11644473600000n) * 10000n;
  const rounded = ticks - (ticks % 30000000000n); // bulatkan ke 5 menit
  return sha256Hex(new TextEncoder().encode(`${rounded}${TRUSTED_CLIENT_TOKEN}`));
}

function escapeXml(s: string) {
  return s.replace(/[<>&'"]/g, (c) =>
    ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c] as string,
  );
}

const SYNTHESIS = (voiceId: string, text: string, rate: number, pitch: number, style: string) => {
  const pct = (v: number) => `${v >= 0 ? "+" : ""}${Math.round((v - 1) * 100)}%`;
  const p = `${pitch >= 0 ? "+" : ""}${Math.round(pitch)}Hz`;
  const body = escapeXml(text);
  return `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>
  <voice name='${voiceId}'>
    <prosody pitch='${p}' rate='${pct(rate)}' volume='+0%'>${body}</prosody>
  </voice>
</speak>`;
};

/** Sintesis satu teks melalui WebSocket. Mengembalikan byte MP3. */
async function synthesize(o: { voiceId: string; text: string; rate: number; pitch: number; style: string }) {
  const gec = await secMsGec();
  const url = `${WSS_URL}&Sec-MS-GEC=${gec}&Sec-MS-GEC-Version=${SEC_MS_GEC_VERSION}`;

  return await new Promise<Uint8Array>((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    const ws = new WebSocket(url);
    const connectionId = crypto.randomUUID().replace(/-/g, "");
    let settled = false;
    const fail = (e: unknown) => {
      if (settled) return;
      settled = true;
      try {
        ws.close();
      } catch { /* ignore */ }
      reject(e instanceof Error ? e : new Error(String(e)));
    };
    const timer = setTimeout(() => fail(new Error("timeout sintesis")), 25000);

    ws.onopen = () => {
      ws.send(
        `X-Timestamp:${new Date().toString()}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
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

      const ssml = SYNTHESIS(o.voiceId, o.text, o.rate, o.pitch, o.style);
      ws.send(
        `X-RequestId:${connectionId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${new Date().toString()}Z\r\nPath:ssml\r\n\r\n${ssml}`,
      );
    };

    ws.onmessage = (ev) => {
      if (typeof ev.data === "string") {
        if (ev.data.includes("Path:turn.end")) {
          settled = true;
          clearTimeout(timer);
          try {
            ws.close();
          } catch { /* ignore */ }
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
      // pesan biner: 2 byte header length (big endian) + header + audio
      const buf = new Uint8Array(ev.data as ArrayBuffer);
      if (buf.length < 2) return;
      const headerLen = (buf[0] << 8) | buf[1];
      const start = 2 + headerLen;
      if (buf.length > start) chunks.push(buf.subarray(start));
    };

    ws.onerror = () => fail(new Error("koneksi ke layanan suara gagal"));
    ws.onclose = (e) => {
      if (!settled && !chunks.length) fail(new Error(`koneksi ditutup (${e.code})`));
    };
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  if (req.method === "GET") {
    const url = new URL(req.url);
    if (url.searchParams.get("probe")) {
      try {
        const audio = await synthesize({
          voiceId: "id-ID-ArdiNeural",
          text: "Halo, ini uji suara pria dewasa.",
          rate: 1,
          pitch: 0,
          style: "narration",
        });
        return json({ ok: true, bytes: audio.length });
      } catch (e) {
        return json({ ok: false, error: String((e as Error)?.message || e) }, 502);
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

  const text = String(body.text || "").slice(0, 1200).trim();
  if (!text) return json({ error: "field 'text' wajib" }, 400);

  // dukung banyak segmen sekaligus (prosodi): [{text, rate, pitch}]
  const segments: { text: string; rate: number; pitch: number }[] =
    Array.isArray(body.segments) && body.segments.length
      ? body.segments.slice(0, 24).map((s: any) => ({
          text: String(s.text || "").slice(0, 600),
          rate: Number(s.rate ?? 1),
          pitch: Number(s.pitch ?? 0),
        }))
      : [{ text, rate: Number(body.rate ?? 1), pitch: Number(body.pitch ?? 0) }];

  const voice = chooseVoice(body.voice, String(body.lang || "id"), String(body.gender || "auto"));

  try {
    const parts: Uint8Array[] = [];
    for (const seg of segments) {
      if (!seg.text.trim()) continue;
      const audio = await synthesize({
        voiceId: voice.id,
        text: seg.text,
        rate: Math.max(0.6, Math.min(1.6, seg.rate)),
        pitch: Math.max(-40, Math.min(40, seg.pitch)),
        style: String(body.style || "narration"),
      });
      parts.push(audio);
    }
    if (!parts.length) return json({ error: "tidak ada teks untuk disintesis" }, 400);

    const total = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const p of parts) {
      out.set(p, off);
      off += p.length;
    }

    return new Response(out, {
      headers: {
        ...CORS,
        "content-type": "audio/mpeg",
        "cache-control": "public, max-age=86400",
        "x-voice": voice.id,
        "x-voice-gender": voice.gender,
      },
    });
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 502);
  }
});
