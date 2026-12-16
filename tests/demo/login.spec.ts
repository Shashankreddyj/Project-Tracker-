import { expect, test } from '@playwright/test'
test('demo account can sign in immediately on a fresh browser', async ({ page }) => {
  await page.goto('/login/')
  await page.getByRole('button', { name: 'Fill in' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Portfolio dashboard')).toBeVisible({ timeout: 90_000 })
  await expect(page.getByText('System administrator')).toBeVisible()
})
