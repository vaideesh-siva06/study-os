import { EmailAuthProvider, reauthenticateWithCredential, signInWithEmailAndPassword } from "firebase/auth";
import { collection, deleteDoc, doc, getDocs, writeBatch } from "firebase/firestore";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";

const SUBCOLLECTIONS = ["flashcardFolders", "flashcardSets", "quizAttempts", "quizzes", "chats", "studyGuides"];

/**
 * Verify the password with the browser SDK, then delete everything the user stored in Firestore
 * (including study-guide annotations and the profile doc). Run this BEFORE deleting the auth account.
 */
export async function deleteUserData(email: string, password: string) {
  await auth.authStateReady();
  if (!auth.currentUser) await signInWithEmailAndPassword(auth, email, password);
  else await reauthenticateWithCredential(auth.currentUser, EmailAuthProvider.credential(email, password));
  const uid = auth.currentUser!.uid;

  for (const name of SUBCOLLECTIONS) {
    const snap = await getDocs(collection(db, "users", uid, name));
    for (const d of snap.docs) {
      if (name === "studyGuides") {
        const notes = await getDocs(collection(d.ref, "annotations"));
        for (let i = 0; i < notes.docs.length; i += 400) {
          const batch = writeBatch(db);
          notes.docs.slice(i, i + 400).forEach((n) => batch.delete(n.ref));
          await batch.commit();
        }
      }
      await deleteDoc(d.ref);
    }
  }
  await deleteDoc(doc(db, "users", uid));
}
