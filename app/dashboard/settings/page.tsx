"use client";

import { useState } from "react";
import type { ReactNode } from "react";
import { FiUser, FiMail, FiLock, FiCheckCircle, FiAlertCircle, FiTrash2 } from "react-icons/fi";
import { useAuth } from "@/context/AuthContext";
import type { AccountChanges } from "@/context/AuthContext";
import { Reveal } from "../../components/motion";
import { useConfirm } from "@/components/ConfirmModal";

type Notice = { type: "success" | "error"; text: string } | null;

const inputCls =
  "w-full rounded-xl border-2 border-ink bg-paper px-3.5 py-2.5 text-sm outline-none transition focus:bg-white focus:shadow-[3px_3px_0_var(--color-indigo)]";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block font-mono text-[11px] font-bold uppercase tracking-wider text-ink/70">{label}</span>
      {children}
    </label>
  );
}

/** One settings card: owns its own submit state and success / error banner. */
function SettingsCard({
  title,
  description,
  icon: Icon,
  tone,
  submitLabel,
  onSubmit,
  children,
}: {
  title: string;
  description: string;
  icon: typeof FiUser;
  tone: string;
  submitLabel: string;
  onSubmit: () => Promise<string | void>;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const handle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      const msg = await onSubmit();
      setNotice({ type: "success", text: msg || "Saved!" });
    } catch (err) {
      setNotice({ type: "error", text: err instanceof Error ? err.message : "Something went wrong." });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={handle} className="rounded-3xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
      <div className="flex items-center gap-3">
        <span className={`grid size-11 place-items-center rounded-xl border-2 border-ink ${tone}`}><Icon className="size-5" /></span>
        <div>
          <h2 className="font-serif text-xl font-black leading-tight">{title}</h2>
          <p className="text-sm text-ink/65">{description}</p>
        </div>
      </div>

      <div className="mt-5 space-y-4">{children}</div>

      {notice && (
        <p
          role={notice.type === "error" ? "alert" : "status"}
          className={`mt-4 flex items-center gap-2 rounded-xl border-2 border-ink px-3.5 py-2.5 text-sm font-semibold ${notice.type === "success" ? "bg-mint" : "bg-coral/70"}`}
        >
          {notice.type === "success" ? <FiCheckCircle className="shrink-0" /> : <FiAlertCircle className="shrink-0" />}
          {notice.text}
        </p>
      )}

      <button
        type="submit"
        disabled={busy}
        className="mt-5 cursor-pointer rounded-xl border-2 border-ink bg-indigo px-5 py-2.5 font-bold text-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[4px_7px_0_var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
      >
        {busy ? "Saving…" : submitLabel}
      </button>
    </form>
  );
}

