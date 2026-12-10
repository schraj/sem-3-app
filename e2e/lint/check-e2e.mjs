#!/usr/bin/env node
// The lint of the comparison suite: the rules about specs and drivers that a program can check. Each rule is proved
// on a fixture that breaks it (check-e2e.test.mjs); README.md lists the rules and those left to review.
//
//   node e2e/lint/check-e2e.mjs [root]     root: the repository (default: this checkout); exit 1 on any problem
import ts from 'typescript';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SPEC_FILE = /^F-\d{2}\.\d{2}-[a-z0-9]+(-[a-z0-9]+)*\.spec\.ts$/;
const DESCRIBE_TITLE = /^\[S-\d{2}\.\d{2}\.\d{2}\] \S/;
const TAG = String.raw`\[(S-\d{2}\.\d{2}\.\d{2}/[0-9a-z]+|QR-\d{2}[a-z]?)\]`;
const TEST_TITLE = new RegExp(`^${TAG}( ${TAG})* \\S`);
/** The fixtures a spec may use: the driver, and the target's address (to compare a link with it). */
const SPEC_FIXTURES = new Set(['driver', 'baseURL']);
/** Calls a driver may not make: they would answer a request on the application's behalf or change what it gets. */
const INTERCEPTION = new Set(['route', 'routeFromHAR', 'routeWebSocket', 'unroute', 'unrouteAll', 'setExtraHTTPHeaders']);

function files(dir) {
  let out = [];
  try { statSync(dir); } catch { return out; }
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out = out.concat(files(p));
    else if (/\.(ts|mts|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

const text = (n) => (ts.isStringLiteralLike(n) ? n.text : ts.isTemplateExpression(n) ? n.head.text : null);
/** `a.b.c(...)` -> ['a', 'b', 'c'] (identifiers only; anything else ends the chain). */
function chain(expr) {
  const parts = [];
  for (let e = expr; e;) {
    if (ts.isPropertyAccessExpression(e)) { parts.unshift(e.name.text); e = e.expression; }
    else if (ts.isCallExpression(e)) { e = e.expression; }
    else if (ts.isIdentifier(e)) { parts.unshift(e.text); break; }
    else break;
  }
  return parts;
}
/** The name of the class method or function a node is in, or null at the top of the file. */
function enclosingMethod(node) {
  for (let n = node.parent; n; n = n.parent) {
    if ((ts.isMethodDeclaration(n) || ts.isFunctionDeclaration(n)) && n.name) return n.name.getText();
  }
  return null;
}

export function check(root) {
  const problems = [];
  const e2e = join(root, 'e2e');
  const say = (file, node, msg) => {
    const sf = node.getSourceFile();
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    problems.push(`${relative(root, file).split(sep).join('/')}:${line + 1}: ${msg}`);
  };
  const configs = ['playwright.config.ts', 'playwright.checks.config.ts'].map((f) => join(root, f))
    .filter((f) => { try { return statSync(f).isFile(); } catch { return false; } });
  const all = [...configs, ...files(e2e).filter((f) => relative(e2e, f).split(sep)[0] !== 'lint')];

  for (const file of all) {
    const rel = relative(e2e, file).split(sep);
    const isSpec = rel[0] === 'specs' || rel[0] === 'pending';
    const isDriver = rel[0] === 'drivers';
    const isSetupModule = isDriver && /-setup\.ts$/.test(file);
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

    if (isSpec && !SPEC_FILE.test(rel[rel.length - 1]) && rel[rel.length - 1].endsWith('.ts')) {
      say(file, sf, 'naming: a spec file is named F-<epic>.<feature>-<words>.spec.ts, one per feature');
    }

    const visit = (node) => {
      // Rule 1 (everywhere): no retries.
      if (ts.isPropertyAssignment(node) && node.name.getText() === 'retries'
          && !(ts.isNumericLiteral(node.initializer) && Number(node.initializer.text) === 0)) {
        say(file, node, 'no retries: `retries` must be 0');
      }
      if (ts.isPropertyAccessExpression(node) && ['toPass', 'retry'].includes(node.name.text)) {
        say(file, node, `no retries: \`${node.name.text}\` repeats until something passes`);
      }
      if (ts.isCallExpression(node)) {
        const c = chain(node.expression);
        const last = c[c.length - 1];
        // Rule 2 (everywhere): no focused or skipped tests.
        if (['test', 'describe', 'it'].includes(c[0]) && ['only', 'skip', 'fixme', 'fail'].includes(last)) {
          say(file, node, `no \`.${last}\`: every test runs on every target, and none is focused`);
        }
        if (isDriver) {
          // Rule 3: a driver never intercepts a request or answers on the application's behalf.
          if (INTERCEPTION.has(last)) say(file, node, `driver: no request interception (\`${last}\`)`);
          // Rule 4: a driver never asserts.
          if (c[0] === 'expect') say(file, node, 'driver: no assertions (`expect`); return what the page shows');
          // Rule 5: set-up (a test-only route, the legacy set-up script) only inside a `given…` method.
          if (!isSetupModule && last === 'legacySetup' && !/^given/.test(enclosingMethod(node) ?? '')) {
            say(file, node, 'driver: set-up only in a `given…` method');
          }
        }
        if (isSpec && c[0] === 'test') {
          const title = node.arguments[0] && text(node.arguments[0]);
          // Rule 6: naming of describes and tests.
          if (last === 'describe' && title !== null && !DESCRIBE_TITLE.test(title)) {
            say(file, node, 'naming: a describe is titled "[S-xx.xx.xx] <story title>"');
          }
          if (c.length === 1 && title !== null && !TEST_TITLE.test(title)) {
            say(file, node, 'naming: a test title starts with the criteria it holds, "[S-xx.xx.xx/n] …" or "[QR-nn] …"');
          }
          // Rule 7: a spec uses only the driver (and the target's address).
          const fn = node.arguments.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a));
          const p0 = fn?.parameters[0];
          if (p0 && ts.isObjectBindingPattern(p0.name)) {
            for (const el of p0.name.elements) {
              const name = (el.propertyName ?? el.name).getText();
              if (!SPEC_FIXTURES.has(name)) say(file, el, `spec: only the driver acts and reads, not \`${name}\``);
            }
          }
          if (fn && fn.parameters.length > 1) say(file, fn, 'spec: no test info (a spec never branches on the target)');
        }
      }
      if (isDriver && !isSetupModule && ts.isStringLiteralLike(node) && /\/test-only\//.test(node.text)
          && !/^given/.test(enclosingMethod(node) ?? '')) {
        say(file, node, 'driver: a test-only route only in a `given…` method (set-up, never a reader)');
      }
      if (isSpec) {
        // Rule 7: a spec talks to the driver only, and never branches on the target.
        if (ts.isImportDeclaration(node) && /^(@playwright\/test|playwright)/.test(node.moduleSpecifier.text)) {
          say(file, node, 'spec: import `test` from the fixtures, not Playwright');
        }
        if (ts.isPropertyAccessExpression(node) && node.expression.getText() === 'test' && node.name.text === 'info') {
          say(file, node, 'spec: no test info (a spec never branches on the target)');
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.argv[2] ?? fileURLToPath(new URL('../../', import.meta.url));
  const problems = check(root);
  for (const p of problems) console.error(p);
  if (problems.length) { console.error(`e2e lint: ${problems.length} problem(s)`); process.exit(1); }
  console.log('e2e lint: no problems');
}
