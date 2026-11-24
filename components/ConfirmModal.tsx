"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

type Opts = { title?: string; message: ReactNode; confirmLabel?: string };

/**
 * Promise-based replacement for window.confirm().
 *   const [ask, confirmModal] = useConfirm();
 *   if (!(await ask({ message: "Delete this file?" }))) return;
 * Render `{confirmModal}` once in the component's JSX.
 */
export function useConfirm(): [(o: Opts | string) => Promise<boolean>, ReactNode] {
  const [opts, setOpts] = useState<Opts | null>(null);
  const resolver = useRef<((v: boolean) => void) | null>(null);

  const ask = useCallback((o: Opts | string) => {
    setOpts(typeof o === "string" ? { message: o } : o);
    return new Promise<boolean>((res) => { resolver.current = res; });
  }, []);

  const close = useCallback((v: boolean) => {
    resolver.current?.(v);
    resolver.current = null;
    setOpts(null);
  }, []);

  useEffect(() => {
    if (!opts) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [opts, close]);

  const modal = opts && (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink/50 p-4"
      onMouseDown={(e) => e.target === e.currentTarget && close(false)}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="w-full max-w-sm rounded-2xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]"
      >
        <h2 id="confirm-title" className="text-xl font-bold">{opts.title ?? "Are you sure?"}</h2>
        <p className="mt-2 text-sm">{opts.message}</p>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            autoFocus
            onClick={() => close(false)}
            className="cursor-pointer rounded-xl border-2 border-ink bg-white px-4 py-2 text-sm font-bold transition hover:-translate-y-0.5"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => close(true)}
            className="cursor-pointer rounded-xl border-2 border-ink bg-coral px-4 py-2 text-sm font-bold transition hover:-translate-y-0.5"
          >
            {opts.confirmLabel ?? "Delete"}
          </button>
        </div>
      </div>
    </div>
  );

  return [ask, modal];
}
