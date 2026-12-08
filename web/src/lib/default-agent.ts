import { useState, useSyncExternalStore } from "react"
import { useApi } from "./api"
import { supportedEffort, type Providers } from "./agent"

export type SavedAgent = { provider: string; model: string; effort: string }

const read = (key: string) => { try { return localStorage.getItem(key) ?? "" } catch { return "" } }
const listeners = new Set<() => void>()
let snapshot: SavedAgent = { provider: "", model: "", effort: "" }

/** The same object until a saved value changes, as useSyncExternalStore requires. */
function savedAgent() {
  const next = { provider: read("work-tracker-provider"), model: read("work-tracker-model"), effort: read("work-tracker-effort") }
  if (next.provider !== snapshot.provider || next.model !== snapshot.model || next.effort !== snapshot.effort) snapshot = next
  return snapshot
}

/** Saves the agent new runs start with and updates every screen that shows it. */
export function saveAgent({ provider, model, effort }: SavedAgent) {
  try {
    localStorage.setItem("work-tracker-provider", provider)
    localStorage.setItem("work-tracker-model", model)
    localStorage.setItem("work-tracker-effort", effort)
  } catch { /* private storage */ }
  listeners.forEach(listener => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The saved agent with this form's unsaved changes, which are dropped once another agent is saved. */
export function useAgentDraft() {
  const saved = useSyncExternalStore(subscribe, savedAgent)
  const [draft, setDraft] = useState({ base: saved, value: saved })
  const current = draft.base === saved ? draft.value : saved
  const change = (patch: Partial<SavedAgent>) => setDraft(previous => ({ base: saved, value: { ...(previous.base === saved ? previous.value : saved), ...patch } }))
  return {
    ...current, changed: current !== saved,
    setProvider: (provider: string) => change({ provider, model: "", effort: "" }),
    setModel: (model: string) => change({ model }),
    setEffort: (effort: string) => change({ effort }),
  }
}

/**
 * The agent, model and effort of the last run or of Agent › Setup, falling back to the workspace default.
 * A form that lets the user change them calls `remember` when its run starts, so the next runs use the same agent.
 */
export function useDefaultAgent() {
  const api = useApi<Providers>("acp/providers")
  const { provider, model, effort, changed, setProvider, setModel, setEffort } = useAgentDraft()
  const selectedProvider = api.data?.providers.find(item => item.id === provider) ?? api.data?.providers.find(item => item.id === api.data?.default) ?? api.data?.providers[0]
  const effectiveModel = selectedProvider?.models.includes(model) ? model : ""
  const effectiveEffort = supportedEffort(selectedProvider, effort)
  return {
    api, selectedProvider, effectiveModel, effectiveEffort, setProvider, setModel, setEffort,
    // Without a change there is nothing to save: a saved model missing from a temporarily incomplete list is kept.
    remember: () => { if (changed && selectedProvider) saveAgent({ provider: selectedProvider.id, model: effectiveModel, effort: effectiveEffort }) },
  }
}
