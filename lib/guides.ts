import { addDoc, collection, deleteDoc, deleteField, doc, getDocs, orderBy, query, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";
import { fenceLang } from "@/lib/studygen";

/**
 * Study guides live at users/{uid}/studyGuides/{guideId}: one full guide as a single text `content`.
 * The user's highlights + notes live in users/{uid}/studyGuides/{guideId}/annotations/{id}.
 */
export type GuideData = { title: string; content: string; sources: string[] };
export type SavedGuide = GuideData & { id: string; folderId?: string };
export type GuideFolder = { id: string; name: string };

/** A highlighted range of one block of the guide (see parseGuide), with an optional note. */
export type Annotation = { id: string; block: number; start: number; end: number; text: string; note: string };

// ── Parsing: the guide text is split into blocks; annotations anchor to (block index, character range) ──
export type Block = { type: "h" | "li" | "p" | "code"; text: string; lang?: string; bold?: [number, number][] }; // text has **bold** markers removed; bold = ranges in text

/** Splits a line into plain text plus the ranges that were wrapped in **double asterisks**. */
function withBold(raw: string): { text: string; bold?: [number, number][] } {
  const bold: [number, number][] = [];
  let text = "";
  let last = 0;
  for (const m of raw.matchAll(/\*\*([^*\n]+?)\*\*/g)) {
    text += raw.slice(last, m.index);
    bold.push([text.length, text.length + m[1].length]);
    text += m[1];
    last = m.index! + m[0].length;
  }
  text += raw.slice(last);
  return bold.length ? { text, bold } : { text };
}

export function parseGuide(content: string): Block[] {
  const blocks: Block[] = [];
  let code: { lang: string; lines: string[] } | null = null; // inside a ``` fence
  for (const raw of content.split("\n")) {
    const fenceLanguage = fenceLang(raw);
    if (code) {
      if (fenceLanguage !== null) { blocks.push({ type: "code", text: code.lines.join("\n"), lang: code.lang || undefined }); code = null; }
      else code.lines.push(raw);
      continue;
    }
    if (fenceLanguage !== null) { code = { lang: fenceLanguage, lines: [] }; continue; }
    const line = raw.trim();
    if (!line) continue;
    if (/^#{1,6}\s+/.test(line)) blocks.push({ type: "h", ...withBold(line.replace(/^#{1,6}\s+/, "")) });
    else if (/^[-*•]\s+/.test(line)) blocks.push({ type: "li", ...withBold(line.replace(/^[-*•]\s+/, "")) });
    else blocks.push({ type: "p", ...withBold(line) });
  }
  if (code) blocks.push({ type: "code", text: code.lines.join("\n"), lang: code.lang || undefined }); // unterminated fence
  return blocks;
}

// Guides saved before the single-document format had sections; convert them so they still open.
type LegacyGuide = {
  title: string; content?: string; sources?: string[]; overview?: string;
  sections?: { heading: string; points: string[] }[];
  keyTerms?: { term: string; definition: string }[];
  reviewQuestions?: string[];
};
function toContent(d: LegacyGuide) {
  if (typeof d.content === "string") return d.content;
  return [
    d.overview ?? "",
    ...(d.sections ?? []).map((s) => `## ${s.heading}\n${s.points.map((p) => `- ${p}`).join("\n")}`),
    d.keyTerms?.length ? `## Key terms\n${d.keyTerms.map((t) => `- ${t.term}: ${t.definition}`).join("\n")}` : "",
    d.reviewQuestions?.length ? `## Test yourself\n${d.reviewQuestions.map((q) => `- ${q}`).join("\n")}` : "",
  ].filter(Boolean).join("\n\n");
}

async function guidesRef() {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error("Not signed in to Firebase. Please log out and log back in.");
  return collection(db, "users", auth.currentUser.uid, "studyGuides");
}

export async function listGuides(): Promise<SavedGuide[]> {
  const snap = await getDocs(query(await guidesRef(), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => {
    const x = d.data() as LegacyGuide;
    return { id: d.id, title: x.title, content: toContent(x), sources: x.sources ?? [], folderId: (d.data().folderId as string | undefined) || undefined };
  });
}

export async function saveGuide(guide: GuideData, folderId?: string): Promise<SavedGuide> {
  const ref = await addDoc(await guidesRef(), { ...guide, createdAt: serverTimestamp(), ...(folderId ? { folderId } : {}) });
  return { id: ref.id, ...guide, folderId };
}

/** Replace a guide's text (manual edit). */
export async function updateGuideContent(id: string, content: string) {
  await updateDoc(doc(await guidesRef(), id), { content });
}

/**
 * After a manual edit, highlights are re-attached by finding their quoted text in the new blocks (nearest to where they were,
 * preferring the same block). Highlights whose text no longer exists, or that now overlap another, are returned in `removed`.
 */
export function reanchorAnnotations(notes: Annotation[], blocks: Block[]): { kept: Annotation[]; removed: Annotation[] } {
  const kept: Annotation[] = [];
  const removed: Annotation[] = [];
  for (const n of [...notes].sort((a, b) => a.block - b.block || a.start - b.start)) {
    let best: { block: number; start: number; dist: number } | null = null;
    blocks.forEach((b, i) => {
      if (b.type === "code") return; // highlights never attach to code
      for (let at = b.text.indexOf(n.text); at >= 0; at = b.text.indexOf(n.text, at + 1)) {
        const dist = Math.abs(i - n.block) * 100000 + Math.abs(at - n.start);
        if (!best || dist < best.dist) best = { block: i, start: at, dist };
      }
    });
    const hit = best as { block: number; start: number } | null;
    if (!hit || !n.text.trim() || kept.some((k) => k.block === hit.block && hit.start < k.end && hit.start + n.text.length > k.start)) removed.push(n);
    else kept.push({ ...n, block: hit.block, start: hit.start, end: hit.start + n.text.length });
  }
  return { kept, removed };
}

/** Persists the result of reanchorAnnotations: updates moved highlights and deletes the removed ones. */
export async function applyReanchor(guideId: string, before: Annotation[], kept: Annotation[], removed: Annotation[]) {
  const col = await annotationsRef(guideId);
  const batch = writeBatch(db);
  kept.forEach((k) => {
    const o = before.find((x) => x.id === k.id);
    if (o && (o.block !== k.block || o.start !== k.start || o.end !== k.end)) batch.update(doc(col, k.id), { block: k.block, start: k.start, end: k.end });
  });
  removed.forEach((r) => batch.delete(doc(col, r.id)));
  await batch.commit();
}

/** Change a guide's title. */
export async function renameGuide(id: string, title: string) {
  await updateDoc(doc(await guidesRef(), id), { title });
}

/** Deletes the guide and all of its annotations (subcollections aren't removed automatically). */
export async function deleteGuide(id: string) {
  const guides = await guidesRef();
  const notes = await getDocs(collection(doc(guides, id), "annotations"));
  const batch = writeBatch(db);
  notes.docs.forEach((n) => batch.delete(n.ref));
  batch.delete(doc(guides, id));
  await batch.commit();
}

// ── Folders: users/{uid}/guideFolders/{folderId}. A guide belongs to a folder via its `folderId` field. ──
async function foldersRef() {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error("Not signed in to Firebase. Please log out and log back in.");
  return collection(db, "users", auth.currentUser.uid, "guideFolders");
}

export async function listGuideFolders(): Promise<GuideFolder[]> {
  const snap = await getDocs(query(await foldersRef(), orderBy("createdAt", "asc")));
  return snap.docs.map((d) => ({ id: d.id, name: d.data().name }));
}

export async function createGuideFolder(name: string): Promise<GuideFolder> {
  const ref = await addDoc(await foldersRef(), { name, createdAt: serverTimestamp() });
  return { id: ref.id, name };
}

/** Deletes the folder only; its guides move back to "Unfiled" (they are not deleted). */
export async function deleteGuideFolder(id: string, guideIds: string[]) {
  const guides = await guidesRef();
  const batch = writeBatch(db);
  guideIds.forEach((gid) => batch.update(doc(guides, gid), { folderId: deleteField() }));
  batch.delete(doc(await foldersRef(), id));
  await batch.commit();
}

/** Move a guide into a folder, or pass null to make it unfiled. */
export async function moveGuide(guideId: string, folderId: string | null) {
  await updateDoc(doc(await guidesRef(), guideId), { folderId: folderId ?? deleteField() });
}

// ── Annotations ──
async function annotationsRef(guideId: string) {
  return collection(doc(await guidesRef(), guideId), "annotations");
}

export async function listAnnotations(guideId: string): Promise<Annotation[]> {
  const snap = await getDocs(query(await annotationsRef(guideId), orderBy("createdAt", "asc")));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Annotation, "id">) }));
}

export async function addAnnotation(guideId: string, a: Omit<Annotation, "id">): Promise<Annotation> {
  const ref = await addDoc(await annotationsRef(guideId), { ...a, createdAt: serverTimestamp() });
  return { id: ref.id, ...a };
}

export async function updateAnnotationNote(guideId: string, id: string, note: string) {
  await updateDoc(doc(await annotationsRef(guideId), id), { note });
}

export async function deleteAnnotation(guideId: string, id: string) {
  await deleteDoc(doc(await annotationsRef(guideId), id));
}
