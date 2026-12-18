import { test, expect } from '@playwright/test';
import { lockApp, unlockApp } from './fixtures';

for (const [width, height, android] of [
  [320, 568, false], [360, 640, true], [390, 844, true], [1366, 768, false], [1280, 640, false],
] as const) {
  test.describe(`First run at ${width}×${height}`, () => {
    test.use({
      viewport: { width, height },
      ...(android && { userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36' }),
    });
    test('the brand and account choices fit before scrolling', async ({ page }) => {
      await page.goto('/');
      const logo = page.getByRole('img', { name: 'MySignet' });
      const create = page.getByRole('button', { name: 'Create my Signet' });
      const restore = page.getByRole('button', { name: 'I already have a Signet' });
      await expect(create).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(logo).toBeInViewport({ ratio: 1 });
      if (android) await expect(page.getByRole('link', { name: 'Get the app' })).toBeInViewport({ ratio: 1 });
      await expect(create).toBeInViewport({ ratio: 1 });
      await expect(restore).toBeInViewport({ ratio: 1 });

      await create.click();
      await expect(logo).toBeInViewport({ ratio: 1 });
      await expect(page.getByLabel('What should we call you?')).toBeInViewport({ ratio: 1 });
      await expect(page.getByRole('button', { name: 'Continue' })).toBeInViewport({ ratio: 1 });

      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await restore.click();
      await expect(logo).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    });
  });
}

test('PIN confirmation and unlock fit small phones and a short desktop frame', async ({ page, context }) => {
  await context.routeWebSocket('**', socket => socket.close());
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await button('Create my Signet').click();
  await page.getByPlaceholder('Name or handle').fill('Example');
  await button('Continue').click();
  await button('Set up now').click();
  await page.getByRole('button', { name: /6-digit PIN/ }).click();
  for (const digit of '123456') await button(digit).click();
  const sizes = [{ width: 320, height: 568 }, { width: 360, height: 700 }, { width: 1280, height: 640 }];
  for (const viewport of sizes) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole('heading', { name: 'Confirm your PIN' })).toBeInViewport({ ratio: 1 });
    await expect(button('0')).toBeInViewport({ ratio: 1 });
    await expect(button('Back')).toBeInViewport({ ratio: 1 });
  }

  for (const digit of '123456') await button(digit).click();
  await button('Continue').click();
  await expect(page.locator('.card-name')).toBeVisible({ timeout: 30_000 });
  await lockApp(page);
  for (const viewport of sizes) {
    await page.setViewportSize(viewport);
    await expect(button('0')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.auth-screen')).toHaveCSS('background-color', 'rgb(8, 27, 45)');
  }
  await unlockApp(page, '123456');
});
