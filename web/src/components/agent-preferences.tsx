import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { SelectControl } from "@/components/ui/select-control"
import { EffortSlider } from "@/components/ui/effort-slider"
import { LoadState, Panel, controlClass } from "@/components/workspace-ui"
import { AgentLogo, agentInfo } from "@/components/agent-logos"
import { agentBadges, type AgentState } from "@/components/agent-status"
import { useApi } from "@/lib/api"
import { cn } from "@/lib/utils"
import { diagnosticBlocks, useIntegrations, type Target } from "@/lib/integrations"
import type { Provider, Providers } from "@/lib/agent"

/** The agent, model and effort new runs use on this device; Apply and every skill read them. */
export function useAgentPreferences() {
  const api = useApi<Providers>("acp/providers")
  const [provider, setProvider] = useState(
    localStorage.getItem("work-tracker-provider") ?? "",
  )
  const [model, setModel] = useState(
    localStorage.getItem("work-tracker-model") ?? "",
  )
  const [effort, setEffort] = useState(
    localStorage.getItem("work-tracker-effort") ?? "",
  )
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState("")
  return { api, provider, setProvider, model, setModel, effort, setEffort, saved, setSaved, error, setError }
}

type Readiness = (typeof agentBadges)[AgentState]

/** Ready, failed, missing or untested, from the agent's last diagnostic. */
function useReadiness() {
  const status = useIntegrations()
  return (id: string): Readiness | undefined => {
    const entry = status.data?.entries.find(item => item.target === `acp/${id}` as Target)
    if (!entry) return undefined
    if (!entry.executable) return agentBadges.missing
    const checks = entry.diagnostic?.checks
    if (!checks?.length) return agentBadges.untested
    return checks.some(diagnosticBlocks) ? agentBadges.failed : agentBadges.ready
  }
}

function AgentChoice({ provider, selected, isDefault, state, onSelect }: {
  provider: Provider
  selected: boolean
  isDefault: boolean
  state?: Readiness
  onSelect: () => void
}) {
  const info = agentInfo[provider.id]
  return (
    <button type="button" role="radio" aria-checked={selected} onClick={onSelect}
      className={cn("flex w-full cursor-pointer items-start gap-3 rounded-xl border bg-background p-4 text-left transition-colors hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring",
        selected && "border-foreground ring-1 ring-foreground")}>
      <AgentLogo id={provider.id} />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-semibold">{provider.displayName}</span>
          {isDefault && <span className="text-xs text-muted-foreground">Workspace default</span>}
          {state && <Badge variant="outline" className={cn("ml-auto", state.className)}>{state.label}</Badge>}
        </span>
        {info && <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">{info.blurb}</span>}
      </span>
    </button>
  )
}

function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t pt-5 first:border-t-0 first:pt-0 md:grid-cols-[14rem_1fr] md:gap-8">
      <div>
        <h3 className="text-sm font-medium">{title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{hint}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

export function AgentPreferences({ preferences }: { preferences: ReturnType<typeof useAgentPreferences> }) {
  const { api, provider, setProvider, model, setModel, effort, setEffort, saved, setSaved, error, setError } = preferences
  const stateOf = useReadiness()
  const current = provider || api.data?.default || ""
  const selected = api.data?.providers.find((p) => p.id === current)
  return (
    <Panel title="Agent preferences">
      <p className="mb-6 text-sm text-muted-foreground">
        Default agent, model and effort for new runs on this device. You can still change them on each run.
      </p>
      <LoadState {...api} retry={api.refresh} />
      {api.data && (
        <form
          className="space-y-6"
          onSubmit={(e) => {
            e.preventDefault()
            setSaved(false)
            if ((provider && !selected) || (model && !selected?.models.includes(model)) || (effort && !selected?.efforts?.includes(effort))) { setError("Choose an available agent, model and effort before saving preferences."); return }
            setError("")
            localStorage.setItem("work-tracker-provider", provider)
            localStorage.setItem("work-tracker-model", model)
            localStorage.setItem("work-tracker-effort", effort)
            setSaved(true)
          }}
        >
          <Section title="Agent" hint="The program that runs your skills. It must be installed and pass its test in Connection.">
            <div role="radiogroup" aria-label="Preferred agent" className="grid gap-3 lg:grid-cols-2">
              {api.data.providers.map((p) => (
                <AgentChoice key={p.id} provider={p} selected={p.id === current} isDefault={p.id === api.data?.default}
                  state={stateOf(p.id)}
                  onSelect={() => { setProvider(p.id); setModel(""); setEffort(""); setSaved(false) }} />
              ))}
            </div>
          </Section>
          <Section title="Model" hint="Which model the agent uses. Provider default follows the agent's own configuration.">
            <SelectControl
              aria-label="Preferred model"
              className={cn(controlClass, "w-full md:max-w-sm")}
              value={model}
              onChange={(e) => {
                setModel(e.target.value)
                setSaved(false)
              }}
            >
              <option value="">Provider default</option>
              {selected?.models.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </SelectControl>
          </Section>
          {!!selected?.efforts?.length && (
            <Section title="Effort" hint="How much the model thinks before answering. Higher is slower but more careful.">
              <div className="md:max-w-sm">
                <EffortSlider
                  label="Preferred effort"
                  levels={selected.efforts}
                  value={effort}
                  onChange={(level) => {
                    setEffort(level)
                    setSaved(false)
                  }}
                />
              </div>
            </Section>
          )}
          <div className="flex flex-wrap items-center gap-3 border-t pt-5">
            <Button size="sm">Save preferences</Button>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            {saved && (
              <p role="status" className="text-sm text-muted-foreground">
                Preferences saved.
              </p>
            )}
          </div>
        </form>
      )}
    </Panel>
  )
}
