Source: https://vitest.dev/guide/ , https://vitest.dev/guide/mocking , https://vitest.dev/guide/mocking/requests
Read from: https://raw.githubusercontent.com/vitest-dev/vitest/main/docs/guide/index.md , guide/mocking.md , guide/mocking/requests.md
Read on: 2026-12-12

# Vitest: unit and function tests

- Install: `npm i -D vitest`. Needs **Node >= 22.12** and Vite >= 6.4. Tests are files containing `.test.` or `.spec.`. Run once: `vitest run` (CI); watch: `vitest`. Add `.vitest/` to `.gitignore`.
- Config: `vitest.config.*` (or reuse `vite.config.*`). Keep Vitest files (`*.test.ts`) apart from Playwright files (`*.spec.ts` under e2e dir) so each runner picks up only its own; set `include` explicitly **[verify option name in the config reference, not read]**.
- **Mocks** (`vi`): `vi.fn()`, `vi.spyOn(obj, 'm')`, `vi.mock(path, factory)` (hoisted above imports), partial mock via `importOriginal`. Warning in docs: clear or restore mocks between tests (`mockReset`). `vi.stubGlobal` and `vi.stubEnv` do **not** reset by themselves: enable `unstubGlobals` / `unstubEnvs` or call `vi.unstubAllGlobals()`/`unstubAllEnvs()`. `vi.useFakeTimers` / `vi.setSystemTime` for dates (call `vi.useRealTimers()` after).
- **Mocking HTTP**: docs recommend **MSW** (`msw/node` `setupServer`) in a setup file: `beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))`, `afterEach(() => server.resetHandlers())`, `afterAll(() => server.close())`. `onUnhandledRequest: 'error'` is the key safety: any unmocked call (e.g. real Claude or GitHub) fails the test. Matches skill `test-automation`.
- For Netlify Function handlers: call `handler(new Request(...))`, mock upstreams with MSW, assert status codes (401/403/429/502).
- Not run in this task: the examples here use Playwright. Vitest 5.1.2 installed fine in the sandbox, but no Vitest test was executed.
