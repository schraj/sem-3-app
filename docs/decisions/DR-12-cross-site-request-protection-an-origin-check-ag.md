# DR-12: Cross-site request protection: an origin check against the configured site address

- **Status:** approved by the operator in PR #101 (review 6289480504).
- **Commitment:** yes.
- **Replaces:** none.

## Decision

Every request that is not `GET`, `HEAD` or `OPTIONS` is accepted only if `Sec-Fetch-Site` is `same-origin`, or, when that header is absent or `none`, if `Origin` equals the origin of the configured site address; anything else is refused with 403 before any route runs; React Router's own action-origin check stays on as a second layer, set to the same configured origin, so that both layers judge one address; `Referrer-Policy` is `strict-origin-when-cross-origin`.

## Summary

- **Chosen:** one check, in one place, with no token, that covers sign-in (no session yet), sign-out, booking and cancelling (no sign-in) alike (QR-21, fixes B-06); it follows OWASP's current guidance (Fetch Metadata first, origin check as fallback) and compares with the configured address, never the request's `Host`.
- **Why a check of our own beside the framework's:** React Router's check compares with the `Host` header, allows a request with no `Origin`, and does not cover resource routes; ours closes those three.
- **Cost:** sign-out becomes a button that posts a form, and a request to the old sign-out address no longer signs out (listed in `docs/not-carried-over.md`). QR-21's test wording ("without the page's token") becomes "from another origin or with no origin".
- **Rejected:** (a) browser defaults only: no declared, tested protection. (b) a token in every form: needs a pre-session cookie for sign-in, and as built by the library a planted token passes unless HTTPS is mandatory.
- **Revisit if:** a non-browser client is added (then tokens or another scheme for it).

## Read first in the domain briefing

- `docs/domain-briefing.md` section 3 (walkthrough A: sign in, sign out, book)
- `docs/domain-briefing.md` section 4 (walkthrough B: the cancel link)
- `docs/domain-briefing.md` section 7 (defect B-06)

## Appendix A: the alternatives

Each alternative was written by a separate subagent that saw none of the others (stage 5.1); they are reproduced as written. Library versions are those on npm on 2026-12-10.

### Alternative (a)

#### D12 alternative (a): do as legacy does, with no protection beyond the browser's defaults

##### The alternative

**Name:** "Browser defaults only". The application adds **no cross-site request mechanism of its own**: no token in forms, no check of `Origin`/`Referer`/`Sec-Fetch-Site`, no middleware for it. Whatever protection exists comes from the cookie attributes the application sets for other reasons and from how browsers treat them.

