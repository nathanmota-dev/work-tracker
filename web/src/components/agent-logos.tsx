import { cn } from "@/lib/utils"

/** Claude's spark: tapered rays around a common center. */
function ClaudeMark({ className }: { className?: string }) {
  const rays = [0, 28, 61, 90, 118, 152, 180, 208, 241, 270, 298, 332]
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <g fill="#D97757">
        {rays.map((angle, index) => (
          <path key={angle} transform={`rotate(${angle} 12 12)`}
            d={`M11.2 12 L12 ${index % 2 ? 2.6 : 1.4} L12.8 12 Z`} />
        ))}
        <circle cx="12" cy="12" r="2.1" />
      </g>
    </svg>
  )
}

/** opencode's block mark: a square frame around a lighter inner block. */
function OpencodeMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={className}>
      <path fill="currentColor" fillRule="evenodd" d="M4 3h16v18H4zM8 7v10h8V7z" />
      <path fill="currentColor" opacity="0.35" d="M8 11h8v6H8z" />
    </svg>
  )
}

export type AgentInfo = { id: string; name: string; blurb: string }

export const agentInfo: Record<string, AgentInfo> = {
  "claude-code": { id: "claude-code", name: "Claude Code", blurb: "Anthropic's coding agent. Uses your Claude subscription or API key." },
  opencode: { id: "opencode", name: "opencode", blurb: "Open-source agent that works with many model providers." },
}

/** The agent's mark on a neutral tile, sized by the caller. */
export function AgentLogo({ id, className }: { id: string; className?: string }) {
  const Mark = id === "claude-code" ? ClaudeMark : OpencodeMark
  return (
    <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg border bg-muted/40", className)}>
      <Mark className="size-3/5" />
    </span>
  )
}
