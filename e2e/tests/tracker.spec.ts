import { expect, test } from '@playwright/test'

import { drag, PASSWORD, signUp } from './helpers'

test('track a job, move it across the board and see it in stats', async ({ page, context }) => {
  const email = await signUp(page, '/')

  // The session is an httpOnly cookie: the page's own JavaScript can't read it.
  const cookie = (await context.cookies()).find((c) => c.name === 'internhub_session')
  expect(cookie?.httpOnly).toBe(true)
  expect(await page.evaluate(() => document.cookie)).not.toContain('internhub_session')

  await page.getByRole('button', { name: 'Track Backend Developer Intern at Shopify' }).click()
  await expect(page.getByRole('link', { name: 'Saved' })).toBeVisible()

  await page.getByRole('link', { name: 'My applications' }).click()
  const saved = page.getByRole('region', { name: 'Saved' })
  const applied = page.getByRole('region', { name: 'Applied' })
  const card = page.getByLabel('Backend Developer Intern at Shopify, Saved')
  await expect(saved.getByLabel(/Backend Developer Intern at Shopify/)).toBeVisible()

  const moved = page.waitForResponse((r) => r.url().includes('/api/applications/') && r.request().method() === 'PATCH')
  await drag(page, card, applied)
  expect((await moved).ok()).toBe(true)
  await expect(applied.getByLabel('Backend Developer Intern at Shopify, Applied')).toBeVisible()

  // Saved on the server, not just on screen.
  await page.reload()
  await expect(applied.getByLabel('Backend Developer Intern at Shopify, Applied')).toBeVisible()

  await page.getByRole('link', { name: 'Stats' }).click()
  await expect(page.getByRole('heading', { name: 'Stats', exact: true })).toBeVisible()
  await expect(page.getByText('Applied', { exact: true }).first().locator('..')).toContainText('1')

  // Log out, then back in: the board is still there.
  await page.getByRole('button', { name: 'Log out' }).click()
  await page.goto('/board')
  await expect(page).toHaveURL(/\/login/)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).last().click()
  await expect(page).toHaveURL('/board')
  await expect(applied.getByLabel('Backend Developer Intern at Shopify, Applied')).toBeVisible()
})

test('add an application by hand and delete the account', async ({ page }) => {
  const email = await signUp(page)
  await page.getByLabel('Company').fill('Wealthsimple')
  await page.getByLabel('Role').fill('Platform Intern')
  await page.getByRole('button', { name: 'Add' }).click()
  await expect(page.getByLabel('Platform Intern at Wealthsimple, Saved')).toBeVisible()

  await page.getByRole('link', { name: /@example\.com/ }).click()
  await page.getByLabel('Your password').fill(PASSWORD)
  page.once('dialog', (dialog) => void dialog.accept())
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible()

  // The account is gone: logging in with it fails.
  await page.goto('/login')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Log in' }).last().click()
  await expect(page.getByText('Wrong email or password')).toBeVisible()
})
