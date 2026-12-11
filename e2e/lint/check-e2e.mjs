#!/usr/bin/env node
// The lint of the comparison suite: the rules about specs and drivers that a program can check. Each rule is proved
// on a small repository that breaks it (check-e2e.test.mjs); README.md lists the rules and those left to review.
//
//   node e2e/lint/check-e2e.mjs [root]     root: the repository (default: this checkout); exit 1 on any problem
import ts from 'typescript';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SPEC_FILE = /^(F-\d{2}\.\d{2})-[a-z0-9]+(-[a-z0-9]+)*\.spec\.ts$/;
const DESCRIBE_TITLE = /^\[S-\d{2}\.\d{2}\.\d{2}\] \S/;
const TAG = String.raw`\[(S-\d{2}\.\d{2}\.\d{2}/[0-9a-z]+|QR-\d{2}[a-z]?)\]`;
const TEST_TITLE = new RegExp(`^${TAG}( ${TAG})* \\S`);
/** The fixtures a spec may use: the driver, and the target's address (to compare a link with it). */
const SPEC_FIXTURES = new Set(['driver', 'baseURL']);
/** Calls that would answer a request on an application's behalf or change what it gets. */
const INTERCEPTION = new Set(['route', 'routeFromHAR', 'routeWebSocket', 'unroute', 'unrouteAll', 'setExtraHTTPHeaders']);
/** Modifiers that focus, skip or expect to fail a test. */
const FOCUS = new Set(['only', 'skip', 'fixme', 'fail']);
const HOOKS = new Set(['beforeEach', 'afterEach', 'beforeAll', 'afterAll']);
const PLAYWRIGHT = /^(@playwright\/test|playwright(-core)?)(\/|$)/;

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

/** The text of a property name or a string key: `retries`, `'retries'`, `["retries"]`. */
function keyText(name) {
  if (!name) return null;
  if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isPrivateIdentifier(name)) return name.text;
  if (ts.isComputedPropertyName(name) && ts.isStringLiteralLike(name.expression)) return name.expression.text;
  return null;
}
/** The member name of `a.b` or `a['b']`. */
function memberName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (ts.isElementAccessExpression(node) && ts.isStringLiteralLike(node.argumentExpression)) return node.argumentExpression.text;
  return null;
}
/** `a.b['c'](...).d` -> ['a', 'b', 'c', 'd'] (names only; calls are stepped through). */
function chain(expr) {
  const parts = [];
  for (let e = expr; e;) {
    const m = memberName(e);
    if (m !== null) { parts.unshift(m); e = e.expression; }
    else if (ts.isCallExpression(e)) { e = e.expression; }
    else if (ts.isIdentifier(e)) { parts.unshift(e.text); break; }
    else break;
  }
  return parts;
}
/** The literal text of a string or template: '/test-only/x', `/test-only/${id}`. */
function literalText(node) {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('');
  return null;
}
/**
 * The name of the class member, or of the top-level function or constant, that a node is in: the outermost, so an
 * inner function or arrow of a `given…` method counts as the method's, and a class property holding an arrow counts.
 */
function enclosingMember(node) {
  let found = null;
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isMethodDeclaration(n) || ts.isPropertyDeclaration(n) || ts.isGetAccessor(n)) found = keyText(n.name);
    else if (ts.isFunctionDeclaration(n) && n.name && ts.isSourceFile(n.parent)) found = n.name.text;
    else if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && ts.isSourceFile(n.parent?.parent?.parent)) found = n.name.text;
  }
  return found;
}
const inGiven = (node) => /^given/.test(enclosingMember(node) ?? '');

