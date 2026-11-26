"use client";

import { useState } from "react";

/** Inline text input for renaming: Enter or blur saves, Escape cancels. Empty or unchanged names just cancel. */
export default function RenameInput({ initial, label, onSave, onCancel }: { initial: string; label: string; onSave: (name: string) => void; onCancel: () => void }) {
  const [value, setValue] = useState(initial);
  const [done, setDone] = useState(false);
  const finish = (save: boolean) => {
    if (done) return;
    setDone(true);
    const name = value.trim();
    if (save && name && name !== initial) onSave(name);
    else onCancel();
  };
  return (
    <input
      autoFocus
      value={value}
      maxLength={200}
      aria-label={label}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") finish(true);
        if (e.key === "Escape") finish(false);
      }}
      className="m-3 min-w-0 flex-1 rounded-lg border-2 border-ink bg-paper px-3 py-2 font-bold"
    />
  );
}
