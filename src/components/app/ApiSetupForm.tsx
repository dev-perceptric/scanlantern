import { Braces, Save, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Field, SectionTitle, buttonClass, inputClass } from "@/components/ui";
import { API_KINDS, API_KIND_LABEL, type ApiSetup } from "@/lib/api";
import { removeApi, setApi } from "@/app/app/actions";

const FILE_TYPES = ".json,.yaml,.yml,.graphql,.gql,.txt";

/** Where the API scan learns the endpoints of this target's API. Every request goes to the API address on this host. */
export function ApiSetupForm({ targetId, host, api, editable, allowed }: {
  readonly targetId: string;
  readonly host: string;
  readonly api: ApiSetup | undefined;
  readonly editable: boolean;
  readonly allowed: boolean;
}): ReactNode {
  return (
    <section id="api">
      <SectionTitle icon={Braces}>API scan</SectionTitle>
      <p className="mb-4 text-sm text-fg-3">
        {api ? `Set up: ${API_KIND_LABEL[api.kind]} at ${api.baseUrl}` : "Tell the API scan where your API is and how to read it."}
        {allowed ? "" : " API scans come with paid plans."}
      </p>
      {editable ? (
        <form action={setApi} className="space-y-4">
          <input type="hidden" name="targetId" value={targetId} />
          <Field label="Type">
            <select name="kind" defaultValue={api?.kind ?? "openapi"} className={inputClass}>
              {API_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {API_KIND_LABEL[kind]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="API address" hint={`Must be on ${host}. Include any path prefix, like /api/v1. For GraphQL, the endpoint itself.`}>
            <input name="baseUrl" type="url" defaultValue={api?.baseUrl ?? ""} placeholder={`https://${host}/api`} className={inputClass} />
          </Field>
          <Field label="Definition link" hint="OpenAPI: the JSON or YAML file. GraphQL: optional, a schema file. Leave empty to ask the GraphQL endpoint itself.">
            <input name="definitionUrl" type="url" defaultValue={api?.definitionUrl ?? ""} placeholder={`https://${host}/openapi.json`} className={inputClass} />
          </Field>
          <Field label="Or upload the file" hint="Up to 2 MB. An upload is used instead of the link.">
            <input name="definitionFile" type="file" accept={FILE_TYPES} className="text-sm text-fg-2" />
          </Field>
          {api?.definitionFile ? (
            <label className="flex items-center gap-2 text-sm text-fg-2">
              <input type="checkbox" name="keepFile" value="yes" defaultChecked className="size-4" />
              Keep the file uploaded before
            </label>
          ) : null}
          <button type="submit" className={buttonClass("shade")}>
            <Save aria-hidden="true" />
            Save API
          </button>
        </form>
      ) : null}
      {editable && api ? (
        <form action={removeApi} className="mt-3">
          <input type="hidden" name="targetId" value={targetId} />
          <button type="submit" className="sl-link inline-flex items-center gap-1.5 text-sm">
            <Trash2 size={14} aria-hidden="true" />
            Remove API
          </button>
        </form>
      ) : null}
    </section>
  );
}
