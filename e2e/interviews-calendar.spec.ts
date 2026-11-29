import { test, expect } from './fixtures'
import { closeDialog } from './ui'

test.describe('interviews calendar', () => {
  test.use({ populated: true })

  test('opens on working hours, shows interviews, saves a resized length and creates from a slot', async ({ workspace, page }) => {
    await workspace.resize(1440, 1000)
    // Today at 10:00 (the workspace runs in UTC), so it falls in the week on screen.
    const today = new Date()
    today.setUTCHours(10, 0, 0, 0)
    workspace.cli(['interview', 'add', '--company', 'Calendar Company', '--when', today.toISOString(), '--stage', 'technical'])
    await workspace.go('Interviews')
    const calendar = page.getByRole('region', { name: 'Interview calendar' })
    await expect(page.getByRole('radio', { name: 'Calendar' })).toHaveAttribute('aria-checked', 'true')

    // The whole day stays on the grid; its first screen shows 08:00 to 18:00, both labels whole.
    await calendar.evaluate(element => element.scrollIntoView({ block: 'end' }))
    await expect(calendar.getByText('08:00', { exact: true })).toBeInViewport({ ratio: 1 })
    await expect(calendar.getByText('18:00', { exact: true })).toBeInViewport({ ratio: 1 })
    await expect(calendar.getByText('06:00', { exact: true })).not.toBeInViewport()
    await expect(calendar.getByText('20:00', { exact: true })).not.toBeInViewport()
    await calendar.getByText('20:00', { exact: true }).scrollIntoViewIfNeeded()
    await expect(calendar.getByText('20:00', { exact: true })).toBeInViewport()
    await calendar.getByText('09:00', { exact: true }).scrollIntoViewIfNeeded()

    // A click shows the interview, and Details opens its sheet.
    const event = calendar.getByRole('button', { name: /^Calendar Company · Technical/ })
    await expect(event).toBeVisible()
    await event.click()
    await page.getByRole('dialog', { name: 'Event details' }).getByRole('button', { name: 'Details' }).click()
    await expect(page.getByRole('dialog', { name: 'Calendar Company' })).toBeVisible()
    await closeDialog(page)

    // Dragging the bottom edge an hour down saves a longer interview.
    const box = (await event.boundingBox())!
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height * 2, { steps: 8 })
    await page.mouse.up()
    await expect.poll(() => Number(workspace.query("SELECT duration_minutes FROM interviews WHERE company = 'Calendar Company'")[0]?.duration_minutes)).toBeGreaterThan(60)
    await page.keyboard.press('Escape')

    // A double-clicked empty slot on the next day (or the one before, on a Saturday), away
    // from today's time line, opens the form on that slot; the interview lands on the calendar.
    await calendar.getByText('15:00', { exact: true }).scrollIntoViewIfNeeded()
    const slot = (await calendar.getByText('15:00', { exact: true }).boundingBox())!
    const column = today.getUTCDay() < 6 ? box.x + box.width * 1.5 : box.x - box.width / 2
    await page.mouse.dblclick(column, slot.y + slot.height / 2 + 20)
    const form = page.getByRole('dialog', { name: 'Add interview' })
    await expect(form).toBeVisible()
    await form.getByLabel('Company').fill('Slot Company')
    await form.getByRole('button', { name: 'Save interview' }).click()
    await expect(form).toHaveCount(0)
    await expect(calendar.getByRole('button', { name: /^Slot Company/ })).toBeVisible()
    const [slotRow] = workspace.query("SELECT scheduled_at, duration_minutes FROM interviews WHERE company = 'Slot Company'")
    expect(new Date(String(slotRow?.scheduled_at)).getUTCHours()).toBe(15)
    expect(slotRow?.duration_minutes).toBe(60)

    // The cards still hold every interview, in their tabs.
    await page.getByRole('radio', { name: 'Cards' }).click()
    await expect(page.getByRole('region', { name: 'Interview calendar' })).toHaveCount(0)
    await expect(page.getByRole('tab', { name: /^Upcoming/ })).toBeVisible()
    await expect(page.getByRole('article', { name: 'Future Company' })).toBeVisible()
  })
})
