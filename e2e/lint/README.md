# The lint of the comparison suite

`check-e2e.mjs` checks the specs (`e2e/specs/`, `e2e/pending/`), the drivers (`e2e/drivers/`) and the Playwright
configurations for what a program can check of the suite's rules. It runs in `npm run lint` (the `lint` job), with its
own tests (`check-e2e.test.mjs`: one small repository per rule, written to a temporary directory, that breaks that
rule; `clean` breaks none).

## Checked here

1. **No retries.** `retries` is 0 wherever it is set; no `toPass` and no `retry` (they repeat until something passes).
2. **No focused or skipped test.** No `.only`, `.skip`, `.fixme` or `.fail` on `test`, `describe` or `it`.
3. **Drivers do not intercept.** No `route`, `routeFromHAR`, `routeWebSocket`, `unroute`, `unrouteAll` or
   `setExtraHTTPHeaders` in a driver: a driver never answers a request on the application's behalf.
4. **Drivers do not assert.** No `expect` in a driver: it returns what the page shows.
5. **Set-up is not reading.** A test-only route (`/test-only/…`) and the legacy set-up script (`legacySetup`) appear in
   a driver only inside a method whose name starts with `given` (the set-up module itself, `*-setup.ts`, apart).
6. **Naming.** A spec file is `F-<epic>.<feature>-<words>.spec.ts`; a `describe` is titled `[S-xx.xx.xx] <story>`; a
   test's title starts with the criteria it holds (`[S-xx.xx.xx/n]`, `[QR-nn]`), one or more.
7. **Specs talk only to a driver.** A spec imports `test` from the fixtures, not from Playwright; its tests take only
   the `driver` (and `baseURL`, the target's address) as fixtures; it takes no test info, so it cannot branch on the
   target.

## Not checked here (stage 9.3 and the reviewer)

- That a driver does on each application what a user would do, and reads what a user would read (no reading of the
  database, no internal API), beyond rule 5.
- That a driver never translates one application's output into the other's (it may parse a display format, never a
  meaning).
- That a spec asserts `required` behaviour only, and pins no `gap`.
- That every test creates what it asserts on and reads back only its own prefix.
