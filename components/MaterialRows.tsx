"use client";

import { useState } from "react";
import Link from "next/link";
import { FiFileText, FiEdit2, FiFolder, FiRefreshCw, FiTrash2 } from "react-icons/fi";
import { api, apiError } from "@/lib/api";
import RenameInput from "@/components/RenameInput";
import { formatDate, formatSize, type MaterialItem } from "@/lib/format";

const tones = ["bg-coral/70", "bg-sky", "bg-lemon", "bg-mint"];

export default function MaterialRows({ files, onDelete, onRename }: { files: MaterialItem[]; onDelete: (id: string) => void; onRename: (id: string, name: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
  // Files the student just re-indexed from this list: chunk counts to show, files being indexed, and the reason an attempt failed.
  const [indexed, setIndexed] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const reindex = async (id: string) => {
    setBusy(id);
    setErrors((e) => ({ ...e, [id]: "" }));
    try {
      const { data } = await api.post("/materials/reindex", { ids: [id] }, { timeout: 300000 });
      const ok = (data.done as { id: string; chunks: number }[]).find((d) => d.id === id);
      const bad = (data.failed as { id: string; error: string }[]).find((d) => d.id === id);
      if (ok?.chunks) setIndexed((s) => ({ ...s, [id]: ok.chunks }));
      else setErrors((e) => ({ ...e, [id]: bad?.error || "Nothing could be extracted from this file to search." }));
    } catch (err) {
      setErrors((e) => ({ ...e, [id]: apiError(err, "Couldn't index this file.") }));
    } finally {
      setBusy(null);
    }
  };
  return (
    <ul className="space-y-3">
      {files.map((f, n) => (
        <li key={f.id} className="flex items-center gap-2 rounded-2xl border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5">
          {editing === f.id ? (
            <RenameInput initial={f.name} label={`New name for ${f.name}`} onSave={(n) => { setEditing(null); onRename(f.id, n); }} onCancel={() => setEditing(null)} />
          ) : (
          <Link href={`/dashboard/materials/${f.id}`} className="flex min-w-0 flex-1 items-center gap-4 p-4">
            <span className={`grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink ${tones[n % tones.length]}`}><FiFileText /></span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{f.name}</p>
              {f.folder && <p className="flex items-center gap-1 truncate font-mono text-[11px] font-bold text-indigo"><FiFolder aria-hidden className="shrink-0" /> {f.folder}</p>}
              <p className="font-mono text-[11px] text-ink/55">Added {formatDate(f.addedAt)} · {formatSize(f.size)} · {(indexed[f.id] ?? f.chunks) ? `Tutor-ready (${indexed[f.id] ?? f.chunks} chunks)` : "Not searchable by tutor"}</p>
              {errors[f.id] && <p role="alert" className="mt-1 break-words rounded-lg bg-coral/30 px-2 py-1 font-mono text-[11px]">{errors[f.id]}</p>}
            </div>
          </Link>
          )}
          {!(indexed[f.id] ?? f.chunks) && <button type="button" onClick={() => reindex(f.id)} disabled={busy === f.id} aria-label={`Make ${f.name} searchable by the tutor`} title="Make searchable by the tutor" className="cursor-pointer rounded-lg p-2 hover:bg-mint/60 disabled:cursor-wait disabled:opacity-60"><FiRefreshCw className={busy === f.id ? "animate-spin" : ""} /></button>}
          <button type="button" onClick={() => setEditing(f.id)} aria-label={`Rename ${f.name}`} className="cursor-pointer rounded-lg p-2 hover:bg-lemon/50"><FiEdit2 /></button>
          <button type="button" onClick={() => onDelete(f.id)} aria-label={`Delete ${f.name}`} className="mr-3 cursor-pointer rounded-lg p-2 hover:bg-coral/30"><FiTrash2 /></button>
        </li>
      ))}
    </ul>
  );
}
