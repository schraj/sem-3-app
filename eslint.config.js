import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';

// The design's rules that a lint can hold (docs/system-design.md §5.5). Each is proved on code that breaks it by
// packages/core/test/unit/lint-rules.test.ts.

// S4: the current instant comes from the one clock (packages/core/src/clock.ts), never the system's or the database's.
const clockReads = [
  { selector: "NewExpression[callee.name='Date'][arguments.length=0]", message: 'S4: take the current instant from the injected clock, not new Date().' },
  { selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']", message: 'S4: take the current instant from the injected clock, not Date.now().' },
  { selector: "MemberExpression[object.name='Temporal'][property.name='Now']", message: 'S4: take the current instant from the injected clock, not Temporal.Now.' },
  { selector: 'TemplateElement[value.raw=/\\b(now\\s*\\(|current_(timestamp|date|time)\\b|localtime(stamp)?\\b|clock_timestamp|statement_timestamp|transaction_timestamp)/i]', message: "S4: SQL must not read the database's clock; pass the instant from the injected clock." },
  { selector: "CallExpression[callee.property.name='fn'][arguments.0.value=/^(now|current_(timestamp|date|time)|localtime(stamp)?|clock_timestamp|statement_timestamp|transaction_timestamp|timeofday)$/i]", message: "S4: SQL must not read the database's clock; pass the instant from the injected clock." },
  { selector: "CallExpression[callee.property.name='raw'][arguments.0.value=/\\b(now\\s*\\(|current_(timestamp|date|time)\\b|localtime(stamp)?\\b|clock_timestamp|statement_timestamp|transaction_timestamp|timeofday)/i]", message: "S4: SQL must not read the database's clock; pass the instant from the injected clock." },
];

// S8: nothing reads the host, origin or forwarded headers a client sent, and the server trusts no proxy header.
const hostReads = [
  { selector: "MemberExpression[object.property.name='headers'][property.name=/^(host|origin|forwarded)$/i]", message: 'S8: links and redirects come from the configured site address, never the request.' },
  { selector: "MemberExpression[object.property.name='headers'][property.value=/^(host|origin|forwarded|x-forwarded-.*)$/i]", message: 'S8: links and redirects come from the configured site address, never the request.' },
  { selector: "CallExpression[callee.property.name=/^(get|header|getHeader)$/][arguments.0.value=/^(host|origin|forwarded|x-forwarded-.*)$/i]", message: 'S8: links and redirects come from the configured site address, never the request.' },
  { selector: "MemberExpression[property.name=/^(hostname|host|ip|ips|subdomains)$/][object.name=/^req(uest)?$/]", message: 'S8: links and redirects come from the configured site address, never the request.' },
  { selector: "CallExpression[callee.property.name='set'][arguments.0.value='trust proxy'][arguments.1.value!=false]", message: 'S8: the server trusts no proxy header.' },
];

// S11: the bound on hash checks is DR-10's, set once in the core; no application code passes other figures.
const hashBound = [
  { selector: "CallExpression[callee.name='createHashChecks'][arguments.length>0]", message: "S11: the bound on hash checks is DR-10's; create it with no arguments." },
];

// S1: a page reaches the database only through a use case of the core, so no route module builds or runs a query on
// the handle it is given. S8: nor does it take an origin or host from the request's URL (the server has already
// replaced the client's host, but the rule is that links come from configuration).
const pageRules = [
  { selector: "MemberExpression[property.name=/^(origin|host|hostname)$/][object.type='NewExpression'][object.callee.name='URL']", message: 'S8: a page takes the site address from the services it is given, never from the URL of the request.' },
  { selector: "MemberExpression[property.name=/^(origin|host|hostname)$/][object.name=/^(url|requestUrl)$/]", message: 'S8: a page takes the site address from the services it is given, never from the URL of the request.' },
  { selector: "CallExpression[callee.property.name=/^(selectFrom|selectNoFrom|insertInto|replaceInto|updateTable|deleteFrom|mergeInto|transaction|connection|executeQuery)$/]", message: 'S1: a route asks a use case of the core; it builds no query.' },
];

// S16: configuration is read and checked in one place, so no other module can give a setting a default.
const envReads = [
  { selector: "MemberExpression[object.name='process'][property.name='env']", message: 'S16: read settings through loadServerConfig/loadDatabaseConfig (packages/core/src/config.ts), which allow no unsafe default.' },
];

// S6: bookings are kept: no code deletes one (cancelling sets its cancellation time).
const bookingDeletes = [
  { selector: "CallExpression[callee.property.name='deleteFrom'][arguments.0.value=/^bookings(\\s|$)/]", message: 'S6: bookings are kept; cancel one by setting cancelled_at, never delete it.' },
  { selector: 'TemplateElement[value.raw=/\\bdelete\\s+from\\s+("?public"?\\.)?"?bookings\\b/i]', message: 'S6: bookings are kept; cancel one by setting cancelled_at, never delete it.' },
];

// S11, S17: the web layer makes its database, mail relay, health answer and bound on hash checks in one module
// (apps/web/server/services.ts), so the server has one of each and its health answer checks the ones it uses.
const oneServices = { name: '@sem3/core', importNames: ['createDatabase', 'createMailer', 'createHealth', 'createHashChecks'],
  message: 'S11: the web layer makes its services in apps/web/server/services.ts alone, so there is one of each.' };

// S1: the web layer reaches the core through its entry point only and opens no database or mail itself; the core
// knows nothing of the web layer or its frameworks.
const webImports = {
  paths: [
    { name: 'kysely', message: 'S1: the web layer reaches the database only through the core.' },
    { name: 'pg', message: 'S1: the web layer reaches the database only through the core.' },
    { name: 'nodemailer', message: 'S1: the web layer sends mail only through the core.' },
    oneServices,
  ],
  patterns: [
    { group: ['@sem3/core/*', '!@sem3/core/testing', '**/packages/core/**'], message: 'S1: import the core from @sem3/core, its one entry point.' },
    { group: ['kysely/*'], message: 'S1: the web layer reaches the database only through the core.' },
  ],
};
const pageImports = {
  paths: webImports.paths,
  patterns: [
    { group: ['@sem3/core/*', '**/packages/core/**'], message: 'S1: a page imports the core from @sem3/core, its one entry point; set-up functions are for the test-only routes.' },
    { group: ['kysely/*'], message: 'S1: the web layer reaches the database only through the core.' },
  ],
};
const coreImports = {
  patterns: [
    { group: ['react', 'react/*', 'react-dom', 'react-dom/*', 'react-router', 'react-router/*', '@react-router/*', 'express', 'express/*'], message: 'S1: the core does not know the web framework.' },
    { group: ['@sem3/web', '@sem3/web/*', '**/apps/web/**'], message: 'S1: the core does not know the web layer.' },
  ],
};

// A test is never switched off: a skipped, focused, to-do, conditional or inverted test passes every job while checking
// nothing (an inverted test passes because its check fails). Any member of these names, by dot, by bracket or by a
// template key (`it.skip`, `test.describe.skip`, `ctx.skip()`, `test.fail`, ``it[`fails`]``); a name taken out of
// `it` or `test` by destructuring; an option of a test call (`{ skip: true }`); and a Playwright annotation of one of
// these types (`{ annotation: { type: 'fail' } }`). An option object built elsewhere and passed by name is beyond a
// lint. The JUnit check in CI refuses what such an object does at run time when the report shows it (a skipped test,
// Playwright's inverted test); Vitest's `fails` given that way leaves no mark in its report, so neither check sees it.
const switchedOff = '/^(skip|only|todo|fixme|fail|fails|skipIf|runIf)$/';
const switchedOffMessage = 'A test is never switched off: no skip, only, todo, fixme, fail, fails, skipIf or runIf.';
const testsOn = [
  `MemberExpression[computed=false][property.name=${switchedOff}]`,
  `MemberExpression[computed=true][property.value=${switchedOff}]`,
  `MemberExpression[computed=true][property.type='TemplateLiteral'][property.quasis.0.value.cooked=${switchedOff}]`,
  `ObjectPattern > Property[key.name=${switchedOff}]`,
  `ObjectPattern > Property[key.value=${switchedOff}]`,
  `CallExpression > ObjectExpression > Property[key.name=${switchedOff}]`,
  `CallExpression > ObjectExpression > Property[key.value=${switchedOff}]`,
  `Property[key.name='annotation'] Property[key.name='type'][value.value=${switchedOff}]`,
].map((selector) => ({ selector, message: switchedOffMessage }));
const tests = ['packages/*/test/**/*.{ts,tsx}', 'apps/*/test/**/*.{ts,tsx}', 'e2e/**/*.{ts,mjs}'];
const app = ['packages/core/src/**/*.ts', 'apps/web/app/**/*.{ts,tsx}', 'apps/web/server/**/*.ts'];

export default tseslint.config(
  { ignores: ['**/node_modules/**', '**/build/**', '**/.react-router/**', 'reports/**', 'test-results/**', '.agentic/**', '.claude/**', 'ci/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { languageOptions: { globals: { ...globals.node, ...globals.browser, Temporal: 'readonly' } } },
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
  { files: app, rules: { 'no-restricted-syntax': ['error', ...clockReads, ...hostReads, ...envReads, ...bookingDeletes, ...hashBound] } },
  // The modules whose job is the thing the rule keeps elsewhere.
  { files: ['packages/core/src/clock.ts'], rules: { 'no-restricted-syntax': ['error', ...hostReads, ...envReads, ...bookingDeletes, ...hashBound] } },
  // site-request.ts replaces the client's host; same-origin.ts compares the client's Origin with the site's (S13) and
  // builds nothing from it.
  { files: ['apps/web/server/site-request.ts', 'apps/web/server/same-origin.ts'], rules: { 'no-restricted-syntax': ['error', ...clockReads, ...envReads, ...bookingDeletes, ...hashBound] } },
  { files: ['packages/core/src/config.ts', 'packages/core/src/testing.ts', 'packages/core/src/cli/db-types.ts'],
    rules: { 'no-restricted-syntax': ['error', ...clockReads, ...hostReads, ...bookingDeletes, ...hashBound] } },
  { files: ['apps/web/app/**/*.{ts,tsx}'], rules: { 'no-restricted-syntax': ['error', ...clockReads, ...hostReads, ...envReads, ...bookingDeletes, ...pageRules, ...hashBound] } },
  { files: ['apps/web/app/**/*.{ts,tsx}', 'apps/web/server/**/*.ts'], rules: { 'no-restricted-imports': ['error', webImports] } },
  // The one module that makes the services.
  { files: ['apps/web/server/services.ts'], rules: { 'no-restricted-imports': ['error', { ...webImports, paths: webImports.paths.filter((p) => p !== oneServices) }] } },
  // The test-only routes alone may use the core's set-up functions (S16); no page may.
  { files: ['apps/web/app/**/*.{ts,tsx}'], rules: { 'no-restricted-imports': ['error', pageImports] } },
  { files: ['packages/core/src/**/*.ts'], rules: { 'no-restricted-imports': ['error', coreImports] } },
  { files: tests, rules: { 'no-restricted-syntax': ['error', ...testsOn] } },
);
