"use client";

import { useEffect, useMemo, useState } from "react";
import { useConfirm } from "@/components/ConfirmModal";
import Link from "next/link";
import { FiArrowLeft, FiFile, FiFolder, FiInbox, FiSearch, FiTrash2, FiX } from "react-icons/fi";
import PageHeader from "@/components/PageHeader";
import MaterialRows from "@/components/MaterialRows";
import { api, apiError } from "@/lib/api";
import type { MaterialItem } from "@/lib/format";

type View = { kind: "all" } | { kind: "unfiled" } | { kind: "folder"; path: string };

/** A file belongs to a folder when its path equals it or sits below it ("Unit 3" contains "Unit 3/Slides"). */
const inFolder = (f: MaterialItem, path: string) => f.folder === path || Boolean(f.folder?.startsWith(path + "/"));

export default function AllMaterialsPage() {
  const [ask, confirmModal] = useConfirm();
  const [files, setFiles] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [view, setView] = useState<View>({ kind: "all" });
  const [deleting, setDeleting] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    api
      .get("/materials")
      .then(({ data }) => setFiles(data.materials))
      .catch((e) => setError(apiError(e, "Could not load materials")))
      .finally(() => setLoading(false));
  }, []);

  // Every folder path that exists, plus every parent of it, sorted so children follow their parent.
  const folders = useMemo(() => {
    const paths = new Set<string>();
    for (const f of files) {
      if (!f.folder) continue;
      const parts = f.folder.split("/").filter(Boolean);
      parts.forEach((_, i) => paths.add(parts.slice(0, i + 1).join("/")));
    }
    return [...paths].sort((a, b) => a.localeCompare(b)).map((path) => ({ path, name: path.split("/").pop()!, depth: path.split("/").length - 1, count: files.filter((f) => inFolder(f, path)).length }));
  }, [files]);

  const unfiledCount = files.filter((f) => !f.folder).length;
  const inView = files.filter((f) => (view.kind === "all" ? true : view.kind === "unfiled" ? !f.folder : inFolder(f, view.path)));
  // Search matches the file name or its folder; every word typed must match (so "unit 3 slides" finds "Unit 3/Slides/week1.pdf").
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const searching = words.length > 0;
  const visible = searching ? inView.filter((f) => { const hay = `${f.name} ${f.folder ?? ""}`.toLowerCase(); return words.every((w) => hay.includes(w)); }) : inView;
  const title = view.kind === "all" ? "All materials" : view.kind === "unfiled" ? "Unfiled" : view.path.split("/").pop()!;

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

  /** Deletes a folder together with every file inside it (including subfolders) in one request. */
  const removeFolder = async (path: string) => {
    const doomed = files.filter((f) => inFolder(f, path));
    if (!doomed.length || deleting) return;
    if (!(await ask(`Delete the folder "${path}" and its ${doomed.length} file${doomed.length === 1 ? "" : "s"}? This can't be undone.`))) return;
    setDeleting(true);
    setError("");
    try {
      const { data } = await api.delete("/materials", { data: { ids: doomed.map((f) => f.id) }, timeout: 120000 });
      const gone = new Set<string>(data.deleted);
      setFiles((f) => f.filter((x) => !gone.has(x.id)));
      if (gone.size < doomed.length) setError(`${doomed.length - gone.size} file${doomed.length - gone.size === 1 ? "" : "s"} couldn't be deleted.`);
      if (view.kind === "folder" && (view.path === path || view.path.startsWith(path + "/"))) setView({ kind: "all" });
    } catch (e) {
      setError(apiError(e, "Couldn't delete the folder"));
    } finally {
      setDeleting(false);
    }
  };

  const item = (active: boolean) =>
    `flex min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-bold transition ${active ? "bg-lemon" : "hover:bg-paper"}`;

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      {confirmModal}
      <div className="mx-auto max-w-6xl space-y-6">
        <Link href="/dashboard/materials" className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase text-indigo hover:underline">
          <FiArrowLeft /> Back to materials
        </Link>
        <PageHeader title={title} subtitle={loading ? "Loading…" : searching ? `${visible.length} of ${inView.length} file${inView.length === 1 ? "" : "s"} match “${search.trim()}”` : `${visible.length} file${visible.length === 1 ? "" : "s"}${view.kind === "folder" ? ` in ${view.path}` : ""}`} />
        {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{error}</p>}

        <form role="search" onSubmit={(e) => e.preventDefault()} className="flex items-center gap-2 rounded-2xl border-2 border-ink bg-white px-3 py-1 shadow-[4px_4px_0_var(--color-ink)] focus-within:shadow-[4px_4px_0_var(--color-indigo)]">
          <FiSearch aria-hidden className="shrink-0 text-ink/55" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setSearch("")}
            placeholder={view.kind === "folder" ? `Search in ${view.path.split("/").pop()}…` : "Search your materials by file or folder name…"}
            aria-label="Search materials"
            className="min-w-0 flex-1 bg-transparent px-1 py-2 outline-none placeholder:text-ink/40 [&::-webkit-search-cancel-button]:hidden"
          />
          {searching && (
            <button type="button" onClick={() => setSearch("")} aria-label="Clear search" className="grid size-7 cursor-pointer place-items-center rounded-full hover:bg-ink/10"><FiX /></button>
          )}
        </form>
        {searching && view.kind !== "all" && (
          <p className="-mt-3 font-mono text-xs text-ink/60">
            Searching in {view.kind === "unfiled" ? "Unfiled" : view.path}. <button type="button" onClick={() => setView({ kind: "all" })} className="cursor-pointer font-bold text-indigo hover:underline">Search all files</button>
          </p>
        )}

        <div className="grid gap-6 md:grid-cols-[16rem_1fr]">
          {/* Sidebar: pick a folder, or delete a whole folder at once */}
          <aside aria-label="Folders" className="h-fit rounded-3xl border-2 border-ink bg-white p-3 shadow-[4px_4px_0_var(--color-ink)] md:sticky md:top-6">
            <p className="px-3 pb-2 pt-1 font-mono text-[11px] font-bold uppercase tracking-widest text-ink/55">Folders</p>
            <ul className="space-y-1">
              <li className="flex items-center">
                <button type="button" onClick={() => setView({ kind: "all" })} aria-current={view.kind === "all"} className={item(view.kind === "all")}>
                  <FiFile aria-hidden className="shrink-0" /> <span className="flex-1 truncate">All files</span>
                  <span className="font-mono text-xs font-normal text-ink/55">{files.length}</span>
                </button>
              </li>
              {unfiledCount > 0 && folders.length > 0 && (
                <li className="flex items-center">
                  <button type="button" onClick={() => setView({ kind: "unfiled" })} aria-current={view.kind === "unfiled"} className={item(view.kind === "unfiled")}>
                    <FiInbox aria-hidden className="shrink-0" /> <span className="flex-1 truncate">Unfiled</span>
                    <span className="font-mono text-xs font-normal text-ink/55">{unfiledCount}</span>
                  </button>
                </li>
              )}
              {folders.map((f) => {
                const active = view.kind === "folder" && view.path === f.path;
                return (
                  <li key={f.path} className="group flex items-center" style={{ paddingLeft: `${f.depth * 14}px` }}>
                    <button type="button" onClick={() => setView({ kind: "folder", path: f.path })} aria-current={active} title={f.path} className={item(active)}>
                      <FiFolder aria-hidden className="shrink-0 text-indigo" /> <span className="flex-1 truncate">{f.name}</span>
                      <span className="font-mono text-xs font-normal text-ink/55">{f.count}</span>
                    </button>
                    <button type="button" onClick={() => removeFolder(f.path)} disabled={deleting} aria-label={`Delete folder ${f.path} and its ${f.count} files`} title="Delete folder and its files" className="cursor-pointer rounded-lg p-2 text-ink/45 transition hover:bg-coral/30 hover:text-ink focus-visible:text-ink disabled:cursor-wait disabled:opacity-50 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100">
                      <FiTrash2 />
                    </button>
                  </li>
                );
              })}
            </ul>
            {!loading && folders.length === 0 && <p className="px-3 py-2 text-xs text-ink/55">No folders yet. Upload a folder and it will show up here.</p>}
          </aside>

          <section className="min-w-0 space-y-4">
            {view.kind === "folder" && !searching && visible.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ink/5 px-4 py-2 text-sm">
                <span className="flex items-center gap-2 font-bold"><FiFolder aria-hidden /> {view.path}</span>
                <button type="button" onClick={() => removeFolder(view.path)} disabled={deleting} className="flex cursor-pointer items-center gap-1.5 font-mono text-xs font-bold uppercase text-coral hover:underline disabled:cursor-wait disabled:opacity-50">
                  <FiTrash2 aria-hidden /> {deleting ? "Deleting…" : `Delete folder (${visible.length})`}
                </button>
              </div>
            )}
            {!loading && visible.length === 0 ? (
              <p className="rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-ink/60">{files.length === 0 ? "No materials yet." : searching ? `No files match “${search.trim()}”.` : "No files here."}</p>
            ) : (
              <MaterialRows files={visible} onDelete={remove} onRename={rename} />
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
