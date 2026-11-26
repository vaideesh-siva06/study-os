"use client";

import { useEffect, useRef, useState } from "react";
import { FiCheck, FiChevronDown, FiFolder, FiMinus } from "react-icons/fi";
import { api } from "@/lib/api";
import type { MaterialItem } from "@/lib/format";

/** Multi-select dropdown of the user's uploaded files and folders. Picking a folder selects every file in it (subfolders too). An empty selection means "use all files". */
export default function FilePicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const [files, setFiles] = useState<MaterialItem[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api.get("/materials").then(({ data }) => setFiles(data.materials)).catch(() => {});
  }, []);

  // Every distinct folder path (plus its parents) with the ids of the files inside it, subfolders included.
  const folders = (() => {
    const map = new Map<string, string[]>();
    for (const f of files) {
      if (!f.folder) continue;
      const parts = f.folder.split("/");
      for (let i = 1; i <= parts.length; i++) {
        const path = parts.slice(0, i).join("/");
        map.set(path, [...(map.get(path) ?? []), f.id]);
      }
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  })();

  const toggleFolder = (ids: string[], all: boolean) =>
    onChange(all ? value.filter((x) => !ids.includes(x)) : [...new Set([...value, ...ids])]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border-2 border-ink bg-white px-4 py-2.5 text-left text-sm font-bold shadow-[3px_3px_0_var(--color-ink)]"
      >
        <span className="truncate">{value.length === 0 ? "Using all my files" : `${value.length} file${value.length === 1 ? "" : "s"} selected`}</span>
        <FiChevronDown aria-hidden className={`shrink-0 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute z-20 mt-2 w-full overflow-hidden rounded-xl border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)]">
          <div className="flex items-center justify-between border-b-2 border-ink/15 px-4 py-2 font-mono text-[11px] font-bold uppercase">
            <button type="button" onClick={() => onChange(files.map((f) => f.id))} className="cursor-pointer text-indigo hover:underline">Select all</button>
            <button type="button" onClick={() => onChange([])} className="cursor-pointer text-indigo hover:underline">Use all files</button>
          </div>
          {files.length === 0 ? (
            <p className="px-4 py-3 text-sm text-ink/60">No uploaded files yet — add some in Materials.</p>
          ) : (
            <ul role="listbox" aria-multiselectable className="max-h-64 overflow-y-auto">
              {folders.map(([path, ids]) => {
                const count = ids.filter((id) => value.includes(id)).length;
                const all = count === ids.length;
                const depth = path.split("/").length - 1;
                return (
                  <li key={`folder:${path}`} role="option" aria-selected={all}>
                    <button
                      type="button"
                      onClick={() => toggleFolder(ids, all)}
                      style={{ paddingLeft: `${1 + depth}rem` }}
                      className="flex w-full cursor-pointer items-center gap-3 bg-sky/20 py-2 pr-4 text-left text-sm font-bold hover:bg-lemon/40"
                    >
                      <span className={`grid size-5 shrink-0 place-items-center rounded border-2 border-ink ${count ? "bg-indigo text-white" : "bg-white"}`}>
                        {all ? <FiCheck className="size-3" /> : count > 0 && <FiMinus className="size-3" />}
                      </span>
                      <FiFolder aria-hidden className="shrink-0" />
                      <span className="min-w-0 flex-1 truncate">{path.split("/").pop()}</span>
                      <span className="font-mono text-[11px] font-normal text-ink/55">{ids.length} file{ids.length === 1 ? "" : "s"}</span>
                    </button>
                  </li>
                );
              })}
              {files.map((f) => {
                const on = value.includes(f.id);
                return (
                  <li key={f.id} role="option" aria-selected={on}>
                    <button
                      type="button"
                      onClick={() => onChange(on ? value.filter((x) => x !== f.id) : [...value, f.id])}
                      className="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left text-sm hover:bg-lemon/40"
                    >
                      <span className={`grid size-5 shrink-0 place-items-center rounded border-2 border-ink ${on ? "bg-indigo text-white" : "bg-white"}`}>{on && <FiCheck className="size-3" />}</span>
                      <span className="min-w-0 flex-1 truncate">{f.name}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
