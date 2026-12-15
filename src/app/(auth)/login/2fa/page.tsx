import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { getSession } from "@/lib/auth";
import { AuthShell, param, type SearchParams } from "../../AuthShell";
import { checkTwoFactor, logOut } from "../../actions";

export const metadata: Metadata = { title: "Enter your code" };

export default async function TwoFactorPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!session.pending2fa) redirect("/app");
  const query = await searchParams;
  return (
    <AuthShell title="Enter your code" error={param(query.error)}>
      <form action={checkTwoFactor} className="space-y-4">
        <Field label="6-digit code from your authenticator app">
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus className={`${inputClass} font-mono text-lg tracking-widest`} />
        </Field>
        <button type="submit" className={`${buttonClass("primary")} w-full py-3`}>
          Check code
        </button>
      </form>
      <form action={logOut} className="mt-4">
        <button type="submit" className="text-sm text-slate underline">
          Use a different account
        </button>
      </form>
    </AuthShell>
  );
}
