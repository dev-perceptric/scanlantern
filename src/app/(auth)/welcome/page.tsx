import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Building2, Plus } from "lucide-react";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { requireUser, workspaceFor } from "@/lib/auth";
import { AuthShell, param, type SearchParams } from "../AuthShell";
import { createOwnWorkspace, logOut } from "../actions";

export const metadata: Metadata = { title: "Make a workspace" };

/** For someone who left or was removed from every workspace. */
export default async function WelcomePage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const user = await requireUser();
  if (await workspaceFor(user.id)) redirect("/app");
  const query = await searchParams;
  return (
    <AuthShell title="You're not in a workspace" icon={Building2} error={param(query.error)}>
      <p className="mb-6 text-fg-2">If someone invited you, open the link in their email. Or make a workspace of your own.</p>
      <form action={createOwnWorkspace} className="space-y-5">
        <Field label="Company or team name">
          <input name="company" autoComplete="organization" required className={inputClass} />
        </Field>
        <button type="submit" className={`${buttonClass("primary")} w-full`}>
          <Plus aria-hidden="true" />
          Make a workspace
        </button>
      </form>
      <form action={logOut} className="mt-4">
        <button type="submit" className="sl-link text-sm">Log out</button>
      </form>
    </AuthShell>
  );
}
