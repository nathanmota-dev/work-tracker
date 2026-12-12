import type { Page } from '@playwright/test'
import { choose, panel, prepareAgentTask } from './ui'
import { test, expect, type Workspace } from './fixtures'

test('Jobs: finding jobs runs the agent in place, beside its criteria', async ({ workspace, page }) => {
  await workspace.go('Jobs')
  await page.getByRole('button', { name: 'Discover opportunities', exact: true }).click()
  // Finding jobs with the agent is the first view.
  await expect(page.getByRole('tab', { name: 'Find jobs', exact: true })).toHaveAttribute('data-state', 'active')
  await page.getByLabel('Roles').fill('React')
  await page.getByLabel('Location', { exact: true }).fill('Brazil')
  await page.getByLabel('Exclude companies').fill('Example Consulting')
  await page.getByLabel('Additional context').fill('Junior roles only')
  workspace.setScenario({ agent: 'hold' })
  await page.getByRole('button', { name: 'Find jobs with agent' }).click()
  // The run starts at once and its conversation shows beside the criteria, without the side panel.
  await expect(page.getByRole('dialog', { name: 'Agent task' })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Discover opportunities', exact: true, level: 1 })).toBeVisible()
  await expect(panel(page, 'Agent workspace').getByRole('log')).toContainText('Synthetic agent is working.')
  await expect(page.getByRole('button', { name: 'Agent is running…' })).toBeDisabled()
  expect(workspace.calls('prompt')[0]?.text).toContain('React')
  expect(workspace.calls('prompt')[0]?.text).toContain('Junior roles only')
  expect(workspace.calls('prompt')[0]?.text).toContain('Exclude these companies: Example Consulting.')
  expect(workspace.calls('prompt')[0]?.text).toContain('Save discovered jobs for triage')
  await panel(page, 'Agent workspace').getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Find jobs with agent' })).toBeEnabled()
  workspace.setScenario({})
  await page.getByRole('button', { name: 'Find jobs with agent' }).click()
  // Saving the results returns to the new cards.
  await expect(page.getByRole('tab', { name: 'New (1)' })).toHaveAttribute('data-state', 'active')
  await expect(page.getByText('1 saved · 0 already saved · 0 failed')).toBeVisible()
  expect(workspace.query('SELECT shortlisted_at FROM jobs')).toEqual([{ shortlisted_at: null }])
  // The agent's history keeps the run; the dashboard no longer repeats it.
  await workspace.visit('/launch?tab=history', 'Agent')
  await expect(page.getByRole('cell', { name: /Synthetic workflow completed/ }).first()).toBeVisible()
  // The criteria survive a restart, so the next search starts from them.
  await workspace.restart()
  await workspace.visit('/jobs?discover=true', 'Discover opportunities')
  await expect(workspace.page.getByRole('button', { name: 'Remove React' })).toBeVisible()
  await expect(workspace.page.getByRole('button', { name: 'Remove Brazil' })).toBeVisible()
  await expect(workspace.page.getByRole('button', { name: 'Remove Example Consulting' })).toBeVisible()
  await expect(workspace.page.getByLabel('Additional context')).toHaveValue('Junior roles only')
  // The direct LinkedIn search keeps its own, separate criteria.
  await workspace.page.getByRole('tab', { name: 'Search LinkedIn', exact: true }).click()
  await expect(workspace.page.getByRole('button', { name: 'Remove React' })).toHaveCount(0)
})

test('Jobs: assessing a role runs the agent in place and saves it with a fit rating', async ({ workspace, page }) => {
  await workspace.visit('/jobs?discover=true&mode=assess', 'Discover opportunities')
  await expect(page.getByRole('button', { name: 'Assess with agent' })).toBeDisabled()
  await page.getByLabel('Job link or title').fill('https://example.com/jobs/9001')
  await page.getByRole('button', { name: 'Assess with agent' }).click()
  await expect(page.getByRole('dialog', { name: 'Agent task' })).toHaveCount(0)
  await expect(panel(page, 'Agent workspace').getByRole('log')).toContainText('Synthetic workflow completed.')
  expect(workspace.calls('prompt')[0]?.text).toContain('https://example.com/jobs/9001')
  await workspace.go('Jobs')
  await expect(page.getByText('React Engineer', { exact: true }).first()).toBeVisible()
})

test('Contacts: reviewing follow-ups runs the agent in place, with the saved context', async ({ workspace, page }) => {
  await workspace.visit('/contacts?tab=follow-ups', 'Contacts')
  await page.getByLabel('Additional context').fill('Emphasize testing experience')
  await page.getByRole('button', { name: 'Review follow-ups', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Agent task' })).toHaveCount(0)
  await expect(panel(page, 'Agent workspace').getByRole('log')).toContainText('Synthetic workflow completed.')
  expect(workspace.calls('prompt')[0]?.text).toContain('Emphasize testing experience')
  await workspace.visit('/launch?tab=history', 'Agent')
  await expect(page.getByText('Synthetic workflow completed', { exact: true }).first()).toBeVisible()
  await workspace.visit('/contacts?tab=follow-ups', 'Contacts')
  await expect(page.getByLabel('Additional context')).toHaveValue('Emphasize testing experience')
})

test('Search: people/company filters, empty results, errors and retry', async ({ workspace, page }) => {
  await workspace.visit('/contacts?tab=find', 'Contacts')
  await page.getByLabel('Keywords').fill('Technical recruiter')
  await page.getByLabel('Company', { exact: true }).fill('Example Company')
  await page.getByLabel('Location', { exact: true }).fill('Brazil')
  workspace.setScenario({ mcp: 'error' })
  await page.getByRole('button', { name: 'Search LinkedIn' }).click()
  await expect(page.getByRole('alert')).toContainText('Synthetic LinkedIn failure')
  workspace.setScenario({ mcp: 'empty' })
  await page.getByRole('button', { name: 'Search LinkedIn' }).click()
  await expect(page.getByRole('heading', { name: 'No results found' })).toBeVisible()
  workspace.setScenario({ mcp: 'text' })
  await page.getByRole('button', { name: 'Search LinkedIn' }).click()
  await page.getByRole('button', { name: 'View Alex Recruiter' }).click()
  await expect(page.getByRole('dialog')).toContainText('Technical recruiter')
  expect(workspace.calls('mcp').filter(call => call.name === 'search_people').at(-1)?.arguments).toEqual({ keywords: 'Technical recruiter', location: 'Brazil', current_company: '1234' })
  await page.getByRole('button', { name: 'Open link' }).click()
  expect(await workspace.external()).toContain('https://www.linkedin.com/in/alex-recruiter/')
})

// Finding jobs, assessing a role and reviewing follow-ups run in place; their own tests cover them.
const skills = [
  ['profile-optimizer', 'LinkedIn username', 'synthetic-candidate', 'LinkedIn', '88 / 100'],
  ['recruiter-outreach', 'Target company', 'Example Company', 'Recruiters', 'Alex Recruiter'],
  ['experience-bank', '', '', 'Activity', 'Synthetic workflow completed'],
] as const

/** Opens a skill's agent panel from the screen the skill belongs to. */
async function openSkill(workspace: Workspace, page: Page, skill: (typeof skills)[number][0]) {
  const [hash, title, button] = {
    'profile-optimizer': ['/linkedin', 'LinkedIn', 'Audit profile'],
    'recruiter-outreach': ['/contacts?tab=people', 'Contacts', 'Find recruiters'],
    'experience-bank': ['/profile', 'Profile', 'Update experiences'],
  }[skill]
  await workspace.visit(hash, title)
  await page.getByRole('button', { name: button, exact: true }).first().click()
}

for (const [skill, field, input, destination, result] of skills) {
  test(`Agent panel: ${skill} starts from its screen, runs through ACP and persists its result`, async ({ workspace, page }) => {
    await openSkill(workspace, page, skill)
    const agent = page.getByRole('dialog', { name: 'Agent task' })
    await agent.getByText('Advanced', { exact: true }).click()
    await choose(page, 'Agent', 'Claude Code')
    await choose(page, 'Model', 'e2e-careful')
    if (field) await agent.getByLabel(field, { exact: true }).fill(input)
    await agent.getByLabel('Additional context').fill('Emphasize testing experience')
    await agent.getByRole('button', { name: 'Run agent' }).click()
    // A run whose results a screen shows closes the panel there, as Find jobs does; the conversation stays in the panel.
    if (skill !== 'experience-bank') {
      await expect(agent).toHaveCount(0)
      await page.getByRole('button', { name: 'Open agent task' }).click()
    }
    await expect(agent.getByText('Synthetic agent is working. Synthetic workflow completed.', { exact: true })).toBeVisible()
    const prompt = workspace.calls('prompt')[0]!
    expect(prompt.provider).toBe('claude-code')
    expect(prompt.model).toBe('e2e-careful')
    expect(prompt.text).toContain('Emphasize testing experience')
    if (input) expect(prompt.text).toContain(input)
    await agent.getByText('Read LinkedIn profile', { exact: true }).click()
    await expect(agent.getByText('Synthetic tool completed', { exact: true })).toBeVisible()
    await agent.getByRole('button', { name: 'Close', exact: true }).click()
    if (destination === "Recruiters") await workspace.visit("/contacts", "Contacts")
    else if (destination === "Activity") await workspace.visit("/launch?tab=history", "Agent")
    else await workspace.go(destination)
    if (destination === 'Recruiters') await expect(page.getByRole('article', { name: 'Alex Recruiter' })).toBeVisible()
    else await expect(page.getByText(result, { exact: true }).first()).toBeVisible()
    if (skill === 'experience-bank') expect(workspace.query('SELECT summary FROM activity_log')).toHaveLength(1)
    await page.getByRole('button', { name: 'Open agent task' }).click()
    await agent.getByRole('button', { name: 'Clear', exact: true }).click()
    await expect(agent.getByText('Synthetic agent is working. Synthetic workflow completed.', { exact: true })).toHaveCount(0)
  })
}

test('Contacts: people the agent finds appear with their drafted note and are sent from the app', async ({ workspace, page }) => {
  await openSkill(workspace, page, 'recruiter-outreach')
  const agent = page.getByRole('dialog', { name: 'Agent task' })
  await agent.getByText('Advanced', { exact: true }).click()
  await choose(page, 'Agent', 'Claude Code')
  await agent.getByLabel('Target company', { exact: true }).fill('Example Company')
  await agent.getByRole('button', { name: 'Run agent' }).click()
  await expect(agent).toHaveCount(0)
  expect(workspace.calls('prompt')[0]!.text).toContain('work-tracker recruiter add --status suggested')
  await expect(page.getByText('Your agent saved 1 person.', { exact: false })).toBeVisible()
  const card = page.getByRole('article', { name: 'Sam Suggested' })
  for (const text of ['Just added', '#1', 'Suggested', 'Senior Technical Recruiter', 'São Paulo', '12 mutual connections', 'Hires engineers in your city'])
    await expect(card.getByText(text, { exact: true })).toBeVisible()
  await card.getByRole('button', { name: 'Connect', exact: true }).click()
  const sheet = page.getByRole('dialog', { name: 'Sam Suggested' })
  const note = 'Hi Sam, I build React products and would love to connect about engineering roles.'
  await expect(sheet.getByLabel('Connection note')).toHaveValue(note)
  await sheet.getByRole('button', { name: 'Send connection request' }).click()
  await expect(sheet.getByLabel('Connection note')).toHaveCount(0)
  await expect(sheet.getByText('Pending', { exact: true })).toBeVisible()
  expect(workspace.calls('mcp').filter(call => call.name === 'connect_with_person').map(call => call.arguments)).toEqual([{ linkedin_username: 'sam-suggested', note }])
  expect(workspace.query("SELECT status FROM recruiters WHERE username='sam-suggested'")).toEqual([{ status: 'pending' }])
  expect(workspace.query("SELECT channel, state, company_urn FROM outreach_attempts WHERE person_username='sam-suggested'")).toEqual([{ channel: 'connect_note', state: 'invited', company_urn: '1234' }])
})

test('Agent panel: errors, cancellation and retained sign-in retry', async ({ workspace, page }) => {
  const agent = await prepareAgentTask(workspace)
  workspace.setScenario({ agent: 'error' })
  await agent.getByRole('button', { name: 'Run agent' }).click()
  await expect(agent.getByText('Synthetic agent failure', { exact: true })).toBeVisible()
  workspace.setScenario({ agent: 'hold' })
  await agent.getByRole('button', { name: 'Run agent' }).click()
  await expect(agent.getByRole('button', { name: 'Run agent' })).toBeDisabled()
  await expect(agent.getByText('Read LinkedIn profile', { exact: true })).toBeVisible()
  // The run continues while the panel is closed and another screen is open.
  await agent.getByRole('button', { name: 'Close', exact: true }).click()
  await workspace.go('Applications')
  await page.getByRole('button', { name: 'Open agent task' }).click()
  await agent.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(agent.getByRole('button', { name: 'Run agent' })).toBeEnabled()
  workspace.setScenario({ agent: 'login' })
  await agent.getByRole('button', { name: 'Run agent' }).click()
  await expect(agent.getByRole('button', { name: 'Retry after sign-in' })).toBeEnabled()
  const prompts = workspace.calls('prompt')
  workspace.setScenario({})
  await agent.getByRole('button', { name: 'Retry after sign-in' }).click()
  await expect(agent.getByRole('button', { name: 'Run agent' })).toBeEnabled()
  expect(workspace.calls('prompt').at(-1)?.pid).toBe(prompts.at(-1)?.pid)
})