export default function SettingsPage() {
  const { user, loading, updateAccount, deleteAccount } = useAuth();
  const [ask, confirmModal] = useConfirm();

  const [name, setName] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [passCurrent, setPassCurrent] = useState("");
  const [delPassword, setDelPassword] = useState("");
  const [delBusy, setDelBusy] = useState(false);
  const [delError, setDelError] = useState("");

  if (loading) {
    return (
      <main className="paper flex min-h-screen items-center justify-center">
        <span className="animate-spin-slow grid size-10 place-items-center rounded-xl bg-indigo text-lg text-white">✦</span>
      </main>
    );
  }

  // Inputs start from the saved values until the user edits them.
  const nameValue = name ?? user?.displayName ?? "";

  const save = async (changes: AccountChanges, done: string) => {
    await updateAccount(changes);
    return done;
  };

  const removeAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDelError("");
    const ok = await ask({
      title: "Delete your account?",
      message: "This permanently deletes your account, uploaded files, chats, flashcards, quizzes and study guides. This can't be undone.",
      confirmLabel: "Delete account",
    });
    if (!ok) return;
    setDelBusy(true);
    try {
      await deleteAccount(delPassword);
    } catch (err) {
      setDelError(err instanceof Error ? err.message : "Something went wrong.");
      setDelBusy(false);
    }
  };

  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      {confirmModal}
      <div className="mx-auto max-w-3xl space-y-6">
        <Reveal variant="down">
          <h1 className="font-serif text-3xl font-black tracking-tight md:text-4xl">Settings</h1>
          <p className="mt-1 text-ink/70">Manage your account. Changing your password requires your current password.</p>
        </Reveal>

        <Reveal variant="up" delay={100}>
          <SettingsCard
            title="Name"
            description="How StudyOS greets you."
            icon={FiUser}
            tone="bg-lemon"
            submitLabel="Update name"
            onSubmit={async () => {
              const msg = await save({ displayName: nameValue }, "Your name has been updated.");
              setName(null);
              return msg;
            }}
          >
            <Field label="Display name">
              <input className={inputCls} value={nameValue} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="off" name="displayName" data-lpignore="true" data-1p-ignore="true" required />
            </Field>
          </SettingsCard>
        </Reveal>

        <Reveal variant="up" delay={150}>
          <section className="rounded-3xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl border-2 border-ink bg-sky"><FiMail className="size-5" /></span>
              <div>
                <h2 className="font-serif text-xl font-black leading-tight">Email</h2>
                <p className="text-sm text-ink/65">Your login email can&apos;t be changed.</p>
              </div>
            </div>
            <div className="mt-5">
              <Field label="Email address">
                <input className={`${inputCls} cursor-not-allowed bg-ink/5 text-ink/60 focus:bg-ink/5 focus:shadow-none`} type="email" value={user?.email ?? ""} disabled readOnly aria-describedby="email-note" />
              </Field>
              <p id="email-note" className="mt-2 flex items-center gap-1.5 font-mono text-[11px] text-ink/55"><FiLock className="size-3" /> Locked</p>
            </div>
          </section>
        </Reveal>

        <Reveal variant="up" delay={200}>
          <SettingsCard
            title="Password"
            description="Use at least 6 characters."
            icon={FiLock}
            tone="bg-lilac"
            submitLabel="Change password"
            onSubmit={async () => {
              if (newPassword !== confirm) throw new Error("New passwords don't match.");
              const msg = await save({ currentPassword: passCurrent, newPassword }, "Your password has been changed.");
              setPassCurrent("");
              setNewPassword("");
              setConfirm("");
              return msg;
            }}
          >
            <Field label="Current password">
              <input className={inputCls} type="password" value={passCurrent} onChange={(e) => setPassCurrent(e.target.value)} autoComplete="new-password" data-lpignore="true" data-1p-ignore="true" required />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="New password">
                <input className={inputCls} type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={6} autoComplete="new-password" required />
              </Field>
              <Field label="Confirm new password">
                <input className={inputCls} type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} minLength={6} autoComplete="new-password" required />
              </Field>
            </div>
          </SettingsCard>
        </Reveal>

        <Reveal variant="up" delay={250}>
          <form onSubmit={removeAccount} className="rounded-3xl border-2 border-ink bg-white p-6 shadow-[6px_6px_0_var(--color-ink)]">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-xl border-2 border-ink bg-coral"><FiTrash2 className="size-5" /></span>
              <div>
                <h2 className="font-serif text-xl font-black leading-tight">Delete account</h2>
                <p className="text-sm text-ink/65">Permanently remove your account and all of your data.</p>
              </div>
            </div>
            <div className="mt-5">
              <Field label="Confirm with your password">
                <input className={inputCls} type="password" value={delPassword} onChange={(e) => setDelPassword(e.target.value)} autoComplete="new-password" data-lpignore="true" data-1p-ignore="true" required />
              </Field>
            </div>
            {delError && (
              <p role="alert" className="mt-4 flex items-center gap-2 rounded-xl border-2 border-ink bg-coral/70 px-3.5 py-2.5 text-sm font-semibold">
                <FiAlertCircle className="shrink-0" /> {delError}
              </p>
            )}
            <button
              type="submit"
              disabled={delBusy || !delPassword}
              className="mt-5 cursor-pointer rounded-xl border-2 border-ink bg-coral px-5 py-2.5 font-bold shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5 hover:shadow-[4px_7px_0_var(--color-ink)] disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
            >
              {delBusy ? "Deleting…" : "Delete my account"}
            </button>
          </form>
        </Reveal>
      </div>
    </main>
  );
}
