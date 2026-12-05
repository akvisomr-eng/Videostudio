"use client";

import clsx from "clsx";
import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState } from "react";

/* ---------------------------- Toast ---------------------------- */

type Toast = { id: number; msg: string; kind: "ok" | "err" | "info" };
const ToastCtx = createContext<{ push: (m: string, k?: Toast["kind"]) => void }>({ push: () => {} });

export function useToast() {
  return useContext(ToastCtx);
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((msg: string, kind: Toast["kind"] = "info") => {
    const id = Date.now() + Math.random();
    setItems((p) => [...p, { id, msg, kind }]);
    setTimeout(() => setItems((p) => p.filter((t) => t.id !== id)), 4200);
  }, []);

  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      <div className="pointer-events-none fixed bottom-6 left-1/2 z-[100] flex w-[min(92vw,460px)] -translate-x-1/2 flex-col gap-2">
        {items.map((t) => (
          <div
            key={t.id}
            className={clsx(
              "animate-pop pointer-events-auto rounded-xl border px-4 py-3 text-sm shadow-2xl backdrop-blur-xl",
              t.kind === "ok" && "border-brand-500/30 bg-brand-500/12 text-brand-100",
              t.kind === "err" && "border-rose-500/30 bg-rose-500/12 text-rose-100",
              t.kind === "info" && "border-white/12 bg-ink-850/95 text-slate-100"
            )}
          >
            {t.msg}
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}

/* ---------------------------- Modal ---------------------------- */

export function Modal({
  open,
  onClose,
  title,
  children,
  wide,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    if (open) document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink-950/80 backdrop-blur-sm" onClick={onClose} />
      <div
        className={clsx(
          "animate-pop relative max-h-[88vh] w-full overflow-y-auto rounded-2xl border border-white/10 bg-ink-900 p-6 shadow-2xl",
          wide ? "max-w-4xl" : "max-w-lg"
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          {title && <h3 className="text-lg font-semibold text-white">{title}</h3>}
          <button onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-white">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* ---------------------------- Tabs ---------------------------- */

export function Tabs({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: string; label: string; icon?: React.ReactNode }[];
  value: string;
  onChange: (k: string) => void;
}) {
  return (
    <div className="flex gap-1 rounded-xl border border-white/10 bg-ink-950/60 p-1">
      {tabs.map((t) => (
        <button
          key={t.key}
          onClick={() => onChange(t.key)}
          className={clsx(
            "flex flex-1 items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-semibold transition",
            value === t.key ? "bg-white/10 text-white shadow-sm" : "text-slate-400 hover:text-slate-200"
          )}
        >
          {t.icon}
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------- Spinner ---------------------------- */

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return (
    <span
      className={clsx("inline-block animate-spin rounded-full border-2 border-current border-t-transparent", className)}
      style={{ width: size, height: size }}
    />
  );
}

/* ---------------------------- Progress ---------------------------- */

export function Progress({ value, className }: { value: number; className?: string }) {
  return (
    <div className={clsx("h-1.5 w-full overflow-hidden rounded-full bg-white/10", className)}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-brand-600 to-brand-300 transition-all duration-300"
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  );
}

/* ---------------------------- Empty ---------------------------- */

export function Empty({
  icon,
  title,
  desc,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  desc?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/12 bg-white/[0.02] px-6 py-14 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-brand-500/10 text-brand-300">{icon}</div>
      <h3 className="text-base font-semibold text-white">{title}</h3>
      {desc && <p className="mt-1.5 max-w-sm text-sm text-slate-400">{desc}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
