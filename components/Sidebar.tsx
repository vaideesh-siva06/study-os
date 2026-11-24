"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { FiHome, FiFolder, FiLayers, FiCheckSquare, FiBookOpen, FiMessageCircle, FiBarChart2, FiCalendar, FiSettings, FiLogOut } from "react-icons/fi";
import type { IconType } from "react-icons";
import { useAuth } from "@/context/AuthContext";

interface NavItem {
  label: string;
  href: string;
  icon: IconType;
}

const nav: NavItem[] = [
  { label: "Home", href: "/dashboard", icon: FiHome },
  { label: "Study Materials", href: "/dashboard/materials", icon: FiFolder },
  { label: "Study Guides", href: "/dashboard/guides", icon: FiBookOpen },
  { label: "Flashcards", href: "/dashboard/flashcards", icon: FiLayers },
  { label: "Practice Quizzes", href: "/dashboard/quizzes", icon: FiCheckSquare },
  { label: "AI Tutor", href: "/dashboard/tutor", icon: FiMessageCircle },
  { label: "Analytics", href: "/dashboard/analytics", icon: FiBarChart2 },
  { label: "Planner", href: "/dashboard/planner", icon: FiCalendar },
];

const settings: NavItem = { label: "Settings", href: "/dashboard/settings", icon: FiSettings };

function NavLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`group flex items-center gap-3 rounded-xl border-2 px-3 py-2.5 text-sm font-bold transition ${
        active
          ? "border-ink bg-lemon shadow-[3px_3px_0_var(--color-ink)]"
          : "border-transparent text-ink/70 hover:border-ink hover:bg-white hover:text-ink"
      }`}
    >
      <Icon className="size-[18px] shrink-0 transition group-hover:scale-110" />
      {item.label}
    </Link>
  );
}

export default function Sidebar() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const name = user?.displayName || user?.email?.split("@")[0] || "Scholar";
  const isActive = (href: string) => (href === "/dashboard" ? pathname === href : pathname.startsWith(href));

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r-2 border-ink bg-paper p-4 md:flex">
        <Link href="/" className="mb-8 flex items-center gap-2 px-2 pt-2 font-serif text-2xl font-black">
          <span className="animate-spin-slow grid size-8 place-items-center rounded-lg bg-indigo text-sm text-white">✦</span>
          StudyOS
        </Link>

        <nav className="flex flex-1 flex-col gap-1.5" aria-label="Dashboard">
          {nav.map((item) => (
            <NavLink key={item.href} item={item} active={isActive(item.href)} />
          ))}
        </nav>

        <div className="space-y-3 border-t-2 border-ink/10 pt-4">
          <NavLink item={settings} active={isActive(settings.href)} />
          <div className="flex items-center gap-3 rounded-xl border-2 border-ink bg-white p-2.5 shadow-[3px_3px_0_var(--color-ink)]">
            <span className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-ink bg-coral font-bold uppercase text-white">
              {name[0]}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold leading-tight">{name}</p>
              <p className="truncate font-mono text-[10px] text-ink/55">{user?.email}</p>
            </div>
            <button type="button" onClick={logout} aria-label="Log out" className="cursor-pointer rounded-lg p-1.5 text-ink/60 transition hover:bg-lemon hover:text-ink">
              <FiLogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile bottom bar */}
      <nav aria-label="Dashboard" className="fixed inset-x-0 bottom-0 z-40 flex justify-around border-t-2 border-ink bg-paper px-1 py-1.5 md:hidden">
        {[...nav, settings].map((item) => {
          const Icon = item.icon;
          const active = isActive(item.href);
          return (
            <Link key={item.href} href={item.href} aria-label={item.label} className={`grid size-11 place-items-center rounded-xl border-2 ${active ? "border-ink bg-lemon" : "border-transparent"}`}>
              <Icon className="size-5" />
            </Link>
          );
        })}
      </nav>
    </>
  );
}
