import axios from "axios";
import { firebaseConfig } from "@/lib/firebase-config";

/**
 * Stateless Firebase Auth calls via the Identity Toolkit REST API.
 * The client SDK keeps one global `currentUser` per server process, which is unsafe
 * when many users hit the same Next.js server, so account changes use REST instead.
 */
const BASE = "https://identitytoolkit.googleapis.com/v1";

export class FirebaseRestError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}

const MESSAGES: Record<string, [string, number]> = {
  INVALID_PASSWORD: ["Current password is incorrect.", 401],
  INVALID_LOGIN_CREDENTIALS: ["Current password is incorrect.", 401],
  EMAIL_EXISTS: ["An account with this email already exists.", 409],
  INVALID_EMAIL: ["Please enter a valid email address.", 400],
  WEAK_PASSWORD: ["Password must be at least 6 characters long.", 400],
  TOO_MANY_ATTEMPTS_TRY_LATER: ["Too many attempts. Please try again later.", 429],
  USER_DISABLED: ["This account has been disabled.", 403],
  OPERATION_NOT_ALLOWED: ["Firebase doesn't allow this change with the current project settings.", 400],
  CREDENTIAL_TOO_OLD_LOGIN_AGAIN: ["Please log in again and retry.", 401],
};

async function call<T>(endpoint: string, body: Record<string, unknown>): Promise<T> {
  const res = await axios.post(`${BASE}/${endpoint}`, body, {
    params: { key: firebaseConfig.apiKey },
    timeout: 10000,
    validateStatus: () => true,
  });
  if (res.status >= 200 && res.status < 300) return res.data as T;

  // Firebase messages look like "WEAK_PASSWORD : Password should be at least 6 characters"
  const raw: string = res.data?.error?.message ?? "UNKNOWN";
  const code = raw.split(":")[0].trim();
  const [message, status] = MESSAGES[code] ?? ["Something went wrong. Please try again.", 400];
  throw new FirebaseRestError(code, message, status);
}

/** Verify the user's password and get a fresh ID token (re-authentication). */
export async function reauthenticate(email: string, password: string) {
  return call<{ idToken: string; localId: string }>("accounts:signInWithPassword", {
    email,
    password,
    returnSecureToken: true,
  });
}

/** Exchange a Firebase refresh token for a fresh ID token (no password needed). */
export async function refreshIdToken(refreshToken: string) {
  const res = await axios.post(
    "https://securetoken.googleapis.com/v1/token",
    new URLSearchParams({ grant_type: "refresh_token", refresh_token: refreshToken }).toString(),
    {
      params: { key: firebaseConfig.apiKey },
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 10000,
      validateStatus: () => true,
    },
  );
  if (res.status !== 200) {
    throw new FirebaseRestError("SESSION_EXPIRED", "Your session expired. Please log out and log back in, then try again.", 401);
  }
  return { idToken: res.data.id_token as string, uid: res.data.user_id as string };
}

export async function updateAccount(
  idToken: string,
  changes: { displayName?: string; email?: string; password?: string },
) {
  return call<{ email?: string; displayName?: string; refreshToken?: string }>("accounts:update", {
    idToken,
    ...changes,
    returnSecureToken: true, // password changes revoke old refresh tokens, so we need the new one
  });
}

/** Permanently delete the Firebase Auth account that owns this ID token. */
export async function deleteAccount(idToken: string) {
  return call<Record<string, never>>("accounts:delete", { idToken });
}
