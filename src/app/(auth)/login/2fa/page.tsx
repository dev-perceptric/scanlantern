import type { Metadata } from "next";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { ArrowLeftRight, ShieldCheck, Smartphone } from "lucide-react";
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
    <AuthShell title="Enter your code" icon={Smartphone} error={param(query.error)}>
      <form action={checkTwoFactor} className="space-y-5">
        {param(query.next) ? <input type="hidden" name="next" value={param(query.next)} /> : null}
        <Field label="6-digit code from your authenticator app">
          <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required autoFocus className={`${inputClass} font-mono text-lg tracking-widest [font-variation-settings:normal]`} />
        </Field>
        <button type="submit" className={`${buttonClass("primary")} w-full`}>
          <ShieldCheck aria-hidden="true" />
          Check code
        </button>
      </form>
      <form action={logOut} className="mt-4">
        <button type="submit" className="sl-link inline-flex items-center gap-1.5 text-sm">
          <ArrowLeftRight size={14} aria-hidden="true" />
          Use a different account
        </button>
      </form>
    </AuthShell>
  );
}
