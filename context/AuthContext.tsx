"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { api, apiError } from "@/lib/api";
import { auth } from "@/lib/firebase";
import { deleteUserData } from "@/lib/account";

export interface User {
  uid: string;
  email: string;
  displayName?: string | null;
}

export interface AccountChanges {
  currentPassword?: string;
  displayName?: string;
  newPassword?: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, name?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateAccount: (changes: AccountChanges) => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const refreshUser = async () => {
    try {
      // 401 just means "not logged in", so don't treat it as an error.
      const res = await api.get("/auth/me", { validateStatus: () => true });
      setUser(res.status === 200 ? res.data.user : null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const { data } = await api.post("/auth/login", { email, password });
      setUser(data.user);
    } catch (err) {
      throw new Error(apiError(err, "Login failed"));
    }
    // Also sign the browser SDK in so Firestore security rules see the user (best effort).
    await signInWithEmailAndPassword(auth, email, password).catch((e) => console.warn("Client Firebase sign-in failed:", e));
    router.push("/dashboard");
    router.refresh();
  };

  const signup = async (email: string, password: string, name?: string) => {
    try {
      const { data } = await api.post("/auth/signup", { email, password, name });
      setUser(data.user);
    } catch (err) {
      throw new Error(apiError(err, "Sign up failed"));
    }
    await signInWithEmailAndPassword(auth, email, password).catch((e) => console.warn("Client Firebase sign-in failed:", e));
    router.push("/dashboard");
    router.refresh();
  };

  const updateAccount = async (changes: AccountChanges) => {
    try {
      const { data } = await api.patch("/auth/settings", changes);
      setUser(data.user);
    } catch (err) {
      throw new Error(apiError(err, "Could not update your account."));
    }
  };

  const deleteAccount = async (password: string) => {
    if (!user) throw new Error("Not signed in.");
    try {
      await deleteUserData(user.email, password); // also verifies the password
    } catch (err) {
      const code = (err as { code?: string }).code ?? "";
      if (code.startsWith("auth/") && /password|credential/.test(code)) throw new Error("Password is incorrect.");
      throw new Error(err instanceof Error ? err.message : "Could not delete your data.");
    }
    try {
      await api.delete("/auth/account", { data: { password } });
    } catch (err) {
      throw new Error(apiError(err, "Could not delete your account."));
    }
    await signOut(auth).catch(() => {});
    setUser(null);
    router.push("/");
    router.refresh();
  };

  const logout = async () => {
    try {
      await api.post("/auth/logout");
    } finally {
      await signOut(auth).catch(() => {});
      setUser(null);
      router.push("/login");
      router.refresh();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user),
        login,
        signup,
        logout,
        refreshUser,
        updateAccount,
        deleteAccount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
