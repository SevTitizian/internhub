import { expect, type Locator, type Page } from '@playwright/test'

export const PASSWORD = 'correct horse battery'

/** A fresh account per test, so tests don't depend on each other's data. */
export async function signUp(page: Page, next = '/board'): Promise<string> {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`
  await page.goto(`/login?next=${encodeURIComponent(next)}`)
  await page.getByRole('tab', { name: 'Sign up' }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page).toHaveURL(next)
  return email
}

/** Drag with real pointer events: dnd-kit only starts a drag after the pointer moves 5px. */
export async function drag(page: Page, card: Locator, target: Locator) {
  const from = (await card.boundingBox())!
  const to = (await target.boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2 + 20, from.y + from.height / 2 + 10, { steps: 5 })
  await page.mouse.move(to.x + to.width / 2, to.y + 60, { steps: 15 })
  await page.mouse.up()
}
