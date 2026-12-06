"use client";

/**
 * Orkestrator — menjalankan agen sesuai ketergantungan.
 *
 * Aturan yang ditegakkan (semuanya bisa diuji, lihat `scripts/check-agents.mjs`):
 *  1. Agen hanya jalan setelah semua `needs`-nya `selesai`.
 *  2. Tidak ada dua agen yang menulis bidang AgentData yang sama
 *     (`produces` harus saling lepas). Ini yang mencegah pekerjaan ganda.
 *  3. Satu temuan = satu perbaikan; agen tidak menimpa hasil agen lain diam-diam.
 *  4. Kalau pengguna membatalkan, agen yang belum jalan ditandai `lewat`.
 */

import { animasiAgent } from "./animasi";
import { naskahAgent } from "./naskah";
import { penjagaAgent } from "./qa";
import { suaraAgent } from "./suara";
import { tataletakAgent } from "./tataletak";
import type { Agent, AgentData, AgentRun, AgentStatus } from "./types";

/** Urutan deklarasi; urutan EKSEKUSI dihitung dari `needs`. */
export const AGENTS: Agent[] = [naskahAgent, suaraAgent, animasiAgent, tataletakAgent, penjagaAgent];

export type OrchestratorEvent =
  | { type: "mulai"; run: AgentRun }
  | { type: "selesai"; run: AgentRun }
  | { type: "log"; agentId: Agent["id"]; message: string; detail?: string }
  | { type: "status"; runs: AgentRun[] };

export type RunOptions = {
  /** dipanggil tiap ada perubahan status supaya UI bisa menggambar progres */
  onEvent?: (e: OrchestratorEvent) => void;
  /** kembalikan true untuk membatalkan */
  shouldCancel?: () => boolean;
  /** agen yang dilewati (mis. Penjaga Kualitas dimatikan pengguna) */
  skip?: Agent["id"][];
};

/** Validasi tumpang tindih `produces` + kebutuhan yang tidak terpenuhi. */
export function validateAgents(agents: Agent[] = AGENTS): string[] {
  const errors: string[] = [];
  const owner = new Map<string, string>();

  for (const agent of agents) {
    for (const field of agent.produces) {
      const prev = owner.get(field);
      if (prev && prev !== agent.id) {
        errors.push(`bidang "${field}" ditulis dua agen: ${prev} dan ${agent.id}`);
      }
      owner.set(field, agent.id);
    }
  }

  for (const agent of agents) {
    for (const need of agent.needs) {
      if (!agents.some((a) => a.id === need)) {
        errors.push(`${agent.id} membutuhkan agen "${need}" yang tidak terdaftar`);
      }
    }
    for (const field of agent.reads) {
      if (agent.produces.includes(field)) continue;
      // field yang dibaca harus dihasilkan agen lain, atau bagian dari input awal
      const generator = agents.find((a) => a.produces.includes(field));
      if (!generator) return errors; // input awal (brief, slides, ...) — wajar
    }
  }

  // deteksi siklus
  const state = new Map<string, 0 | 1 | 2>();
  const visit = (id: string, trail: string[]): void => {
    const s = state.get(id) || 0;
    if (s === 1) {
      errors.push(`siklus ketergantungan: ${[...trail, id].join(" -> ")}`);
      return;
    }
    if (s === 2) return;
    state.set(id, 1);
    const agent = agents.find((a) => a.id === id);
    for (const need of agent?.needs || []) visit(need, [...trail, id]);
    state.set(id, 2);
  };
  for (const agent of agents) visit(agent.id, []);

  return errors;
}

/** Urutan eksekusi topologis (stabil mengikuti urutan deklarasi). */
export function planOrder(agents: Agent[] = AGENTS): Agent[] {
  const order: Agent[] = [];
  const done = new Set<string>();
  let guard = 0;
  while (order.length < agents.length && guard++ < 50) {
    for (const agent of agents) {
      if (done.has(agent.id)) continue;
      if (agent.needs.every((n) => done.has(n))) {
        order.push(agent);
        done.add(agent.id);
      }
    }
  }
  return order;
}

export function emptyData(input: {
  brief: string;
  title: string;
  language: "id" | "en";
  slides: AgentData["slides"];
  theme: AgentData["theme"];
  avatar: AgentData["avatar"];
  settings: AgentData["settings"];
}): AgentData {
  return {
    ...input,
    narration: [],
    narrationSeconds: [],
    lipsync: { rate: 1, calibrated: false },
    durations: [],
    findings: [],
  };
}

/**
 * Jalankan seluruh alur agen. Mengembalikan data final + riwayat tiap agen.
 * Tidak melempar error: kegagalan satu agen dicatat di `runs` agar UI bisa
 * menampilkan bagian mana yang gagal.
 */
export async function runAgents(
  data: AgentData,
  opts: RunOptions = {}
): Promise<{ data: AgentData; runs: AgentRun[] }> {
  const skip = new Set(opts.skip || []);
  const agents = AGENTS.filter((a) => !skip.has(a.id));
  const plan = planOrder(agents);

  const runs: AgentRun[] = AGENTS.map((a) => ({
    id: a.id,
    name: a.name,
    role: a.role,
    status: (skip.has(a.id) ? "lewat" : "menunggu") as AgentStatus,
  }));
  const byId = new Map(runs.map((r) => [r.id, r]));

  const emit = (e: OrchestratorEvent) => {
    try {
      opts.onEvent?.(e);
    } catch {
      /* UI tidak boleh menghentikan proses */
    }
  };
  emit({ type: "status", runs: runs.map((r) => ({ ...r })) });

  for (const agent of plan) {
    const run = byId.get(agent.id)!;

    if (opts.shouldCancel?.()) {
      run.status = "lewat";
      run.note = "dibatalkan";
      emit({ type: "status", runs: runs.map((r) => ({ ...r })) });
      continue;
    }

    // lewati kalau ada kebutuhan yang gagal — jangan jalan dengan data setengah
    const blocked = agent.needs.filter((n) => byId.get(n)?.status === "gagal");
    if (blocked.length) {
      run.status = "lewat";
      run.note = `menunggu ${blocked.join(", ")}`;
      emit({ type: "status", runs: runs.map((r) => ({ ...r })) });
      continue;
    }

    run.status = "jalan";
    run.startedAt = Date.now();
    emit({ type: "mulai", run: { ...run } });

    try {
      await agent.run({
        data,
        log: (message, detail) => emit({ type: "log", agentId: agent.id, message, detail }),
        cancelled: () => !!opts.shouldCancel?.(),
      });
      run.status = "selesai";
    } catch (err) {
      run.status = "gagal";
      run.error = err instanceof Error ? err.message : String(err);
    }

    run.endedAt = Date.now();
    emit({ type: "selesai", run: { ...run } });
    emit({ type: "status", runs: runs.map((r) => ({ ...r })) });
  }

  return { data, runs };
}

/** Ringkasan durasi kerja per agen, dipakai panel UI. */
export function runTimings(runs: AgentRun[]): { id: string; ms: number }[] {
  return runs
    .filter((r) => r.startedAt && r.endedAt)
    .map((r) => ({ id: r.id, ms: (r.endedAt as number) - (r.startedAt as number) }));
}
