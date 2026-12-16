import { expect, test } from '@playwright/test'

const BASE = '/Project-Tracker-'

test.describe('GitHub Pages sub-path hosting', () => {
  test('unauthenticated visit to the app root redirects to sign-in under the sub-path', async ({ page }) => {
    const failed: string[] = []
    page.on('response', (r) => { if (r.status() >= 400 && r.url().includes('localhost')) failed.push(`${r.status()} ${r.url()}`) })
    await page.goto(`${BASE}/`)
    await expect(page).toHaveURL(new RegExp(`${BASE}/login/?$`))
    await expect(page.getByRole('heading', { name: 'Project & Module Tracker' })).toBeVisible()
    await expect(page.getByLabel('Email')).toBeVisible()
    expect(failed, 'all JS/CSS assets load from the sub-path').toEqual([])
  })

  for (const path of ['/projects/', '/project/?id=abc', '/gantt/', '/item/?id=abc', '/client/', '/admin/', '/reports/?r=deploy']) {
    test(`hard refresh on ${path} stays inside the app and ends at sign-in`, async ({ page }) => {
      await page.goto(`${BASE}${path}`)
      await expect(page).toHaveURL(new RegExp(`${BASE}/login/?$`))
      await page.reload()
      await expect(page.getByLabel('Email')).toBeVisible()
    })
  }

  test('sign-up and reset modes work and enforce password length client-side', async ({ page }) => {
    await page.goto(`${BASE}/login/`)
    await page.getByRole('button', { name: 'Create account' }).first().click()
    await page.getByLabel('Full name').fill('Test User')
    await page.getByLabel('Email').fill('t@example.com')
    await page.getByLabel('Password').fill('short')
    await page.getByRole('button', { name: 'Create account' }).last().click()
    await expect(page.getByText('Use a password of at least 10 characters.')).toBeVisible()
    await page.getByRole('button', { name: 'Back to sign in' }).click()
    await page.getByRole('button', { name: 'Forgot password?' }).click()
    await expect(page.getByRole('button', { name: 'Send reset link' })).toBeVisible()
  })

  test('a path outside the base path is not served (like GitHub Pages)', async ({ request }) => {
    expect((await request.get('/projects/')).status()).toBe(404)
  })

  test('a Content-Security-Policy is present in production builds', async ({ page }) => {
    await page.goto(`${BASE}/login/`)
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
    expect(csp).toContain("object-src 'none'")
    expect(csp).toContain('https://*.supabase.co')
  })
})
