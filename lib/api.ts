import axios from "axios";

/** Shared axios client for StudyOS API routes (same-origin, cookies included, 8s timeout). */
export const api = axios.create({
  baseURL: "/api",
  timeout: 8000,
  withCredentials: true,
  headers: { "Content-Type": "application/json" },
});

/** Pull a readable message out of an axios error. */
export function apiError(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) return err.response?.data?.error || fallback;
  return err instanceof Error ? err.message : fallback;
}
