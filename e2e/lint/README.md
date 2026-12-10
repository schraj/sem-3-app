# The lint of the comparison suite

`check-e2e.mjs` checks the specs (`e2e/specs/`, `e2e/pending/`), the drivers (`e2e/drivers/`) and the Playwright
configurations for what a program can check of the suite's rules. It runs in `npm run lint` (the `lint` job), with its
own tests (`check-e2e.test.mjs`: one small repository per rule, written to a temporary directory, that breaks that
rule; `clean` breaks none).

## Checked here

1. **No retries.** In every Playwright configuration at the root (`playwright*.config.*`) and in every spec, `retries`
   is 0 wherever it is set, however the key is written (`retries: n`, `'retries': n`, the shorthand `{ retries }`); no
   `toPass`, no `expect.poll` in a spec, and no `retry` read from the test info (they repeat until something passes).
2. **No focused or skipped test.** No `only`, `skip`, `fixme` or `fail` on `test`, `describe` or `it`, by dot or by
   bracket (`test['only']`).
3. **No interception.** No `route`, `routeFromHAR`, `routeWebSocket`, `unroute`, `unrouteAll` or
   `setExtraHTTPHeaders` anywhere in the suite (drivers, fixtures, helpers, specs), by dot, by bracket, by
   destructuring or through `bind`: nothing answers a request on an application's behalf.
4. **Drivers do not assert.** No `expect` in a driver, called or imported under any name: it returns what the page
   shows.
5. **Set-up is not reading.** A literal that names a test-only route (`test-only`, in a string or a template) and any
   name imported from a set-up module (`*-setup.ts`) appear in a driver only inside a member or function whose name
   starts with `given` (a method, a property holding an arrow function, or a top-level function; the set-up module
   itself apart).
6. **Naming.** A spec file is `F-<epic>.<feature>-<words>.spec.ts`, one file per feature in each directory (a feature
   whose tests are built over two work items may have its built tests in `specs/` and the rest in `pending/`); a
   `describe`, of whatever form (`describe.serial`, `describe.parallel`), is titled `[S-xx.xx.xx] <story>`; a test's
   title starts with the criteria it holds (`[S-xx.xx.xx/n]`, `[QR-nn]`), one or more; titles are plain string
   literals, so the comparison and the exceptions can name them.
7. **Specs talk only to a driver.** A spec imports `test` from the fixtures, under its own name (as `expect`), and
   nothing but types from Playwright; it uses no dynamic import, no `fetch`, no `test.use` and no test info
   (`testInfo`, `test.info()`), so it can neither reach an application by itself nor branch on the target; its tests
   and hooks name their fixtures by destructuring (no whole-object or rest parameter) and take only the `driver` and
   `baseURL` (the target's address).

## Not checked here (stage 9.3 and the reviewer)

- That a driver does on each application what a user would do, and reads what a user would read (no reading of the
  database, no internal API), beyond rule 5.
- That a driver never translates one application's output into the other's (it may parse a display format, never a
  meaning).
- That a spec asserts `required` behaviour only, and pins no `gap`.
- A test-only path assembled from pieces (`'/test' + '-only'`) or from a constant in another module; rule 5 sees only a
  literal that contains `test-only`.
- That a describe's story belongs to its file's feature, and a test's criteria to its describe's story.
- That every test creates what it asserts on and reads back only its own prefix.
