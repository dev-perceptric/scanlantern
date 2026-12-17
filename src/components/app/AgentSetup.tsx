"use client";

import { useActionState, type ReactNode } from "react";
import { Apple, KeyRound, LoaderCircle, Monitor, PackagePlus, Server } from "lucide-react";
import { Field, Notice, buttonClass, inputClass } from "@/components/ui";
import { createAgent, type AgentCreated } from "@/app/app/actions";

function Code({ children }: { readonly children: ReactNode }): ReactNode {
  return <pre className="sl-code overflow-x-auto whitespace-pre-wrap break-all rounded-md bg-bg-6 px-4 py-3 text-sm">{children}</pre>;
}

/** The commands to install an agent. With a token they're ready to paste; without one they show a placeholder. */
export function InstallSteps({ baseUrl, token }: { readonly baseUrl: string; readonly token: string }): ReactNode {
  const linux = `${baseUrl}/downloads/agent/scanlantern-agent-linux-amd64`;
  const windows = `${baseUrl}/downloads/agent/scanlantern-agent-windows-amd64.exe`;
  return (
    <div className="space-y-5 text-sm text-fg-3">
      <div>
        <p className="sl-label mb-2 flex items-center gap-2">
          <Server size={15} aria-hidden="true" />
          Linux, as a service that starts on boot
        </p>
        <Code>{`curl -fsSLo scanlantern-agent ${linux}\nchmod +x scanlantern-agent\nsudo ./scanlantern-agent install --token ${token}`}</Code>
        <p className="mt-2 text-xs text-fg-4">Use the ARM64 file on a Raspberry Pi. Check it with: systemctl status scanlantern-agent</p>
      </div>
      <div>
        <p className="sl-label mb-2 flex items-center gap-2">
          <Monitor size={15} aria-hidden="true" />
          Windows, as a service that starts on boot
        </p>
        <Code>{`Invoke-WebRequest ${windows} -OutFile scanlantern-agent.exe\n.\\scanlantern-agent.exe install --token ${token}`}</Code>
        <p className="mt-2 text-xs text-fg-4">Run it in PowerShell opened with Run as administrator. Check it with: Get-Service ScanLanternAgent. Remove it with: .\scanlantern-agent.exe uninstall</p>
      </div>
      <div>
        <p className="sl-label mb-2 flex items-center gap-2">
          <Apple size={15} aria-hidden="true" />
          macOS, to try it
        </p>
        <Code>{`curl -fsSLo scanlantern-agent ${baseUrl}/downloads/agent/scanlantern-agent-darwin-arm64\nchmod +x scanlantern-agent\n./scanlantern-agent run --token ${token}`}</Code>
        <p className="mt-2 text-xs text-fg-4">It runs until you close the window. Use the darwin-amd64 file on an Intel Mac.</p>
      </div>
    </div>
  );
}

const START: AgentCreated = {};

/** Makes an agent and shows its token once, with the install commands filled in. */
export function AgentCreator({ baseUrl, disabled }: { readonly baseUrl: string; readonly disabled: boolean }): ReactNode {
  const [state, action, pending] = useActionState(createAgent, START);
  if (state.token) {
    return (
      <div className="space-y-5">
        <Notice kind="ok">Agent {state.name} is ready. Copy its token now. We only keep a fingerprint of it, so it can&apos;t be shown again.</Notice>
        <div>
          <p className="sl-label mb-2 flex items-center gap-2">
            <KeyRound size={15} aria-hidden="true" />
            Token
          </p>
          <code className="sl-code block select-all break-all rounded-md bg-bg-6 px-4 py-3">{state.token}</code>
        </div>
        <InstallSteps baseUrl={baseUrl} token={state.token} />
        <p className="text-sm text-fg-3">Once it runs, reload this page: the agent shows as online. Then add a network for it below.</p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      {state.error ? <Notice kind="error">{state.error}</Notice> : null}
      <Field label="Agent name" hint="Where it runs, like Office, Warehouse or AWS VPC.">
        <input name="name" required maxLength={60} autoComplete="off" disabled={disabled} className={inputClass} />
      </Field>
      <button type="submit" disabled={disabled || pending} className={buttonClass("primary")}>
        {pending ? <LoaderCircle aria-hidden="true" className="sl-spin" /> : <PackagePlus aria-hidden="true" />}
        {pending ? "Making agent…" : "Make agent"}
      </button>
    </form>
  );
}
