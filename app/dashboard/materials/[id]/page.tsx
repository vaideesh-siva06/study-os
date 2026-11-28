"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { FiArrowLeft, FiDownload } from "react-icons/fi";
import { api, apiError } from "@/lib/api";
import PptxPreview from "@/components/PptxPreview";
import { formatDate, formatSize, type MaterialItem } from "@/lib/format";

export default function MaterialPreviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [m, setM] = useState<MaterialItem | null>(null);
  const [error, setError] = useState("");
  const src = `/api/materials/${id}`;

  useEffect(() => {
    api
      .get(`/materials/${id}?meta=1`)
      .then(({ data }) => setM(data.material))
      .catch((e) => setError(apiError(e, "Could not load file")));
  }, [id]);

  const isPptx = Boolean(m && (/\.pptx$/i.test(m.name) || m.type === "application/vnd.openxmlformats-officedocument.presentationml.presentation"));
  const isLegacyPpt = Boolean(m && !isPptx && (/\.ppt$/i.test(m.name) || m.type === "application/vnd.ms-powerpoint"));
  const previewable = m && (m.type === "application/pdf" || m.type.startsWith("image/") || m.type.startsWith("text/"));

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      <div className="mx-auto max-w-5xl space-y-5">
        <Link href="/dashboard/materials" className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase text-indigo hover:underline">
          <FiArrowLeft /> Back to materials
        </Link>

        {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{error}</p>}

        {m && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h1 className="truncate font-serif text-2xl font-black md:text-3xl">{m.name}</h1>
                <p className="font-mono text-xs text-ink/55">Added {formatDate(m.addedAt)} · {formatSize(m.size)} · {m.type}</p>
              </div>
              <a href={src} download={m.name} className="flex items-center gap-2 rounded-xl border-2 border-ink bg-white px-4 py-2 text-sm font-bold shadow-[3px_3px_0_var(--color-ink)]">
                <FiDownload /> Download
              </a>
            </div>

            {isPptx ? (
              <PptxPreview key={id} src={src} />
            ) : isLegacyPpt ? (
              <p className="rounded-2xl border-2 border-dashed border-ink/40 p-8 text-center text-ink/60">Old PowerPoint (.ppt) files can't be previewed here. Save it as .pptx in PowerPoint, or use Download.</p>
            ) : previewable ? (
              <iframe src={src} title={m.name} className="h-[75vh] w-full rounded-2xl border-2 border-ink bg-white shadow-[6px_6px_0_var(--color-ink)]" />
            ) : (
              <p className="rounded-2xl border-2 border-dashed border-ink/40 p-8 text-center text-ink/60">No preview available for this file type. Use Download to open it.</p>
            )}
          </>
        )}
      </div>
    </main>
  );
}
