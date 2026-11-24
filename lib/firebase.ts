
import { initializeApp, getApps, getApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getAnalytics, isSupported } from "firebase/analytics";
import {
    initializeAppCheck,
    ReCaptchaV3Provider,
} from "firebase/app-check";
import { firebaseConfig } from "@/lib/firebase-config";

// Initialize Firebase
const app = getApps().length > 0
    ? getApp()
    : initializeApp(firebaseConfig);

const auth = getAuth(app);
export const db = getFirestore(app);

// App Check (browser only). Must be initialized before any Firebase AI calls so requests carry a token.
// Env vars (NEXT_PUBLIC_* so they reach the browser):
//   NEXT_PUBLIC_RECAPTCHA_SITE_KEY            reCAPTCHA v3 site key (production)
//   NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN debug token registered in Firebase console (dev only)
declare global {
    var FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean | undefined;
}

if (typeof window !== "undefined") {
    const siteKey = process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY;
    const debugToken = process.env.NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN;

    // Only use the debug provider in development; never ship a debug token to production builds.
    if (process.env.NODE_ENV !== "production" && debugToken) {
        // Must be set BEFORE initializeAppCheck. A UUID reuses your registered token;
        // `true` would instead generate a new one and print it to the console.
        self.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
    }

    const debugging = Boolean(self.FIREBASE_APPCHECK_DEBUG_TOKEN);
    if (siteKey || debugging) {
        try {
            initializeAppCheck(app, {
                // The debug provider replaces reCAPTCHA when a debug token is set, but a key string is still required.
                provider: new ReCaptchaV3Provider(siteKey ?? "debug-placeholder"),
                isTokenAutoRefreshEnabled: true,
            });
        } catch (e) {
            // Throws if already initialized (e.g. during hot reload) — safe to ignore.
            console.warn("App Check init skipped:", e);
        }
    } else {
        console.warn("App Check is not configured: set NEXT_PUBLIC_RECAPTCHA_SITE_KEY (or a debug token in development).");
    }
}

// Analytics
let analytics: ReturnType<typeof getAnalytics> | null = null;

if (typeof window !== "undefined") {
    isSupported().then((supported) => {
        if (supported) {
            analytics = getAnalytics(app);
        }
    });
}

export { app, auth, analytics };
