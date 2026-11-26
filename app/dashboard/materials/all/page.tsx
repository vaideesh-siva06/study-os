"use client";

import { useEffect, useState } from "react";
import { useConfirm } from "@/components/ConfirmModal";
import Link from "next/link";
import { FiArrowLeft } from "react-icons/fi";
import PageHeader from "@/components/PageHeader";
import MaterialRows from "@/components/MaterialRows";
import { api, apiError } from "@/lib/api";
import type { MaterialItem } from "@/lib/format";

export default function AllMaterialsPage() {
  const [ask, confirmModal] = useConfirm();
  const [files, setFiles] = useState<MaterialItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get("/materials")
      .then(({ data }) => setFiles(data.materials))
      .catch((e) => setError(apiError(e, "Could not load materials")))
      .finally(() => setLoading(false));
  }, []);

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
      <div className="mx-auto max-w-5xl space-y-6">
        <Link href="/dashboard/materials" className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase text-indigo hover:underline">
          <FiArrowLeft /> Back to materials
        </Link>
        <PageHeader title="All materials" subtitle={loading ? "Loading…" : `${files.length} uploaded file${files.length === 1 ? "" : "s"}`} />
        {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{error}</p>}
        {!loading && files.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-ink/60">No materials yet.</p>
        ) : (
          <MaterialRows files={files} onDelete={remove} onRename={rename} />
        )}
      </div>
    </main>
  );
}
