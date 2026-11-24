import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, serverTimestamp, setDoc, Timestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

/** Tutor chats live in Firestore at users/{uid}/chats/{chatId} (see firestore.rules). */
export type ChatMessage = { role: "user" | "ai"; text: string };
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
  const first = messages.find((m) => m.role === "user")?.text.trim().replace(/\s+/g, " ") ?? "New chat";
  await setDoc(doc(chatsRef(await uid()), id), {
    title: first.length > 48 ? `${first.slice(0, 48)}…` : first,
    messages,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteChat(id: string) {
  await deleteDoc(doc(chatsRef(await uid()), id));
}
