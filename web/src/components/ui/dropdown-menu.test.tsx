import { fireEvent, render, screen } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuShortcut,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "./dropdown-menu"

it("renders checkbox items, shortcuts and an open submenu", () => {
  const toggle = vi.fn()
  render(
    <DropdownMenu open>
      <DropdownMenuTrigger>Menu</DropdownMenuTrigger>
      <DropdownMenuContent>
        <DropdownMenuCheckboxItem checked onCheckedChange={toggle}>
          Weekends<DropdownMenuShortcut>⌘E</DropdownMenuShortcut>
        </DropdownMenuCheckboxItem>
        <DropdownMenuSub open>
          <DropdownMenuSubTrigger>Number of days</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>Seven</DropdownMenuSubContent>
        </DropdownMenuSub>
      </DropdownMenuContent>
    </DropdownMenu>,
  )
  const item = screen.getByRole("menuitemcheckbox", { name: /Weekends/ })
  expect(item).toHaveAttribute("aria-checked", "true")
  expect(screen.getByText("⌘E")).toHaveAttribute("data-slot", "dropdown-menu-shortcut")
  expect(screen.getByRole("menuitem", { name: "Number of days" })).toHaveAttribute("data-state", "open")
  expect(screen.getByText("Seven")).toBeInTheDocument()
  fireEvent.click(item)
  expect(toggle).toHaveBeenCalledWith(false)
})
