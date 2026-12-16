import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LogIn } from "lucide-react";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { AuthShell, param, type SearchParams } from "../AuthShell";
import { logIn } from "../actions";

export const metadata: Metadata = { title: "Log in" };

export default async function LogInPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  const next = param(query.next);
  return (
    <AuthShell
      title="Log in"
      icon={LogIn}
      error={param(query.error)}
      ok={param(query.ok) === "reset" ? "Password changed. Log in with your new password." : undefined}
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="sl-link font-semibold">
            Make a free account
          </Link>
        </>
      }
    >
      <form action={logIn} className="space-y-5">
        {next ? <input type="hidden" name="next" value={next} /> : null}
        <Field label="Email">
          <input name="email" type="email" autoComplete="email" required defaultValue={param(query.email) ?? ""} className={inputClass} />
        </Field>
        <Field label="Password">
          <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
        </Field>
        <p className="-mt-2 text-right text-sm">
          <Link href="/forgot" className="sl-link">
            Forgot your password?
          </Link>
        </p>
        <button type="submit" className={`${buttonClass("primary")} w-full`}>
          <LogIn aria-hidden="true" />
          Log in
        </button>
      </form>
    </AuthShell>
  );
}
