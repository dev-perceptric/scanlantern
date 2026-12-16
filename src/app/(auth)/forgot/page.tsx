import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { KeyRound, Send } from "lucide-react";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { AuthShell, param, type SearchParams } from "../AuthShell";
import { requestReset } from "../actions";

export const metadata: Metadata = { title: "Reset your password" };

export default async function ForgotPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  return (
    <AuthShell
      title="Reset your password"
      icon={KeyRound}
      error={param(query.error)}
      ok={param(query.ok) === "sent" ? "If that email has an account, a reset link is on its way. It works for one hour." : undefined}
      footer={
        <>
          Remembered it?{" "}
          <Link href="/login" className="sl-link font-semibold">
            Log in
          </Link>
        </>
      }
    >
      <form action={requestReset} className="space-y-5">
        <Field label="Email">
          <input name="email" type="email" autoComplete="email" required className={inputClass} />
        </Field>
        <button type="submit" className={`${buttonClass("primary")} w-full`}>
          <Send aria-hidden="true" />
          Email me a reset link
        </button>
      </form>
    </AuthShell>
  );
}
