import { test, expect } from './fixtures'
import { existsSync, readFileSync } from 'node:fs'

test('Profile: edits to experience, skill groups and projects are saved in the database and survive a restart', async ({ workspace, page }) => {
  test.setTimeout(180_000)

  // The resume data file of an older version moved into the database when the app started.
  expect(existsSync(workspace.dataFile)).toBe(false)
  expect(workspace.query('SELECT source_kind, source_file FROM profile_identity')).toEqual([{ source_kind: 'data', source_file: 'resume-data.json' }])
  expect(workspace.query('SELECT COUNT(*) AS n FROM profile_work')).toEqual([{ n: 9 }])

  // An experience removed in Profile is saved.
  await workspace.go('Profile')
  await expect(page.getByRole('heading', { name: /^Experience\s*9$/ })).toBeVisible()
  await page.getByRole('button', { name: 'Edit experience', exact: true }).click()
  await page.getByRole('list', { name: 'Experience entries' }).getByRole('button', { name: /Synthetic Company 9/, expanded: false }).click()
  await page.getByRole('button', { name: 'Remove experience', exact: true }).click()
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Profile saved.' })).toBeVisible()
  expect(workspace.query("SELECT COUNT(*) AS n FROM profile_work WHERE company = 'Synthetic Company 9'")).toEqual([{ n: 0 }])

  // Skills are edited by group: a new group takes a skill typed into it.
  await page.getByRole('button', { name: 'Edit skills', exact: true }).click()
  await page.getByRole('button', { name: 'Add group', exact: true }).click()
  await page.getByRole('textbox', { name: 'Name of group 2', exact: true }).fill('Back-End')
  await page.getByRole('textbox', { name: 'Add to Back-End', exact: true }).fill('Node.js, typescript')
  await page.getByRole('textbox', { name: 'Add to Back-End', exact: true }).press('Enter')
  await expect(page.getByRole('list', { name: 'Skills in Back-End' })).toHaveText(/Node\.jsTypeScript/)
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  const skills = page.getByRole('region', { name: 'Skills' })
  await expect(skills.getByRole('list', { name: 'Back-End skills' })).toContainText('TypeScript')
  await expect(skills.getByRole('list', { name: 'Front-End skills' })).toHaveText('React')

  // A project is added and the imported one removed.
  await page.getByRole('button', { name: 'Edit projects', exact: true }).click()
  await page.getByRole('button', { name: 'Add project', exact: true }).click()
  await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Portfolio')
  await page.getByRole('textbox', { name: 'Deploy link', exact: true }).fill('https://portfolio.example')
  await page.getByRole('list', { name: 'Project entries' }).getByRole('button', { name: /Synthetic Project/, expanded: false }).click()
  await page.getByRole('button', { name: 'Remove project', exact: true }).click()
  await page.getByRole('button', { name: 'Save changes', exact: true }).click()
  await expect(page.getByRole('list', { name: 'Projects' })).toContainText('Portfolio')
  await expect(page.getByRole('list', { name: 'Projects' })).not.toContainText('Synthetic Project')

  // Reopening the app reads the edited profile, and the base resume is built from it.
  await workspace.restart()
  const reopened = workspace.page
  await workspace.go('Profile')
  await expect(reopened.getByRole('heading', { name: /^Experience\s*8$/ })).toBeVisible()
  await expect(reopened.getByRole('region', { name: 'Skills' }).getByRole('list', { name: 'Back-End skills' })).toContainText('Node.js')
  await expect(reopened.getByRole('list', { name: 'Projects' })).toContainText('Portfolio')
  await workspace.visit('/resume?id=base', 'Base resume')
  await reopened.getByRole('button', { name: 'Show LaTeX', exact: true }).click()
  const generated = () => existsSync(workspace.baseResume) ? readFileSync(workspace.baseResume, 'utf8') : ''
  await expect.poll(generated).toContain('Portfolio')
  expect(generated()).toContain('Synthetic Company 8')
  expect(generated()).not.toContain('Synthetic Company 9')
  expect(generated()).toMatch(/Back-End\}\{: Node\.js, TypeScript\}/)
})
