import Link from "next/link";
import type { ReactNode } from "react";
import { AppNav } from "@/components/app/AppNav";
import { Logo } from "@/components/ui";
import { requireWorkspace } from "@/lib/auth";
import { logOut } from "../(auth)/actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { readonly children: ReactNode }): Promise<ReactNode> {
  const { user, workspace } = await requireWorkspace();
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_1fr] print:block">
      <aside className="no-print bg-deep shadow-[1px_0_0_var(--bg-6)] md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className="flex items-center justify-between px-5 py-5 md:block">
          <Link href="/app" aria-label="Overview">
            <Logo />
          </Link>
          <p className="truncate text-sm text-fg-4 md:mt-3">{workspace.name}</p>
        </div>
        <AppNav />
        <div className="mt-auto hidden px-5 py-6 text-xs text-fg-4 md:block">
          <p className="truncate">{user.email}</p>
          <form action={logOut}>
            <button type="submit" className="sl-link mt-2 text-xs">
              Log out
            </button>
          </form>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-5xl px-5 py-10 md:px-10 md:py-12">{children}</main>
    </div>
  );
}
