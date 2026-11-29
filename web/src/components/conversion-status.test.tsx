import { fireEvent, render, screen, within } from "@testing-library/react"
import { expect, it, vi } from "vitest"
import { ConversionStatus } from "./conversion-status"
import type { ResumeConversion } from "@/lib/profile-sources"

const conversion = (patch: Partial<ResumeConversion>): ResumeConversion => ({ id: "c1", file: "cv.pdf", phase: "extracting", error: null, warnings: [], startedAt: "2026-11-29T00:00:00.000Z", ...patch })
const steps = () => within(screen.getByRole("list", { name: "Conversion steps" })).getAllByRole("listitem")

it("shows the steps of a running conversion and cancels it", () => {
  const onCancel = vi.fn()
  const { rerender } = render(<ConversionStatus conversion={conversion({})} busy={false} onCancel={onCancel} onDismiss={vi.fn()} />)
  expect(screen.getByRole("status")).toHaveTextContent("Converting cv.pdf into your profile…")
  expect(steps().map(step => step.textContent)).toEqual(["Reading the text", "Structuring with your agent"])
  expect(steps()[0]).toHaveAttribute("aria-current", "step")
  rerender(<ConversionStatus conversion={conversion({ phase: "converting" })} busy={false} onCancel={onCancel} onDismiss={vi.fn()} />)
  expect(steps()[1]).toHaveAttribute("aria-current", "step")
  rerender(<ConversionStatus conversion={conversion({ phase: "fallback" })} busy={false} onCancel={onCancel} onDismiss={vi.fn()} />)
  expect(steps().map(step => step.textContent)).toEqual(["Reading the text", "The text could not be used", "Reading the PDF itself"])
  expect(steps()[2]).toHaveAttribute("aria-current", "step")
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }))
  expect(onCancel).toHaveBeenCalledOnce()
  rerender(<ConversionStatus conversion={conversion({ phase: "fallback" })} busy onCancel={onCancel} onDismiss={vi.fn()} />)
  expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled()
})

it("reports what a finished conversion left out and dismisses it", () => {
  const onDismiss = vi.fn()
  const warnings = Array.from({ length: 6 }, (_, index) => `Left out skill "S${index}": it is not in the resume.`)
  render(<ConversionStatus conversion={conversion({ phase: "done", warnings })} busy={false} onCancel={vi.fn()} onDismiss={onDismiss} />)
  expect(screen.getByRole("status")).toHaveTextContent("Your profile was imported from cv.pdf. Review it below.")
  expect(screen.getAllByText(/^Left out skill/)).toHaveLength(4)
  fireEvent.click(screen.getByRole("button", { name: "Show 2 more" }))
  expect(screen.getAllByText(/^Left out skill/)).toHaveLength(6)
  fireEvent.click(screen.getByRole("button", { name: "Show less" }))
  expect(screen.getAllByText(/^Left out skill/)).toHaveLength(4)
  fireEvent.click(screen.getByRole("button", { name: "Dismiss conversion result" }))
  expect(onDismiss).toHaveBeenCalledOnce()
  expect(screen.queryByRole("button", { name: "Cancel" })).toBeNull()
})

it("says why a conversion failed and that the profile was kept", () => {
  render(<ConversionStatus conversion={conversion({ phase: "failed", error: "The agent did not write the profile." })} busy={false} onCancel={vi.fn()} onDismiss={vi.fn()} />)
  expect(screen.getByRole("alert")).toHaveTextContent("Could not convert cv.pdf: The agent did not write the profile. Your profile was not changed.")
})
