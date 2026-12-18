import { test, expect } from '@playwright/test';
import { createIdentityAndUnlock, restoreIdentityAndUnlock, navigateViaHarness } from './fixtures';
import { privateRelays } from './helpers/private-relays';

test.use({ isMobile: true, hasTouch: true });

for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }, { width: 768, height: 1024 }]) {
  test(`persona card fits and vertical touch changes identities at ${viewport.width}px`, async ({ page, context }) => {
    await page.setViewportSize(viewport);
    await privateRelays().install(context);
    await restoreIdentityAndUnlock(page, { name: 'Polish Test', keypair: 'natural-person' });
    const wallet = page.locator('.carousel-viewport');
    const body = page.locator('.carousel-screen:not([data-testid]) .card-inner');
    const cdp = await context.newCDPSession(page);
    const checkFit = async () => {
      const geometry = await body.evaluate(el => {
        const bounds = el.getBoundingClientRect();
        return {
          height: el.clientHeight, content: el.scrollHeight,
          controlsFit: [...el.children].every(child => child.getBoundingClientRect().bottom <= bounds.bottom - parseFloat(getComputedStyle(el).paddingBottom) + 1),
        };
      });
      expect(geometry.content).toBeLessThanOrEqual(geometry.height + 1);
      expect(geometry.controlsFit).toBe(true);
      await expect(body.getByRole('button', { name: 'Scan a QR code' })).toBeVisible();
      await expect(body.getByRole('button', { name: 'Show my QR code' })).toBeVisible();
    };
    const swipe = async (dy: number) => {
      const avatar = await body.locator('.card-photo').boundingBox();
      const x = avatar!.x + avatar!.width / 2;
      const y = avatar!.y + avatar!.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let step = 1; step <= 8; step++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + dy * step / 8 }] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await expect(body.getByRole('button', { name: /Personas/ })).toBeVisible();
    await expect(body.locator('.card-type')).toHaveText('Persona');
    await checkFit();
    await swipe(-90);
    await expect(wallet).toHaveAttribute('data-carousel-cell', '1:0');
    await expect(body.locator('.card-type')).toHaveText('Natural Person');
    await expect(body.getByRole('button', { name: /Personas/ })).toBeVisible();
    await expect(body.getByRole('button', { name: /My profile/ })).toBeVisible();
    await checkFit();
    await swipe(90);
    await expect(wallet).toHaveAttribute('data-carousel-cell', '0:0');
    await expect(body.getByRole('button', { name: /Personas/ })).toBeVisible();
    await expect(body.locator('.card-type')).toHaveText('Persona');
    await checkFit();
  });
}

for (const viewport of [{ width: 320, height: 568 }, { width: 768, height: 1024 }]) {
  test.describe(`${viewport.width}px portrait layout`, () => {
    test.use({ viewport });
    test.beforeEach(async ({ page, context }) => {
      await privateRelays().install(context);
      await createIdentityAndUnlock(page, { name: 'Polish Test' });
    });

    test('every wallet card has the same frame and retains its prepared DOM after sliding', async ({ page }) => {
      const wallet = page.locator('.carousel-viewport');
      const current = page.locator('.carousel-screen:not([data-testid])');
      const first = await current.locator('.id-card').boundingBox();
      expect(first).toBeTruthy();
      for (let col = 1; col < 6; col++) {
        await page.keyboard.press('ArrowRight');
        // Capture the incoming node before the animation promotes it.
        await page.evaluate(() => {
          (window as any).preparedScreen = document.querySelector('[data-testid="carousel-incoming-screen"]');
        });
        await expect(wallet).toHaveAttribute('data-carousel-cell', `0:${col}`);
        await expect(page.getByTestId('carousel-incoming-screen')).toHaveCount(0);
        expect(await current.evaluate(el => el === (window as any).preparedScreen)).toBe(true);
        const frame = await current.locator(':is(.qr-view,.contacts-card,.known-places-card,.settings-view,.camera-view):visible').boundingBox();
        expect(frame).toBeTruthy();
        expect(Math.abs(frame!.width - first!.width)).toBeLessThanOrEqual(1);
        expect(Math.abs(frame!.height - first!.height)).toBeLessThanOrEqual(1);
      }
    });

    test('landscape fallback keeps the form mounted and restores it in portrait', async ({ page }) => {
      await navigateViaHarness(page, 'contact-new');
      const input = page.locator('#new-contact-name');
      await input.fill('Keep this draft');
      await page.evaluate(() => {
        (window as any).draftInput = document.querySelector('#new-contact-name');
        Object.defineProperty(screen.orientation, 'type', { configurable: true, value: 'landscape-primary' });
      });
      await page.setViewportSize({ width: viewport.height, height: viewport.width });
      await expect(page.getByRole('dialog', { name: 'Turn your device upright' })).toBeVisible();
      await expect(input).toHaveValue('Keep this draft');
      expect(await input.evaluate(el => el === (window as any).draftInput)).toBe(true);
      await page.evaluate(() => Object.defineProperty(screen.orientation, 'type', { configurable: true, value: 'portrait-primary' }));
      await page.setViewportSize(viewport);
      await expect(page.getByRole('dialog', { name: 'Turn your device upright' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'New contact' })).toBeVisible();
      await expect(input).toHaveValue('Keep this draft');
    });
  });
}

