import { NextRequest, NextResponse } from "next/server";
import { createUserWithEmailAndPassword, updateProfile } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { signAuthToken } from "@/lib/jwt";

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { email, password, name } = body;

        if (!email || typeof email !== "string" || !password || typeof password !== "string") {
            return NextResponse.json(
                { error: "Email and password are required." },
                { status: 400 }
            );
        }

        if (password.length < 6) {
            return NextResponse.json(
                { error: "Password must be at least 6 characters long." },
                { status: 400 }
            );
        }

        // Register user with Firebase
        const userCredential = await createUserWithEmailAndPassword(auth, email.trim(), password);
        const user = userCredential.user;

        if (name && typeof name === "string" && name.trim()) {
            await updateProfile(user, { displayName: name.trim() });
        }

        // Create JWT authentication token
        const jwtToken = await signAuthToken({
            uid: user.uid,
            email: user.email || email.trim(),
            displayName: user.displayName || name || null,
        });

        const response = NextResponse.json({
            success: true,
            user: {
                uid: user.uid,
                email: user.email,
                displayName: user.displayName || name || null,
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
        let message = "Failed to create account.";

        if (code === "auth/email-already-in-use") {
            message = "An account with this email already exists.";
        } else if (code === "auth/invalid-email") {
            message = "Please enter a valid email address.";
        } else if (code === "auth/weak-password") {
            message = "Password should be at least 6 characters.";
        } else if (error?.message) {
            message = error.message;
        }

        const status = code === "auth/email-already-in-use" ? 409 : 400;

        return NextResponse.json(
            { error: message, code },
            { status }
        );
    }
}
