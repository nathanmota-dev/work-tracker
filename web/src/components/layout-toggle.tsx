import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

export type LayoutOption<T extends string> = { value: T; label: string; icon: LucideIcon }

/** Two or more page layouts (cards, board, calendar…) as a segmented pill next to the page actions. */
export function LayoutToggle<T extends string>({ label, value, options, onChange }: {
  label: string
  value: T
  options: LayoutOption<T>[]
  onChange: (value: T) => void
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex items-center rounded-full border bg-muted/50 p-0.5">
      {options.map(({ value: key, label: name, icon: Icon }) => (
        <button
          key={key}
          type="button"
          role="radio"
          aria-checked={value === key}
          aria-label={name}
          title={name}
          onClick={() => onChange(key)}
          className={cn(
            "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs text-muted-foreground transition-colors hover:text-foreground",
            value === key && "bg-background text-foreground shadow-sm",
          )}
        >
          <Icon className="size-3.5" />
          {name}
        </button>
      ))}
    </div>
  )
}
