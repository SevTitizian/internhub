import { expect, test } from '@playwright/test'

import { signUp } from './helpers'

test('the app fits a phone screen', async ({ page }) => {
  await signUp(page)
  for (const path of ['/', '/board', '/stats']) {
    await page.goto(path)
    await expect(page.getByRole('link', { name: 'Board', exact: true })).toBeVisible()
    // The header and page never scroll sideways; only the board's columns do, inside their own container.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0)
  }
})
