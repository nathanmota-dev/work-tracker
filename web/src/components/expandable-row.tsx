import type { ReactNode } from "react"
import { ArrowDown, ArrowUp, ChevronDown, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * One entry of a list edited in place: its heading and, while closed, a detail
 * line; opened, its fields with Move up, Move down and the remove action.
 */
export function ExpandableRow({ heading, detail, index, count, open, disabled, removeLabel, onToggle, onMove, onRemove, children }: {
  heading: string; detail: string; index: number; count: number; open: boolean; disabled: boolean; removeLabel: string
  onToggle: () => void; onMove: (offset: -1 | 1) => void; onRemove: () => void; children: ReactNode
}) {
  return (
    <li className="border-b last:border-b-0">
      <button type="button" aria-expanded={open} onClick={onToggle}
        className="flex w-full cursor-pointer items-center gap-3 py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{heading}</span>
          {!open && detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-4 pb-4 animate-in fade-in-0">
          {children}
          <div className="flex items-center gap-1">
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Move up" disabled={disabled || index === 0} onClick={() => onMove(-1)}><ArrowUp /></Button>
            <Button type="button" size="icon-sm" variant="ghost" aria-label="Move down" disabled={disabled || index === count - 1} onClick={() => onMove(1)}><ArrowDown /></Button>
            <Button type="button" size="sm" variant="ghost" className="ml-auto text-destructive hover:text-destructive" disabled={disabled} onClick={onRemove}>
              <Trash2 />{removeLabel}
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}
