import { LogIn, Save, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Field, SectionTitle, buttonClass, inputClass } from "@/components/ui";
import { LOGIN_METHODS, LOGIN_METHOD_LABEL, type LoginSummary } from "@/lib/login";
import { removeLogin, setLogin } from "@/app/app/actions";

function describe(login: LoginSummary): string {
  if (login.method === "headers") return `Scans send ${login.headerNames.join(", ")}. Saved values are hidden.`;
  return `Scans log in at ${login.loginUrl ?? ""} as ${login.username}. The password is hidden.`;
}

/** How the website crawl, attack and API scans log in to this target. Secrets are never shown again after saving. */
export function LoginSetupForm({ targetId, host, login, editable, allowed }: {
  readonly targetId: string;
  readonly host: string;
  readonly login: LoginSummary | undefined;
  readonly editable: boolean;
  readonly allowed: boolean;
}): ReactNode {
  const keepHint = login ? " Leave empty to keep the saved one." : "";
  return (
    <section id="login">
      <SectionTitle icon={LogIn}>Login for scans</SectionTitle>
      <p className="mb-4 text-sm text-fg-3">
        {login ? describe(login) : "Let the website crawl, attack and API scans see pages behind your login. Use a test account."}
        {allowed ? "" : " Login scans come with paid plans."}
      </p>
      {editable && allowed ? (
        <form action={setLogin} className="space-y-4">
          <input type="hidden" name="targetId" value={targetId} />
          <Field label="How to log in">
            <select name="method" defaultValue={login?.method ?? "headers"} className={inputClass}>
              {LOGIN_METHODS.map((method) => (
                <option key={method} value={method}>
                  {LOGIN_METHOD_LABEL[method]}
                </option>
              ))}
            </select>
          </Field>
          <fieldset className="space-y-4 rounded-md bg-bg-7 p-4">
            <legend className="px-1 text-sm font-bold text-fg-2">Headers or cookie</legend>
            <Field label="Headers" hint={`One per line, up to 5. For a session, copy the Cookie header from your browser.${login?.method === "headers" ? keepHint : ""}`}>
              <textarea name="headers" rows={3} placeholder={"Authorization: Bearer your-token\nCookie: session=abc123"} className={`${inputClass} font-mono text-sm`} />
            </Field>
          </fieldset>
          <fieldset className="space-y-4 rounded-md bg-bg-7 p-4">
            <legend className="px-1 text-sm font-bold text-fg-2">Login form</legend>
            <Field label="Login address" hint={`Where the form sends the username and password. Must be on ${host}.`}>
              <input name="loginUrl" type="url" defaultValue={login?.loginUrl ?? ""} placeholder={`https://${host}/login`} className={inputClass} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Username field">
                <input name="userField" defaultValue={login?.userField ?? "username"} className={inputClass} />
              </Field>
              <Field label="Password field">
                <input name="passField" defaultValue={login?.passField ?? "password"} className={inputClass} />
              </Field>
            </div>
            <Field label="Username">
              <input name="username" defaultValue={login?.username ?? ""} autoComplete="off" className={inputClass} />
            </Field>
            <Field label="Password" hint={login?.method === "form" ? keepHint.trim() : undefined}>
              <input name="password" type="password" autoComplete="new-password" className={inputClass} />
            </Field>
            <Field label="Text shown only when logged in" hint="Like Log out or your username. The scan uses it to notice when it gets logged out.">
              <input name="loggedInText" defaultValue={login?.loggedInText ?? ""} placeholder="Log out" className={inputClass} />
            </Field>
          </fieldset>
          <button type="submit" className={buttonClass("shade")}>
            <Save aria-hidden="true" />
            Save login
          </button>
        </form>
      ) : null}
      {editable && login ? (
        <form action={removeLogin} className="mt-3">
          <input type="hidden" name="targetId" value={targetId} />
          <button type="submit" className="sl-link inline-flex items-center gap-1.5 text-sm">
            <Trash2 size={14} aria-hidden="true" />
            Remove login
          </button>
        </form>
      ) : null}
    </section>
  );
}
