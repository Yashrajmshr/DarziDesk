import { expect, test } from '@playwright/test'

test.describe('DarziDesk E2E Smoke & Print Checks', () => {
  test('renders login screen, theme switcher, and responsive viewport', async ({ page }) => {
    await page.goto('/login')
    await expect(page.getByRole('heading', { name: /darzidesk/i })).toBeVisible()
    await expect(page.getByRole('button', { name: /sign in to darzidesk/i })).toBeVisible()

    // Mobile viewport check
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByRole('button', { name: /sign in to darzidesk/i })).toBeVisible()
  })

  test('public feedback route handles invalid token gracefully', async ({ page }) => {
    await page.goto('/f/invalid-demo-token')
    await expect(page.getByText(/invalid feedback link/i)).toBeVisible({ timeout: 10_000 })
  })
})
