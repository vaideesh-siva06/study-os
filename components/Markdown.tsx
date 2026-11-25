import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkBreaks from "remark-breaks";
import CodeBlock from "@/components/CodeBlock";
import { BOX_MARK, renderMath } from "@/lib/latex";

/** Renders model output as Markdown (bold, lists, headings, code) in the app's style. */
export default function Markdown({ children }: { children: string }) {
  return (
    <div className="space-y-2 break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkBreaks]}
        components={{
          p: (p) => <p className="leading-relaxed" {...p} />,
          strong: (p) => <strong className="font-black" {...p} />,
          em: (p) => <em className="italic" {...p} />,
          h1: (p) => <h3 className="font-serif text-lg font-black" {...p} />,
          h2: (p) => <h3 className="font-serif text-base font-black" {...p} />,
          h3: (p) => <h4 className="font-bold" {...p} />,
          h4: (p) => <h4 className="font-bold" {...p} />,
          ul: (p) => <ul className="list-disc space-y-1 pl-5 marker:text-indigo" {...p} />,
          ol: (p) => <ol className="list-decimal space-y-1 pl-5 marker:font-bold marker:text-indigo" {...p} />,
          li: (p) => <li className="leading-relaxed" {...p} />,
          a: (p) => <a className="font-bold text-indigo underline" target="_blank" rel="noreferrer noopener" {...p} />,
          blockquote: (p) => <blockquote className="border-l-4 border-indigo pl-3 text-ink/80" {...p} />,
          hr: () => <hr className="border-ink/20" />,
          code: ({ className, children, ...p }) =>
            typeof children === "string" && children.startsWith(BOX_MARK) ? (
              <span className="mx-0.5 inline-block rounded-lg border-2 border-ink bg-lemon px-3 py-1 font-sans text-base font-black shadow-[2px_2px_0_0_#12121c]">{children.slice(BOX_MARK.length)}</span>
            ) : className ? <code className={`${className} font-mono text-xs`} {...p}>{children}</code> : <code className="rounded bg-ink/10 px-1 py-0.5 font-mono text-[0.85em]" {...p}>{children}</code>,
          pre: ({ children }) => <CodeBlock>{children}</CodeBlock>,
          table: (p) => <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-xs" {...p} /></div>,
          th: (p) => <th className="border-2 border-ink bg-lemon/60 px-2 py-1 font-bold" {...p} />,
          td: (p) => <td className="border-2 border-ink px-2 py-1" {...p} />,
        }}
      >
        {renderMath(children)}
      </ReactMarkdown>
    </div>
  );
}
