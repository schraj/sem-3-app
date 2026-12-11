# DR-01: Shape of the application: React Router framework mode on an Express server

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

The application is one Node process: a React Router (v8) app in framework mode, server-rendered and hydrated, whose pages are the only client, mounted in a small Express server that owns what is not a page (security headers, the origin check, health, answers to old addresses, the switch for test-only routes).

## Summary

- **Chosen:** framework mode, because the web pages are the only client (staff use a browser; the administrator works on the server; the cancel link in the mail opens a page). This is the case the organisation's standard 1 names for it.
- **Cost:** two layers on the request path (Express, then React Router); the per-request CSP nonce must reach the server renderer and the scripts; the client bundle is larger than five forms need.
- **Rejected:** (a) as legacy, one hand-rolled server page per legacy page: a third shape standard 1 does not allow (its framework-mode variant is this design without hydration). (c) an API and a single-page application: the shape for more than one client, which this application does not have.
- **Conditions from the attack, adopted:** the origin check and the session live in middleware that does not consume the request body; result messages of booking and cancelling are rendered by the action's own response (no redirect, so no message has to survive one); no link or redirect is built from the request's address; the nonce reaches every inline script (the spike showed one nonce given to the server renderer covers them all, with no CSP violation, scripts on or off); Helmet's defaults are adjusted: `X-Frame-Options: DENY`, and HSTS and `upgrade-insecure-requests` only when the site address is `https`.
- **Revisit if:** a second client appears (then the core package becomes an API's back end), or hydration proves to cost more in CSP and focus work than it gives.

## Read first in the domain briefing

- `docs/domain-briefing.md` section 2 (who and what)
- `docs/domain-briefing.md` section 3 (walkthrough A: the member of staff's pages)
- `docs/domain-briefing.md` section 4 (walkthrough B: the cancel link)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D01, alternative (a): do as legacy does — one server-rendered route per page, whole-page answers, no client application

##### The alternative

Keep legacy's shape and change only the technology: each thing a user does is one route on a Node server. A GET renders a whole HTML page; the page's form posts back to an address of its own; the server runs the rule, then answers with a whole page or a redirect (post/redirect/get where legacy redirects). React is a **server-side template language only**: `renderToString`/`renderToStaticMarkup` from `react-dom/server` turns a page component into HTML. No JavaScript is sent to the browser, there is no hydration and no client router.

Routes (legacy page → new address; `.php` dropped, QR-19):

| Legacy | New | GET | POST |
|---|---|---|---|
| index.php | `/` | the list (S-02.01.*) | — |
| login.php | `/sign-in` | form, `next` carried in a hidden field | check, lockout, redirect to safe `next` |
| logout.php | `/sign-out` | — (not a GET: B-06) | end session, redirect to `/` |
| signup.php?id= | `/seminars/:id` | booking page or "closed" | book, mail, result page |
| cancel.php?id= | `/cancel/:id/:token` | the question | cancel, result page |
| — | `/health` | QR-16 | — |

Two ways to build it; they share everything below the route layer.

- **(a1) Hand-rolled:** Fastify 5.12 with `@fastify/formbody` 9, `@fastify/cookie` 11, `@fastify/session` 11 (store in PostgreSQL), `@fastify/csrf-protection` 8, `@fastify/helmet` 13, `@fastify/static` 11; React 19.3 / `react-dom/server` for markup.
- **(a2) The same shape inside React Router 8.5 framework mode:** one route module per page (`loader` = the GET, `action` = the POST, the component = the page), `@react-router/node`/`@react-router/express` 8.5 with Express 5.3, `ssr: true`, and the root layout **omits `<Scripts/>`**, so the browser receives plain HTML and native forms post to the route's own address. React Router's `<Form method="post">` degrades to a native form; `redirect()` gives post/redirect/get. Sessions via React Router's `createSessionStorage` backed by PostgreSQL.

Common below the routes: a `domain` workspace (booking rules, lockout, closing time, cancel tokens; no HTTP, no React), a `db` module (Kysely 0.29 + `pg` 8.23, SQL migrations), mail via Nodemailer 10.6, password hashing via `argon2` 0.45.

```
apps/web/            # (a2) app/routes/{_index,sign-in,sign-out,seminars.$id,cancel.$id.$token,health}.tsx
                     # (a1) src/routes/*.ts + src/pages/*.tsx (React templates)
packages/domain/     # bookSeat(), canSignIn(), closesAt(), newCancelToken() ... pure + repository ports
packages/db/         # Kysely schema, migrations, repositories (transactions here)
```

##### How it meets the requirements

- **Standard 1** (see below): a1 does not; a2 does.
- **S-01.01.05/2 (`next` kept through failed sign-ins), /1, /3; QR-22 (B-03):** a hidden `next` field re-rendered on each failed POST, exactly legacy's mechanism; on success the server redirects only if `next` is a same-site path (starts with one `/`, not `//`), else `/`. Plain to test.
- **B-14 (booking sent after the session ended):** the POST to `/seminars/:id` without a session redirects to `/sign-in?next=/seminars/:id`, so the member of staff lands back on the booking page. Falls out of the shape.
- **S-01.01.01/3, S-01.03.01/1a, /2, /3; S-04.03.01/1b:** one layout component reads the settings (site name, contact email) from the database per request; "Signed in as {name} | Sign out" with Sign out as a small POST form.
- **S-01.01.02, S-01.01.03, S-01.01.04, QR-01, QR-02, QR-24:** lockout rule in `domain` with an injected clock (needed for the 15-minute one-side-only test); the route only maps the result to the one message.
- **S-02.01.*, S-02.02.*, QR-03, QR-07, B-08, B-12:** loaders call domain queries; the time zone comes from settings; dates formatted with `Intl.DateTimeFormat` in that zone. Booking POST calls `bookSeat()` which runs existing-booking check, then capacity check (S-02.02.05/3 order kept), then insert, **in one transaction locking the seminar row** (`SELECT … FOR UPDATE`) — QR-05, B-02, B-10.
- **S-02.03.*, QR-06, QR-08, QR-12, B-07, B-09:** mail is sent after the commit; failure is caught and the result page says the confirmation could not be sent (B-07) while the booking stands. Link = configured `SITE_URL` + `/cancel/:id/:token`, never `Host`. Nodemailer with `requireTLS` when the relay advertises STARTTLS, AUTH when credentials are set.
- **S-03.01.*, QR-04, QR-23, B-01, S-04.02.02/3a-b:** GET shows the question and changes nothing (S-03.01.01/2); POST sets `cancelled_at`. Wrong token, unknown id, already cancelled, or seminar removed → the one "could not be found" message. Bookings have no `ON DELETE CASCADE` from seminars.
- **QR-15:** with no client script, the CSP can be `default-src 'self'; script-src 'none'; frame-ancestors 'none'` — the strictest policy available, no nonces to manage. `X-Content-Type-Options: nosniff`. Cookie `HttpOnly`, `SameSite=Lax`, `Secure` behind HTTPS.
- **QR-21 (B-06):** a per-session CSRF token in a hidden field on every form plus an `Origin` check; in a1 by `@fastify/csrf-protection`, in a2 by a small check in each `action` (React Router ships no CSRF helper — a shared `requireSameOrigin(request)` plus token). Needed for sign-in, sign-out, book, cancel.
- **QR-10:** session id regenerated at sign-in, row deleted at sign-out, idle expiry in the store.
- **QR-09:** one error boundary (a2: root `ErrorBoundary`; a1: `setErrorHandler`) renders "not available" when the database is unreachable.
- **QR-17:** native links, labels, buttons and forms are keyboard-usable with no work; there is no client focus management to get wrong. Each page added to `e2e/checks/pages.ts`.
- **QR-18:** one stylesheet served from the app; no images.
- **QR-19:** each old `.php` address answers 301 to its new address (`/login.php`→`/sign-in`, `/signup.php?id=n`→`/seminars/n`); `/cancel.php?id=n` cannot be mapped (no token) and gets the "could not be found" page — a design statement, not a user-visible regression, since legacy links in old mails carried guessable ids (B-01).
- **QR-13, QR-14, QR-16, QR-20:** independent of the shape; the test-only routes are registered only when a setting is on.

**Where it falls short or needs extra:** (a1) carries its own routing, error-page, session-commit and form-re-render plumbing; (a2) needs the CSRF helper and a deliberate "no `<Scripts/>`" rule that someone may later undo. Neither gives in-page feedback without a round trip; nothing in the build scope asks for any.

##### Fit with the organisation's standards

1. **React Router framework mode or API + SPA.** The web pages are the only client (staff in a browser; the mail is a link to a page; the administrator works in the database). So the standard points to framework mode. **(a1) does not meet it:** it is a third shape — React as a template engine behind a hand-rolled server. Choosing a1 would need an exception to the standard. **(a2) meets it:** framework mode with server rendering is exactly "one route module per page, loader for GET, action for POST, whole page back" — legacy's shape expressed in the standard's own terms. Omitting client scripts is a supported configuration, not a fork, and can be reversed by adding `<Scripts/>` to the root.
2. **Domain rules apart from page code:** both put the rules in `packages/domain`, which imports neither React, React Router nor Fastify. Routes call `bookSeat`, `signIn`, `cancelBooking`; a lint rule (import boundary) holds it.

##### Costs

- **Build:** small. Five pages, four forms, no client state, no API schema, no client bundle to test. a2 adds one CSRF helper; a1 adds plumbing (~200 lines) that React Router would give.
- **CI kit fit:** the Node variant expects a backend dir and a frontend dir with a build output. a2 is naturally one app workspace + `domain` + `db`; the frontend dir can be the app with `react-router build` output and `test:ci` over route/component tests, the backend dir the `domain`/`db` workspace with integration tests on PostgreSQL. a1 has no real front end; the "frontend" workspace would hold only templates and CSS, which is a stretched fit.
- **Run:** one Node process and PostgreSQL. No CDN, no separate API service. Cheap.
- **Learn:** request → loader/action → HTML is the model a PHP-era maintainer already knows; a newcomer learns React Router's file routes and nothing else client-side.
- **Dependencies:** a2: react, react-dom, react-router, @react-router/node, @react-router/express, express, kysely, pg, nodemailer, argon2. a1 replaces the React Router packages with Fastify and five plugins.

##### Risks, and what would show each early

- **Someone adds client JS later and the strict CSP breaks it**, or adds it without the CSRF token flowing. Early sign: a PR touching the root layout; the QR-15 header test asserting `script-src 'none'` fails, which forces the decision into the open.
- **(a2) React Router changes how a no-script app behaves** (e.g. a future major assumes hydration). Early sign: the "pages work with JavaScript disabled" Playwright project fails on upgrade.
- **(a1) home-made plumbing diverges** (two ways of committing a session, two ways of re-rendering a form). Early sign: the reviewer's economy check (9.6) finding duplication.
- **Pages feel dated** (full reload after each POST). Early sign: polishing backlog items about it; each is cheap to answer in a2 by adding `<Scripts/>` (progressive enhancement).
- **Parity drivers look alike on both sides** and a builder is tempted to share code that translates one output into the other. Early sign: the driver lint rules.

##### Cost of reversing it later

- **a2 → a richer framework-mode app:** low. Add `<Scripts/>`, relax the CSP to nonce-based scripts; the routes, loaders and actions stay. Hours.
- **a2 → API + SPA** (if a second client appears): moderate. Loaders/actions are thin over `domain`; they become JSON handlers, pages move to client rendering. Domain and database are untouched. Days.
- **a1 → framework mode:** moderate. Routes and templates are rewritten into route modules; domain and DB stay. Days, plus the standard exception to retire.

##### The strongest honest case for it

The build scope is five pages and four forms, every one a classic request → rule → page. Legacy's shape is not a quirk to unlearn here; it is the right shape for the work, and (a2) expresses it inside the organisation's standard without bending anything. It removes whole classes of problems the floor asks about: the strictest CSP possible, keyboard access from native controls, no client/server rule duplication, no API to secure, no bundle to keep accessible. Parity specs drive both applications through the same kind of interaction (fill, submit, read a page), so a difference shown by a spec is a real difference, not an artefact of client rendering timing. Everything required (`next` kept through failures, B-14, the order of the two refusals) falls out of post-and-render naturally.

##### The strongest case against it

"Do as legacy does" taken literally (a1) violates standard 1 and hand-writes what React Router gives; it should not be chosen. Taken as (a2), it is really "framework mode, minus client scripts", and the deliberate absence of scripts is a constraint whose only benefit (the very strict CSP, fewer moving parts) must be weighed against users of a 2026 application getting full-page reloads and no inline validation. It also invites copying legacy's page mechanics where the design should be free (one page per legacy file, the booking result on the booking address) — the brief warns that legacy is evidence, not specification, and this alternative leans closest to it.

### Alternative (b)

#### D01, alternative (b): React Router framework mode on a custom Express server, in npm workspaces

##### The alternative

One Node process serves everything. The pages are a **React Router app in framework mode**: each page is a route module whose `loader` reads data on the server and whose `action` handles that page's form posts. The pages are rendered to HTML on the server and are then hydrated in the browser. Every form is a `<Form method="post">` that also works before the scripts load or without them (progressive enhancement), the same way legacy's plain forms work. The React Router request handler is mounted inside a **custom Express server**, which owns everything that is not a page: the security headers, the session cookie, the health route, the answers to legacy `.php` addresses, the test-only routes (off by default), and the 503 page when the database is down.

There is no JSON API. The pages are the only client: staff use a browser, and the administrator works in the database or through commands (briefing section 2). So under the organisation's standard 1 this is the framework-mode case.

**Versions (npm, 2026-12-10).** Current releases: `react-router`, `@react-router/node`, `@react-router/express` and `@react-router/dev` 8.5.4. The 7.x line (7.18.7) is still maintained; its framework mode is the same model, so 8.5.x is proposed and nothing here depends on the major. Others: `react` 19.3.1, `vite` 8.4.2, `express` 5.3.0, `helmet` 9.0.0, `express-rate-limit` 8.7.6 (only if the lockout counter alone is not judged enough for QR-11), `pg` 8.23.1, `nodemailer` 10.6.6, `@node-rs/argon2` 2.2.2, `@date-fns/tz` 1.5.0, `zod` 4.6.7, `vitest` 5.1.2, `typescript` 7.0.2 (the `@react-router/dev` peer range allows it; 5.x/6.x if tooling lags). Node 24 (the floor is 22.22). The query layer, migrations, session store and styling are other decisions. This alternative only needs the server to own the session and to hand a request context to loaders.

**Shape (npm workspaces, the CI kit's Node variant: `--backend-dir packages/domain --frontend-dir apps/web --frontend-dist apps/web/build`):**

```
package.json                 workspaces: ["packages/*", "apps/*"]
packages/domain/             no React, no Express. Rules + data access + mail
  src/booking.ts             canBook(seminar, now, tz), closesAt(), trimDietary(), isFull()
  src/signIn.ts              verify + lockout rule (5 / 15 min from config)
  src/cancel.ts              token lookup, cancel-once
  src/db/ migrations/ seed-reference.ts   (settings only, QR-14)
  src/mail.ts                nodemailer transport (STARTTLS required when offered, QR-12)
  test/                      Vitest unit + integration (real PostgreSQL)   -> CI "backend" job
apps/web/
  app/routes.ts              "/" list, "/sign-in", "/sign-out", "/seminars/:id", "/cancel/:token"
  app/routes/*.tsx           loader/action call packages/domain only; no SQL in pages
  server/app.ts              Express: helmet(CSP nonce, frame-ancestors 'none', nosniff),
                             session, /healthz, legacy-address redirects, test routes (flag),
                             then createRequestHandler({ build, getLoadContext })
  server/index.ts            listen; graceful shutdown
  test/                      Vitest for route modules + server middleware -> CI "frontend" job
e2e/                         Playwright, parity drivers (kit layout)
```

`getLoadContext` hands every loader and action `{ db, session, clock, config }`. The clock goes in the context so that tests can control it (QR-01, QR-03, QR-10). An action is a few lines: parse the form (zod), call one domain function, and return either a redirect or the page's message.

##### How it meets the requirements

- **Standard 2: domain rules apart from page code.** The rules live in `packages/domain`. Route modules may import it, and the domain must never import `react`, `react-router` or `express`. A lint rule (`no-restricted-imports`) and the workspace dependency graph hold this. The closing time (S-02.02.02/1, QR-03), capacity and duplicate checks (S-02.02.05/1-3, S-02.02.06/1a, B-02), the dietary trim (S-02.02.04, QR-07, B-08) and the lockout (S-01.01.03, S-01.01.04, QR-01, QR-02b) are each written once and tested with no HTTP.
- **Wording and order of messages (required).** The messages are server-rendered HTML, so they are in the first response, exactly as on legacy. Parity drivers read the same text on both applications with no waiting on client fetches. This covers S-01.01.02/1, S-02.02.03/2, S-02.02.02/2a, S-03.01.01/1, S-03.01.02/2 and S-03.01.03/1. The header and footer (S-01.01.01/3, S-01.03.01/1a, /2) come from a root layout loader that reads the settings from the database on each request (S-04.03.01/1b).
- **Forms and post/redirect.** Each action does what legacy's page does on POST. The difference is that a success redirects, so a refresh never posts twice. A refusal re-renders the form with its message (S-02.02.05/5 and S-02.02.06/4 are `convention`). The cancel page's GET shows the question and only its POST cancels (S-03.01.01/2). Second and invalid confirmations get the same message (S-03.01.03).
- **Sign-in carried along (S-01.01.05/1-3, /2 required; QR-22, B-03, B-14).** The booking loader redirects to `/sign-in?next=/seminars/42`. A hidden field keeps `next` through failed attempts. The sign-in action accepts only same-site paths (it must start with `/` and not `//`). Because a lost booking POST redirects to the seminar's own page, B-14 is fixed without a special case.
- **Booking in one transaction (QR-05, B-10).** The action calls `book()`, which locks the seminar row (`SELECT … FOR UPDATE`) and then checks for an existing booking, then capacity, then inserts. A partial unique index on (seminar, account) for live bookings backs it up. The mail is sent after commit. A relay failure leaves the booking standing (QR-06, S-02.03.03/1) and the page says so (B-07).
- **Links never from Host (QR-08, QR-13, S-02.03.02/2).** The cancel link is `${config.siteUrl}/cancel/<token>`. The site URL is required configuration with no default. Express's `trust proxy` stays off, and nothing reads `req.hostname`.
- **Security floor (QR-15, QR-21, B-06, B-11).** `helmet` sets the CSP, using a per-request nonce that is passed to `<Scripts nonce>` for the hydration scripts. It also sets `frame-ancestors 'none'`/`X-Frame-Options` and `nosniff`. The session cookie is `HttpOnly; SameSite=Lax`, and also `Secure` behind HTTPS. Against cross-site requests, each form gets a per-session token that one Express middleware checks, together with the `Origin` header, on every non-GET request (one mechanism for all actions). The rule is: only actions change data, and loaders never do.
- **Sessions (QR-10, QR-24, S-01.02.01).** The session is server-side with an idle expiry. Its id is regenerated at sign-in and destroyed at sign-out. Middleware rechecks that the account is active on each request. The store (a PostgreSQL table, or React Router's `createSessionStorage` over it) is a separate decision.
- **Health and failure (QR-16, QR-09).** `/healthz` is plain Express, outside React. It answers 200 only if `SELECT 1` succeeds and the SMTP `verify()` succeeds, each with a time limit. An Express error handler, together with the root `ErrorBoundary`, turns a database error into a 503 with the "not available" text.
- **Old addresses (QR-19).** An Express table answers with a 301: `/index.php`→`/`, `/login.php`→`/sign-in` (keeping a safe `next`), `/logout.php`→`/`, and `/signup.php?id=n`→`/seminars/n`. It answers `/cancel.php?id=n` with a 410 page that says the old link no longer works. Old links cannot be honoured, because the token replaces the number (B-01, QR-23). That page is one `approved-change` line.
- **Test-only routes (QR-13).** These are mounted by Express only when `ENABLE_TEST_ROUTES=1`; otherwise the path falls through to a 404. They set up data for parity specs and read nothing back.
- **Accessibility and keyboard (QR-17).** Native forms and links rendered on the server give keyboard use and labels without custom widgets. **Static assets (QR-18).** Vite emits hashed files under `/assets`, which Express serves with `express.static`.
- **Falls short / needs extra:** the session store and the CSRF token are written once in Express middleware (about 60 lines), not taken from a single package. The CSP nonce has to be passed through the React Router entry files (`entry.server.tsx`). Loaders run on every client navigation, so a loader that writes would be a defect. The lint rule above guards the domain, but not that.

##### Fit with the organisation's standards

1. The web pages are the only client: no mobile app, no integration, and the administrator uses the database. Framework mode is therefore the standard's prescribed shape. The custom Express server is the documented React Router deployment (`@react-router/express`, the official template "node-custom-server"), not a second API.
2. Domain rules sit in their own workspace, which no page owns and which any page can import. That is enforced mechanically.

##### Costs

- **Build.** Framework mode gives routing, data loading, form handling, SSR and bundling with no hand-written glue. The custom server adds about 150 lines: headers, session, CSRF, health, redirects, test-route switch, error page. The total is small for 5 pages.
- **Run.** One process and one port. There is no CORS, no second origin and no token exchange. The CI kit's `start-app.sh` runs `node apps/web/server/index.js` after `db:migrate`.
- **Learn.** A newcomer needs React, the loader/action model (one page of docs) and Express middleware, all mainstream. Framework mode's file conventions and `vite` plugin are the less familiar part.
- **Dependencies added** by this decision: `react-router`, `@react-router/{dev,node,express}`, `express`, `helmet`, `vite`, `isbot` (the template's SSR bot check). The rest belongs to other decisions.
- **CI kit.** The Node variant fits: the `backend` job runs `packages/domain` against a real database, and the `frontend` job builds and tests `apps/web`. The template's SQL Server service and `DATABASE_URL` must be changed to PostgreSQL in the scaffold, and listed as a process change. This holds for any alternative on this stack.

##### Risks, and what shows them early

- **React Router majors move fast** (v7 → v8 within about a year; the "Remix" history). Signal: deprecation warnings at `react-router typegen` or build. Mitigation: pin exact versions, and keep the routes in `app/routes.ts` (config) rather than in file-system magic.
- **CSP vs. hydration.** Inline hydration scripts break under a strict CSP if the nonce is missed. Signal: the first scaffold page shows console CSP errors, and the QR-15 header test plus the smoke spec's hydration check fail. This shows up in the scaffold PR, not later.
- **Express 5 + React Router adapter mismatch** (peer range `^4.22.2 || ^5`). Signal: the scaffold's smoke spec. A fallback is to pin Express 4.
- **Logic drifting into route modules.** Signal: the lint rule, and reviews of actions longer than about 20 lines. The audit (stage 9) checks that each rule has its unit test in `packages/domain`.
- **Two runtimes in dev/test** (Vite dev server and the built server). Parity and E2E always run the built server, through `start-app.sh`.

##### Cost of reversing it later

Moving to an API plus an SPA (for example, if a second client appears) costs a rewrite of the route modules, not of the rules. Each loader and action is a thin call into `packages/domain`, so it would become an Express JSON handler more or less one for one. The pages would become client-fetching components. The domain, database, mail, migrations, session and header middleware, and the parity drivers (which drive the browser) stay. That is about 5 route files plus new client data fetching: days, not weeks. Swapping Express for another Node server (Fastify, Hono) touches only `apps/web/server/`.

##### The strongest honest case for it

The organisation's standard names exactly this shape for exactly this situation, and the application is a handful of server-rendered forms. Framework mode keeps what made legacy simple: full HTML in the first response, plain form posts, and forms that work without JavaScript. It does that without imitating PHP. Messages and order are deterministic, which helps the parity suite. Express gives the floor items (headers, health, old addresses, test-route switch) one conventional, well-documented place outside the page code. Packages for rules and pages make standard 2 checkable rather than aspirational.

##### The strongest case against it

Two frameworks share the request path: Express middleware and React Router's handler. A newcomer must know which one owns what (for example, a 503 comes from either the Express error handler or the `ErrorBoundary`). The CSP nonce and CSRF token are threaded through both. React Router's framework mode has changed major version twice in two years, so this is the most churn-prone dependency in the stack. And for a five-page application, client hydration ships a React bundle that the work itself does not need.

### Alternative (c)

#### D01, alternative (c): a JSON API in Node and a separate React single-page application

##### The alternative

Two deployable parts in one npm-workspaces repository, plus a domain package both server-side pieces use:

- **`packages/domain`**: the rules (sign-in and lockout, the list and "places left", the closing time in the site's time zone, booking checks, the dietary-needs limit, the confirmation mail's text, cancelling). Pure TypeScript functions over a repository interface; no HTTP, no React. Standard 2 is met here.
- **`apps/api`**: Fastify 5.x (5.12.8 at December 2026) serving JSON under `/api/…`, with `@fastify/cookie` 11, `@fastify/session` 11 (session in a PostgreSQL table), `@fastify/csrf-protection` 8, `@fastify/helmet` 13, `@fastify/rate-limit` 10 (a coarse IP limit beside the per-account lockout of QR-01), `zod` 4 for request bodies, `pg` 8 + Kysely 0.29 for SQL and migrations, `nodemailer` 7/8 for SMTP, `argon2` for hashes. It also serves the built SPA (`@fastify/static`), the health route and the old-address redirects, so in production there is one origin and one process.
- **`apps/web`**: Vite 8 + React 19 + React Router 8 in **data mode** (`createBrowserRouter`, route `loader`s and `action`s calling `fetch('/api/…', {credentials: 'same-origin'})`). Pages: list `/`, sign-in `/sign-in`, booking `/seminars/:id`, cancel `/cancel/:token`. Styling: one small stylesheet (or a component library's default theme, decided in the appearance decision).
- **`apps/api/src/cli.ts`**: administrator commands (create account, unlock, set a setting, reference data) calling `packages/domain` directly, not over HTTP.

```
GET  /api/session                 -> {account: {name} | null}
POST /api/session                 {email,password,next?} -> 204 | 401 {message}
DELETE /api/session               -> 204
GET  /api/seminars                -> [{id,date,startTime,title,room,placesLabel}]
GET  /api/seminars/:id            -> {seminar, booking: {open, closesText, name}} | 401 | 404
POST /api/seminars/:id/bookings   {dietary} -> 201 {email, mailSent} | 409 {message} | 401
GET  /api/cancellations/:token    -> {name,title,date,startTime} | 404 {message}
POST /api/cancellations/:token    -> 200 {title} | 404 {message}
GET  /health                      -> 200 | 503
GET  /index.php, /login.php, /signup.php?id=N, ... -> 301 to the new address (or the design's answer)
```

The API answers wording that tells the user something (`required` messages such as "Sorry, this seminar is full.") as text produced by the domain package, so the SPA shows it verbatim and no message is duplicated in two places.

##### How it meets the requirements

- **Sign-in, lockout (S-01.01.01–04, QR-01, QR-02, QR-11, QR-24):** all in `domain` + one Postgres row lock on the account during the attempt (`SELECT … FOR UPDATE`) so counts do not race. Inactive refusal is one check in the same function. Testable with a controlled clock as an integration test of the API.
- **Carried address (S-01.01.05/1-3, QR-22, B-03, B-14):** the SPA router redirects to `/sign-in?next=/seminars/7`; `next` survives failed attempts because it lives in the URL; the API validates `next` as a same-site path. B-14 is easier here than in legacy: a 401 on the booking action sends the user to sign-in with `next` set to the booking page. The typed dietary text is still lost unless kept in `sessionStorage`; S-02.02.05/5 says it is not kept, so nothing extra.
- **"Signed in as {name}" on every page (S-01.01.01/3):** a root loader calls `GET /api/session`; every navigation revalidates it, so an ended session (QR-10, QR-24) shows on the next page.
- **List, places, ordering, date formats (S-02.01.*, QR-03):** computed in `domain` in the site's time zone (Temporal is not yet everywhere in Node 24; use `@date-fns/tz` or Luxon); the API returns display strings ("Thu 17 Dec 2026", "3 left", "Full") so formatting is not split between server and browser and the browser's time zone can never leak in. This deliberately makes the API page-shaped (see risks).
- **Booking (S-02.02.*, QR-05, B-02, B-10):** one transaction with the seminar row locked `FOR UPDATE`, the duplicate check before the capacity check (S-02.02.05/3), and a partial unique index `(seminar_id, account_id) WHERE cancelled_at IS NULL` as the backstop. The closing check is in the same transaction (S-02.02.02/3).
- **Mail (S-02.03.*, QR-06, QR-08, QR-12, B-07, B-09):** sent after commit by `nodemailer` with `requireTLS` when the relay offers STARTTLS; failure is caught and returned as `mailSent: false`, so the page states it (B-07) and the booking stands. The link is `${SITE_URL}/cancel/${token}` from configuration, never `Host`.
- **Cancel (S-03.01.*, QR-04, QR-23, B-01):** a 128-bit random token stored hashed; GET shows, POST cancels; the seminar join tolerates a removed seminar and answers the same "could not be found" message (S-04.02.02/3a-3b, with the foreign key `ON DELETE` left unset so bookings survive: the seminar row is soft-removed or the FK omitted, a data-model decision).
- **Database failure (QR-09, S-01.03.02):** the API answers 503 with the message; the SPA's error boundary shows it. Caveat: if the API is down entirely, the static shell still loads and must show the same message from a failed fetch.
- **Security (QR-13, QR-15, QR-20, QR-21):** helmet gives CSP (a strict `script-src 'self'` is easy because Vite emits no inline script), `frame-ancestors 'none'`, `nosniff`; session cookie `HttpOnly; SameSite=Lax; Secure`; CSRF by a token from `GET /api/session` sent in a header on every mutating call, plus an `Origin` check. Test-only routes registered only when `TEST_ROUTES=on`.
- **Health (QR-16):** `/health` checks a `SELECT 1` and an SMTP `verify()`.
- **Accessibility (QR-17):** achievable, but a client-side router does not announce page changes or move focus by itself; each route must set `document.title` (S-01.03.01/1b) and move focus to its `h1` on navigation. This is code legacy and server-rendered pages get free.
- **Old addresses (QR-19):** Fastify routes on `*.php` redirect to the new addresses; `/cancel.php?id=N` cannot map to a token and gets the "could not be found" page (design's answer).
- **Parity (parity-e2e):** Playwright drives what a user sees, so client rendering is no obstacle; drivers must wait for loaders to settle rather than for page load. Test-only setup routes live in the API.
- **CI kit (ci-pipeline "Node back end"):** maps one-to-one: `--backend-dir apps/api --frontend-dir apps/web --frontend-dist apps/web/dist`; the backend job tests the API and domain, the frontend job tests the SPA with Vitest; `start-app.sh` starts the API, which also serves the dist.

##### Fit with the organisation's standards

- **Standard 1** says: an API with an SPA **when there is more than one client**. Honestly, there is one. The confirmation mail's link is not a client: it is an address a browser opens, and it lands on a page of the same web application. The administrator's commands are a CLI on the server that calls the domain package in-process; they need no HTTP API and would not use one. The health route is read by monitoring, not a client of the domain. No mobile app, integration or second front end is named in the brief, the README ("no self registration yet") or the tracker; the brief forbids building beyond the scope. So under standard 1 as written, **this alternative does not apply**: the web pages are the only client, which is the framework-mode case. Choosing (c) would need the operator to name a second client, or a recorded departure from the standard. If a second client appears later, the JSON API here would serve it with little change, which is the case the standard reserves this shape for.
- **Standard 2** is met cleanly: rules in `packages/domain`, used by the API and the CLI; the React code holds no rule.

##### Costs

- **Build:** two apps plus a package; an API contract (types shared through a `packages/contract` with zod schemas) kept in step with the pages; CSRF token plumbing; client-side focus and title handling; loading and error states on every route; a static-serving and fallback setup. Roughly a third more code than server-rendered pages for these four pages.
- **Run:** one Node process and Postgres, as with any other shape. The SPA bundle (~150-200 KB gzipped with React and the router) is downloaded before the first page shows anything.
- **Learn:** the most widely known React shape; Fastify and Vite are mainstream. A newcomer must learn where a message comes from (API) and where it is shown (SPA).
- **Dependencies:** Fastify and five plugins, Vite, React Router, zod, Kysely, pg, nodemailer, argon2, a time-zone library.

##### Risks and early signs

- **Breaking standard 1 without a second client:** the operator's design review rejects it; shown at once.
- **A page-shaped API** (display strings, page-sized endpoints) is neither a clean resource API nor server rendering; a second client would want raw dates. Shown when a reviewer asks "who else calls this?".
- **Accessibility of client routing:** the axe scan passes per page but focus and title on navigation are missed; shown by the keyboard-only E2E of QR-17 in the first page's pull request.
- **CSRF and session across fetch:** a mutating route without the token check; shown by QR-21's integration test, which must cover every mutating route.
- **No JavaScript means no page at all,** and slow first paint; shown by the first parity run's timings and by a no-JS smoke check if one is added.
- **Flaky parity specs** from waiting on client fetches; shown by the three legacy-only proofs and the first new-side runs.

##### Cost of reversing it later

Moderate. `packages/domain` and the database survive any reversal untouched. Moving to framework mode later means rewriting each page's data loading from `fetch` to server `loader`/`action` (the React components and the router's route tree largely carry over, since React Router data mode and framework mode share the loader/action model), dropping the CSRF header plumbing for form posts, and replacing the Fastify app with the framework server (or mounting it under Fastify/Express). Four pages: a few days. Reversing the other way (framework mode to API + SPA) is similar. The cost grows with each page built.

##### The strongest honest case for it

It is the most familiar React shape, it separates a typed, testable HTTP contract from pages, it maps exactly onto the CI kit's backend/frontend split, its data-mode router uses the same loader/action model as framework mode (so it is cheap to move either way), and it is ready for a second client without change. Strict CSP is trivial with no server-rendered inline data.

##### The strongest case against it

The organisation's own standard 1 decides this case, and the facts put this application on the other side: one client, the browser. The mail link and the administrator's commands do not make a second one. Choosing it adds an API contract, CSRF header plumbing, client-side loading and error states, and focus management that server-rendered framework mode gives for free, to serve a client nobody has asked for; and its endpoints would be page-shaped anyway. Unless the operator names a second client, this alternative should be rejected.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D01: the shape of the application and its server

Attacker: a subagent that wrote none of the alternatives. Inputs: CLAUDE.md (Goal, constraints, carry-over rules); `docs/quality-requirements.md`, `docs/criteria-classes.tsv`, `docs/domain-briefing.md` sections 2, 7 and 10 of `sem-3-app-workspace/build-1`; the legacy code at `sem-3-legacy-workspace/build-1` (cd6344d); alternatives `alts/D01-a.md`, `D01-b.md`, `D01-c.md`. Library claims were checked against the npm registry (`npm view`, 2026-12-10) and the published package source of `react-router@8.5.4` and `@react-router/express@8.5.4`, unpacked to `/tmp/d01attack/`. No web search. The running legacy application was not used.

Severity: `fatal` = cannot meet a required criterion, a floor item or a constraint; `major`; `minor`.

#### Alternative (a): as legacy, one server-rendered route per page, no client scripts (a1 Fastify + React templates; a2 React Router framework mode with `<Scripts/>` left out)

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| a-1 | **a1 does not meet standard 1.** React used only as a template engine behind a hand-written Fastify server is neither shape the standard allows. The alternative says so itself. The constraint is decided, so a1 cannot be chosen without an exception the brief does not offer. | Org standard 1 (CLAUDE.md, constraints) | fatal (a1 only) | D01-a.md, "Fit with the organisation's standards" 1; CLAUDE.md: "These are decided. Design within them." |
| a-2 | **a1 hand-writes what a named library gives.** It needs routing, rendering of a form again with its message, error pages and committing the session (its own estimate is about 200 lines), all of which framework mode provides. | CLAUDE.md "Economy" (do not hand-write what a maintained library does) | major (a1) | D01-a.md, "Costs" (Build) |
| a-3 | **a2's central claim "the browser receives plain HTML, no JavaScript is sent" is false.** Leaving out `<Scripts/>` does not stop React Router from putting inline `<script>` tags in every document response. `ServerRouter` always renders `StreamTransfer` when `context.serverHandoffStream` is set. `handleDocumentRequest` sets it unconditionally, from `encodeViaTurboStream(state, …)`. `StreamTransfer` writes `<script>window.__reactRouterContext.streamController.enqueue(…)</script>` tags that carry the serialized loader data. With the proposed CSP `script-src 'none'`, each page therefore triggers CSP violations in the console. The data is also serialized into the HTML, with nothing to read it. The proposed early warning (a header test asserting `script-src 'none'`) would stay green and would not notice. A "no console errors" check in the accessibility and asset specs would fail on every page. A custom `entry.server` can avoid it only by not rendering `ServerRouter` as shipped, which works against the framework. | QR-15; QR-17/QR-18 checks (console-clean pages); a2's own risk detection | major | `react-router@8.5.4` `dist/production/lib/dom/ssr/server.js:62-68`; `lib/server-runtime/server.js:284` (and :316); `lib/dom/ssr/single-fetch.js:27-56` |
| a-4 | **a2 names no mechanism that puts the security headers on every response.** QR-15 says "every response". a2 lists `@fastify/helmet` only for a1. For a2 it uses Express through `@react-router/express`, but no middleware is named. React Router's `headers` export and `entry.server` cover only the responses React Router renders. Static files served by Express and responses outside the route tree would carry no CSP, `nosniff` or framing refusal unless Express middleware (for example `helmet`) is added, and a2 does not say so. | QR-15 (floor) | major | D01-a.md (a2) bullet and "QR-15" bullet; QR-15 text "Every response carries…" |
| a-5 | **a2's test-only routes "registered only when a setting is on" do not fit framework mode.** `app/routes.ts` is read by `@react-router/dev` at build time to produce the route manifest. There are two ways around it. One is two builds, and then parity tests run on a build that is not the one shipped. The other is that the route always exists and checks the setting at run time, which is a different statement from the one written. The alternative does not say which. Alternative (b) avoids the problem by mounting these routes in Express. | QR-13 (floor: off unless switched on); CI kit (one build artifact) | major | D01-a.md "QR-13, QR-14, QR-16, QR-20" bullet; React Router's route config is a build input (`@react-router/dev` reads `app/routes.ts`) |
| a-6 | **a2's cross-site protection is "a small check in each `action`".** Each mutating action must remember to call it, and the same problem is solved once per action rather than in one place. The claim "React Router ships no CSRF helper" is only half true. React Router 8.5.4 already refuses a mutating document or single-fetch request whose `Origin` does not match the request URL (`throwIfPotentialCSRFAttack`). It ships no synchronizer token, though. Root-route `middleware` (stable in 8.x: `MiddlewareFunction`, `RouterContextProvider`) can hold the token check once for every action. a2 names neither. | QR-21; CLAUDE.md "Economy" (same problem solved the same way everywhere) | major | `react-router@8.5.4` `lib/actions.js:12-29`, `lib/server-runtime/server.js:216-220`, `lib/server-runtime/single-fetch.js:25`; `index.d.ts` exports `MiddlewareFunction` |
| a-7 | **Links and `Host`.** a2 relies on `@react-router/express`, which builds `request.url` from the `Host` header (`req.get("Host")`, `req.hostname`). Any loader or action that derives an absolute address from `request.url` (or from React Router's own Origin check, which compares with it) is building from `Host`. a2 says the cancel link comes from `SITE_URL`, which is correct, but states no rule that no code takes an origin from `request.url`. Without such a rule a newcomer can break QR-08 in one line. | QR-08, QR-13 (floor: links never from `Host`), S-02.03.02/2 | minor | `@react-router/express@8.5.4` `dist/index.js:36-41` |
| a-8 | **Old addresses: no mechanism named in a2.** The 301 table (`/login.php` → `/sign-in`, …) needs a place to live: Express middleware or route modules whose paths end in `.php`. The alternative does not say which. Its answer for `/cancel.php?id=n` (the "could not be found" page, not a 410) is a design choice and is acceptable. | QR-19 | minor | D01-a.md "QR-19" bullet |
| a-9 | **a2's cancel address `/cancel/:id/:token` shows the sequential booking number.** QR-23 is still met, because the token decides. The number in the address still tells anyone with one link how many bookings exist, and the address gains a part that nothing needs. | QR-23; S-02.03.02/3 (`convention`) | minor | D01-a.md route table |
| a-10 | **The required wording after a booking is not affected by the shape.** The result page is rendered on the POST, as in legacy (`signup.php` renders the result in the POST response; the form posts to `signup.php` at line 82). S-02.02.03/2, B-07 and S-03.01.02/2 are therefore met without a flash mechanism. No finding; recorded so that (b) can be compared with it. | S-02.02.03/2, S-03.01.02/2, B-07 | — | legacy `signup.php:19-82`; D01-a.md table ("book, mail, result page") |

#### Alternative (b): React Router framework mode, hydrated, on a custom Express server

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| b-1 | **"Each form gets a per-session token that one Express middleware checks, together with the `Origin` header, on every non-GET request" cannot read a form-body token in Express as written.** `@react-router/express` builds the action's `Request` body from the raw Node request stream. If an Express body parser (`express.urlencoded`) reads the stream first so that the middleware can see the token, the action receives an already-read body: an empty or hanging `formData()`. Forms that must work without JavaScript (b's own claim) cannot send the token in a header. Workable fixes exist: check the token in React Router root `middleware` on `request.clone().formData()`, or check `Origin` only, in Express, and rely on React Router's built-in Origin check. Neither is the design written. The "one mechanism for all actions" claim holds only after this is corrected. | QR-21 (B-06); b's progressive-enhancement claim | major | `@react-router/express@8.5.4` `dist/index.js:50-52` (`init.body = createReadableStreamFromReadable(req)`) |
| b-2 | **"Express's `trust proxy` stays off, and nothing reads `req.hostname`" is false.** The adapter reads it for every request to build `request.url` (Host header, `req.hostname`). The rule that protects QR-08 and QR-13 must instead be: no link or redirect target is derived from `request.url` or the request's origin; only `config.siteUrl` is used. b's cancel link already follows that rule, but b states the protection wrongly. | QR-08, QR-13 (floor), S-02.03.02/2 | major (a stated protection is untrue as written) | `@react-router/express@8.5.4` `dist/index.js:36-41`; D01-b.md "Links never from Host" |
| b-3 | **Redirecting after success hides the required result message unless it is carried across.** b says "a success redirects, so a refresh never posts twice". S-02.02.03/2 ("Thank you, your place is booked. A confirmation has been sent to {email}."), the B-07 variant (mail not sent) and S-03.01.02/2 ("Your place at {title} has been cancelled…") must appear after that redirect. That needs a one-time session message or a result address, and b names neither. This is solvable, but it adds state that a page rendered on the POST does not need. The wording is `required` and compared. | S-02.02.03/2, S-03.01.02/2, B-07 | minor | D01-b.md "Forms and post/redirect"; legacy `signup.php` renders the result on the POST |
| b-4 | **The CSP nonce must also reach `ServerRouter`, not only `<Scripts nonce>`.** Every document response carries `StreamTransfer` inline scripts, each with the nonce that `ServerRouter` received. The same applies to `<ScrollRestoration nonce>` if it is used. If any one of them is missed, hydration fails under the CSP, and the forms quietly fall back to native posts. b names `entry.server.tsx` and the risk, but lists only `<Scripts>`. | QR-15 | minor | `react-router@8.5.4` `lib/dom/ssr/server.js:32,62-68`; `lib/dom/ssr/single-fetch.js:43-49` |
| b-5 | **Client-side navigation after hydration does not move focus or announce the new page.** React Router does not manage focus. b claims native forms give keyboard use "without custom widgets", which is true for the controls, but after a client navigation the focus stays where it was. The axe scan passes, so the gap would be found only by the keyboard E2E of QR-17. The same caveat that (c) states applies here, and b does not mention it. S-01.03.01/1b (browser title, class `leave`) also needs a `meta` export on every route. | QR-17 (floor), S-01.03.01/1b | minor | React Router does not move focus on navigation (no focus API in `index.d.ts`); D01-c.md names this cost and D01-b.md does not |
| b-6 | **Two layers own failure.** A 503 with "not available" (QR-09) can come from the Express error handler or from the root `ErrorBoundary`, and these follow different paths for document requests and `.data` requests. b acknowledges this. It needs one statement saying which layer turns a database error into the 503, or the two will diverge. | QR-09 | minor | D01-b.md "Health and failure", "strongest case against" |
| b-7 | **Pinning a release published the day before.** `8.5.4` is dated 2026-12-09T19:28Z. b's fallback "7.x is the same model" is correct (`version-7` tag 7.18.7, published 2026-11-24). This is not a defect, but the claim "nothing here depends on the major" should be held by the scaffold's smoke spec. | Risk of churn (b's own) | minor | `npm view react-router time` / `dist-tags` |
| b-8 | **Economy: `isbot` and `express-rate-limit` are "only if" dependencies.** `isbot` serves only the template's streaming choice for bots, and no requirement asks for it. `express-rate-limit` is left undecided. Each must be justified or dropped. | CLAUDE.md "Economy" | minor | D01-b.md "Versions", "Dependencies added" |

#### Alternative (c): a JSON API (Fastify) and a separate React single-page application (React Router data mode)

| # | Finding | Tested against | Severity | Evidence |
|---|---|---|---|---|
| c-1 | **c does not meet standard 1.** The web pages are the only client: the mail link opens a page, and the administrator's commands are in-process. The standard reserves "API + SPA" for more than one client. The alternative concedes this ("this alternative does not apply"). Choosing it would need the operator to name a second client, and the brief also forbids building beyond the scope. | Org standard 1; CLAUDE.md "Do not build beyond the build scope" | fatal | D01-c.md "Fit with the organisation's standards"; briefing section 2 (roles: the administrator has no pages) |
| c-2 | **The API is page-shaped.** It returns display strings such as "3 left" and "Thu 17 Dec 2026". This is neither a resource API a second client could use nor server rendering, so the one benefit c claims (readiness for a second client) is weakened by its own design. c says so. | Org standard 1 (its rationale); CLAUDE.md "Economy" | major | D01-c.md "List, places…" and "Risks" |
| c-3 | **Every page needs JavaScript and a client fetch before any `required` text appears.** Parity drivers must wait for loaders to settle. Retries are forbidden, so timing flakiness counts as unresolved results. If the bundle or the API cannot be reached, the shell shows nothing, which goes against the intent of QR-09 ("not a blank page"). c acknowledges both. | QR-09; parity rule "no retries" (CLAUDE.md stage 7) | major | D01-c.md "Database failure", "Risks" |
| c-4 | **Building and maintaining more than the build scope needs.** A shared API contract package, CSRF header plumbing, loading and error states on every route, and focus and title management on navigation: c's own estimate is "a third more code". No story or quality requirement asks for any of it. | CLAUDE.md "Economy"; QR-17 | major | D01-c.md "Costs" |
| c-5 | **Version claims are out of date.** `@fastify/rate-limit` is at 11.3.0, not "10". `nodemailer` is at 10.6.6, not "7/8". This does not change the design, but the pins are wrong. | — | minor | `npm view` on 2026-12-10 |
| c-6 | **The coarse per-IP limit (`@fastify/rate-limit`) is extra.** QR-11 is met by the per-account lockout with the values of QR-01. An IP limit adds behaviour that no requirement asks for, and its values would be new. | QR-11, CLAUDE.md "Economy" | minor | D01-c.md first list (apps/api) |
| c-7 | **The required wording is met.** The domain package produces the texts and the SPA shows them verbatim. `next` survives failed sign-ins because it lives in the URL (S-01.01.05/2). Booking order, transaction and mail are independent of the shape. No finding on the `required` behaviour itself. | S-01.01.02/1-2, S-01.01.05/2, S-02.02.05/1-3, S-02.02.06/1a, S-02.03.01/* | — | D01-c.md "How it meets the requirements" |

#### Requirements tested

Each alternative was tested against all of the following. Rows marked "—" in a table record a requirement tested with no finding.

- **Organisation's standards and constraints:** standard 1 (shape), standard 2 (rules apart from pages); "Addresses" (no `.php`; answer to old addresses); "Economy"; "Do not build beyond the build scope"; "Appearance" (one stylesheet; QR-18); stage 7 rule "no retries" (parity timing).
- **Floor and quality requirements:** QR-08, QR-09, QR-10, QR-11, QR-12 (shape-independent; no finding), QR-13, QR-14 (shape-independent; no finding), QR-15, QR-16, QR-17, QR-18, QR-19, QR-21, QR-22, QR-23, QR-24 (shape-independent; no finding).
- **Stories (`required` rows where the shape matters):** S-01.01.01/3 (Signed in as … on every page), S-01.01.02/1-2 (one failure message), S-01.01.05/2 (`next` kept through failures), S-01.01.05/5 and B-14 (booking after the session ended), S-01.02.01/1a, /1c, /2 (sign-out), S-01.03.01/1a, /2, /3 and S-04.03.01/1b (settings read per request), S-01.03.01/1b (`leave`, browser title), S-02.02.01/1, S-02.02.02/2a, /3, S-02.02.03/2, S-02.02.05/1-3, S-02.02.06/1a, S-02.03.02/2, S-03.01.01/1-3, S-03.01.02/2, S-03.01.03/1-3a, S-04.02.02/3b; defects B-06, B-07, B-11, B-14.
- **Not tested here:** the shape does not decide these, and they belong to other decisions: QR-01 to QR-07, QR-20 (D02, D03, D06, D07, D08, D10, D13); S-01.01.04/3a (administrator's unlock, D11); S-02.02.04/* (dietary limit); S-02.03.01/* (mail text).

#### Claims checked

| Claim (alternative) | Verdict | Evidence |
|---|---|---|
| Versions: react-router, @react-router/{node,express,dev} 8.5.4; react 19.3.1; vite 8.4.2; express 5.3.0; helmet 9.0.0; express-rate-limit 8.7.6; pg 8.23.1; nodemailer 10.6.6; @node-rs/argon2 2.2.2; argon2 0.45; @date-fns/tz 1.5.0; zod 4.6.7; vitest 5.1.2; typescript 7.0.2; fastify 5.12.8; @fastify/formbody 9, cookie 11, session 11, csrf-protection 8, helmet 13, static 11; kysely 0.29 (a, b) | verified | `npm view <pkg> version`, 2026-12-10 |
| "7.x line (7.18.7) is still maintained" (b) | verified | `dist-tags.version-7 = 7.18.7`, published 2026-11-24 |
| `@react-router/express` peer range `^4.22.2 \|\| ^5` (b) | verified | `npm view @react-router/express@8.5.4 peerDependencies` |
| `@react-router/dev` accepts TypeScript 7 (b) | verified | peer `typescript: ^5.1.0 \|\| ^6.0.0 \|\| ^7.0.0` |
| `@fastify/rate-limit` 10, nodemailer 7/8 (c) | refuted (current 11.3.0, 10.6.6) | `npm view` |
| Leaving out `<Scripts/>` means "the browser receives plain HTML", allowing `script-src 'none'` (a2) | **refuted**: `StreamTransfer` inline scripts are always rendered | `react-router@8.5.4` `lib/dom/ssr/server.js:62-68`, `lib/server-runtime/server.js:284`, `lib/dom/ssr/single-fetch.js:43-49` |
| "React Router ships no CSRF helper" (a2) | partly refuted: there is no token helper, but a built-in `Origin` check runs on every mutating document and single-fetch request | `lib/actions.js:12-29`; `lib/server-runtime/server.js:216-220`; `lib/server-runtime/single-fetch.js:25` |
| React Router has `createSessionStorage` (a2, b) | verified (also `createCookieSessionStorage`) | `react-router@8.5.4` `dist/production/index.d.ts` |
| Route middleware is available as a single place for cross-cutting checks (none of the alternatives uses it) | verified | `index.d.ts` exports `MiddlewareFunction`, `RouterContextProvider`; CHANGELOG 8.x middleware entries |
| An Express middleware can check a form-body token on every non-GET before the React Router handler (b) | **refuted as written**: the adapter streams the raw request body into the action | `@react-router/express@8.5.4` `dist/index.js:50-52` |
| "Nothing reads `req.hostname`" (b) | **refuted**: the adapter builds `request.url` from `Host` / `req.hostname` | `@react-router/express@8.5.4` `dist/index.js:36-41` |
| `<Form method="post">` without scripts becomes a native form posting to the route's address (a2) | consistent with the source (the server's document-request path handles mutation methods); not run | `lib/server-runtime/server.js:216-225` |
| Vite emits no inline script, so a strict `script-src 'self'` is easy for an SPA (c) | plausible, not verified by a build | — |
| The official "node-custom-server" template (b) | not verified (a template repository was not consulted; other GitHub repositories are out of bounds) | — |
| Legacy: the booking result is rendered on the POST; the form posts to its own page; sign-in carries `REQUEST_URI` | verified | legacy `signup.php:19-82`, `includes/common.php:36-40`, `logout.php` |

#### What survives

- **a1 and c do not survive.** Each fails standard 1 (fatal): a1 is a third shape, and c is the shape reserved for more than one client, which this application does not have.
- **a2 survives without a fatal finding, on conditions.** It must drop the claim "plain HTML / `script-src 'none'`", or show a supported way to suppress `StreamTransfer`. It must name one mechanism that sets the security headers on every response, including static files. It must put test-only routes where they can be switched at run time from one build. It must hold cross-site protection in one place (root middleware) and not in each action.
- **b survives without a fatal finding, on conditions.** It must move the form-token check to where the body can be read without consuming it, which is React Router middleware, or check `Origin` only in Express. It must replace "nothing reads `req.hostname`" with a statement that no link or redirect is derived from `request.url`. It must say how the required result messages survive the redirect after success. It must pass the nonce to `ServerRouter` as well as `<Scripts>`.
- With JavaScript left out, a2 and b are the same design. The real choice between them is whether to hydrate: fewer scripts and a stricter CSP, against the nonce and focus work that hydration needs.

## Appendix C: notes after approval

- **`isbot`**, among the dependencies alternative (b) lists in Appendix A, is no longer used. The attack (row b-8) asked that it be justified or dropped. No route defers data, so the server entry renders the whole page before answering, for every client, and needs no test for robots (`apps/web/app/entry.server.tsx`). It was dropped in PR #130, after the stage 9 economy review (finding 7). The decision and summary are unaffected.

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
- 2026-12-11: Appendix C added: `isbot` dropped (stage 9 economy review, finding 7; PR #130); entry 6 of `docs/design-changes.md`.
