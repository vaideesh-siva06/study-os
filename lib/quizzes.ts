import { addDoc, collection, deleteDoc, doc, getDocs, limit, orderBy, query, serverTimestamp, type Timestamp } from "firebase/firestore";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";

/** Practice quizzes live in Firestore at users/{uid}/quizzes/{quizId} (see firestore.rules). */
export type Question = { question: string; options: string[]; answerIndex: number; explanation: string; source?: string };
export type SavedQuiz = { id: string; title: string; questions: Question[] };

async function quizzesRef() {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error("Not signed in to Firebase. Please log out and log back in.");
  return collection(db, "users", auth.currentUser.uid, "quizzes");
}

export async function listQuizzes(): Promise<SavedQuiz[]> {
  const snap = await getDocs(query(await quizzesRef(), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, title: d.data().title, questions: d.data().questions }));
}

export async function saveQuiz(quiz: { title: string; questions: Question[] }): Promise<SavedQuiz> {
  // Firestore rejects `undefined`, so drop empty sources.
  const questions = quiz.questions.map((q) => ({
    question: q.question,
    options: q.options,
    answerIndex: q.answerIndex,
    explanation: q.explanation,
    ...(q.source ? { source: q.source } : {}),
  }));
  const ref = await addDoc(await quizzesRef(), { title: quiz.title, questions, createdAt: serverTimestamp() });
  return { id: ref.id, title: quiz.title, questions };
}

export async function deleteQuiz(id: string) {
  await deleteDoc(doc(await quizzesRef(), id));
}

/** One finished run of a quiz: users/{uid}/quizAttempts/{id}. Drives "Your progress" on the dashboard. */
export type Attempt = { id: string; quizId: string; quizTitle: string; score: number; total: number; createdAt: Date };

async function attemptsRef() {
  await auth.authStateReady();
  if (!auth.currentUser) throw new Error("Not signed in to Firebase. Please log out and log back in.");
  return collection(db, "users", auth.currentUser.uid, "quizAttempts");
}

export async function saveAttempt(quizId: string, quizTitle: string, score: number, total: number) {
  await addDoc(await attemptsRef(), { quizId, quizTitle, score, total, createdAt: serverTimestamp() });
}

export async function listAttempts(): Promise<Attempt[]> {
  const snap = await getDocs(query(await attemptsRef(), orderBy("createdAt", "desc"), limit(200)));
  return snap.docs.map((d) => {
    const x = d.data();
    // createdAt is briefly null on a just-written doc (pending server timestamp), so fall back to now.
    return { id: d.id, quizId: x.quizId, quizTitle: x.quizTitle, score: x.score, total: x.total, createdAt: (x.createdAt as Timestamp | null)?.toDate() ?? new Date() };
  });
}
