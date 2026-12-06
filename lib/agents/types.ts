"use client";

/**
 * Protokol multi-agent untuk alur produksi presentasi.
 *
 * Kenapa lapisan ini ada: aplikasi punya beberapa tahap yang saling bergantung
 * (naskah -> suara -> animasi avatar -> tata letak), dan dulu tiap tahap punya
 * asumsi sendiri. Akibatnya muncul kasus seperti lipsync mengikuti jam dinding
 * padahal suara selesai lebih cepat, atau durasi slide yang tidak cocok dengan
 * panjang narasi.
 *
 * Di sini tiap tahap adalah AGEN dengan:
 *  - `id`, `name`, `role`     : siapa dia dan batas tugasnya
 *  - `needs`                  : data yang harus sudah ada sebelum ia mulai
 *  - `produces`               : data yang ia hasilkan (dipakai agen lain)
 *  - `run(ctx)`               : satu-satunya tempat agen bekerja
 *
 * Orkestrator (`lib/agents/orchestrator.ts`) menjalankan agen sesuai
 * ketergantungan, tidak pernah menjalankan dua agen yang menulis bidang sama,
 * dan menyerahkan hasilnya ke penjaga kualitas (`lib/agents/qa.ts`).
 *
 * Prinsip: agen TIDAK memanggil UI, tidak menyimpan state React, dan tidak
 * saling memanggil langsung. Semua lewat `ctx` + hasil yang dikembalikan.
 */

import type { AvatarConfig, DeckSettings, Slide, Theme } from "../types";

export type AgentId = "naskah" | "suara" | "animasi" | "tata-letak" | "penjaga";

export type AgentStatus = "menunggu" | "jalan" | "selesai" | "lewat" | "gagal";

/** Data yang mengalir antar agen. Hanya bidang di sini yang boleh diubah agen. */
export type AgentData = {
  /** input awal */
  brief: string;
  title: string;
  language: "id" | "en";
  slides: Slide[];
  theme: Theme;
  avatar: AvatarConfig;
  settings: DeckSettings;

  /** hasil agen naskah */
  narration: string[];
  /** hasil agen suara: perkiraan durasi tiap narasi (detik) */
  narrationSeconds: number[];
  /** hasil agen animasi: pengaturan lipsync yang dipakai renderer */
  lipsync: {
    rate: number;
    /** durasi kalibrasi per slide (detik) bila audio sungguhan tersedia */
    calibrated: boolean;
  };
  /** hasil agen tata letak: durasi slide final */
  durations: number[];
  /** hasil penjaga kualitas */
  findings: Finding[];
};

export type FindingSeverity = "info" | "peringatan" | "masalah";

export type Finding = {
  agent: AgentId | "penjaga";
  severity: FindingSeverity;
  message: string;
  /** saran perbaikan yang bisa dijalankan otomatis */
  fix?: { label: string; apply: (data: AgentData) => void };
};

export type AgentContext = {
  data: AgentData;
  /** catat pesan ke log jalannya orkestrasi */
  log: (message: string, detail?: string) => void;
  /** true bila pengguna membatalkan proses */
  cancelled: () => boolean;
};

export type Agent = {
  id: AgentId;
  name: string;
  role: string;
  /** agen lain yang harus selesai lebih dulu */
  needs: AgentId[];
  /** bidang AgentData yang dibaca */
  reads: (keyof AgentData)[];
  /** bidang AgentData yang ditulis — tidak boleh tumpang tindih antar agen */
  produces: (keyof AgentData)[];
  run: (ctx: AgentContext) => Promise<void> | void;
};

export type AgentRun = {
  id: AgentId;
  name: string;
  role: string;
  status: AgentStatus;
  startedAt?: number;
  endedAt?: number;
  /** ringkasan singkat apa yang dikerjakan */
  note?: string;
  error?: string;
};

export const AGENT_LABELS: Record<AgentId, string> = {
  naskah: "Agen Naskah",
  suara: "Agen Suara",
  animasi: "Agen Animasi",
  "tata-letak": "Agen Tata Letak",
  penjaga: "Penjaga Kualitas",
};
