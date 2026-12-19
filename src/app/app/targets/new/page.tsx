import Link from "next/link";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Globe, Plus } from "lucide-react";
import { Section } from "@/components/app/Kit";
import { Flash, PageTitle, param, type SearchParams } from "@/components/app/PageTitle";
import { Field, buttonClass, inputClass } from "@/components/ui";
import { addTarget } from "../../actions";

export const metadata: Metadata = { title: "Add a target" };

export default async function NewTargetPage({ searchParams }: { readonly searchParams: SearchParams }): Promise<ReactNode> {
  const query = await searchParams;
  return (
    <>
      <PageTitle title="Add a target" icon={Plus}>
        A domain or server you own. For private networks like 192.168.1.0/24, set up an{" "}
        <Link href="/app/agents" className="sl-link">
          internal agent
        </Link>
        .
      </PageTitle>
      <Flash error={param(query.error)} />
      <Section icon={Globe} title="Target">
        <form action={addTarget} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Domain or host name" hint="For example yourcompany.com or app.yourcompany.com. If you verify the main domain, its subdomains are covered too.">
              <input name="host" defaultValue={param(query.host) ?? ""} required autoComplete="off" spellCheck={false} placeholder="yourcompany.com" className={`${inputClass} font-mono [font-variation-settings:normal]`} />
            </Field>
            <label className="flex gap-3 self-start rounded-md bg-bg-6 p-4 text-sm text-fg-3 shadow-[inset_0_0_0_1px_var(--line)] md:mt-6">
              <input type="checkbox" name="consent" value="yes" required className="mt-1 size-4 shrink-0" />
              <span>
                I own this target or I have written permission from its owner to test it. I agree to the{" "}
                <Link href="/legal/acceptable-use" className="sl-link" target="_blank">
                  acceptable use policy
                </Link>
                .
              </span>
            </label>
          </div>
          <button type="submit" className={buttonClass("primary")}>
            <Plus aria-hidden="true" />
            Add target
          </button>
        </form>
      </Section>
    </>
  );
}
