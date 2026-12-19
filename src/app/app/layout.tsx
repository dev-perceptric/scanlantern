import Link from "next/link";
import type { ReactNode } from "react";
import { Ban, Eye, LogOut, X } from "lucide-react";
import { AppNav } from "@/components/app/AppNav";
import { PathBar } from "@/components/app/PathBar";
import { ThemeToggle } from "@/components/Theme";
import { Logo } from "@/components/ui";
import { WorkspaceSwitcher, type WorkspaceChoice } from "@/components/app/WorkspaceSwitcher";
import { ROLE_LABEL, requireWorkspace, workspacesFor, type Workspace } from "@/lib/auth";
import { planFor } from "@/lib/plans";
import { logOut } from "../(auth)/actions";
import { stopViewing } from "../admin/actions";

export const dynamic = "force-dynamic";

const choiceOf = (workspace: Workspace): WorkspaceChoice => ({
  id: workspace.id,
  name: workspace.name,
  detail: workspace.parentId ? `Client of ${workspace.parentName ?? "an MSP"}` : `${planFor(workspace.plan).name} plan, ${ROLE_LABEL[workspace.role].toLowerCase()}`,
  isClient: Boolean(workspace.parentId),
});

export default async function AppLayout({ children }: { readonly children: ReactNode }): Promise<ReactNode> {
  const { user, workspace, viewing } = await requireWorkspace();
  const all = viewing ? [workspace] : await workspacesFor(user.id);
  const hasClients = !workspace.parentId && planFor(workspace.plan).clients > 0;
  const hide = workspace.parentId ? ["/app/clients"] : [];
  return (
    <div className="sl-tech w-app min-h-screen md:grid md:grid-cols-[16.5rem_1fr] print:block">
      <aside className="no-print bg-deep shadow-[1px_0_0_var(--line)] md:sticky md:top-0 md:flex md:h-screen md:flex-col md:overflow-y-auto">
        <div className="flex items-center justify-between gap-4 px-5 pb-4 pt-5 md:block md:px-5 md:pb-6">
          <Link href="/app" aria-label="Overview" className="inline-flex">
            <Logo />
          </Link>
          <WorkspaceSwitcher current={choiceOf(workspace)} choices={all.map(choiceOf)} clientsLink={hasClients} />
        </div>
        <AppNav hide={hide} />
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
      <main className="w-full px-5 py-6 md:px-10 md:py-8">
        <div className="mx-auto w-full max-w-[1180px]">
        {viewing ? (
          <div className="sl-notice sl-notice--lamp mb-5" role="status">
            <Eye aria-hidden="true" strokeWidth={2} />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="sl-notice__title">Viewing {workspace.name} as staff. Read-only, and every page is logged.</span>
              <form action={stopViewing}>
                <input type="hidden" name="workspaceId" value={workspace.id} />
                <button type="submit" className="sl-btn sl-btn--compact">
                  <X aria-hidden="true" />
                  Stop viewing
                </button>
              </form>
            </div>
          </div>
        ) : null}
        {workspace.suspended ? (
          <div className="sl-notice sl-notice--error mb-5" role="alert">
            <Ban aria-hidden="true" strokeWidth={2} />
            <span className="sl-notice__title">
              ScanLantern suspended this workspace{workspace.suspendedReason ? `: ${workspace.suspendedReason}` : "."} Scans and the API are off. Email support@scanlantern.com to sort it out.
            </span>
          </div>
        ) : null}
        <PathBar workspace={workspace.name} />
        {children}
        </div>
      </main>
    </div>
  );
}
