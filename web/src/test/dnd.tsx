import type { ReactNode } from "react"
import { act } from "@testing-library/react"

/**
 * A double of `@dnd-kit/react` and `@dnd-kit/react/sortable` for jsdom, which
 * cannot drag: mock both with this module and call `dragTo` to end a drag.
 */
let onDragEnd: ((event: unknown) => void) | undefined
export function DragDropProvider({ onDragEnd: handler, children }: { onDragEnd: (event: unknown) => void; children: ReactNode }) {
  onDragEnd = handler
  return <>{children}</>
}
export const isSortable = () => true
export const useSortable = () => ({ ref: () => {}, handleRef: () => {}, isDragging: false })
/** Ends a drag of the item at `from` over position `to`; `canceled` drops it back. */
export function dragTo(from: number, to: number, canceled = false) {
  act(() => onDragEnd!({ operation: { canceled, source: { initialIndex: from, index: to } } }))
}
