import { SignJWT, jwtVerify } from "jose";

const JWT_SECRET = process.env.JWT_SECRET || "studyos-jwt-secret-key-32-chars-minimum-length-2026";
const secretKey = new TextEncoder().encode(JWT_SECRET);

export interface TokenPayload {
  uid: string;
  email: string;
  displayName?: string | null;
  [key: string]: unknown;
}

/**
 * Sign a JWT authentication token valid for 7 days
 */
export async function signAuthToken(payload: TokenPayload): Promise<string> {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(secretKey);
}

/**
 * Verify and decode the JWT authentication token
 */
export async function verifyAuthToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey);
    return payload as TokenPayload;
  } catch {
    return null;
  }
}
