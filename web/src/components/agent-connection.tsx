import { cloneElement, useId, type ReactElement, type ReactNode } from "react"
import { Loader2, RotateCcw, Save, Stethoscope } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { LoadState, Panel } from "@/components/workspace-ui"
import { AgentLogo, agentInfo } from "@/components/agent-logos"
import { useIntegrationDraft } from "@/components/integration-settings"
import { cn } from "@/lib/utils"
import { DiagnosticChecks } from "@/components/agent-status"

/** A labelled control with a plain-language explanation of what it does. */
function ExplainedField({ label, help, example, children }: { label: string; help: ReactNode; example?: ReactNode; children: ReactElement<{ id?: string; "aria-describedby"?: string }> }) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <label htmlFor={id} className="text-xs font-medium">{label}</label>
      {cloneElement(children, { id, "aria-describedby": `${id}-help` })}
      <span id={`${id}-help`} className="text-xs leading-relaxed text-muted-foreground">{help}</span>
      {example && <span className="text-xs text-muted-foreground">Example: <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">{example}</code></span>}
    </div>
  )
}

type Draft = ReturnType<typeof useIntegrationDraft>

/** The command, arguments and environment that start the agent, each explained. */
function ConnectionForm({ d, busy, provider }: { d: Draft; busy: boolean; provider: string }) {
  return (
    <Panel title="How the agent starts">
      <form className="space-y-6" onSubmit={event => { event.preventDefault(); void d.save() }}>
        <div role="radiogroup" aria-label="Agent" className="grid gap-2 sm:grid-cols-2">
          {d.options.map(option => {
            const id = option.replace("acp/", "")
            const selected = option === d.target
            return (
              <button key={option} type="button" role="radio" aria-checked={selected} disabled={busy || d.dirty}
                onClick={() => d.choose(option)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-left text-sm font-medium transition-colors hover:bg-accent/50 disabled:cursor-not-allowed disabled:opacity-50",
                  selected && "border-foreground ring-1 ring-foreground")}>
                <AgentLogo id={id} className="size-8" />
                {agentInfo[id]?.name ?? id}
              </button>
            )
          })}
        </div>
        {d.dirty && <p className="text-xs text-muted-foreground">Save or reload your edits before switching agents.</p>}
        {d.draft && (
          <div className="grid gap-x-6 gap-y-5 lg:grid-cols-2">
            <div className="lg:col-span-2">
              <ExplainedField label="Executable command"
                help="The program Work Tracker runs to start the agent. A plain name works when the agent is on your PATH; otherwise enter the full path to it."
                example={provider === "claude-code" ? "claude-code-acp" : "/home/you/.opencode/bin/opencode"}>
                <Input required value={d.draft.command} disabled={busy} className="font-mono"
                  onChange={event => d.edit(() => d.setDraft({ ...d.draft!, command: event.target.value }))} />
              </ExplainedField>
            </div>
            <ExplainedField label="Arguments"
              help={<>Extra words added after the command, as a JSON list. Saved values are hidden as <code className="font-mono">[stored argument N]</code>: leave them as they are to keep them.</>}
              example={'["acp"]'}>
              <Textarea className="min-h-36 font-mono text-xs" value={d.args} spellCheck={false} disabled={busy}
                onChange={event => d.edit(() => d.setArgs(event.target.value))} />
            </ExplainedField>
            <ExplainedField label="Environment variables"
              help="Settings passed to the agent when it starts, such as an API key or a proxy, as a JSON object. Leave {} when you have none. Saved values are hidden."
              example={'{ "ANTHROPIC_API_KEY": "sk-..." }'}>
              <Textarea className="min-h-36 font-mono text-xs" value={d.env} spellCheck={false} disabled={busy}
                onChange={event => d.edit(() => d.setEnv(event.target.value))} />
            </ExplainedField>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
          <Button size="sm" disabled={!d.dirty || busy}><Save /> Save changes</Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={d.reload}><RotateCcw /> Discard and reload</Button>
          {d.notice && <p role="status" className="text-sm text-muted-foreground">{d.notice}</p>}
        </div>
        {(d.error || d.status.error) && <p role="alert" className="text-sm text-destructive">{d.error || d.status.error}</p>}
      </form>
    </Panel>
  )
}

/** Runs the agent's diagnostic with the saved settings and lists each check. */
function ConnectionTest({ d, busy, name }: { d: Draft; busy: boolean; name: string }) {
  const diagnostic = d.diagnostic?.diagnostic
  return (
    <Panel title="Test connection">
      <div className="space-y-4">
        <p className="text-xs leading-relaxed text-muted-foreground">
          Starts {name} with the saved settings and checks that it answers and is signed in.
        </p>
        <div className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
          <span className="text-muted-foreground">Program found</span>
          <span className={cn("font-medium", d.diagnostic?.executable === false && "text-destructive")}>
            {d.diagnostic ? d.diagnostic.executable ? "Yes" : "No" : "Checking…"}
          </span>
        </div>
        <ExplainedField label="Model to test" help="Leave empty to test the agent's default model.">
          <Input value={d.model} placeholder="Provider default" onChange={event => d.setModel(event.target.value)} />
        </ExplainedField>
        <Button type="button" className="w-full" disabled={d.dirty || busy} onClick={() => { d.setNotice(""); void d.status.test([d.target], d.model) }}>
          {d.status.testing ? <><Loader2 className="animate-spin" /> Testing…</> : <><Stethoscope /> Test {name}</>}
        </Button>
        {d.dirty && <p className="text-xs text-muted-foreground">Save your changes before testing.</p>}
        {diagnostic ? (
          <div className="space-y-2 border-t pt-3">
            <p className="text-xs text-muted-foreground">
              Last checked {new Date(diagnostic.checkedAt).toLocaleString()} · {diagnostic.model || "provider default"}
            </p>
            <DiagnosticChecks checks={diagnostic.checks} />
          </div>
        ) : <p className="border-t pt-3 text-xs text-muted-foreground">Not tested yet with these settings.</p>}
        <p className="text-xs leading-relaxed text-muted-foreground">
          If sign-in fails, run the agent's login command in a terminal (for opencode: <code className="font-mono">opencode auth login</code>) and test again.
        </p>
        {d.status.testError && <p role="alert" className="text-sm text-destructive">{d.status.testError}</p>}
      </div>
    </Panel>
  )
}

/** Agent › Connection: how Work Tracker starts the agent, with a test that proves it works. */
export function AgentConnection() {
  const d = useIntegrationDraft("acp")
  const busy = d.saving || d.status.testing
  const provider = d.target.replace("acp/", "")
  const name = agentInfo[provider]?.name ?? provider
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-dashed bg-muted/20 px-4 py-3 text-sm text-muted-foreground">
        <span className="font-medium text-foreground">You usually don't need this page.</span>{" "}
        Work Tracker starts {name} for you with the right settings. Change these fields only if the test below fails,
        for example when the agent is installed in an unusual folder or needs an extra variable such as an API key.
      </div>
      <LoadState {...d.api} retry={d.api.refresh} />
      {d.api.data && (
        <div className="grid items-stretch gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <ConnectionForm d={d} busy={busy} provider={provider} />
          <ConnectionTest d={d} busy={busy} name={name} />
        </div>
      )}
    </div>
  )
}
