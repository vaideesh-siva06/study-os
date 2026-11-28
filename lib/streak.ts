import { doc, getDoc, runTransaction } from "firebase/firestore";
import { auth } from "@/lib/firebase";
import { db } from "@/lib/firestore";

/** users/{uid}: { streak, longestStreak, lastVisit: "YYYY-MM-DD" (the user's local date) } */
const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Calendar-day difference between two YYYY-MM-DD strings (UTC math avoids DST off-by-one).
const dayDiff = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * Record today's visit and return the current streak.
 * Same day: unchanged. Next day: +1. Any gap (or first visit): resets to 1.
 */
export async function recordVisit(): Promise<{ streak: number; longest: number }> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in to Firebase. Please log out and log back in.");

  const ref = doc(db, "users", user.uid);
  const today = localDate();

  return runTransaction(db, async (tx) => {
    const data = (await tx.get(ref)).data() as { streak?: number; longestStreak?: number; lastVisit?: string } | undefined;
    const last = data?.lastVisit;
    const prev = data?.streak ?? 0;

    let streak = prev;
    if (!last || dayDiff(last, today) > 1 || prev < 1) streak = 1;
    else if (dayDiff(last, today) === 1) streak = prev + 1;
    // dayDiff <= 0 (same day, or clock moved back): keep the current streak

    const longest = Math.max(data?.longestStreak ?? 0, streak);
    if (last !== today || streak !== prev || longest !== data?.longestStreak) {
      tx.set(ref, { streak, longestStreak: longest, lastVisit: last && dayDiff(last, today) < 0 ? last : today }, { merge: true });
    }
    return { streak, longest };
  });
}

/** Read the streak numbers without recording a visit (used by Analytics). */
export async function readStreak(): Promise<{ streak: number; longest: number }> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) throw new Error("Not signed in to Firebase. Please log out and log back in.");
  const data = (await getDoc(doc(db, "users", user.uid))).data() as { streak?: number; longestStreak?: number } | undefined;
  return { streak: data?.streak ?? 0, longest: data?.longestStreak ?? 0 };
}
