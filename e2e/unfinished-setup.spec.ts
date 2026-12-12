import { test, expect, type Page } from '@playwright/test';
import { createIdentityAndUnlock } from './fixtures';

/** Create a Signet and stop at the PIN step, with the key only in memory. */
async function stopAtPinStep(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Create my Signet' }).click();
  await page.getByPlaceholder('Name or handle').fill('Shade');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Set up now' })).toBeVisible();
}

const storedIdentities = (page: Page) => page.evaluate(() => new Promise<number>(resolve => {
  const req = indexedDB.open('my-signet');
  req.onsuccess = () => {
    const count = req.result.transaction('identity').objectStore('identity').count();
    count.onsuccess = () => { req.result.close(); resolve(count.result); };
  };
}));

test('closing the app before the PIN step leads to a notice, and starting again works', async ({ page }) => {
  await stopAtPinStep(page);
  await page.reload();

  await expect(page.getByRole('heading', { name: "Setup wasn't finished" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Set up now' })).toHaveCount(0);

  // Looking is free: nothing goes before the second tap.
  await page.getByRole('button', { name: 'Start again' }).click();
  await page.getByRole('button', { name: 'Go back' }).click();
  expect(await storedIdentities(page)).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Start again' }).click();
  await page.getByRole('button', { name: 'Delete and start again' }).click();
  await expect(page.getByRole('button', { name: 'Create my Signet' })).toBeVisible();
  expect(await storedIdentities(page)).toBe(0);

  await createIdentityAndUnlock(page, { name: 'Second Try' });
});

test("a child's phone goes back to pairing", async ({ page }) => {
  await stopAtPinStep(page);
  await page.evaluate(() => new Promise<void>(resolve => {
    const req = indexedDB.open('my-signet');
    req.onsuccess = () => {
      const tx = req.result.transaction('preferences', 'readwrite');
      const store = tx.objectStore('preferences');
      const get = store.get('current');
      get.onsuccess = () => { store.put({ ...get.result, signingMode: 'paired-child' }); };
      tx.oncomplete = () => { req.result.close(); resolve(); };
    };
  }));
  await page.reload();

  await expect(page.getByText(/pair this phone with your guardian once more/)).toBeVisible();
  await page.getByRole('button', { name: 'Start again' }).click();
  await page.getByRole('button', { name: 'Delete and start again' }).click();
  await expect(page.getByRole('button', { name: 'Create my Signet' })).toHaveCount(0);
  await expect(page.getByText(/guardian/i).first()).toBeVisible();
});
