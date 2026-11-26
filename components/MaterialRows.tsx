"use client";

import { useState } from "react";
import Link from "next/link";
import { FiFileText, FiEdit2, FiFolder, FiTrash2 } from "react-icons/fi";
import RenameInput from "@/components/RenameInput";
import { formatDate, formatSize, type MaterialItem } from "@/lib/format";

const tones = ["bg-coral/70", "bg-sky", "bg-lemon", "bg-mint"];

export default function MaterialRows({ files, onDelete, onRename }: { files: MaterialItem[]; onDelete: (id: string) => void; onRename: (id: string, name: string) => void }) {
  const [editing, setEditing] = useState<string | null>(null);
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
              <p className="font-mono text-[11px] text-ink/55">Added {formatDate(f.addedAt)} · {formatSize(f.size)} · {f.chunks ? `Tutor-ready (${f.chunks} chunks)` : "Not searchable by tutor"}</p>
            </div>
          </Link>
          )}
          <button type="button" onClick={() => setEditing(f.id)} aria-label={`Rename ${f.name}`} className="cursor-pointer rounded-lg p-2 hover:bg-lemon/50"><FiEdit2 /></button>
          <button type="button" onClick={() => onDelete(f.id)} aria-label={`Delete ${f.name}`} className="mr-3 cursor-pointer rounded-lg p-2 hover:bg-coral/30"><FiTrash2 /></button>
        </li>
      ))}
    </ul>
  );
}
