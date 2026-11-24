import { NextRequest, NextResponse } from "next/server";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { signAuthToken } from "@/lib/jwt";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { email, password } = body;

        if (!email || typeof email !== "string" || !password || typeof password !== "string") {
            return NextResponse.json(
                { error: "Email and password are required." },
                { status: 400 }
            );
        }

        // Authenticate with Firebase Email/Password
        const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password);
        const user = userCredential.user;

        // Create JWT authentication token
        const jwtToken = await signAuthToken({
            uid: user.uid,
            email: user.email || email.trim(),
            displayName: user.displayName || null,
        });

        const response = NextResponse.json({
            success: true,
            user: {
                uid: user.uid,
                email: user.email,
                displayName: user.displayName || null,
            },
            token: jwtToken,
        });

        // Set httpOnly cookie for server/proxy verification
        response.cookies.set({
            name: "auth_token",
            value: jwtToken,
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            path: "/",
            maxAge: 60 * 60 * 24 * 7, // 7 days
        });

        // Firebase refresh token (httpOnly) lets us update the profile later without asking for the password again
        if (user.refreshToken) {
            response.cookies.set({
                name: "fb_refresh",
                value: user.refreshToken,
                httpOnly: true,
                secure: process.env.NODE_ENV === "production",
                sameSite: "lax",
                path: "/",
                maxAge: 60 * 60 * 24 * 7,
            });
        }

        return response;
    } catch (error: any) {
        const code = error?.code || "auth/unknown";
        let message = "Invalid email or password.";

        if (code === "auth/invalid-email") {
            message = "Please enter a valid email address.";
        } else if (code === "auth/user-disabled") {
            message = "This user account has been disabled.";
        } else if (code === "auth/too-many-requests") {
            message = "Too many failed attempts. Please try again later.";
        } else if (error?.message) {
            message = error.message;
        }

        const status =
            code === "auth/user-not-found" ||
            code === "auth/wrong-password" ||
            code === "auth/invalid-credential"
                ? 401
                : 400;

        return NextResponse.json(
            { error: message, code },
            { status }
        );
    }
}
