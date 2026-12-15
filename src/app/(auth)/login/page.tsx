import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { AuthShell, param, type SearchParams } from "../AuthShell";
import { logIn } from "../actions";

export const metadata: Metadata = { title: "Log in" };

export default async function LogInPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  return (
    <AuthShell
      title="Log in"
      error={param(query.error)}
      footer={
        <>
          New here?{" "}
          <Link href="/signup" className="font-semibold text-white underline">
            Make a free account
          </Link>
        </>
      }
    >
      <form action={logIn} className="space-y-4">
        <Field label="Email">
          <input name="email" type="email" autoComplete="email" required className={inputClass} />
        </Field>
        <Field label="Password">
          <input name="password" type="password" autoComplete="current-password" required className={inputClass} />
        </Field>
        <button type="submit" className={`${buttonClass("primary")} w-full py-3`}>
          Log in
        </button>
      </form>
    </AuthShell>
  );
}
