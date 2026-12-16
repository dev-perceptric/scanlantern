import Link from "next/link";
import type { ReactNode } from "react";
import { LogOut } from "lucide-react";
import { AppNav } from "@/components/app/AppNav";
import { ThemeToggle } from "@/components/Theme";
import { Logo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { planFor } from "@/lib/plans";
import { logOut } from "../(auth)/actions";

export const dynamic = "force-dynamic";

const initial = (name: string): string => (name.trim()[0] ?? "S").toUpperCase();

export default async function AppLayout({ children }: { readonly children: ReactNode }): Promise<ReactNode> {
  const { user, workspace } = await requireWorkspace();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[16.5rem_1fr] print:block">
      <aside className="no-print bg-deep shadow-[1px_0_0_var(--line)] md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className="flex items-center justify-between gap-4 px-5 pb-4 pt-5 md:block md:px-5 md:pb-6">
          <Link href="/app" aria-label="Overview" className="inline-flex">
            <Logo />
          </Link>
          <div className="flex min-w-0 items-center gap-3 rounded-md md:mt-6 md:bg-bg-7 md:p-2.5 md:contour">
            <span className="grid size-8 shrink-0 place-items-center rounded-sm bg-lamp-soft font-bold text-lamp-ink" aria-hidden="true">
              {initial(workspace.name)}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold text-fg-1">{workspace.name}</span>
              <span className="block text-xs text-fg-4">{planFor(workspace.plan).name} plan</span>
            </span>
          </div>
        </div>
        <AppNav />
        <div className="mt-auto hidden space-y-4 px-5 py-5 shadow-[0_-1px_0_var(--line)] md:block">
          <ThemeToggle />
          <div className="flex items-center justify-between gap-2">
            <p className="min-w-0 truncate text-xs text-fg-4" title={user.email}>
              {user.email}
            </p>
            <form action={logOut}>
              <button type="submit" className="sl-btn sl-btn--ghost sl-btn--compact sl-btn--icon" title="Log out" aria-label="Log out">
                <LogOut aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </aside>
      <main className="sl-glow mx-auto w-full max-w-6xl px-5 py-8 [--glow-x:15%] [--glow-y:0%] before:h-72 md:px-10 md:py-11">{children}</main>
    </div>
  );
}
