import { NextRequest, NextResponse } from "next/server";
import { verifyAuthToken } from "@/lib/jwt";
import { FirebaseRestError, deleteAccount, reauthenticate } from "@/lib/firebase-rest";
import { deleteAllMaterials } from "@/lib/materials";
import { removeUserIndex } from "@/lib/rag";
import { deleteUserVideos } from "@/lib/video";

/**
 * DELETE /api/auth/account
 * Body: { password }  — re-authenticates, deletes the Firebase Auth account, then the user's
 * uploaded files and search index. (Firestore data is removed by the browser first, since the
 * security rules only allow the signed-in user to delete it.)
 */
export async function DELETE(req: NextRequest) {
  const token = req.cookies.get("auth_token")?.value;
  const session = token ? await verifyAuthToken(token) : null;
  if (!session) return NextResponse.json({ error: "Not authenticated." }, { status: 401 });

  let password: unknown;
  try {
    ({ password } = await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (typeof password !== "string" || !password) {
    return NextResponse.json({ error: "Enter your password to delete your account." }, { status: 400 });
  }

  try {
    const { idToken, localId } = await reauthenticate(session.email, password);
    if (localId !== session.uid) throw new FirebaseRestError("SESSION_MISMATCH", "Session mismatch. Please log in again.", 401);
    await deleteAccount(idToken);
  } catch (err) {
    if (err instanceof FirebaseRestError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    console.error("[account] delete failed:", err);
    return NextResponse.json({ error: "Could not delete your account." }, { status: 500 });
  }

  // The account is gone; local cleanup is best effort.
  try {
    await deleteAllMaterials(session.uid);
    await removeUserIndex(session.uid);
    await deleteUserVideos(session.uid);
  } catch (err) {
    console.error("[account] local cleanup failed:", err);
  }

  const res = NextResponse.json({ success: true });
  for (const name of ["auth_token", "fb_refresh"]) {
    res.cookies.set({ name, value: "", httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
  }
  return res;
}
