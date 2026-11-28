import type { ReactNode } from "react"
import { ChevronDown, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { DragHandle, useSortableItem } from "@/components/sortable-list"
import { cn } from "@/lib/utils"

/**
 * One entry of a `SortableList` edited in place: a drag handle, its heading
 * and, while closed, a detail line; opened, a panel with its fields and the
 * remove action.
 */
export function ExpandableRow({ id, heading, detail, index, open, disabled, removeLabel, onToggle, onRemove, children }: {
  id: number; heading: string; detail: string; index: number; open: boolean; disabled: boolean; removeLabel: string
  onToggle: () => void; onRemove: () => void; children: ReactNode
}) {
  const { ref, handleRef, dragging } = useSortableItem(id, index, disabled)
  return (
    <li ref={ref} className={cn("bg-background transition-shadow", open ? "my-2 rounded-xl border first:mt-0" : "rounded-lg border-b last:border-b-0 [&:has(+li_[aria-expanded=true])]:border-b-0", dragging)}>
      <div className={cn("group flex items-center gap-1", open ? "pt-2.5 pr-4 pb-2 pl-1.5" : "-mx-1.5")}>
        <DragHandle handleRef={handleRef} label={heading} disabled={disabled} />
        <button type="button" aria-expanded={open} onClick={onToggle}
          className={cn("flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
            open ? "py-1" : "px-1.5 py-3 hover:bg-muted/40")}>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{heading}</span>
            {!open && detail && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{detail}</span>}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform group-hover:text-foreground", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div className="space-y-4 px-4 pb-4 animate-in fade-in-0 slide-in-from-top-1">
          {children}
          <div className="flex justify-end border-t pt-3">
            <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={onRemove}
              className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive dark:border-destructive/40 dark:bg-transparent dark:hover:bg-destructive/10">
              <Trash2 />{removeLabel}
            </Button>
          </div>
        </div>
      )}
    </li>
  )
}
