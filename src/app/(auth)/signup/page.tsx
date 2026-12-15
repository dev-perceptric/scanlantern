import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { AuthShell, param, type SearchParams } from "../AuthShell";
import { signUp } from "../actions";

export const metadata: Metadata = { title: "Sign up" };

export default async function SignUpPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  const domain = param(query.domain) ?? "";
  return (
    <AuthShell
      title="Make your free account"
      error={param(query.error)}
      footer={
        <>
          Have an account?{" "}
          <Link href="/login" className="font-semibold text-white underline">
            Log in
          </Link>
        </>
      }
    >
      <form action={signUp} className="space-y-4">
        <input type="hidden" name="domain" value={domain} />
        <Field label="Work email">
          <input name="email" type="email" autoComplete="email" required className={inputClass} />
        </Field>
        <Field label="Password" hint="At least 10 characters.">
          <input name="password" type="password" autoComplete="new-password" minLength={10} required className={inputClass} />
        </Field>
        <Field label="Company or team name">
          <input name="company" autoComplete="organization" required className={inputClass} />
        </Field>
        <button type="submit" className={`${buttonClass("primary")} w-full py-3`}>
          Make account
        </button>
        <p className="text-xs text-slate">
          By signing up you agree to our{" "}
          <Link href="/legal/terms" className="underline">
            terms
          </Link>{" "}
          and{" "}
          <Link href="/legal/acceptable-use" className="underline">
            acceptable use policy
          </Link>
          .
        </p>
      </form>
    </AuthShell>
  );
}
