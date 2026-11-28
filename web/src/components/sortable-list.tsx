import type { ReactNode } from "react"
import { DragDropProvider } from "@dnd-kit/react"
import { isSortable, useSortable } from "@dnd-kit/react/sortable"
import { GripVertical } from "lucide-react"
import { cn } from "@/lib/utils"

/** An item of a list being edited, with a key that stays the same while it moves. */
export type Keyed<T> = { key: number; value: T }
let nextKey = 0
export const keyed = <T,>(value: T): Keyed<T> => ({ key: nextKey++, value })
/** The list with the item at `from` moved to `to`. */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  const copy = [...list]
  copy.splice(to, 0, ...copy.splice(from, 1))
  return copy
}

/** A list whose items are reordered by dragging their handle; `onMove` receives the old and new position. */
export function SortableList({ label, className, onMove, children }: { label: string; className?: string; onMove: (from: number, to: number) => void; children: ReactNode }) {
  return (
    <DragDropProvider onDragEnd={event => {
      const { source, canceled } = event.operation
      if (!canceled && isSortable(source) && source.initialIndex !== source.index) onMove(source.initialIndex, source.index)
    }}>
      <ul aria-label={label} className={className}>{children}</ul>
    </DragDropProvider>
  )
}

/** Makes an item of a `SortableList` draggable by its handle, and tells when it is being dragged. */
export function useSortableItem(id: number, index: number, disabled: boolean) {
  const { ref, handleRef, isDragging } = useSortable({ id, index, disabled })
  return { ref, handleRef, isDragging, dragging: isDragging ? "relative z-10 shadow-lg ring-1 ring-ring/40" : "" }
}

/** The grip an item is dragged by; it also moves the item with the keyboard. */
export function DragHandle({ handleRef, label, disabled, className }: { handleRef: (element: Element | null) => void; label: string; disabled: boolean; className?: string }) {
  return (
    <button type="button" ref={handleRef} aria-label={`Drag to reorder ${label}`} title="Drag to reorder" disabled={disabled}
      className={cn("flex h-8 w-6 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing disabled:pointer-events-none", className)}>
      <GripVertical className="size-4" />
    </button>
  )
}
