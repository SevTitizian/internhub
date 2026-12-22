import { expect, test } from '@playwright/test'

test('anyone can search and filter jobs', async ({ page }) => {
  await page.goto('/')
  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(3)

  // Prefix matching: half a word is enough.
  await page.getByLabel('Search jobs').fill('backe')
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Shopify')
  await expect(page).toHaveURL(/q=backe/)
  await expect(page.getByLabel('Sort')).toHaveValue('relevance')

  await page.getByLabel('Search jobs').fill('')
  await expect(rows).toHaveCount(3)
  // Checkboxes must tick on the click itself, not one render later.
  await page.getByLabel('Salary listed').check()
  await expect(rows).toHaveCount(1)
  await page.getByLabel('Salary listed').uncheck()
  await expect(rows).toHaveCount(3)
  await page.getByRole('button', { name: 'United Kingdom' }).click()
  await expect(rows).toHaveCount(1)
  await expect(rows.first()).toContainText('Monzo')

  // Filters live in the URL, so a reload (or a shared link) shows the same results.
  await page.reload()
  await expect(rows).toHaveCount(1)
  await expect(rows.first().getByRole('link', { name: 'Log in to track' })).toBeVisible()
})

test('pages that need an account send you to log in', async ({ page }) => {
  await page.goto('/board')
  await expect(page).toHaveURL(/\/login\?next=%2Fboard/)
})
