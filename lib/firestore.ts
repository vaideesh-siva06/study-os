import { getFirestore } from "firebase/firestore";
import { app } from "@/lib/firebase";

// Kept separate from lib/firebase.ts: importing firebase/firestore throws "EvalError: Code generation from strings disallowed" on
// Cloudflare Workers, so server routes (login, signup) must not load it. Only browser-side code imports this.
export const db = getFirestore(app);
