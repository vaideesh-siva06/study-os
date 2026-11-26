"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useConfirm } from "@/components/ConfirmModal";
import Link from "next/link";
import { api, apiError } from "@/lib/api";
import MaterialRows from "@/components/MaterialRows";
import type { MaterialItem } from "@/lib/format";
import { fromDrop, fromFileList, type Picked } from "@/lib/pick-files";
import { FiUploadCloud, FiFolder, FiBook, FiLayers, FiCheckSquare } from "react-icons/fi";
import PageHeader from "@/components/PageHeader";
import { Reveal, Stagger } from "../../components/motion";

const templates = [
  { name: "Study Guide", icon: FiBook, tone: "bg-sky", href: "/dashboard/guides" },
  { name: "Flashcards", icon: FiLayers, tone: "bg-lemon", href: "/dashboard/flashcards" },
  { name: "Practice Quiz", icon: FiCheckSquare, tone: "bg-mint", href: "/dashboard/quizzes" },
];

const RECENT_LIMIT = 5;

export default function MaterialsPage() {
  const [ask, confirmModal] = useConfirm();
  const [files, setFiles] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState("");

  const load = useCallback(
    () =>
      api
        .get("/materials")
        .then(({ data }) => setFiles(data.materials))
        .catch((e) => setError(apiError(e, "Could not load materials")))
        .finally(() => setLoading(false)),
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const BATCH = 5; // files per request, so big folders show progress and each request stays short
  const MAX_FILES = 300;

  const upload = async (picked: Picked[]) => {
    if (!picked.length) return;
    if (picked.length > MAX_FILES) {
      setError(`That's ${picked.length} files. Please upload at most ${MAX_FILES} at a time.`);
      return;
    }
    setUploading(true);
    setError("");
    const skipped: string[] = [];
    try {
      for (let i = 0; i < picked.length; i += BATCH) {
        setProgress(`Uploading ${Math.min(i + BATCH, picked.length)} of ${picked.length}…`);
        const body = new FormData();
        picked.slice(i, i + BATCH).forEach(({ file, folder }) => {
          body.append("files", file);
          body.append("folders", folder);
        });
        // Each file is also embedded for the tutor, so allow plenty of time per batch.
        const { data } = await api.post("/materials", body, { headers: { "Content-Type": undefined }, timeout: 300000 });
        skipped.push(...(data.skipped ?? []));
        await load(); // show files as they arrive
      }
      if (skipped.length) setError(`${skipped.length} file${skipped.length === 1 ? " was" : "s were"} skipped (over 25 MB): ${skipped.slice(0, 3).join(", ")}${skipped.length > 3 ? "…" : ""}`);
    } catch (e) {
      setError(apiError(e, "Upload failed"));
    } finally {
      setUploading(false);
      setProgress("");
      if (input.current) input.current.value = "";
      if (folderInput.current) folderInput.current.value = "";
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (uploading) return;
    // Handles files and whole folders (walks them recursively); must start inside the event handler.
    fromDrop(e.dataTransfer).then(upload).catch(() => setError("Couldn't read the dropped items."));
  };

  const rename = async (id: string, name: string) => {
    try {
      const { data } = await api.patch(`/materials/${id}`, { name });
      setFiles((f) => f.map((x) => (x.id === id ? { ...x, name: data.material.name } : x)));
    } catch (e) {
      setError(apiError(e, "Rename failed"));
    }
  };

  const remove = async (id: string) => {
    if (!(await ask("Delete this file?"))) return;
    try {
      await api.delete(`/materials/${id}`);
      setFiles((f) => f.filter((x) => x.id !== id));
    } catch (e) {
      setError(apiError(e, "Delete failed"));
    }
  };

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      {confirmModal}
      <div className="mx-auto max-w-5xl space-y-8">
        <PageHeader title="Study Materials" subtitle="Upload or create study materials to get started." />

        <Reveal variant="up" delay={100} className="grid items-stretch gap-4 sm:grid-cols-[1fr_16rem]">
          <input ref={input} type="file" multiple hidden onChange={(e) => e.target.files && upload(fromFileList(e.target.files))} />
          {/* webkitdirectory lets the user pick a whole folder (works in Chrome, Edge, Safari and Firefox) */}
          <input ref={folderInput} type="file" hidden {...{ webkitdirectory: "", directory: "" }} onChange={(e) => e.target.files && upload(fromFileList(e.target.files))} />

          <button type="button" onClick={() => input.current?.click()} disabled={uploading}
            onDragOver={(e) => { e.preventDefault(); if (!uploading) setDragging(true); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
            onDrop={onDrop}
            className={`group cursor-pointer rounded-3xl border-2 border-dashed border-ink p-8 text-center shadow-[6px_6px_0_var(--color-ink)] transition hover:-translate-y-1 hover:bg-lemon/40 ${dragging ? "-translate-y-1 bg-lemon/60" : "bg-white"}`}>
            <FiUploadCloud className="mx-auto size-10 transition group-hover:-translate-y-1" />
            <p className="mt-3 font-serif text-xl font-black">{uploading ? progress || "Uploading…" : dragging ? "Drop to upload" : "Upload files"}</p>
            <p className="font-mono text-xs text-ink/55">Click, or drag & drop files or folders</p>
          </button>

          <button type="button" onClick={() => folderInput.current?.click()} disabled={uploading}
            onDragOver={(e) => { e.preventDefault(); if (!uploading) setDragging(true); }}
            onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false); }}
            onDrop={onDrop}
            className="group flex cursor-pointer flex-col items-center justify-center rounded-3xl border-2 border-ink bg-white p-6 text-center shadow-[6px_6px_0_var(--color-ink)] transition hover:-translate-y-1 hover:bg-sky/40 disabled:opacity-60">
            <FiFolder className="size-9 transition group-hover:-translate-y-1" />
            <p className="mt-2 font-serif text-lg font-black">Upload a folder</p>
            <p className="font-mono text-xs text-ink/55">e.g. a unit of slides</p>
          </button>
        </Reveal>

        <section>
          <Reveal variant="up"><h2 className="font-mono text-xs font-bold uppercase tracking-widest text-ink/60">Or start with a template</h2></Reveal>
          <Stagger step={100} variant="pop" className="mt-4 grid gap-4 sm:grid-cols-3">
            {templates.map((t) => (
              <Link key={t.name} href={t.href} className="flex w-full cursor-pointer flex-col items-center gap-3 rounded-2xl border-2 border-ink bg-white p-5 font-bold shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-1 hover:shadow-[4px_8px_0_var(--color-ink)]">
                <span className={`grid size-12 place-items-center rounded-xl border-2 border-ink ${t.tone}`}><t.icon className="size-5" /></span>
                {t.name}
              </Link>
            ))}
          </Stagger>
        </section>

        <section>
          <Reveal variant="up" className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-black">Your materials</h2>
            {files.length > RECENT_LIMIT && (
              <Link href="/dashboard/materials/all" className="font-mono text-xs font-bold uppercase text-indigo hover:underline">View all ({files.length}) →</Link>
            )}
          </Reveal>
          {error && <p role="alert" className="mt-3 rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{error}</p>}
          {loading ? (
            <p className="mt-4 font-mono text-xs text-ink/55">Loading…</p>
          ) : files.length === 0 ? (
            <p className="mt-4 rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-ink/60">No materials yet — upload a file to get started.</p>
          ) : (
            <div className="mt-4"><MaterialRows files={files.slice(0, RECENT_LIMIT)} onDelete={remove} onRename={rename} /></div>
          )}
        </section>
      </div>
    </main>
  );
}
