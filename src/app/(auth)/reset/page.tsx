import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LockKeyhole, Save } from "lucide-react";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { AuthShell, param, type SearchParams } from "../AuthShell";
import { resetPassword } from "../actions";

export const metadata: Metadata = { title: "Pick a new password" };

export default async function ResetPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  const token = param(query.token) ?? "";
  return (
    <AuthShell title="Pick a new password" icon={LockKeyhole} error={param(query.error) ?? (token ? undefined : "This link is missing its code. Open the link from the email again.")}>
      <form action={resetPassword} className="space-y-5">
        <input type="hidden" name="token" value={token} />
        <Field label="New password" hint="At least 10 characters. You'll be logged out everywhere else.">
          <input name="password" type="password" autoComplete="new-password" minLength={10} required className={inputClass} />
        </Field>
        <button type="submit" disabled={!token} className={`${buttonClass("primary")} w-full`}>
          <Save aria-hidden="true" />
          Save new password
        </button>
      </form>
    </AuthShell>
  );
}
