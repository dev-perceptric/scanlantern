import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import { AdminNav } from "@/components/admin/AdminNav";
import { ThemeToggle } from "@/components/Theme";
import { Logo } from "@/components/ui";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" }, robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: { readonly children: ReactNode }): Promise<ReactNode> {
  const admin = await requireAdmin();
  return (
    <div className="sl-tech w-app min-h-screen md:grid md:grid-cols-[16.5rem_1fr]">
      <aside className="bg-deep shadow-[1px_0_0_var(--line)] md:sticky md:top-0 md:flex md:h-screen md:flex-col md:overflow-y-auto">
        <div className="flex items-center justify-between gap-4 px-5 pb-4 pt-5 md:block md:px-5 md:pb-6">
          <Link href="/admin" aria-label="Admin overview" className="inline-flex items-center gap-2">
            <Logo />
          </Link>
          <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-lamp-soft px-2.5 py-0.5 text-xs font-semibold text-lamp-ink">Staff only</p>
        </div>
        <AdminNav />
        <div className="mt-auto hidden space-y-4 px-5 py-5 shadow-[0_-1px_0_var(--line)] md:block">
          <ThemeToggle />
          <Link href="/app" className="sl-link inline-flex items-center gap-1.5 text-xs">
            <ArrowLeft size={14} aria-hidden="true" />
            Back to the app
          </Link>
          <p className="truncate text-xs text-fg-4" title={admin.email}>
            {admin.email}
          </p>
        </div>
      </aside>
      <main className="w-full px-5 py-6 md:px-10 md:py-8">
        <div className="mx-auto w-full max-w-[1180px]">{children}</div>
      </main>
    </div>
  );
}
