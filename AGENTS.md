# My Signet

Identity verification app for the Signet protocol, built on Nostr. A React 19 single-page app, also packaged for Android with Capacitor, that holds a person's keys on their own device, signs "Sign in with Signet" requests from websites, answers NIP-46 remote-signing requests and acts as a NIP-55 signer for Android apps on the same phone. Private keys must never leave the device or be logged. Disclosure is minimal by design: age proofs share range and tier, never date of birth or document details.

**Needs:** A browser, or Android via Capacitor. Nostr relays (wss:// in production); keys stay on the device. No money; the web build is static, so no server of its own.

## Build & Test

| Command | Purpose |
|---------|---------|
| `npm ci --install-links=false` | Install dependencies exactly as CI does |
| `npm run dev` | Dev server on https://localhost:5174 (http without certs) |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Preview the production build |
| `npm run typecheck` | Type-check (`tsc --noEmit`) |
| `npm test` | Unit tests (`vitest run`) |
| `npm run check:signet-conformance` | Check conformance with the Signet protocol (CI step) |
| `npx playwright test --project=mobile-chromium --workers=1 --reporter=line e2e/wrapped-account.spec.ts` | Browser regression run by CI |
| `npm run test:e2e:webkit` | WebKit QR end-to-end project |
| `npm run test:e2e:cross-app` | Cross-app end-to-end tests |
| `npx cap sync android` then `cd android && ./gradlew assembleDebug` | Debug APK (README); CI runs `./gradlew :app:testDebugUnitTest :app:assembleDebug` |

CI order (pull requests): install, typecheck, test, conformance check, build, one Playwright regression, Android unit tests and debug build. There is no lint script. Playwright browsers install with `npx playwright install --with-deps chromium` (add `webkit` for the webkit project). Heavy suites (full Playwright, Gradle) are slow; run the narrowest spec that covers a change.

## Structure

```
src/
  lib/          core logic: crypto, storage, relay, QR routing, URL auth
  hooks/        React hooks (identity, family, credentials, relay, connections)
  pages/        full-page views (about 70 components)
  components/   shared UI (QR, badges, navigation)
  types/        TypeScript interfaces; routing.ts holds the Page union
  App.tsx       page state, routing, URL auth handler
  sw.ts         service worker
e2e/            Playwright specs
android/        Capacitor Android project (Gradle)
conformance/    protocol conformance inputs
docs/           integration guides (app-integration.md)
deploy/ tools/ scripts/ test-consumer/ public/ assets/
```

## Conventions

- British English in prose and comments.
- TypeScript, ESM, Vite 8, Vitest 5 with Testing Library, jsdom and `fake-indexeddb`. Tests sit beside source as `*.test.ts(x)`.
- No router library: page state lives in `App.tsx`.
- IndexedDB via `idb`; schema version is `DB_VERSION` in `src/lib/db.ts`.
- No console output in production code (enforced by `src/no-console.test.ts`).
- Relay URLs must be `wss://` in production; `ws://` only for localhost.
- Content Security Policy forbids `unsafe-eval` and inline scripts.
- Sensitive data auto-hides after 90 seconds; clipboard auto-clears after 60 seconds.

## Key Files

| File | Purpose |
|------|---------|
| `src/App.tsx` | Page routing and URL auth handler |
| `src/lib/db.ts` | IndexedDB schema and `DB_VERSION` |
| `src/lib/signet.ts` | Persona derivation and Shamir backup split |
| `src/types/routing.ts` | `Page` union |
| `docs/app-integration.md` | Sign-in and online-play integration guide |
| `vite.config.ts` / `vitest.config.ts` | Build and test configuration |
| `playwright.config.ts` | Default end-to-end projects; cross-app and kithmoot have their own configs |
| `android/RELEASE_SIGNING.md` | Release signing notes |

## Common Pitfalls

- The contacts library is installed from a pinned git commit, so install needs access to github.com. If npm resolves it to an SSH URL and no key is available, route github over HTTPS as the README's Quick start describes.
- Use Node 24 (what CI runs). `engines` declares `^22.22.2 || ^24.15.0 || >=26`.
- Do not run `npm run test:e2e:cross-app:live`; it targets live production hosts.
- Guard tests (`no-console`, `no-dependant-mnemonic-surface`, `no-real-key-blossom-uploads`) encode privacy rules. Fix the code, not the test.
- Auth callbacks must keep timestamp, origin-scheme and callback-origin validation.
- Do not store or send mnemonics, private keys or Shamir shares outside the existing flows.