export function check(root) {
  const problems = [];
  const e2e = join(root, 'e2e');
  const say = (file, node, msg) => {
    const sf = node.getSourceFile();
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    problems.push(`${relative(root, file).split(sep).join('/')}:${line + 1}: ${msg}`);
  };
  const configs = readdirSync(root).filter((f) => /^playwright(\..+)?\.config\.(ts|mts|cts|js|mjs|cjs)$/.test(f)).map((f) => join(root, f));
  const all = [...configs, ...files(e2e).filter((f) => relative(e2e, f).split(sep)[0] !== 'lint')];
  const features = new Map();   // "<dir>/F-xx.xx" -> the first file of that feature

  for (const file of all) {
    const rel = relative(e2e, file).split(sep);
    const base = rel[rel.length - 1];
    const isSpec = rel[0] === 'specs' || rel[0] === 'pending';
    const isDriver = rel[0] === 'drivers';
    const isSetupModule = isDriver && /-setup\.ts$/.test(file);
    const sf = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

    if (isSpec && base.endsWith('.ts')) {
      const m = SPEC_FILE.exec(base);
      if (!m) say(file, sf, 'naming: a spec file is named F-<epic>.<feature>-<words>.spec.ts');
      else if (features.has(`${rel[0]}/${m[1]}`)) say(file, sf, `naming: one spec file per feature; ${m[1]} also has ${features.get(`${rel[0]}/${m[1]}`)}`);
      else features.set(`${rel[0]}/${m[1]}`, base);
    }

    // What a driver imports from a set-up module (`*-setup.ts`) is set-up: usable only inside `given…` members.
    const setupNames = new Set();
    if (isDriver && !isSetupModule) {
      for (const st of sf.statements) {
        if (!ts.isImportDeclaration(st) || !/-setup(\.ts)?$/.test(st.moduleSpecifier.text) || !st.importClause) continue;
        const c = st.importClause;
        if (c.name) setupNames.add(c.name.text);
        if (c.namedBindings && ts.isNamedImports(c.namedBindings)) for (const e of c.namedBindings.elements) setupNames.add(e.name.text);
        if (c.namedBindings && ts.isNamespaceImport(c.namedBindings)) setupNames.add(c.namedBindings.name.text);
      }
    }

    const visit = (node) => {
      const member = memberName(node);
      // Rule 1 (everywhere): no retries.
      if ((ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) && keyText(node.name) === 'retries'
          && !(ts.isPropertyAssignment(node) && ts.isNumericLiteral(node.initializer) && Number(node.initializer.text) === 0)) {
        say(file, node, 'no retries: `retries` must be 0');
      }
      if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && memberName(node.left) === 'retries'
          && !(ts.isNumericLiteral(node.right) && Number(node.right.text) === 0)) {
        say(file, node, 'no retries: `retries` must be 0');
      }
      if (member === 'toPass') say(file, node, 'no retries: `toPass` repeats until something passes');
      if (member === 'retry' && /^(info|testInfo)$/.test(chain(node.expression).slice(-1)[0] ?? '')) {
        say(file, node, 'no retries: a test reads which retry it is');
      }
      if (isSpec && member === 'poll' && chain(node.expression)[0] === 'expect') {
        say(file, node, 'no retries: `expect.poll` repeats until something passes');
      }
      // Rule 2 (everywhere): no focused or skipped tests.
      if (member !== null && FOCUS.has(member) && ['test', 'describe', 'it'].includes(chain(node.expression)[0])) {
        say(file, node, `no \`.${member}\`: every test runs on every target, and none is focused`);
      }
      // Rule 3 (everywhere): nothing intercepts a request or answers on an application's behalf.
      if (member !== null && INTERCEPTION.has(member)) say(file, node, `no request interception (\`${member}\`)`);
      if (ts.isBindingElement(node) && INTERCEPTION.has(keyText(node.propertyName ?? node.name) ?? '')) {
        say(file, node, `no request interception (\`${keyText(node.propertyName ?? node.name)}\`)`);
      }
      if (isDriver) {
        // Rule 4: a driver never asserts.
        if (ts.isCallExpression(node) && chain(node.expression)[0] === 'expect') say(file, node, 'driver: no assertions (`expect`); return what the page shows');
        if (ts.isImportSpecifier(node) && keyText(node.propertyName ?? node.name) === 'expect') say(file, node, 'driver: no assertions (`expect`); return what the page shows');
        // Rule 5: set-up (a test-only route, what a set-up module gives) only inside a `given…` member.
        if (!isSetupModule && ts.isIdentifier(node) && setupNames.has(node.text) && !ts.isImportSpecifier(node.parent)
            && !ts.isImportClause(node.parent) && !ts.isNamespaceImport(node.parent) && !inGiven(node)) {
          say(file, node, 'driver: set-up only in a `given…` method');
        }
        const lit = literalText(node);
        if (!isSetupModule && lit !== null && lit.includes('test-only') && !inGiven(node)) {
          say(file, node, 'driver: a test-only route only in a `given…` method (set-up, never a reader)');
        }
      }
      if (isSpec) {
        // Rule 7: a spec talks to the driver only, and never branches on the target.
        if (ts.isImportDeclaration(node) && PLAYWRIGHT.test(node.moduleSpecifier.text) && !node.importClause?.isTypeOnly) {
          say(file, node, 'spec: import `test` from the fixtures, not Playwright');
        }
        // The checks below find `test` and `expect` by name, so a spec imports them under their own names.
        if (ts.isImportSpecifier(node) && node.propertyName && ['test', 'expect'].includes(keyText(node.propertyName))) {
          say(file, node, `spec: import \`${keyText(node.propertyName)}\` under its own name`);
        }
        if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
          say(file, node, 'spec: no dynamic import (a spec acts only through the driver)');
        }
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'require') {
          say(file, node, 'spec: no `require` (a spec acts only through the driver)');
        }
        // `test` and `expect` are found by name, so a spec never binds them to another name.
        if (ts.isVariableDeclaration(node) && node.initializer && ts.isIdentifier(node.initializer)
            && ['test', 'expect'].includes(node.initializer.text)) {
          say(file, node, `spec: use \`${node.initializer.text}\` under its own name`);
        }
        if (member === 'fetch') say(file, node, 'spec: no `fetch` (a spec acts only through the driver)');
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 'fetch') {
          say(file, node, 'spec: no `fetch` (a spec acts only through the driver)');
        }
        if (ts.isCallExpression(node)) {
          const c = chain(node.expression);
          if (c[0] === 'test' && c[1] === 'info') say(file, node, 'spec: no test info (a spec never branches on the target)');
          if (c[0] === 'test' && c[1] === 'use') say(file, node, 'spec: no `test.use` (a spec takes the target as configured)');
          const isTest = c[0] === 'test' && c.length === 1;
          const isDescribe = c[0] === 'test' && c[1] === 'describe' && c[c.length - 1] !== 'configure';
          const isHook = c[0] === 'test' && HOOKS.has(c[c.length - 1]);
          // Rule 6: naming. Titles are plain literals, so the report and the code say the same thing.
          if (isTest || isDescribe) {
            const arg0 = node.arguments[0];
            const title = arg0 && ts.isStringLiteralLike(arg0) ? arg0.text : null;
            if (title === null) say(file, node, 'naming: a title is a plain string literal');
            else if (isDescribe && !DESCRIBE_TITLE.test(title)) say(file, node, 'naming: a describe is titled "[S-xx.xx.xx] <story title>"');
            else if (isTest && !TEST_TITLE.test(title)) say(file, node, 'naming: a test title starts with the criteria it holds, "[S-xx.xx.xx/n] …" or "[QR-nn] …"');
          }
          // Rule 7: the fixtures a test or hook takes are named, and are only the driver and the target's address.
          if (isTest || isHook) {
            const fn = node.arguments.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a));
            const p0 = fn?.parameters[0];
            if (p0 && !ts.isObjectBindingPattern(p0.name)) say(file, p0, 'spec: name the fixtures it takes (only the driver acts and reads)');
            if (p0 && ts.isObjectBindingPattern(p0.name)) {
              for (const el of p0.name.elements) {
                const name = el.dotDotDotToken ? '...' : keyText(el.propertyName ?? el.name);
                if (!SPEC_FIXTURES.has(name)) say(file, el, `spec: only the driver acts and reads, not \`${name}\``);
              }
            }
            if (fn && fn.parameters.length > 1) say(file, fn, 'spec: no test info (a spec never branches on the target)');
          }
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
