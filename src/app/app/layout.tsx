import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { logOut } from "../(auth)/actions";

export const dynamic = "force-dynamic";

const NAV = [
  { href: "/app", label: "Overview" },
  { href: "/app/targets", label: "Targets" },
  { href: "/app/findings", label: "Findings" },
  { href: "/app/report", label: "Report" },
  { href: "/app/settings", label: "Settings" },
] as const;

export default async function AppLayout({ children }: { readonly children: ReactNode }): Promise<ReactNode> {
  const { user, workspace } = await requireWorkspace();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_1fr]">
      <aside className="no-print bg-night text-white md:min-h-screen">
        <div className="flex items-center justify-between px-5 py-5 md:block">
          <Link href="/app" aria-label="Overview">
            <Logo dark />
          </Link>
          <p className="text-sm text-white/60 md:mt-4">{workspace.name}</p>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:pb-0">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="whitespace-nowrap rounded-md px-3 py-2 text-sm text-white/80 hover:bg-white/10 hover:text-white">
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="hidden px-5 py-6 text-xs text-white/50 md:block">
          <p className="truncate">{user.email}</p>
          <form action={logOut}>
            <button type="submit" className="mt-1 underline hover:text-white">
              Log out
            </button>
          </form>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-5xl px-5 py-8 md:px-10">{children}</main>
    </div>
  );
}
