import { addDoc, collection, deleteDoc, deleteField, doc, getDocs, orderBy, query, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";

/** Flashcard sets live in Firestore at users/{uid}/flashcardSets/{setId} (see firestore.rules). */
export type Card = { q: string; a: string; source?: string };
export type FlashSet = { id: string; title: string; cards: Card[]; folderId?: string };
export type Folder = { id: string; name: string };

async function setsRef() {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error("Not signed in to Firebase. Please log out and log back in.");
  return collection(db, "users", auth.currentUser.uid, "flashcardSets");
}

export async function listSets(): Promise<FlashSet[]> {
  const snap = await getDocs(query(await setsRef(), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, title: d.data().title, cards: d.data().cards, folderId: d.data().folderId || undefined }));
}

export async function saveSet(set: { title: string; cards: Card[] }, folderId?: string): Promise<FlashSet> {
  // Firestore rejects `undefined`, so drop empty sources.
  const cards = set.cards.map((c) => ({ q: c.q, a: c.a, ...(c.source ? { source: c.source } : {}) }));
  const ref = await addDoc(await setsRef(), { title: set.title, cards, createdAt: serverTimestamp(), ...(folderId ? { folderId } : {}) });
  return { id: ref.id, title: set.title, cards, folderId };
}

export async function deleteSet(id: string) {
  await deleteDoc(doc(await setsRef(), id));
}

// ── Folders: users/{uid}/flashcardFolders/{folderId}. A set belongs to a folder via its `folderId` field. ──
async function foldersRef() {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error("Not signed in to Firebase. Please log out and log back in.");
  return collection(db, "users", auth.currentUser.uid, "flashcardFolders");
}

export async function listFolders(): Promise<Folder[]> {
  const snap = await getDocs(query(await foldersRef(), orderBy("createdAt", "asc")));
  return snap.docs.map((d) => ({ id: d.id, name: d.data().name }));
}

export async function createFolder(name: string): Promise<Folder> {
  const ref = await addDoc(await foldersRef(), { name, createdAt: serverTimestamp() });
  return { id: ref.id, name };
}

/** Deletes the folder only; its sets move back to "Unfiled" (they are not deleted). */
export async function deleteFolder(id: string, setIds: string[]) {
  const sets = await setsRef();
  const batch = writeBatch(db);
  setIds.forEach((sid) => batch.update(doc(sets, sid), { folderId: deleteField() }));
  batch.delete(doc(await foldersRef(), id));
  await batch.commit();
}

/** Move a set into a folder, or pass null to make it unfiled. */
export async function moveSet(setId: string, folderId: string | null) {
  await updateDoc(doc(await setsRef(), setId), { folderId: folderId ?? deleteField() });
}
