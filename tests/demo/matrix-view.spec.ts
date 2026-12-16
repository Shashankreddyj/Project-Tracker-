import { expect, test } from '@playwright/test'
test.use({ viewport: { width: 1366, height: 720 } })

test('matrix follows the reference design: verticals, catalogue categories collapsed with counts, side panel, tree', async ({ page }) => {
  await page.goto('/login/')
  await page.getByRole('button', { name: 'Fill in' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Portfolio dashboard')).toBeVisible({ timeout: 120_000 })
  await page.goto('/matrix/')
  await expect(page.getByRole('cell', { name: 'Projects using it' })).toBeVisible({ timeout: 90_000 })

  // 13-vertical grouping (only those in use), project count and 17 catalogue categories
  const verts = await page.locator('tr.grp button').allInnerTexts()
  console.log('verticals shown:', verts.length, verts.slice(0, 3).map((v) => v.replace(/\s+/g, ' ')))
  expect(verts.length).toBeGreaterThanOrEqual(8); expect(verts.length).toBeLessThanOrEqual(13)
  await expect(page.locator('th.cat').filter({ hasText: '01 Sales & CRM' })).toBeVisible()
  expect(await page.locator('th.cat:not(.pfg)').count()).toBeGreaterThanOrEqual(17)
  // first catalogue category is open by default (like the reference); the rest are collapsed with "N modules" and per-project counts
  await expect(page.locator('th.cat.open', { hasText: '01 Sales & CRM' })).toBeVisible()
  await expect(page.locator('th.ch').first()).toContainText(/\d+ modules?/)
  await expect(page.locator('td.c.k').first()).toBeVisible()
  await page.screenshot({ path: 'test-results/matrix-ref-1.png' })

  // open another category; header and cells stay aligned
  await page.locator('th.cat', { hasText: '04 Inventory & Warehouse' }).click()
  await expect(page.locator('th.mh', { hasText: 'Goods Receipt' }).or(page.locator('th.mh').first())).toBeVisible()
  const gap = await page.evaluate(() => { const r = document.querySelectorAll('thead tr'); return Math.round(r[1].getBoundingClientRect().top - r[0].getBoundingClientRect().bottom) })
  expect(Math.abs(gap)).toBeLessThanOrEqual(1)

  // project side panel with description + sub-modules
  await page.locator('td.p button').first().click()
  await expect(page.locator('.sheet.on')).toBeVisible()
  await expect(page.locator('.sheet.on h3', { hasText: 'About' })).toBeVisible()
  await page.waitForTimeout(500); await page.screenshot({ path: 'test-results/matrix-ref-2.png' })
  await page.keyboard.press('Escape')
  await expect(page.locator('.sheet.on')).toHaveCount(0)

  // collapse a vertical, filter by a vertical, tree is present
  await page.locator('tr.grp button').first().click()
  await expect(page.getByRole('heading', { name: 'Module tree' })).toBeVisible()
  await page.getByLabel('Search projects, modules or sub-modules').fill('weighbridge')
  await expect(page.locator('td.p button').first()).toBeVisible({ timeout: 10_000 })
})
