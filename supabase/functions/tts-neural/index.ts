// Videostudio — TTS Neural (gratis, tanpa API key)
//
// Suara narasi DEWASA sungguhan dari Microsoft Edge "Read Aloud":
//   id-ID-ArdiNeural  (pria Indonesia)   id-ID-GadisNeural (wanita Indonesia)
//   ms-MY-OsmanNeural / ms-MY-YasminNeural, plus suara Inggris.
//
// Microsoft sudah memindahkan layanan ke api.msedgeservices.com dan menolak
// koneksi yang tidak membawa sidik jari klien Edge (User-Agent, Origin, cookie
// MUID). Runtime WebSocket bawaan tidak bisa mengirim header itu, jadi modul ini
// melakukan handshake RFC 6455 sendiri di atas TLS mentah (Deno.connectTls) dan
// mengemas/membongkar frame WebSocket secara manual.
//
// POST { text | segments[], voice?, lang?, gender?, rate?, pitch? } → audio/mpeg
//   header: x-voice, x-voice-gender, x-provider
// GET  → { service, voices[], format };  GET ?probe=1[&voice=...] → audio uji
// GET  ?debug=1 → diagnostik provider (JSON)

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

function chooseVoice(voiceId: string | undefined, lang: string, gender: string): Voice {
  if (voiceId) {
    const hit = byId.get(voiceId.toLowerCase());
    if (hit) return hit;
  }
  const wantEn = (lang || "id").toLowerCase().startsWith("en");
  const pool = VOICES.filter((v) =>
    wantEn ? v.lang.startsWith("en") : v.lang.startsWith("id") || v.lang.startsWith("ms"),
  );
  const byGender = pool.filter((v) => (gender === "auto" ? true : v.gender === gender));
  const list = (byGender.length ? byGender : pool).slice();
  list.sort((a, b) => Number(b.lang.startsWith("id")) - Number(a.lang.startsWith("id")));
  return list[0] || VOICES[0];
}

/* ================== Edge Read Aloud lewat TLS mentah ================== */

const SUBSCRIPTION_KEY = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
const CHROMIUM_FULL_VERSION = "130.0.2849.68";
const EDGE_HOST = "api.msedgeservices.com";
const EDGE_ORIGIN = "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold";

const EDGE_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) " +
  `Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0`;

function sha256Hex(bytes: Uint8Array): Promise<string> {
  return crypto.subtle.digest("SHA-256", bytes).then((buf) =>
    Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase(),
  );
}

