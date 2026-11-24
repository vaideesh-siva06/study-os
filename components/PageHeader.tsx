import type { ReactNode } from "react";
import { Reveal } from "@/app/components/motion";

export default function PageHeader({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return (
    <Reveal variant="down" className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="font-serif text-3xl font-black tracking-tight md:text-4xl">{title}</h1>
        <p className="mt-1 text-ink/70">{subtitle}</p>
      </div>
      {action}
    </Reveal>
  );
}
