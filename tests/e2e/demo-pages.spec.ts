import { expect, test } from '@playwright/test'
// Only meaningful for the self-contained demo build served from the Pages sub-path (DEMO=1).
test.skip(process.env.DEMO !== '1', 'demo build only')
test('demo build under the sub-path + production CSP: demo account signs in and can create a project', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 300)) })
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errors.push(m.text()) })
  await page.goto('/Project-Tracker-/login/')
  await page.getByRole('button', { name: 'Fill in' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Portfolio dashboard')).toBeVisible({ timeout: 120_000 })
  await page.goto('/Project-Tracker-/projects/')
  await page.getByRole('button', { name: 'New project' }).click()
  await page.getByLabel('Project code *').fill('PAGES1')
  await page.getByLabel('Project name *').fill('Pages check')
  await page.getByPlaceholder('Search users…').fill('Demo')
  await page.getByRole('button', { name: /Demo Admin/ }).click()
  await page.getByRole('button', { name: 'Create project' }).click()
  await expect(page.getByRole('heading', { name: /PAGES1/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: /PAGES1/ })).toBeVisible({ timeout: 60_000 })
  expect(errors).toEqual([])
})
