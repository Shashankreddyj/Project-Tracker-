import { expect, test } from '@playwright/test'
test.use({ viewport: { width: 1500, height: 720 } }) // a scaled laptop display, like the one in the screenshot

test('matrix fills the window, shows many projects at once, and is easy to read', async ({ page }) => {
  await page.goto('/login/')
  await page.getByRole('button', { name: 'Fill in' }).click()
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByText('Portfolio dashboard')).toBeVisible({ timeout: 120_000 })
  await page.goto('/matrix/')
  await expect(page.getByRole('cell', { name: 'Projects using it' })).toBeVisible({ timeout: 90_000 })
  await page.evaluate(() => localStorage.removeItem('pmmx-open2')); await page.reload()
  await expect(page.getByRole('cell', { name: 'Projects using it' })).toBeVisible({ timeout: 90_000 })

  // overview: every category is one narrow column, header is slim, all 17 categories fit without sideways scrolling
  const m = await page.evaluate(() => {
    const mx = document.querySelector('.mx') as HTMLElement; const thead = document.querySelector('thead') as HTMLElement
    const rows = [...document.querySelectorAll('tbody tr:not(.grp):not(.tot)')] as HTMLElement[]; const box = mx.getBoundingClientRect()
    const visible = rows.filter((r) => { const b = r.getBoundingClientRect(); return b.top >= box.top + thead.offsetHeight - 2 && b.bottom <= box.bottom + 1 }).length
    return { theadH: thead.offsetHeight, bottom: Math.round(box.bottom), winH: innerHeight, visibleProjectRows: visible, scrollW: mx.scrollWidth, clientW: mx.clientWidth, pageOverflow: document.documentElement.scrollHeight - innerHeight }
  })
  console.log('overview:', m)
  await page.screenshot({ path: 'test-results/matrix-v2-overview.png' })
  expect(m.theadH).toBeLessThan(140)
  expect(m.bottom).toBeLessThanOrEqual(m.winH)
  expect(m.visibleProjectRows).toBeGreaterThanOrEqual(8)
  await page.screenshot({ path: 'test-results/matrix-v2-overview.png' })

  // collapsing the menu gives the matrix more width
  const wBefore = await page.evaluate(() => (document.querySelector('.mx') as HTMLElement).clientWidth)
  await page.getByRole('button', { name: 'Collapse the menu' }).click(); await page.waitForTimeout(400)
  const wAfter = await page.evaluate(() => (document.querySelector('.mx') as HTMLElement).clientWidth)
  console.log('matrix width before/after collapsing menu:', wBefore, wAfter); expect(wAfter).toBeGreaterThan(wBefore + 100)
  await page.screenshot({ path: 'test-results/matrix-v2-menu-collapsed.png' })
  // full screen: all 17 categories + platform + total fit side by side, no sideways scrolling
  await page.getByRole('button', { name: 'Full screen' }).click(); await page.waitForTimeout(500)
  const fs = await page.evaluate(() => { const mx = document.querySelector('.mx') as HTMLElement; return { scrollW: mx.scrollWidth, clientW: mx.clientWidth, cats: document.querySelectorAll('th.cat:not(.pfg)').length } })
  console.log('full screen:', fs); expect(fs.scrollW).toBeLessThanOrEqual(fs.clientW + 2); expect(fs.cats).toBe(17)
  await page.screenshot({ path: 'test-results/matrix-v2-fullscreen.png' })
  await page.keyboard.press('Escape')
  // category button opens its modules as ticks
  await page.getByRole('button', { name: /^04 Inventory & Warehouse/ }).click()
  await expect(page.locator('th.mh').first()).toBeVisible()
  // crosshair: hovering a tick highlights its column header
  const tick = page.locator('td.c.y').first(); await tick.hover()
  await expect(page.locator('th.hc')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/matrix-v2-open.png' })

  // plain-text views
  await page.getByRole('tab', { name: 'By project' }).click()
  await expect(page.locator('article').first()).toBeVisible(); expect(await page.locator('article').count()).toBe(39)
  await page.screenshot({ path: 'test-results/matrix-v2-byproject.png' })
  await page.getByRole('tab', { name: 'By module' }).click()
  await expect(page.locator('section ul li').first()).toBeVisible()
  await page.screenshot({ path: 'test-results/matrix-v2-bymodule.png' })

  // search narrows every view; side panel still works
  await page.getByLabel('Search projects, modules or sub-modules').fill('weighbridge')
  await page.getByRole('tab', { name: 'Matrix' }).click()
  await expect(page.locator('td.p button').first()).toBeVisible({ timeout: 10_000 })
  await page.locator('td.p button').first().click()
  await expect(page.locator('.sheet.on')).toBeVisible()
})