/** Token keamanan Microsoft: SHA256(Windows-ticks dibulatkan 5 menit + kunci). */
async function secMsGec() {
  const ticks = (BigInt(Date.now()) + 11644473600000n) * 10000n;
  const rounded = ticks - (ticks % 3000000000n);
  return sha256Hex(new TextEncoder().encode(`${rounded}${SUBSCRIPTION_KEY}`));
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

/** Klien WebSocket minimal (RFC 6455) di atas TLS mentah. */
class RawSocket {
  private conn: Deno.TlsConn;
  private buf = new Uint8Array(0);
  private closed = false;

  private constructor(conn: Deno.TlsConn) {
    this.conn = conn;
  }

  static async open(path: string, extra: Record<string, string> = {}) {
    const conn = await Deno.connectTls({ hostname: EDGE_HOST, port: 443, alpnProtocols: ["http/1.1"] });
    const rnd = crypto.getRandomValues(new Uint8Array(16));
    const key = btoa(String.fromCharCode(...rnd));
    let req =
      `GET ${path} HTTP/1.1\r\n` +
      `Host: ${EDGE_HOST}\r\n` +
      `Upgrade: websocket\r\n` +
      `Connection: Upgrade\r\n` +
      `Sec-WebSocket-Key: ${key}\r\n` +
      `Sec-WebSocket-Version: 13\r\n` +
      `User-Agent: ${EDGE_UA}\r\n` +
      `Origin: ${EDGE_ORIGIN}\r\n` +
      `Accept-Language: id-ID,id;q=0.9,en;q=0.8\r\n` +
      `Cache-Control: no-cache\r\n` +
      `Pragma: no-cache\r\n`;
    for (const [k, v] of Object.entries(extra)) req += `${k}: ${v}\r\n`;
    req += "\r\n";
    await conn.write(new TextEncoder().encode(req));

    const sock = new RawSocket(conn);
    const head = await sock.readSome();
    const text = new TextDecoder().decode(head.bytes);
    const end = text.indexOf("\r\n\r\n");
    if (!text.startsWith("HTTP/1.1 101")) {
      const first = text.split("\r\n")[0];
      throw new Error(`handshake ditolak: ${first || "tanpa balasan"}`);
    }
    // sisakan byte setelah header (bisa saja sudah berisi frame)
    sock.buf = head.rest.length && end >= 0 ? head.rest : sock.buf;
    return sock;
  }

  private async readSome(): Promise<{ bytes: Uint8Array; rest: Uint8Array }> {
    const chunk = new Uint8Array(16384);
    const n = await this.conn.read(chunk);
    const bytes = chunk.subarray(0, n ?? 0);
    const text = new TextDecoder().decode(bytes);
    const idx = text.indexOf("\r\n\r\n");
    const rest = idx >= 0 ? bytes.subarray(new TextEncoder().encode(text.slice(0, idx + 4)).length) : new Uint8Array(0);
    return { bytes, rest };
  }

  /** Kirim frame teks. */
  async sendText(payload: string) {
    await this.sendFrame(0x1, new TextEncoder().encode(payload));
  }

  private async sendFrame(opcode: number, data: Uint8Array) {
    const len = data.length;
    let header: Uint8Array;
    if (len < 126) {
      header = new Uint8Array([0x80 | opcode, 0x80 | len]);
    } else if (len < 65536) {
      header = new Uint8Array([0x80 | opcode, 0x80 | 126, (len >> 8) & 0xff, len & 0xff]);
    } else {
      header = new Uint8Array(10);
      header[0] = 0x80 | opcode;
      header[1] = 0x80 | 127;
      const view = new DataView(header.buffer);
      view.setUint32(2, Math.floor(len / 2 ** 32));
      view.setUint32(6, len % 2 ** 32);
    }
    const mask = crypto.getRandomValues(new Uint8Array(4));
    const masked = new Uint8Array(len);
    for (let i = 0; i < len; i++) masked[i] = data[i] ^ mask[i % 4];
    const out = new Uint8Array(header.length + 4 + len);
    out.set(header, 0);
    out.set(mask, header.length);
    out.set(masked, header.length + 4);
    await this.conn.write(out);
  }

  /** Ambil frame berikutnya: { type: "text"|"binary"|"close", data }. */
  async next(): Promise<{ type: string; data: Uint8Array } | null> {
    while (true) {
      if (this.closed) return null;
      const frame = this.parseFrame();
      if (frame) {
        if (frame.opcode === 0x8) {
          this.closed = true;
          return { type: "close", data: frame.data };
        }
        if (frame.opcode === 0x9) {
          await this.sendFrame(0xa, frame.data); // pong
          continue;
        }
        if (frame.opcode === 0x1) return { type: "text", data: frame.data };
        if (frame.opcode === 0x2) return { type: "binary", data: frame.data };
        if (frame.opcode === 0x0) return { type: "binary", data: frame.data };
        continue;
      }
      const chunk = new Uint8Array(16384);
      const n = await this.conn.read(chunk);
      if (!n) {
        this.closed = true;
        return null;
      }
      const merged = new Uint8Array(this.buf.length + n);
      merged.set(this.buf, 0);
      merged.set(chunk.subarray(0, n), this.buf.length);
      this.buf = merged;
    }
  }

  private parseFrame(): { opcode: number; data: Uint8Array } | null {
    const b = this.buf;
    if (b.length < 2) return null;
    const opcode = b[0] & 0x0f;
    const masked = (b[1] & 0x80) !== 0;
    let len = b[1] & 0x7f;
    let off = 2;
    if (len === 126) {
      if (b.length < 4) return null;
      len = (b[2] << 8) | b[3];
      off = 4;
    } else if (len === 127) {
      if (b.length < 10) return null;
      const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
      len = Number(view.getBigUint64(2));
      off = 10;
    }
    let maskKey: Uint8Array | null = null;
    if (masked) {
      if (b.length < off + 4) return null;
      maskKey = b.subarray(off, off + 4);
      off += 4;
    }
    if (b.length < off + len) return null;
    let data = b.subarray(off, off + len);
    if (maskKey) {
      const copy = new Uint8Array(len);
      for (let i = 0; i < len; i++) copy[i] = data[i] ^ maskKey[i % 4];
      data = copy;
    }
    this.buf = b.subarray(off + len);
    return { opcode, data };
  }

  close() {
    this.closed = true;
    try {
      this.conn.close();
    } catch {
      /* ignore */
    }
  }
}

/** Sintesis Edge. Mengembalikan MP3 (Uint8Array). */
async function synthEdge(o: { voiceId: string; text: string; rate: number; pitch: number }) {
  const gec = await secMsGec();
  const path =
    `/tts/cognitiveservices/websocket/v1` +
    `?Ocp-Apim-Subscription-Key=${SUBSCRIPTION_KEY}` +
    `&Sec-MS-GEC=${gec}` +
    `&Sec-MS-GEC-Version=1-${CHROMIUM_FULL_VERSION}` +
    `&ConnectionId=${crypto.randomUUID().replace(/-/g, "")}`;
  const sock = await RawSocket.open(path);
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    await sock.sendText(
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
    await sock.sendText(
      `X-RequestId:${crypto.randomUUID().replace(/-/g, "")}\r\n` +
        `Content-Type:application/ssml+xml\r\n` +
        `X-Timestamp:${new Date().toString()}Z\r\n` +
        `Path:ssml\r\n\r\n` +
        ssml(o.voiceId, o.text, o.rate, o.pitch),
    );

    const deadline = Date.now() + 20000;
    while (Date.now() < deadline) {
      const frame = await sock.next();
      if (!frame) break;
      if (frame.type === "close") break;
      if (frame.type === "text") {
        const s = new TextDecoder().decode(frame.data);
        if (s.includes("Path:turn.end")) break;
        continue;
      }
      // biner: 2 byte panjang header + header + audio
      const data = frame.data;
      if (data.length < 2) continue;
      const headerLen = (data[0] << 8) | data[1];
      const start = 2 + headerLen;
      if (data.length > start) {
        chunks.push(data.slice(start));
        total += data.length - start;
      }
    }
  } finally {
    sock.close();
  }

  if (!total) throw new Error("audio kosong dari Edge");
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

/* --------------------- cadangan: Google Translate TTS --------------------- */

async function synthGoogle(text: string, lang: string) {
  const tl = lang === "en" ? "en" : "id";
  const url =
    "https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=" +
    tl +
    "&q=" +
    encodeURIComponent(text.slice(0, 190));
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 12000);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: {
        "user-agent": EDGE_UA,
        accept: "*/*",
        "accept-language": "id-ID,id;q=0.9",
        referer: "https://translate.google.com/",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.length < 1500) throw new Error("audio terlalu pendek");
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Coba Edge dulu (suara dewasa sesuai gender). Google hanya dipakai sebagai
 * cadangan terakhir — dan hanya bila pengguna tidak memaksa gender pria,
 * karena suara Google Indonesia hanya wanita.
 */
async function synthAny(o: {
  voice: Voice;
  text: string;
  rate: number;
  pitch: number;
  lang: string;
  allowNeutralFallback?: boolean;
}): Promise<{ audio: Uint8Array; provider: string }> {
  const errors: string[] = [];
  try {
    const audio = await synthEdge({ voiceId: o.voice.id, text: o.text, rate: o.rate, pitch: o.pitch });
    return { audio, provider: "edge" };
  } catch (e) {
    errors.push(`edge: ${String((e as Error)?.message || e)}`);
  }

  if (o.allowNeutralFallback) {
    try {
      const audio = await synthGoogle(o.text, o.lang);
      return { audio, provider: "google" };
    } catch (e) {
      errors.push(`google: ${String((e as Error)?.message || e)}`);
    }
  }

  throw new Error(errors.join(" | "));
}

/* ------------------------------ HTTP ------------------------------ */

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });

  if (req.method === "GET") {
    const url = new URL(req.url);

    if (url.searchParams.get("debug")) {
      const voice = chooseVoice(url.searchParams.get("voice") || undefined, "id", "auto");
      const started = Date.now();
      try {
        const audio = await synthEdge({
          voiceId: voice.id,
          text: "Halo, ini uji suara pria dewasa.",
          rate: 1,
          pitch: 0,
        });
        return json({
          ok: true,
          provider: "edge",
          voice: voice.id,
          bytes: audio.length,
          ms: Date.now() - started,
        });
      } catch (e) {
        return json({
          ok: false,
          voice: voice.id,
          error: String((e as Error)?.message || e),
          ms: Date.now() - started,
        });
      }
    }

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

  const gender = String(body.gender || "auto");
  const voice = chooseVoice(body.voice, String(body.lang || "id"), gender);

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
        // jangan pernah mengganti permintaan pria dengan suara Google (wanita)
        allowNeutralFallback: gender !== "male",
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
