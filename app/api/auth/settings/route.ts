import { NextRequest, NextResponse } from "next/server";
import { signAuthToken, verifyAuthToken } from "@/lib/jwt";
import { FirebaseRestError, reauthenticate, refreshIdToken, updateAccount } from "@/lib/firebase-rest";

/**
 * PATCH /api/auth/settings
 * Body: { displayName?, newPassword?, currentPassword? }  (email is read-only)
 * Name changes need no password (uses the stored refresh token).
 * Password changes require currentPassword (re-authentication).
 */
export async function PATCH(req: NextRequest) {
  const token = req.cookies.get("auth_token")?.value;
  const session = token ? await verifyAuthToken(token) : null;
  if (!session) {
    return NextResponse.json({ error: "Not authenticated." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const { currentPassword, displayName, email, newPassword } = body;
  const changes: { displayName?: string; password?: string } = {};

  if (displayName !== undefined) {
    if (typeof displayName !== "string" || !displayName.trim() || displayName.trim().length > 60) {
      return NextResponse.json({ error: "Name must be between 1 and 60 characters." }, { status: 400 });
    }
    changes.displayName = displayName.trim();
  }
  if (email !== undefined) {
    return NextResponse.json({ error: "Email can't be changed." }, { status: 400 });
  }
  if (newPassword !== undefined) {
    if (typeof newPassword !== "string" || newPassword.length < 6) {
      return NextResponse.json({ error: "New password must be at least 6 characters long." }, { status: 400 });
    }
    if (typeof currentPassword !== "string" || !currentPassword) {
      return NextResponse.json({ error: "Enter your current password to change it." }, { status: 400 });
    }
    if (newPassword === currentPassword) {
      return NextResponse.json({ error: "New password must be different from the current one." }, { status: 400 });
    }
    changes.password = newPassword;
  }
  if (Object.keys(changes).length === 0) {
    return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
  }

  try {
    let idToken: string;
    if (changes.password) {
      ({ idToken } = await reauthenticate(session.email, currentPassword as string));
    } else {
      const refresh = req.cookies.get("fb_refresh")?.value;
      if (!refresh) {
        throw new FirebaseRestError("SESSION_EXPIRED", "Please log out and log back in, then try again.", 401);
      }
      const r = await refreshIdToken(refresh);
      if (r.uid !== session.uid) throw new FirebaseRestError("SESSION_MISMATCH", "Session mismatch. Please log in again.", 401);
      idToken = r.idToken;
    }
    const updated = await updateAccount(idToken, changes);

    const user = {
      uid: session.uid,
      email: session.email,
      displayName: updated.displayName ?? changes.displayName ?? session.displayName ?? null,
    };

    const jwt = await signAuthToken(user);
    const res = NextResponse.json({ success: true, user });
    res.cookies.set({
      name: "auth_token",
      value: jwt,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
    });
    if (updated.refreshToken) {
      res.cookies.set({
        name: "fb_refresh",
        value: updated.refreshToken,
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }
    return res;
  } catch (err) {
    if (err instanceof FirebaseRestError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: err.status });
    }
    console.error("[settings] update failed:", err);
    return NextResponse.json({ error: "Could not update your account." }, { status: 500 });
  }
}
