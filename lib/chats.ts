import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, Timestamp } from "firebase/firestore";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";

/** Tutor chats live in Firestore at users/{uid}/chats/{chatId} (see firestore.rules). */
export type ChatMessage = { role: "user" | "ai"; text: string; images?: string[]; video?: string; model?: string }; // video: id of a rendered explainer (/api/videos/:id)
export type ChatSummary = { id: string; title: string; updatedAt: Date | null };

/** Waits for the SDK to restore its session; throws if the browser SDK isn't signed in. */
async function uid() {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error("Not signed in to Firebase. Please log out and log back in.");
  return auth.currentUser.uid;
}

const chatsRef = (u: string) => collection(db, "users", u, "chats");

export async function listChats(): Promise<ChatSummary[]> {
  const snap = await getDocs(query(chatsRef(await uid()), orderBy("updatedAt", "desc")));
  return snap.docs.map((d) => ({
    id: d.id,
    title: d.data().title || "New chat",
    updatedAt: (d.data().updatedAt as Timestamp | null)?.toDate() ?? null,
  }));
}

export async function loadChat(id: string): Promise<ChatMessage[]> {
  const snap = await getDoc(doc(chatsRef(await uid()), id));
  if (!snap.exists()) throw new Error("Chat not found");
  return snap.data().messages as ChatMessage[];
}

/** Create or overwrite a chat with its full message list. */
export async function saveChat(id: string, messages: ChatMessage[]) {
  // A Firestore document is capped at 1 MB: if images push the chat over, drop the oldest images first.
  const kept = messages.map((m) => ({ ...m }));
  let size = JSON.stringify(kept).length;
  for (const m of kept) {
    if (size < 900_000) break;
    if (m.images?.length) {
      size -= m.images.reduce((n, u) => n + u.length, 0);
      m.images = undefined;
    }
  }
  messages = kept.map(({ images, ...m }) => (images?.length ? { ...m, images } : m));
  const first = messages.find((m) => m.role === "user")?.text.trim().replace(/\s+/g, " ") || (messages.some((m) => m.images?.length) ? "Image question" : "New chat");
  await setDoc(doc(chatsRef(await uid()), id), {
    title: first.length > 48 ? `${first.slice(0, 48)}…` : first,
    messages,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteChat(id: string) {
  await deleteDoc(doc(chatsRef(await uid()), id));
}
