import { addDoc, collection, deleteDoc, deleteField, doc, getDocs, orderBy, query, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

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
export type Block = { type: "h" | "li" | "p"; text: string };

export function parseGuide(content: string): Block[] {
  const blocks: Block[] = [];
  for (const raw of content.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (/^#{1,6}\s+/.test(line)) blocks.push({ type: "h", text: line.replace(/^#{1,6}\s+/, "") });
    else if (/^[-*•]\s+/.test(line)) blocks.push({ type: "li", text: line.replace(/^[-*•]\s+/, "") });
    else blocks.push({ type: "p", text: line });
  }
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
