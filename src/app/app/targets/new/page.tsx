import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { addTarget } from "../../actions";

export const metadata: Metadata = { title: "Add a target" };

export default async function NewTargetPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  return (
    <>
      <PageTitle title="Add a target">A domain, subdomain or server name you own.</PageTitle>
      <Flash error={param(query.error)} />
      <form action={addTarget} className="max-w-xl space-y-6 rounded-lg bg-white p-6">
        <Field label="Domain or host name" hint="For example yourcompany.com or app.yourcompany.com. If you verify the main domain, its subdomains are covered too.">
          <input name="host" defaultValue={param(query.host) ?? ""} required autoComplete="off" spellCheck={false} placeholder="yourcompany.com" className={`${inputClass} font-mono`} />
        </Field>
        <label className="flex gap-3 rounded-md border border-line bg-paper p-4 text-sm">
          <input type="checkbox" name="consent" value="yes" required className="mt-1 h-4 w-4 accent-night" />
          <span>
            I own this target or I have written permission from its owner to test it. I agree to the{" "}
            <Link href="/legal/acceptable-use" className="underline" target="_blank">
              acceptable use policy
            </Link>
            .
          </span>
        </label>
        <button type="submit" className={buttonClass("primary")}>
          Add target
        </button>
      </form>
    </>
  );
}