Concretely, on the decided stack (React Router 8.5.x in framework mode, served by Express 5.3, session cookie through `express-session` 1.19 or React Router's own cookie session storage):

- The session cookie is issued only at sign-in. QR-15 (floor) already obliges it to be `HttpOnly` and `SameSite`, and `Secure` over HTTPS. So, unlike legacy (includes/common.php:4: PHP's default cookie, no `SameSite` attribute, issued to every visitor), the new cookie carries **`SameSite=Lax` explicitly**. That is not a D12 choice; it is the floor. Alternative (a) is "that, and nothing more".
- Every change of data is a route `action` reached by `POST` from a React Router `<Form>`: sign-in (`/login`), sign-out (`/logout`), booking (`/seminars/:id/book`), cancelling (`/cancel/:token`). Actions receive the form and do the work; nothing inspects where the request came from.
- Sketch:

```ts
// app/routes/seminars.$id.book.tsx
export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireUser(request);          // session cookie; SameSite=Lax set per QR-15
  const form = await request.formData();
  return bookPlace(user, Number(params.id), form.get("dietary"));  // domain module
}
```

Nothing is added to the schema, the forms or the dependencies.

##### What browsers' default SameSite=Lax does and does not do here

What `SameSite=Lax` (explicit) gives:

- A **cross-site `POST`** (an auto-submitting form on another site, or a `fetch` with credentials) arrives **without the session cookie**. The booking action then sees no signed-in user and refuses (sends to sign-in). So a forged **booking** changes nothing. A forged **sign-out by `POST`** also arrives without the cookie and ends no session.
- Because the attribute is set explicitly, Chrome's "Lax-allowing-unsafe" two-minute grace for cookies *without* a `SameSite` attribute does not apply.

What it does not give:

1. **Sign-in has no session yet** (login CSRF). A cross-site `POST /login` needs no cookie, so `SameSite` is irrelevant. Another site can sign the victim's browser in **as the attacker's account**; the victim may then book under the attacker's name (and the confirmation goes to the attacker). It can also post wrong passwords to raise a victim's lockout count, but that needs no browser at all, so it is not a cross-site-request issue. Login CSRF is exactly what QR-21 names and (a) leaves open.
2. **"Same-site" is not "same-origin".** Lax treats every origin of the same registrable domain as the same site: a sibling sub-domain of the organisation's domain, or any other service on `localhost` (ports are not part of the site), can post a booking or sign-out *with* the cookie. If the application shares its domain with anything the organisation does not fully control, Lax protects nothing against it.
3. **Top-level `GET` navigations carry Lax cookies.** Any route that changes data on `GET` is open. Legacy's sign-out is exactly that (header.php:13 links to logout.php, which ends the session on a `GET`, logout.php:4-5). The new sign-out must therefore be a `POST` form, and the old address `/logout.php` (QR-19) must not sign anyone out on `GET`; (a) holds only by convention, with nothing that enforces it.
4. **Browser coverage of the default.** If the cookie *lacked* the attribute (as legacy's does), only Chromium-based browsers would treat it as Lax by default; Firefox and Safari do not as stable behaviour. "Do as legacy does" in the literal sense (no attribute) would therefore protect only some users. The floor (QR-15) closes that, not this alternative.
5. **Cancelling has no session at all.** `SameSite` gives nothing. What protects it is the capability in the address: QR-23's random token of at least 128 bits. A forging site cannot produce a valid cancel `POST` without knowing the token, and anyone who knows it can cancel directly anyway, so a cross-site request adds no power. Cancel is adequately protected under (a), but by QR-23, not by D12.
6. React Router's framework-mode actions answer `<Form>` posts and plain HTML form posts alike; as far as I can establish from its documentation, framework mode adds no origin or token check to route actions. Nothing in the stack fills the hole by itself. (To be confirmed against the 8.5 release notes before the design relies on this.)

##### How it meets the requirements

| Requirement | Under (a) |
|---|---|
| QR-21 (convention; B-06 fix accepted by the owner in the briefing, §7) | **Not met as written.** Booking and sign-out (if `POST`) are covered against *cross-site* attackers by Lax; cancel is covered by QR-23. Sign-in is not covered at all; same-site attackers are not covered anywhere. QR-21's stated test, "a POST without the page's token, or from another origin, is refused and changes nothing", fails on both counts: there is no page token, and a request whose `Origin` is another site is still accepted at `/login`. |
| B-06 (defect to fix; becomes a `legacy-bug` line of `docs/differences.md`) | Only partly fixed, and silently: the fix would rest on a floor item (QR-15) rather than on this decision. The briefing promised "Every change of data needs a request from the application's own pages"; (a) does not deliver that for sign-in. |
| QR-15 (floor) | Unaffected; (a) depends on it. |
| QR-19 (old addresses) | Needs an extra rule: `/logout.php` must not end a session on `GET`. |
| QR-22, QR-23 | Unaffected; QR-23 is what actually protects cancel. |
| S-01.02.01/1a (signing out ends the session, `required`) | Met, but only if sign-out becomes a `POST`; a link-style `GET` sign-out, as legacy has, would be forgeable by any site. |
| Parity (`parity-e2e`) | No effect: QR-21 is `convention`, never compared; legacy has no protection to compare. Specs that drive both apps through pages are not disturbed by any token. |

**What QR-21 forces you to add** if (a) were chosen and the requirement kept: at minimum (i) sign-out only by `POST`, (ii) a check on sign-in that the request comes from the application's own origin (an `Origin`/`Sec-Fetch-Site` comparison, or a pre-session token), and (iii) a way to satisfy QR-21's own test. Each of these is a mechanism, so (a) plus what QR-21 forces is no longer (a): it becomes one of the other alternatives in partial form. The honest reading is that (a) can be chosen only together with a change to QR-21 (narrowing it to "cross-site requests carry no session", and accepting login CSRF), which is a weakening of an accepted defect fix and would need the owner.

##### Fit with the organisation's standards

1. *React Router framework mode when pages are the only client:* fits; nothing is added, and there is no API client whose requests would need a separate scheme.
2. *Domain rules apart from page code:* untouched; request-origin checking is transport, not domain, and (a) has none.

##### Costs

- **Build:** nothing beyond what QR-15 already requires. No hidden fields, no middleware, no test helpers to fetch tokens.
- **Run:** nothing.
- **Learn:** nothing new; but every builder must *know* the unwritten rules that Lax relies on (no state change on `GET`, no shared domain). Nothing checks them.
- **Dependencies added:** none.
- **Tests:** E2E and parity specs are simplest under (a): a driver posting a form needs no token.

##### Risks, and what would show each early

| Risk | Early sign |
|---|---|
| Login CSRF: a member of staff is silently signed in as someone else and books in that name. | An integration test posting `/login` with `Origin: https://evil.example` succeeds (it will, under (a)). |
| A route changes data on `GET` (sign-out, an old-address redirect) and is forgeable through Lax. | A lint or review rule "actions only, no `loader` writes"; an integration test `GET /logout` and `GET /logout.php` leave the session alive. |
| Deployment on a shared domain (e.g. `seminars.intranet.example` beside other apps) makes Lax useless. | The deployment brief names the host; any sibling service under the same registrable domain. |
| The QR-21 test cannot be written, so QR-21 is reported "not met" at the end. | Writing the QR-21 test at the scaffold. |
| A later client (a second front end) uses `fetch` with credentials; the reasoning about Lax changes. | Any design change that moves the app towards the "API + SPA" shape of standard 1. |

##### Cost of reversing it later

**Low.** Adding a token or origin check later is one Express middleware (or a wrapper on route actions) plus, for a token, a hidden field in four forms and a session or cookie to hold it. No schema, no addresses, no domain code change. E2E drivers already go through the pages, so they pick up a hidden field without change. The cost that is *not* low is the window in which it is missing: the briefing and the owner's acceptance of B-06 say it is fixed.

##### The strongest honest case for it

This application has four state-changing requests, and three are already covered without any CSRF mechanism: booking and sign-out by the floor's `SameSite=Lax` cookie (QR-15), cancel by the unguessable token of QR-23. Modern guidance treats `SameSite` cookies as a real first line of defence, and the remaining hole, login CSRF, has modest impact here: no money, no personal data beyond a name and dietary note, one role. (a) adds no code, no dependency, no friction for the parity drivers, and it is the cheapest decision to reverse. Economy ("build only what a story, a quality requirement or a design statement asks for") favours it, *if* QR-21 is read as satisfied by those existing mechanisms.

##### The strongest case against it

QR-21 is not satisfied by those mechanisms, and its test says so explicitly: there is no page token, and a request from another origin is accepted at sign-in. B-06 is listed in the briefing as a defect the new application **will fix**, accepted by the owner; (a) leaves it half fixed and rests the other half on a floor item and on unwritten rules (no `GET` writes, no shared domain) that nothing enforces. Lax's protection depends on where the application is deployed, which is out of scope here and unknown. Choosing (a) honestly means asking the owner to narrow QR-21; choosing it silently would turn a promised fix into a regression of the design against the requirements. The marginal cost of the alternatives is one small middleware, so economy does not outweigh this.

### Alternative (b)

#### D12, alternative (b): a synchronizer token in every form

##### Alternative

**Every form that changes data carries a random token that only a page of this application can have handed out. The server checks the token on every request that is not GET, HEAD or OPTIONS, before any route action runs. A missing or wrong token gets a 403 and changes nothing.**

Concretely:

- **Library:** `remix-utils` 10.0.1 (peer `react-router` ^8; the project is on `react-router` 8.5.4), subpaths `remix-utils/middleware/csrf-token` and `remix-utils/csrf/react`. It brings `@oslojs/crypto` and `@oslojs/encoding` as dependencies. It implements the *signed double-submit* form of the synchronizer token: a random token (32 bytes, base64url) sits in its own HttpOnly cookie, signed with a server secret. The same token goes into a hidden form field. On an unsafe request the middleware checks that both are present, that the cookie's signature is valid, and that the two are equal (error codes `missing_token_in_cookie`, `tampered_token_in_cookie`, `missing_token_in_body`, `mismatched_token`).
- **Where it runs:** React Router route middleware, on a pathless layout route that wraps every UI route (sign-in, list, booking, cancel, sign-out). It is not in Express. This is deliberate: in framework mode React Router reads the request body itself, and an Express-level body parser (as `csrf-csrf` 4.1.0 or `csrf-sync` 4.2.1 need) would consume the stream first or parse it twice. Test-only routes (off by default, QR-13) and the health route sit outside that layout.
- **Secret:** `CSRF_SECRET` from configuration, with no default in the repository. Start-up fails without it (QR-13).
- **Cookie:** `__Host-csrf` when served over HTTPS (the prefix blocks a sibling subdomain from planting it), `csrf` over plain HTTP in local runs and CI. Path `/`, `HttpOnly`, `SameSite=Lax`, `Secure` under HTTPS. It is a browser-session cookie with no `Max-Age`.

```ts
// app/csrf.server.ts
const cookie = createCookie(cfg.https ? "__Host-csrf" : "csrf",
  { path: "/", httpOnly: true, sameSite: "lax", secure: cfg.https });
export const [csrfMiddleware, getCsrfToken] = createCsrfTokenMiddleware({
  cookie, secret: cfg.csrfSecret, formDataKey: "csrf",
  onInvalidToken: (err, request) => formExpired(request, err.code), // 403 page, see below
});
// app/routes/_ui.tsx (layout): export const middleware = [csrfMiddleware];
//   loader: return { csrfToken: getCsrfToken(context) }; render <AuthenticityTokenProvider token=…><Outlet/>
// each form: <Form method="post"><AuthenticityTokenInput /> … </Form>
```

**Forms that carry it.** There are four: sign-in, sign-out (a button in the page header), booking, and the cancel confirmation. The middleware rejects every unsafe method by default, so a form that is added without the hidden input fails on its first test. It does not quietly go unprotected.

**Sign-in (no session yet).** The token does not depend on the sign-in session. The first GET of any UI page, the sign-in page included, sets the token cookie for that browser and renders the hidden field. So the sign-in form is protected before anyone is signed in, and an attacker cannot sign a victim's browser in to the attacker's account. When sign-in succeeds, the session id is regenerated (QR-10). The token cookie is also re-issued (the action clears it and the next page gets a new one), so no token from before sign-in survives into the signed-in session.

**Sign-out.** Legacy signs out on a plain GET link (`includes/header.php:13`, `logout.php`), and any other site can trigger that link (part of B-06). Here sign-out becomes a POST form with the token, shown as a "Sign out" button in the header, which keeps the wording of S-01.01.01/3. A GET to the new sign-out address, or to `/logout.php` (QR-19), signs nobody out. It sends the browser to the list, where a signed-in user still sees the button. A user can notice this, so it is one line in `docs/not-carried-over.md`.

**Cancel page (no sign-in, reached from a mail).** Opening the mail link is a top-level GET: `/cancel/:booking?t=<link token>` (QR-23). That GET changes nothing (S-03.01.01/2), sets the token cookie and renders "Yes, cancel my place" with the hidden field. The POST carries the CSRF token together with the booking and its link token, so it passes with no sign-in (S-03.01.01/3, S-03.01.04/1a). Note what this adds here. A forger who already knows the 128-bit link token can cancel anyway by opening the link, so the CSRF token adds little on this page. It is kept so that one rule holds for every form, and so that no state-changing route is an exception a newcomer has to remember.

**Missing or expired token.** This happens when the browser was restarted with the tab restored, when cookies were cleared, or when the secret was rotated. The 403 page says in words that the form had expired and offers a link back to the same page, which issues a fresh token. Nothing is changed. This is `convention`. Legacy has no equivalent; it would have accepted the post.

##### How it meets the requirements

- **QR-21 / B-06:** a cross-site page can make a browser send a POST, but it cannot read our pages to learn the token, and it cannot set our cookie. With no token, or a mismatched one, the result is 403 before any action runs, so nothing changes. `SameSite=Lax` on the token cookie means a cross-site POST does not even carry the cookie. Tests (integration, new side): for each of the four actions, a POST with no field, with a field from another browser's cookie, with a tampered cookie, and from another origin (no cookie) is refused with 403, and the database is unchanged. A positive test confirms the right token passes.
- **S-01.01.x sign-in, QR-01/QR-02 lockout:** the check runs before the action, so a forged sign-in neither counts as a wrong password nor locks an account. A cross-site page therefore cannot lock a member of staff out by posting wrong passwords from their browser. A direct attacker with a script can still fetch the page and its token first; the lockout (QR-01, QR-11) is the protection against that, not this token.
- **S-01.02.01 sign-out** (1a, 1c, 2): kept, via the POST button. The GET-link behaviour is dropped, as above.
- **S-02.02.x booking:** the form carries the token. The booking rules live in the domain module (standard 2) and do not change.
- **S-03.01.01 to .05 cancel:** described above. The wording and outcomes are untouched. A second confirm still gets "This booking could not be found, or it has already been cancelled." (S-03.01.03/2), because the token is checked first and then the domain rule runs as before.
- **QR-13:** the secret has no default. The test routes sit outside the protected layout, so Playwright's request-context setup is not blocked. They exist only when switched on.
- **QR-15:** the token cookie gets the same flag test as the session cookie.
- **QR-17:** the hidden field is invisible to the accessibility scan and to the keyboard. Sign-out as a `<button>` is reachable from the keyboard. The 403 page is a normal page in the same layout, so it is scanned like the others.
- **Parity (parity-e2e skill):** drivers fill and submit real forms, so the token travels as it does for a user. Specs and drivers never see it. Legacy ignores unknown fields and the new application's field is hidden, so no comparison differs because of it. One spec cannot run on legacy: "a forged POST is refused". Legacy would accept it, which is defect B-06, so this is a new-side integration test, not a comparison.
- **Short of / needs extra:** a defence in depth that checks `Origin` or `Sec-Fetch-Site` is not part of this alternative. It needs no further building, because the library's `origin` option exists, but it is not enabled here.

##### Fit with the organisation's standards

- (1) **Framework mode:** this uses React Router's own middleware and form components, the standard way in framework mode. It needs no API and no client-side fetch of a token.
- (2) **Domain rules apart from page code:** the check is cross-cutting middleware on one layout route. It is in neither the pages nor the domain module, and the domain functions never see the token.

##### Costs

- **Build:** one module of about 20 lines, a layout route, one hidden input in each of four forms, the 403 page, and the sign-out change from link to button. About half a day with tests.
- **Run:** a cookie read and an HMAC per unsafe request, which is negligible. One more secret to provision.
- **Learn:** small. "Every `<Form method="post">` gets `<AuthenticityTokenInput />`" is the whole convention, and fail-closed defaults enforce it.
- **Dependencies:** `remix-utils` (one maintainer, many optional peers; only the two CSRF subpaths are imported) plus `@oslojs/*`.

##### Risks, and what would show each early

- **`remix-utils` tracks React Router majors closely** (v10 needs RR ^8). An upgrade of React Router can be blocked until the library follows. Early sign: `npm ls` peer warnings on a Renovate PR. Mitigation: the whole use is one module, which could be replaced by the library's own `CSRF` class or a hand-copied 40-line equivalent.
- **Spurious 403s for real users** (restored tabs, mail clients that open links in a separate in-app browser and then hand over to the system browser). Early sign: the 403 page's log line with `err.code`, counted in the first week of use and in the keyboard E2E run. Mitigation: the "page expired, try again" link.
- **Double-submit weakness to cookie injection** over plain HTTP or from a sibling subdomain. Early sign: none at run time, so it is caught in review: the `__Host-` prefix and the signing secret are checked by the QR-15 cookie test.
- **A new state-changing route outside the protected layout** (for example a future JSON endpoint). Early sign: a route-table unit test that lists every route with an `action` and asserts it is under the layout, test-only routes apart.

##### Cost of reversing it later

Low. The decision is one middleware line, one provider, four hidden inputs and one cookie. Removing it or replacing it (with an origin check, or with tokens stored in the server-side session) touches those places only and changes no schema, no domain code and no parity spec. The one user-visible part that would not simply revert is sign-out as a POST, and any CSRF approach would keep that.

##### The strongest honest case for it

It is the long-established defence that OWASP names first for server-rendered forms, from a library written for exactly this stack (React Router framework mode middleware). It does not rely on browser behaviour such as `SameSite` support, `Origin` headers, or proxies that strip `Referer`. It protects sign-in and the cancel page, which have no session, by the same means as everything else, and it fails closed, so a forgotten form shows up as a failing test, not a hole. It makes no difference to what a user sees except on sign-out and on an expired form, and it is invisible to the parity suite.

##### The strongest case against it

For this application it is more machinery than the threat needs. All four forms are same-origin, the session cookie is already `SameSite=Lax`, the cancel action is already guarded by a 128-bit capability token, and a check of `Origin`/`Sec-Fetch-Site` would give the same refusal with no cookie, no secret, no hidden fields and no "form expired" page. It adds a dependency with one maintainer and tight coupling to React Router majors, a second secret, and a failure mode real users can hit (an expired token), in exchange for robustness against browsers or proxies that this staff-only application is unlikely to meet.

### Alternative (c)

#### D12, alternative (c): no tokens; an origin check on every request that changes data, plus `SameSite=Lax` cookies

##### Alternative

**Mechanism.** No token is issued or stored. One Express middleware, mounted before the React Router request handler and before every other route, judges every request whose method is not `GET`, `HEAD` or `OPTIONS`. It runs in this order:

1. If `Sec-Fetch-Site` is present: accept only `same-origin`. Refuse `same-site`, `cross-site` and `none`.
2. Otherwise, if `Origin` is present: accept only when it equals the **configured site address's origin** exactly (scheme, host and port, from the same setting the cancel link uses, QR-08). Refuse the literal `null`.
3. Otherwise refuse. There is no fallback to `Referer` and no allow-on-absence.

A refused request gets `403` and a short page in the shared layout ("This form did not come from this site's pages. Go back to the page and try again."). Nothing is read from the body, and no loader or action runs. The session cookie is `HttpOnly; SameSite=Lax`, and `Secure` behind HTTPS (QR-15). That is defence in depth, not the defence. **Every change of data is a POST**: sign-out becomes a button in a `<form method="post">` in the header (legacy uses a GET link, `includes/header.php:13`; `logout.php:4-6`). No GET handler changes anything, including the old addresses of QR-19: `GET /logout.php` redirects and does not sign out.

**Second layer, already present.** React Router framework mode (8.5.4) has rejected action submissions to UI routes from external origins since 7.12.0 (configured by `allowedActionOrigins`; a refusal is a 400 since 7.13.0). Since 7.18.0 it compares against the host of the request URL that the adapter builds, so it rests on the `Host` header. It does not cover resource routes. The changelog does not say what it does when `Origin` is absent. It is left on but not relied on: our middleware answers first and compares against configuration, never `Host` (floor, QR-13).

**Libraries.** `express` 5.3.0 and `react-router` / `@react-router/express` 8.5.4 (already chosen). No new runtime dependency. I know of no maintained Express package that does exactly this three-step check against a configured origin (Go 1.25's `http.CrossOriginProtection` is the same algorithm, except that it lets header-less requests through). So the middleware is hand-written, about 25 lines, and the design must say why. Tests use `vitest` 5.1.2, `supertest` 7.3.2 and `@playwright/test` 1.66.0.

```ts
// backend/src/http/same-origin.ts (sketch)
export function sameOriginOnly(siteOrigin: string): RequestHandler {
  return (req, res, next) => {
    if (SAFE.has(req.method)) return next();
    const sfs = req.get('sec-fetch-site');
    const ok = sfs !== undefined ? sfs === 'same-origin'
             : req.get('origin') === siteOrigin;      // 'null' or absent → false
    if (ok) return next();
    log.warn({ event: 'cross-site-refused', path: req.path, sfs, origin: req.get('origin') });
    res.status(403).type('html').send(renderRefusal());
  };
}
// siteOrigin = new URL(config.SITE_URL).origin, validated at start-up; no default (QR-13)
```

**Referrer-Policy.** It must be `same-origin` or `strict-origin-when-cross-origin`, not `no-referrer`. Under `no-referrer`, the Fetch standard serialises the request origin of a form POST as `null`. A browser that sends no `Sec-Fetch-Site` would then be refused on every form. The middleware that sets the QR-15 headers (helmet, whose default has been `no-referrer`) must have this value set explicitly.

##### How it meets the requirements

- **QR-21, B-06 (all four actions).** A forged form on another site is refused at step 1 in every current browser (Chrome 76+, Firefox 90+, Safari 16.4+ send `Sec-Fetch-Site`). An older browser is refused at step 2, because it sends `Origin` on every POST. A request with neither header is refused at step 3. The check does not depend on a session, so it covers the following:
  - **Sign-in (login CSRF, S-01.01.\*).** No pre-session is needed, which is the cost OWASP names for tokens on a login form.
  - **Cancelling without sign-in (S-03.01.01/3, S-03.01.04/1a).** The person comes from a mail link. `GET` shows the confirmation page (S-03.01.01/2: opening the link changes nothing), and the POST from that page is same-origin. A token tied to a session would need an anonymous session just for this page; here none is needed. The cancel token of QR-23 is a separate thing (who may cancel), unaffected.
  - **Booking and sign-out.** Both are covered in the same way. Sign-out needs the GET-to-POST change above.
- **What QR-21 says.** The requirement ("accepted only from the application's own pages") is met as written. The test column ("a POST **without the page's token**, or from another origin, is refused") presumes tokens. It would need to read: *"Integration (new): for each of sign-in, sign-out, booking and cancelling, a POST whose `Sec-Fetch-Site` is not `same-origin`, or (without that header) whose `Origin` is not the configured site origin or is `null`, or that carries neither header, is refused with 403 and changes nothing; the same POST from the site's origin succeeds."* QR-21 is classed `convention`, so this is a change to its test wording, recorded in the design. It is not an owner decision. Strictly, "from the application's own pages" becomes "from the application's origin". With one origin and no user-supplied HTML, those mean the same here. The difference would matter only if the site ever served untrusted pages on its own origin, which XSS would defeat under any CSRF defence.
- **QR-08 and QR-13 (no link or check from `Host`).** The check uses the same configured site address as the mail link and never reads `Host`.
- **QR-15.** The session cookie is `SameSite=Lax`. `Lax` rather than `Strict` is deliberate: following a link from the mail to the list should arrive signed in. That only matters for GETs, which change nothing.
- **QR-17 (accessibility, keyboard).** The sign-out button is a real `<button>`, reachable by keyboard. It must be styled so it does not lose its wording, "Sign out" (S-01.01.01/3, `required`). The parity driver signs out by the control named "Sign out" on each side, a link on legacy and a button on the new application. It locates the control by role "link or button" with that name, which is reading as a user would.
- **Parity specs.** They are unaffected: Playwright drives a real browser from pages of the application, so headers are genuine. Specs that set up data through a test-only route use Playwright's request API, which sends no `Sec-Fetch-Site`. There are two ways to handle them: the fixture's POSTs send `Origin: <site>` explicitly, or the test-only routes are mounted before the middleware and guarded only by their own switch (QR-13). The design picks one; I propose the fixture sends `Origin`, so that nothing bypasses the check.
- **Old addresses (QR-19).** Only `GET` is honoured at `.php` addresses. A POST to `/login.php` or `/cancel.php` from a stale legacy form is refused like any other non-matching request, or answered 404/410 if the design chooses. It never changes data.

**Not carried over (a user could notice):** sign-out is a button, not a link, and an old bookmark to `logout.php` no longer signs anyone out. That is one line in `docs/not-carried-over.md`. A form posted from a page saved to disk, or through a proxy that strips headers, is refused. No legacy user does this.

##### How it is tested

1. **Unit** (vitest): the pure decision function over a table of cases. `Sec-Fetch-Site` takes `same-origin`, `same-site`, `cross-site`, `none` and absent. `Origin` takes the site, `null`, absent, another host, the same host with another port, and the same host over `http` when the configured address is `https`. Safe methods are always passed.
2. **Integration** (supertest against the real Express app and a test database), one block per action. Each forged variant gets 403, and the database shows no change:
   - **sign-in:** no session cookie issued, and `failed_logins` not incremented (this proves the body was never read);
   - **sign-out:** the session is still valid;
   - **booking:** no booking row is created;
   - **cancelling:** `cancelled_at` is still null.

   The matching-origin variant succeeds. Plus one case each with the configured address `http://localhost:8480` and a request whose `Host` is `evil.example` but whose `Origin` matches: accepted. That shows `Host` plays no part.
3. **E2E, new side only:** a tiny static page served on a second origin (another port in the Playwright fixture) holds an auto-submitted form aimed at the booking action. A real browser submits it; the test asserts 403 and that the seminar's places-taken count on the list is unchanged. This proves the real browser sends what the unit table assumes.
4. **Bite check (stage 9.3):** removing the middleware, or changing step 3 to "allow", must turn tests 2 and 3 red.
5. **Lint/grep check:** no route registers a non-`POST` method that writes, and the middleware is mounted before the React Router handler.

##### Fit with the organisation's standards

- **(1) Framework mode, one client.** The check is a property of the server, not of each form. It needs no token threaded through loaders into every `<Form>`, so pages stay plain React Router `<Form method="post">`.
- **(2) Domain rules apart from page code.** The check holds: it lives in the HTTP layer (`backend/src/http/`), and no page or domain module knows about it.

##### Costs

- **Build:** about 25 lines of middleware, the sign-out form, a Referrer-Policy setting, and the tests above (the largest part, about 150 lines).
- **Run:** nothing (two header reads per POST).
- **Learn:** one rule a newcomer must know: "data changes only by POST, and the site address must be right".
- **Dependencies:** none new.

##### Risks, and what shows each early

- **Configured address differs from the address the browser uses** (`127.0.0.1` vs `localhost`, a port, `http` vs `https` behind a proxy). Every POST is then refused. This shows at once: the `@smoke` spec signs in, so CI fails on the first run if `SITE_URL` and Playwright's `baseURL` disagree. Start-up logs the origin it accepts.
- **A future non-browser client** (API consumer, mobile app). It sends neither header and is refused. That would move the application to the "API + SPA" shape of standard (1) anyway, and D12 would be revisited then.
- **Someone adds a state-changing GET.** `Lax` cookies would then be sent cross-site on navigation. The lint check and the rule "data changes only by POST" catch this in review.
- **Privacy tools that strip `Origin` and `Sec-Fetch-Site`.** Users of such tools are refused. This would show in the `cross-site-refused` log lines with both headers absent from a same-site user agent; count them in the first weeks.
- **Helmet's `no-referrer` default.** It turns `Origin` into `null` in browsers without `Sec-Fetch-Site`. An integration test asserts the Referrer-Policy value.

##### Cost of reversing it later

Low. Adding synchronizer or signed double-submit tokens later means a token per form plus one check in the same middleware slot. The origin check can stay beside the tokens (OWASP lists both together). No schema, URL or data is affected. Only the QR-21 test wording would change back.

##### The strongest honest case for it

OWASP's current CSRF cheat sheet calls `Sec-Fetch-Site` "the primary signal for CSRF protection" for software that targets modern browsers. It makes origin verification the mandatory fallback, prefers a configured target origin to `Host` ("the most secure approach"), and says to refuse when neither header establishes a trusted source. This alternative does exactly that, with fail-closed absence. It needs no session, so it protects sign-in and the anonymous cancel page with the same 25 lines and no pre-session or anonymous session. It cannot be forgotten on a new form, because it is not per form. Its whole behaviour is one pure function and a short test table, which a newcomer can read in a minute. It matches the stack's own built-in direction: React Router's action-origin check, and Go's standard library.

##### The strongest case against it

OWASP still names the synchronizer token pattern "one of the most popular and recommended methods". It positions Fetch Metadata as an alternative for modern-browser-only software, which a staff application in an unknown estate may not be. This alternative refuses legitimate users whose browser or proxy strips both headers, and it fails closed if the site address is misconfigured. QR-21's test wording, written with tokens in mind, has to be changed to fit. It is hand-written security code (small, but ours to maintain), where a token library would be someone else's. And it gives no protection if an attacker can run script on the site's own origin. No CSRF defence does, but a token at least ties each form to a page render.

## Appendix B: the attack

Written by a further subagent that wrote none of the alternatives; it tested each against the requirements it names and verified library claims against their source or documentation. Reproduced as written.

### Attack on D12: protection against cross-site requests

Alternatives attacked: `alts/D12-a.md` (browser defaults only), `alts/D12-b.md` (remix-utils signed double-submit token), `alts/D12-c.md` (hand-written Fetch-Metadata/Origin check in Express). I wrote none of them.

Sources read: CLAUDE.md (Goal, constraints, carry-over rules); `docs/quality-requirements.md` (QR-01, 02, 08, 10, 13, 15, 17, 19, 21, 22, 23); `docs/criteria-classes.tsv` (S-01.01.01, S-01.01.05, S-01.02.01, S-03.01.01, QR-21); `docs/domain-briefing.md` §2, §7 (B-06, B-11, B-14), §10; legacy `logout.php:1-6`, `includes/header.php:13`, `includes/common.php:4`, and the three `<form method="post">` (`login.php:48`, `signup.php:82`, `cancel.php:29`). Libraries were read from their published packages, downloaded with `npm pack` into `/tmp/d12-attack`: `react-router@8.5.4`, `@react-router/express@8.5.4`, `remix-utils@10.0.1`, `helmet@9.0.0`. Standards: the OWASP CSRF Prevention Cheat Sheet (current page), the WHATWG Fetch standard §3.2 ("append a request `Origin` header"), and the Go `net/http` docs for `CrossOriginProtection`.

#### Facts of the stack that all three alternatives must face

These were verified in the source and decide several findings below.

- **F1. React Router 8.5.4 already refuses cross-origin actions on UI routes, before any route middleware runs.** `dist/development/lib/actions.js` `throwIfPotentialCSRFAttack` is called for every mutation in `handleDocumentRequest` (`server-runtime/server.js:217-222`, answers a bare `400 "Bad Request"`) and in `singleFetchAction` (`single-fetch.js:25-27`, also 400). Both calls happen before `staticHandler.query(...)`, so they run before any React Router middleware. A small script that called the function directly against `http://localhost:3000/login` gave these results: `Origin` absent was **allowed**; `Origin: null` was **refused**; the same origin was allowed; `http://app2.localhost:3000` (a same-site sibling) was **refused**; `http://localhost:4000` (another port) was **refused**.
- **F2. Its limits.** (i) **Resource routes are not checked.** A route module with no default export and no ErrorBoundary goes to `handleResourceRequest` (`server.js:124, 328-345`), which has no origin check. (ii) A missing `Origin` is allowed. (iii) The comparison is against `new URL(request.url)`. `@react-router/express` builds that URL from the `Host` header, or from `X-Forwarded-Host` when Express `trust proxy` is set (`@react-router/express/dist/index.js`, `createRemixRequest`). (iv) It does not read `Sec-Fetch-Site`. The changelog confirms that it was added in 7.12.0 (#14708), that refusals became 400 in 7.13.0 (#14737), and that it has compared against the constructed request URL since 7.18.0 (#15185).
- **F3. Helmet 9.0.0's default `Referrer-Policy` is `no-referrer`** (`index.mjs:195`, `policy = ["no-referrer"]`). Under the Fetch standard §3.2, a non-GET/HEAD request whose mode is not `cors` and whose referrer policy is `no-referrer` gets `Origin: null`. That covers a native HTML form POST, which is a navigation. So with Helmet's defaults, every form POST made **before hydration or without JavaScript** carries `Origin: null` and is **refused by React Router itself (F1)**. A hydrated `<Form>` posts to `.data` by `fetch` in `cors` mode and keeps the real origin, so the fault shows only intermittently: on slow pages, in pre-hydration Playwright clicks, and for users without JavaScript. This affects every alternative whose design uses Helmet for QR-15 without setting `Referrer-Policy`.
- **F4. `@react-router/express` streams the raw Express request as the body** (`createReadableStreamFromReadable(req)`, `duplex: "half"`). An Express body parser mounted before it drains the stream, and the action then sees an empty body. (b)'s reason for rejecting `csrf-csrf`/`csrf-sync` is therefore correct. It also means that (c)'s Express middleware must not read the body, and it does not.

#### Alternative (a): browser defaults only

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| a1 | Its central factual claim is false. It says "framework mode adds no origin or token check to route actions" and "nothing in the stack fills the hole". React Router 8.5.4 refuses any action on a UI route whose `Origin` differs from the request origin, sibling sub-domains and other ports included (F1). Login CSRF from another site, and a forged booking from a same-site sibling, are therefore refused by the stack today. (a)'s analysis of points 1 and 2 and its QR-21 table rest on this error. | QR-21, B-06, S-01.01.* | major | F1; `actions.js` `throwIfPotentialCSRFAttack`; script results in F1 |
| a2 | As written, (a) declares and tests no mechanism ("nothing inspects where the request came from"). The protection that actually exists (F1) would be unstated in the design, held by no statement, and asserted by no test. It could be switched off unnoticed, for example by setting `allowedActionOrigins: ["**"]` or by enabling `trust proxy` while a forwarding proxy sets `X-Forwarded-Host`. QR-21's test ("a POST … from another origin is refused and changes nothing") would pass by accident, and nothing would show it if it regressed. | QR-21; CLAUDE.md "each floor item / quality requirement with a test"; stage 9.3 (bite) | major | F2 (iii); CHANGELOG 7.13.0 "Loosen `allowedActionOrigins` glob check so `**` matches all domains" |
| a3 | The first half of QR-21's test ("a POST without the page's token … is refused") cannot be met: (a) has no token. QR-21 is `convention`, so its test wording can change, but (a) proposes no new wording. Instead it says choosing (a) "would need the owner". That is the wrong route: changing a `convention` test is a design matter recorded in `docs/design-changes.md`, not an owner decision. | QR-21 (class `convention`, criteria-classes.tsv:171) | minor | criteria-classes.tsv row QR-21 |
| a4 | Sign-out is open to a same-site attacker if it is built as a resource route (a `/logout` module with an `action` and no default export), which is the usual way in React Router. A native POST to a resource route skips the framework check (F2 i), and `SameSite=Lax` does not stop a same-site sibling. (a) leaves sign-out unprotected apart from Lax. | S-01.02.01/1a (`required`), QR-21 | major | F2 (i); `server.js:124` |
| a5 | (a) does not mention F3. If QR-15 is built with Helmet's defaults, every non-hydrated POST (sign-in, booking, cancel, sign-out) is refused with a bare 400. (a) claims to add "nothing", but it still has to set `Referrer-Policy`. | S-01.01.01/1, S-02.02.*, S-03.01.01/3, QR-15, QR-17 (the 400 is a bare text page) | major (shared with b) | F3; Fetch §3.2; `helmet/index.mjs:195` |
| a6 | (a) rests cancelling on QR-23's 128-bit link token. That is correct. A forged POST adds nothing that opening the link does not already give. No finding against cancelling. | S-03.01.01/2, /3, QR-23 | — | reasoning |
| a7 | Opening the cancel link must change nothing (S-03.01.01/2), and `GET /logout.php` must not sign out (QR-19). (a) concedes that only convention holds these and proposes only an unspecified "lint or review rule". | S-03.01.01/2 (`required`), QR-19 | minor | (a) §"What it does not give" 3 |

#### Alternative (b): synchronizer (signed double-submit) token with remix-utils 10

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| b1 | It is not the decision on the list. `decisions-list.md` row D12 names "(b) a **per-session** synchronizer token". (b) builds a sessionless signed double-submit cookie, and the HMAC covers only the random value, not the session (`remix-utils/build/server/csrf.js` `generate`/`sign`: `hmac(SHA256, secret, token)`). OWASP: the signed double-submit HMAC "must be bound to a session-dependent value", and the naive form "is bypassable by an attacker who can write cookies on the target domain". | QR-21; OWASP CSRF cheat sheet | major | csrf.js `generate`, `sign`, `validate`; OWASP "Signed Double-Submit Cookie" |
| b2 | The claim that the signing secret mitigates cookie injection is refuted. An attacker can GET any page to obtain a **validly signed** token. If they can write the victim's `csrf` cookie, they plant that token and submit the same value in the forged form, and the signature check passes. Only the `__Host-` prefix stops this, and (b) uses it only under HTTPS. Over plain HTTP the cookie is plain `csrf` and a sibling host can toss it. The deployment is unknown, and QR-15 requires `Secure` only "when served over HTTPS". | QR-21, QR-15 | major | csrf.js `verifySignature` checks only `token.signature`; (b) §Risks "caught in review: the `__Host-` prefix and the signing secret" |
| b3 | The claim that it fails closed is false in part. The middleware validates only bodies with `Content-Type` `multipart/form-data` or `application/x-www-form-urlencoded`. Any other unsafe request (JSON from `useSubmit(…, {encType:"application/json"})`, `text/plain`) passes through with no check (`if (!isFormData(request)) { … next() }`). The four planned actions read `formData()`, which throws on `text/plain`, so they are not exploitable today. But "a form that is added without the hidden input fails on its first test" does not hold for a future JSON action, and nothing in (b) checks for one. | QR-21 (future routes) | major | `remix-utils/build/server/middleware/csrf-token.js` `isFormData` branch |
| b4 | The claim that the defence "does not rely on … `Origin` headers" is misleading. React Router's own origin check (F1) runs first, on every UI-route action, whatever (b) does. Two of (b)'s test cases ("from another origin … refused with 403") would get the framework's **400**, not 403, because the framework answers first. (b) also omits F3: with Helmet's defaults, its forms fail before its token is ever read. | QR-21 test; QR-15; S-01.01.01/1 | major (F3 part); minor (status) | F1 (`server.js:217-222` runs before `staticHandler.query`, which runs middleware); F3 |
| b5 | "The 403 page is a normal page in the same layout, so it is scanned like the others": the library does not give this. `onInvalidToken` has to **return a `Response`** (type `InvalidTokenHandler`), and a returned response short-circuits rendering. A page in the layout needs a redirect to a GET page, which is then not a 403, or a thrown `data()` caught by an ErrorBoundary, which works against the handler's type. This is unsettled build work, and the QR-17 scan claim depends on it. | QR-17 | minor | `csrf-token.d.ts` `InvalidTokenHandler = (…) => Response \| Promise<Response>` |
| b6 | Users can hit spurious refusals that legacy never had. (b) rotates the token at sign-in, so a second tab still showing the sign-in page or a sign-out button carries the old token and gets "form expired". If the browser restarts and restores the tab, the session cookie may be gone while the page still shows a token. That breaks B-14's fix: a booking sent after the session ended should land back on the booking page after sign-in, but under (b) it gets "form expired" when the token cookie is gone too. These are listable as `not-carried-over` lines, but they are real friction on a `required` action (sign-out ends the session, S-01.02.01/1a: a refused sign-out ends nothing). | S-01.02.01/1a, S-01.01.05/5 (B-14 fix), S-02.02.* | minor | (b) §"Sign-in"; csrf.js `commitToken` re-issues only when the cookie is absent |
| b7 | The dependency claim is wrong. `@oslojs/crypto` and `@oslojs/encoding` are **optional peer dependencies** of remix-utils 10.0.1, not dependencies. They must be added explicitly, or the import fails at run time. `react-router` is also an optional peer. There is one maintainer (`sergiodxa`), as (b) says. | CLAUDE.md "Economy" (dependencies) | minor | `remix-utils/package.json` `peerDependencies` and `peerDependenciesMeta` (all optional); `npm view remix-utils maintainers` |
| b8 | (b) notes that the library's `origin` option exists. As built, that option **skips** token validation when `Origin` or **`Referer`** matches (`if (options.origin) { if (isTrusted) return next(); }`). It is an alternative to the token, not "defence in depth". Enabling it as (b) suggests would weaken the token. | QR-21 | minor | `csrf-token.js` `isTrustedOrigin` before `csrf.validate` |
| b9 | Cancelling, sign-in with no session, and the GET of the cancel link changing nothing are all handled correctly. A token is set on the first GET, a GET writes nothing, and the token check runs before the domain rule, so S-03.01.03/2's wording survives. No finding. | S-03.01.01/2, /3, S-01.01.*, S-01.01.05/2 | — | csrf-token.js order: `commitToken`, then `validate`, then `next()` |

#### Alternative (c): hand-written Fetch-Metadata/Origin check against the configured site origin

| # | Finding | Requirement(s) | Severity | Evidence |
|---|---|---|---|---|
| c1 | The bite checks it promises will not all bite as stated. "Removing the middleware … must turn tests 2 and 3 red": with the middleware removed, React Router's own check (F1) still refuses every variant that carries a foreign `Origin`, including the E2E auto-submit from another port (`localhost:4000` was refused in the F1 script). Those tests stay green, or go red only because 400 ≠ 403, which is not the point of a bite check. Only the variants with no `Origin` (`Sec-Fetch-Site: cross-site` alone, or neither header) go red. The design must say which variant proves which layer. | stage 9.3; QR-21 test | major | F1, F2 (ii); script results |
| c2 | It is a second origin check beside the framework's own, with a **different rule**. Its reference is configuration, not `Host`; it reads `Sec-Fetch-Site`; it refuses an absent `Origin`. CLAUDE.md "Economy": "Solve the same problem the same way everywhere", and "Use the conventional choice for a job unless the design says why not". (c) justifies hand-writing only against "no maintained Express package". It does not weigh the framework's built-in check, or `remix-utils/middleware/csrf` (`createCsrfMiddleware`, a maintained `Sec-Fetch-Site` middleware for React Router). That middleware differs from (c): it accepts `same-site`, and when `Sec-Fetch-Site` is absent it refuses unless `allowMissingOrigin` is set. The gaps that justify (c) are resource routes, `Host` dependence, sibling sub-domains and absent headers, and they should be stated as the reason. | CLAUDE.md "Economy" | major | F1/F2; `remix-utils/build/server/middleware/csrf.js` |
| c3 | (c) reaches the right conclusion on `Referrer-Policy` with an incomplete reason. (c) says `no-referrer` matters only for "a browser that sends no `Sec-Fetch-Site`". In fact, with `no-referrer`, **every** browser's native form POST carries `Origin: null`, and React Router's check behind (c)'s middleware refuses it (F1, F3). So even modern browsers that pass (c)'s step 1 would be refused one layer later. The test (c) proposes, asserting the `Referrer-Policy` value, is the right guard. | QR-15, S-01.01.01/1, S-02.02.*, S-03.01.01/3 | minor | F1, F3; Fetch §3.2 |
| c4 | The claim that Go 1.25 `CrossOriginProtection` is "the same algorithm, except that it lets header-less requests through" is inaccurate. Go compares `Origin`'s host with the request's **`Host` header**, not a configured origin. As I recall its source (not re-read for this attack), it also accepts `Sec-Fetch-Site: none`, which (c) refuses. | — (claim accuracy) | minor | pkg.go.dev `net/http#CrossOriginProtection`: "comparing the hostname of the 'Origin' header with the Host header"; "Requests without Sec-Fetch-Site or Origin headers … are allowed" |
| c5 | Refusing `Sec-Fetch-Site: none` is stricter than Go, and the alternatives do not show its effect on a browser resubmitting a POST on reload. Failed sign-in and the booking errors may re-render on POST rather than redirect. (c) does not establish what a reload of such a page sends, so a member of staff who reloads could get "did not come from this site's pages". Not verified either way. Post/redirect/get on every action, or accepting `none` for unsafe methods, would settle it. | S-01.01.02, S-01.01.05/2 (address kept through failed sign-ins, `required`) | minor (unverified) | reasoning; Go behaviour as in c4 |
| c6 | QR-13 is read too widely. QR-13 forbids **links** built from `Host`. A check that compares against `Host` does not break it. The framework's own check does exactly that and stays on under (c). So "compares against configuration, never `Host` (floor, QR-13)" is a design preference, not a floor obligation. The design should not cite QR-13 as the reason, or it implies the framework's check breaks the floor. | QR-13 | minor | QR-13 text, quality-requirements.md:31 |
| c7 | Fail-closed on misconfiguration. If `SITE_URL` ≠ the address browsers use (scheme behind a proxy, `127.0.0.1` vs `localhost`), every form is refused for browsers without `Sec-Fetch-Site`. For modern browsers, step 1 passes and the framework check (F2 iii) then decides on `Host`/`X-Forwarded-Host`. The two layers can therefore disagree on the same request. (c) names this risk, and the `@smoke` sign-in shows it early. Acceptable. | QR-08, QR-13, availability | minor | (c) §Risks; F2 (iii) |
| c8 | Covers what the framework does not: resource routes (sign-out as a resource route, test-only routes), absent `Origin`, and sibling sub-domains via `Sec-Fetch-Site: same-site`. It matches OWASP's fail-safe guidance (block when neither header establishes the source; a configured target origin is "the most secure approach"). Sign-in and cancel need no session. No finding. | QR-21, S-01.01.*, S-01.02.01/1a, S-03.01.01/2-3 | — | OWASP quotes below; F2 |
| c9 | The parity driver finds "Sign out" by name with role link-or-button. That reads as a user would and translates nothing, so it is compatible with the driver rules. The wording "Sign out" (S-01.01.01/3, `required`) is kept. The link-to-button change and `GET /logout.php` no longer signing out are correctly sent to `not-carried-over.md`. | S-01.01.01/3, S-01.02.01/1c, QR-19 | — | `includes/header.php:13`, `logout.php:4-6` |

#### Requirements tested

- **(a):** QR-21, B-06, QR-13, QR-15, QR-17, QR-19, QR-23, S-01.01.* (sign-in with no session), S-01.02.01/1a, /1c, /2, S-03.01.01/2, /3, S-02.02.* (booking), CLAUDE.md "each quality requirement with a test", stage 9.3.
- **(b):** QR-21, B-06, QR-10 (rotation at sign-in), QR-13 (secret, test-only routes), QR-15 (cookie flags), QR-17, S-01.01.*, S-01.01.05/2 and /5 (B-14), S-01.02.01/1a, S-02.02.*, S-03.01.01/2, /3, S-03.01.03/2, the parity driver rules, CLAUDE.md "Economy" (dependencies), organisation standards 1 and 2.
- **(c):** QR-21, B-06, QR-08, QR-13, QR-15, QR-17, QR-19, S-01.01.01/3, S-01.01.*, S-01.01.05/2, S-01.02.01/1a, /1c, S-03.01.01/2, /3, the parity driver rules, stage 9.3, CLAUDE.md "Economy", organisation standards 1 and 2.
- **Not tested:** QR-22 (open redirect) was read but is independent of D12 in all three. QR-01/QR-02 interact only in that a refused forged sign-in must not count a wrong password. (b) and (c) both run before the action, so this holds. (a) does not hold it for requests with no `Origin` (non-browser), which need no browser anyway.

#### Claims checked

| Claim (alternative) | Verdict | Evidence |
|---|---|---|
| Framework mode adds no origin or token check to route actions (a) | **Refuted** | F1: `throwIfPotentialCSRFAttack` in `server.js:217` and `single-fetch.js:25` |
| React Router rejects external-origin submissions to UI routes since 7.12.0, configured by `allowedActionOrigins`, 400 since 7.13.0, compared against the constructed request URL host since 7.18.0, resource routes not covered (c) | **Verified** | CHANGELOG lines 808, 800 (under 7.13.0), 423 (under v7.18.0); `server.js:124` resource path without a check |
| "The changelog does not say what it does when `Origin` is absent" (c) | **Settled:** absent → allowed; literal `null` → refused | `actions.js`; script results in F1 |
| @react-router/express passes the body as the raw request stream, so an Express body parser would consume it (b) | **Verified** | `createRemixRequest`: `init.body = createReadableStreamFromReadable(req)` |
| URL host from `Host`, or `X-Forwarded-Host` only under `trust proxy` (c, implicitly) | **Verified** | same function, `trustProxy?.(req.socket?.remoteAddress, 0)` |
| remix-utils 10.0.1 has peer react-router ^8 and the subpaths `middleware/csrf-token` and `csrf/react` (b) | **Verified** | package.json exports, lines 65-69, 237-241 |
| remix-utils brings `@oslojs/*` as dependencies (b) | **Refuted:** optional peer dependencies | package.json `peerDependenciesMeta` |
| Token is 32 random bytes, base64url, HMAC-signed; error codes `missing_token_in_cookie`, `tampered_token_in_cookie`, `missing_token_in_body`, `mismatched_token` (b) | **Verified** (there is also `invalid_token_in_cookie`) | csrf.js |
| "The middleware rejects every unsafe method by default" (b) | **Refuted:** only form-encoded bodies are checked | csrf-token.js `isFormData` |
| The signing secret guards against cookie injection (b) | **Refuted:** the signature does not bind the token to a session or browser, so an attacker can plant a validly signed token | csrf.js `sign`/`verifySignature`; OWASP "must be bound to a session-dependent value" |
| The library's `origin` option is extra defence (b) | **Refuted:** a trusted `Origin` or `Referer` bypasses the token check | csrf-token.js |
| Helmet's default Referrer-Policy is `no-referrer` (c) | **Verified for helmet 9.0.0** | `index.mjs:195` |
| Under `no-referrer` the request origin of a form POST serialises as `null` (c) | **Verified** (Fetch §3.2, non-`cors` mode, method not GET/HEAD) | fetch.spec.whatwg.org "append a request `Origin` header" |
| Explicit `SameSite=Lax` blocks the session cookie on a cross-site POST; Chrome's two-minute Lax+POST grace applies only to cookies with no `SameSite` attribute (a) | **Consistent with** browser behaviour; not re-tested | — |
| OWASP calls `Sec-Fetch-Site` "the primary signal", for software that "targets only modern browsers"; origin verification as fallback is "mandatory"; a configured target origin is "the most secure approach"; reject when neither header establishes a trusted source (c) | **Verified** | OWASP CSRF Prevention Cheat Sheet (current). The sheet also says "Treat same-site as allowed only if your threat model trusts sibling subdomains" and "missing headers and `Origin: null` are not evidence of same-origin". |
| OWASP: the synchronizer token is "one of the most popular and recommended methods" (b, c) | **Verified** | same |
| OWASP: login CSRF is mitigated by pre-sessions with a token in the login form (b, c) | **Verified** | same |
| OWASP: SameSite is defence in depth, not a replacement (a's "strongest case" leans on it) | **Verified:** "does not replace a proper CSRF defense in most deployments" | same |
| OWASP: no state-changing GET; Lax does not stop a state-changing GET (a, b, c) | **Verified** | same |
| Go 1.25 `CrossOriginProtection` is the same algorithm except for header-less requests (c) | **Partly refuted:** it compares against `Host`, not configuration | pkg.go.dev `net/http` |
| Legacy signs out on a GET link; the session cookie has no flags (a, b, c) | **Verified** | `includes/header.php:13`; `logout.php:4-6`; `includes/common.php:4` |

#### What survives

- **(c)** survives without a fatal finding. It must: rewrite its bite plan so that each test variant is tied to the layer it proves, given F1 (c1); justify the second check against the framework's built-in one and against `remix-utils/middleware/csrf` (c2); fix the `Referrer-Policy` reasoning (c3); and settle `Sec-Fetch-Site: none` on reloads, or use post/redirect/get everywhere (c5).
- **(b)** survives without a fatal finding only if it binds the token to the session as the decision list says, or makes HTTPS plus `__Host-` mandatory (b1, b2). It must also add a check that refuses non-form unsafe requests or forbids them (b3), set `Referrer-Policy` (F3), and expect the framework's 400 in its tests (b4).
- **(a)** has no fatal finding, but only because of a mechanism it denies exists (a1). As written it declares, binds and tests nothing (a2), and leaves resource-route sign-out to `SameSite=Lax` (a4). It survives only if re-scoped to "React Router's built-in origin check, declared, configured (`allowedActionOrigins` empty, `trust proxy` controlled), with sign-out as a UI route and tests that bite". At that point it is a thinner form of (c).
- **All three** must set `Referrer-Policy` to `same-origin` or `strict-origin-when-cross-origin` if Helmet supplies the QR-15 headers. Otherwise every non-hydrated form POST is refused (F3).

## Change log

- 2026-12-10: proposed.
- 2026-12-11: status line corrected to approved (PR #101, review 6289480504); entry 3 of `docs/design-changes.md`.
