"use client";

import { Children, isValidElement, useState, type ReactNode } from "react";

/** Plain text of a rendered node tree (the contents of the <code> inside a <pre>). */
const textOf = (node: ReactNode): string =>
  typeof node === "string" || typeof node === "number" ? String(node)
  : Array.isArray(node) ? node.map(textOf).join("")
  : isValidElement<{ children?: ReactNode }>(node) ? textOf(Children.toArray(node.props.children))
  : "";

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for non-secure contexts or denied clipboard permission.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      return document.execCommand("copy");
    } finally {
      ta.remove();
    }
  }
}

/** A code block with a language label and a Copy button. */
export default function CodeBlock({ children }: { children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const child = Children.toArray(children)[0];
  const lang = isValidElement<{ className?: string }>(child) ? /language-([\w+#.-]+)/.exec(child.props.className ?? "")?.[1] : undefined;
  const code = textOf(children).replace(/\n$/, "");

  return (
    <div className="overflow-hidden rounded-xl border-2 border-ink bg-white">
      <div className="flex items-center justify-between border-b-2 border-ink bg-lemon/60 px-3 py-1">
        <span className="font-mono text-[11px] font-bold uppercase tracking-wide">{lang ?? "code"}</span>
        <button
          type="button"
          onClick={async () => {
            if (await copyText(code)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }
          }}
          className="rounded-md border-2 border-ink bg-white px-2 py-0.5 text-[11px] font-bold hover:bg-lemon"
          aria-label="Copy code to clipboard"
        >
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </div>
      <pre className="overflow-x-auto p-3">{children}</pre>
    </div>
  );
}
