import { test, expect, type Page } from '@playwright/test';
import { createIdentityAndUnlock, unlockAfterReload } from './fixtures';

/** Make the stored Signet two days old: the reminder waits for the first day. */
const ageIdentity = (page: Page) => page.evaluate(() => new Promise<void>(resolve => {
  const req = indexedDB.open('my-signet');
  req.onsuccess = () => {
    const tx = req.result.transaction('identity', 'readwrite');
    const cursor = tx.objectStore('identity').openCursor();
    cursor.onsuccess = () => {
      const c = cursor.result;
      if (!c) return;
      if (c.value.naturalPerson) c.update({ ...c.value, createdAt: c.value.createdAt - 2 * 86_400 });
      c.continue();
    };
    tx.oncomplete = () => { req.result.close(); resolve(); };
  };
}));

/** Whether a tap in the middle of the element would really land on it. */
const onTop = (page: Page, name: string) => page.getByRole('button', { name }).evaluate(el => {
  const r = el.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  return el === hit || el.contains(hit);
});

for (const size of [{ width: 390, height: 844 }, { width: 360, height: 640 }]) {
  test(`the backup reminder shows over the Home cards at ${size.width}x${size.height}, and Not now hides it`, async ({ page }, info) => {
    await page.setViewportSize(size);
    await createIdentityAndUnlock(page, { name: 'Shade' });
    await ageIdentity(page);
    await page.reload();
    await unlockAfterReload(page);
    const reminder = page.getByRole('region', { name: 'Write down your recovery words' });
    await expect(reminder).toBeVisible();
    await info.attach('home', { body: await page.screenshot({ path: info.outputPath('home.png') }), contentType: 'image/png' });

    expect(await onTop(page, 'Write them down')).toBe(true);
    expect(await onTop(page, 'Not now')).toBe(true);

    // Never over the QR.
    await page.getByRole('button', { name: 'My QR' }).click();
    await expect(reminder).toHaveCount(0);
    await page.getByRole('button', { name: 'Home' }).click();

    await page.getByRole('button', { name: 'Not now' }).click();
    await expect(reminder).toHaveCount(0);
  });
}
