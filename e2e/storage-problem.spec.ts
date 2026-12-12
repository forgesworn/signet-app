import { test, expect } from '@playwright/test';

test('storage that will not open says so and never offers a new Signet', async ({ page }) => {
  // A newer layout is already on the device, as after going back to an older app.
  await page.route('**/seed', route => route.fulfill({ contentType: 'text/html', body: '<p>seed</p>' }));
  await page.goto('/seed');
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const req = indexedDB.open('my-signet', 9_999);
    req.onsuccess = () => { req.result.close(); resolve(); };
    req.onerror = () => reject(req.error);
  }));

  await page.goto('/');
  await expect(page.getByRole('heading', { name: "My Signet can't open its storage on this device" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create my Signet' })).toHaveCount(0);

  // The cause is gone: the retry button gets in.
  await page.evaluate(() => new Promise<void>(resolve => {
    const req = indexedDB.deleteDatabase('my-signet');
    req.onsuccess = () => resolve();
  }));
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: 'Create my Signet' })).toBeVisible();
});
