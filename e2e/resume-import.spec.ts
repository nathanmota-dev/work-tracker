import { test, expect } from './fixtures'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeTextPdf } from './fixtures/pdf'

const resume = (name: string) => [name, 'Product Designer', 'Experience', 'Contoso Studio - Senior Product Designer - 2020 - Present',
  'Designed the onboarding flow used by every new customer.', 'Education', 'University of Porto - BA in Communication Design - 2014 - 2018', 'Skills: Figma, Prototyping']

test('Resume import: any resume PDF becomes the profile through the default agent, from its text first and from the PDF as a fallback', async ({ workspace, page }) => {
  test.setTimeout(120_000)
  const openImport = async () => {
    await page.getByRole('button', { name: 'Import resume', exact: true }).first().click()
    return page.getByRole('dialog', { name: 'Resume files' })
  }

  // Without an agent that passed its test, the resume PDF source stays off.
  await workspace.go('Profile')
  let sheet = await openImport()
  await expect(sheet.getByRole('tab', { name: 'Resume PDF' })).toBeDisabled()
  await expect(sheet.getByRole('link', { name: 'Test your agent' })).toBeVisible()
  await page.keyboard.press('Escape')

  await workspace.go('Agent')
  await page.getByRole('tab', { name: 'Connection', exact: true }).click()
  await page.getByRole('button', { name: 'Test opencode' }).click()
  await expect(page.getByLabel('Diagnostic results')).toContainText('Using the provider default model')

  // The agent structures the resume's text; the profile changes only after the replace is confirmed.
  writeTextPdf(join(workspace.home, 'jordan-rivera.pdf'), resume('Jordan Rivera'))
  await workspace.go('Profile')
  sheet = await openImport()
  await sheet.getByRole('tab', { name: 'Resume PDF' }).click()
  await sheet.getByLabel('Choose profile file').setInputFiles(join(workspace.home, 'jordan-rivera.pdf'))
  const replace = sheet.getByRole('alertdialog', { name: 'Replace profile source' })
  await expect(replace).toBeVisible({ timeout: 30_000 })
  expect(workspace.calls('resume-import')).toEqual([])
  await replace.getByRole('button', { name: 'Replace', exact: true }).click()
  const conversion = sheet.getByRole('region', { name: 'Resume conversion' })
  await expect(conversion).toContainText('Your profile was imported from jordan-rivera.pdf. Review it below.', { timeout: 60_000 })
  expect(workspace.calls('resume-import').map(call => call.mode)).toEqual(['text'])
  const files = sheet.getByRole('list', { name: 'Profile files' })
  await expect(files.getByRole('listitem').filter({ hasText: 'jordan-rivera.pdf' })).toContainText('Resume PDFProfile source')
  expect(existsSync(join(workspace.profileDir, 'jordan-rivera.pdf'))).toBe(true)
  expect(workspace.query("SELECT name, source_kind, source_file FROM profile_identity")).toEqual([{ name: 'Jordan Rivera', source_kind: 'resume', source_file: 'jordan-rivera.pdf' }])
  expect(workspace.query("SELECT company, start_date, end_date FROM profile_work")).toEqual([{ company: 'Contoso Studio', start_date: '2020', end_date: 'Present' }])
  await conversion.getByRole('button', { name: 'Dismiss conversion result' }).click()
  await expect(conversion).toHaveCount(0)

  // When the text attempt fails, the agent reads the PDF itself; the previous resume leaves the folder.
  workspace.setScenario({ agent: 'resume-text-fails' })
  writeTextPdf(join(workspace.home, 'casey-rivera.pdf'), resume('Casey Rivera'))
  await sheet.getByLabel('Choose profile file').setInputFiles(join(workspace.home, 'casey-rivera.pdf'))
  await sheet.getByRole('alertdialog', { name: 'Replace profile source' }).getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(conversion).toContainText('Your profile was imported from casey-rivera.pdf.', { timeout: 60_000 })
  await expect(conversion).toContainText('Reading the text failed (The agent did not write the profile.), so the agent read the PDF directly.')
  expect(workspace.calls('resume-import').map(call => call.mode)).toEqual(['text', 'text', 'pdf'])
  expect(workspace.query("SELECT name, source_file FROM profile_identity")).toEqual([{ name: 'Casey Rivera', source_file: 'casey-rivera.pdf' }])
  expect(existsSync(join(workspace.profileDir, 'jordan-rivera.pdf'))).toBe(false)
  await page.keyboard.press('Escape')

  // The base resume is generated from the converted profile.
  await workspace.visit('/resume?id=base', 'Base resume')
  await expect.poll(() => existsSync(workspace.baseResume) ? readFileSync(workspace.baseResume, 'utf8') : '').toContain('Casey Rivera')
})