test('reduced motion changes cards without a slide', async ({ page, context }) => {
  await privateRelays().install(context);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await createIdentityAndUnlock(page);
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.carousel-viewport')).toHaveAttribute('data-carousel-cell', '0:1');
  await expect(page.getByTestId('carousel-incoming-screen')).toHaveCount(0);
});

for (const viewport of [{ width: 320, height: 568 }, { width: 411, height: 840 }, { width: 768, height: 1024 }]) {
  test(`family signer message and footer fit inside the card at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.goto('/');
    // Mount the real child card with its additional signer notice. The usual
    // onboarding fixture creates an owner, which does not have this content.
    await page.evaluate(async () => {
      const { createElement } = (await import('/node_modules/.vite/deps/react.js')).default;
      const { createRoot } = (await import('/node_modules/.vite/deps/react-dom_client.js')).default;
      const { IdentityCard } = await import('/src/components/IdentityCard.tsx');
      const host = document.createElement('div');
      host.className = 'carousel-viewport';
      host.dataset.theme = 'dark';
      host.style.zIndex = '10000';
      document.body.appendChild(host);
      const key = 'b'.repeat(64);
      createRoot(host).render(createElement('div', { className: 'carousel-screen' }, createElement(IdentityCard, {
        row: { type: 'persona', identity: {} },
        resolved: { displayName: 'Family Persona', displayNameIsSet: true, publicKey: key, type: 'Persona', isDependant: false },
        badge: null, childMode: false, childDormant: true, childSignerKind: 'heartwood', onHandshake: () => {},
      })));
    });
    const card = page.locator('.id-card');
    await expect(card.getByText('Your family Heartwood signs for you.')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Handshake' })).toBeVisible();
    await expect(card.getByText('Ask your guardian', { exact: true })).toBeVisible();
    const fit = await card.evaluate(el => {
      const body = el.querySelector('.card-inner')!;
      const bounds = body.getBoundingClientRect();
      const contentBottom = bounds.bottom - parseFloat(getComputedStyle(body).paddingBottom);
      const footer = el.querySelector('.card-footer')!.getBoundingClientRect();
      return {
        fits: [...body.children].every(child => child.getBoundingClientRect().bottom <= contentBottom + 1),
        clearance: el.getBoundingClientRect().bottom - footer.bottom,
        overflow: [...body.children].filter(child => child.getBoundingClientRect().bottom > contentBottom + 1).map(child => ({ class: child.className, extra: child.getBoundingClientRect().bottom - contentBottom })),
      };
    });
    expect(fit.fits, JSON.stringify(fit)).toBe(true);
    expect(fit.clearance).toBeGreaterThanOrEqual(9);
  });
}

test('Home keeps one design across a populated deck, personal identity and dependant', async ({ page }) => {
  await page.goto('/');
  await page.locator('.welcome').waitFor();
  await page.evaluate(async () => {
    const { createElement: h, useState } = (await import('/node_modules/.vite/deps/react.js')).default;
    const { createRoot } = (await import('/node_modules/.vite/deps/react-dom_client.js')).default;
    const { Carousel } = await import('/src/components/Carousel.tsx');
    const { CarouselArrowProvider } = await import('/src/components/CarouselArrowContext.tsx');
    const { resolveActiveIdentity } = await import('/src/lib/carousel-utils.ts');
    const host = document.createElement('div');
    host.dataset.testid = 'home-fixture';
    host.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#081b2d';
    document.body.appendChild(host);
    const account = (displayName: string, prefix: string) => ({ displayName, publicKey: prefix.repeat(64) });
    const identity = {
      id: 'test', primaryKeypair: 'persona', naturalPerson: account('Pat', 'd'), persona: account('Work', 'c'),
      extraPersonas: [account('Test Persona', 'a'), account('Very long display name that may span several lines', 'b')],
    };
    const dependant = {
      id: 'kid', displayName: 'Kit', primaryKeypair: 'natural-person',
      naturalPerson: account('Kit', 'e'), persona: account('Kitty', 'f'),
    };
    // Keep the personal identity between personas to exercise the picker's row mapping.
    const rows = [
      { type: 'persona', identity }, { type: 'natural-person', identity },
      { type: 'extra-persona', identity, personaIndex: 0 }, { type: 'extra-persona', identity, personaIndex: 1 },
      { type: 'dependant', dependant }, { type: 'add' },
    ];
    const knownPlacesFor = ({ publicKey }: { publicKey: string }) => ['Cedar', 'Kindred', 'North'].map((name, i) => ({
      place: { name, id: name, pubkey: publicKey, placeKey: name, kind: 'sign-in',
        origin: 'https://' + name + '.example', channel: 'browser', signer: 'local',
        firstAt: 1, lastAt: 100 - i, uses: 1, shared: {} },
      badge: { kind: 'heartwood', label: 'Heartwood' },
    }));
    function Home() {
      const [row, setRow] = useState(2);
      const [animating, onAnimatingChange] = useState(false);
      const noop = () => {};
      return h(CarouselArrowProvider, null, h(Carousel, {
        row, col: 0, rows, activeIdentity: resolveActiveIdentity(rows[row]), animating, onAnimatingChange,
        onCommit: (next: number) => { setRow(next); onAnimatingChange(false); },
        onNavigateDeepPage: noop, onQRScanned: noop, onExitChildMode: noop,
        onEnterChildMode: (id: string) => { host.dataset.entered = id; },
        childMode: false, childDependant: null, onAddPersona: noop, personaHome: true,
        contactsCountFor: () => 130, knownPlacesFor, onHandshake: noop, proAnchorActive: true,
      }));
    }
    createRoot(host).render(h(Home));
  });
  const home = page.locator('.persona-home');
  await expect(home.getByText('2 of 3')).toBeVisible();
  await expect(home.getByRole('button', { name: 'Hand over this phone', exact: true })).toBeVisible();
  await expect(home.getByText('130 saved')).toBeVisible();
  await expect(home.getByText('3 entries')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[320, 568], [360, 740], [390, 844], [411, 840]]) {
    await page.setViewportSize({ width, height });
    const body = home.locator('.card-inner');
    await expect.poll(() => body.evaluate(el => Math.max(el.scrollHeight - el.clientHeight, el.scrollWidth - el.clientWidth))).toBeLessThanOrEqual(1);
    await expect(home.getByRole('button', { name: /My profile/ })).toBeInViewport({ ratio: 1 });
    await expect(home.getByRole('button', { name: /Cedar/ })).toBeInViewport({ ratio: 1 });
  }

  const checkCard = async (row: number) => {
    await expect(page.locator('.carousel-viewport')).toHaveAttribute('data-carousel-cell', row + ':0');
    await expect(home.locator('.persona-heading')).toBeVisible();
    await expect(home.locator('.persona-waves')).toBeVisible();
    await expect(page.locator('.card-motto')).toHaveCount(0);
    await expect(page.locator('.nav-dots-v, .nav-dots-h').first()).toBeHidden();
  };
  await home.getByRole('button', { name: 'Previous persona' }).click();
  await checkCard(0);
  await expect(home.locator('.card-name')).toHaveText('Work');
  const pick = async (name: string) => {
    await home.getByRole('button', { name: /Personas/ }).click();
    await expect(page.getByRole('heading', { name: 'Personas (3)' })).toBeVisible();
    await page.locator('.identity-switcher-row').filter({ hasText: name }).click();
  };
  const normalHeight = (await home.locator('.card-identity').boundingBox())!.height;
  await pick('Very long');
  await checkCard(3);
  await expect(home.getByText('3 of 3')).toBeVisible();
  expect((await home.locator('.card-identity').boundingBox())!.height).toBeCloseTo(normalHeight, 0);
  await expect(home.getByRole('button', { name: /My profile/ })).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(home.getByRole('button', { name: /My profile/ })).toBeInViewport({ ratio: 1 });
  await pick('Pat');
  await checkCard(1);
  await expect(home.locator('.home-rows')).toBeVisible();
  await expect(home.locator('.persona-count')).toHaveCount(0);
  await expect(home.locator('.card-tier-row button')).toBeVisible();
  expect(await home.evaluate(el => el.querySelector('.card-tier-row')!.getBoundingClientRect().right
    < el.querySelector('.card-photo')!.getBoundingClientRect().left)).toBe(true);
  const heroHeight = (await home.locator('.card-identity').boundingBox())!.height;
  await home.getByRole('button', { name: 'Hand over this phone' }).click();
  await expect(page.getByRole('button', { name: 'Hand to Kit' })).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await pick('Kit');
  await checkCard(4);
  await expect(home.locator('.home-rows, .persona-count')).toHaveCount(0);
  await expect(home.getByRole('button', { name: 'Hand over this phone' })).toHaveCount(0);
  await expect(home.getByRole('button', { name: /Enter Kit/ })).toBeVisible();
  await expect(home.getByRole('button', { name: /Phone settings/ })).toBeVisible();
  expect((await home.locator('.card-identity').boundingBox())!.height).toBeCloseTo(heroHeight, 0);
  const fixture = page.getByTestId('home-fixture');
  await home.locator('.card-identity').tap();
  await expect(fixture).not.toHaveAttribute('data-entered');
  await home.getByRole('button', { name: /Enter Kit/ }).tap();
  await expect(fixture).toHaveAttribute('data-entered', 'kid');
  await pick('Test Persona');
  await checkCard(2);
  await expect(home.getByText('2 of 3')).toBeVisible();
});
