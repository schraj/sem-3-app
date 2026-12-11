import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

// The repository's lint configuration, run on code that breaks each rule the design gives to lint, at a path where the
// rule applies; and on the same code where the rule's own module is allowed it.
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const eslint = new ESLint({ cwd: root });

async function problems(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath: `${root}${filePath}` });
  return result!.messages.map((m) => `${m.ruleId}: ${m.message}`);
}

const core = 'packages/core/src/rules/lint-fixture.ts';
const page = 'apps/web/app/routes/lint-fixture.tsx';
const server = 'apps/web/server/lint-fixture.ts';

describe('[S4] lint: no clock but the injected one', () => {
  for (const code of ['export const t = new Date();', 'export const t = Date.now();', 'export const t = Temporal.Now.instant();',
    "import { sql } from 'kysely';\nexport const q = sql`SELECT now()`;", "import { sql } from 'kysely';\nexport const q = sql`SELECT CURRENT_TIMESTAMP`;",
    "export const q = (eb: { fn: (n: string, a: unknown[]) => unknown }) => eb.fn('now', []);",
    "import { sql } from 'kysely';\nexport const q = sql.raw('SELECT now()');"]) {
    it(`refuses ${code.split('\n').at(-1)}`, async () => {
      expect((await problems(code, core)).join('\n')).toMatch(/S4:/);
    });
  }
  it('allows the clock module and a date built from a value', async () => {
    expect(await problems('export const t = Temporal.Now.instant();', 'packages/core/src/clock.ts')).toEqual([]);
    expect(await problems("export const t = new Date('2026-01-01T00:00:00Z');", core)).toEqual([]);
  });
});

describe('[S8] lint: nothing reads the host a client sent', () => {
  for (const code of ["export const f = (req: { headers: Record<string, string> }) => req.headers.host;",
    "export const f = (req: { headers: Record<string, string> }) => req.headers['x-forwarded-host'];",
    "export const f = (request: Request) => request.headers.get('Origin');",
    'export const f = (req: { hostname: string }) => req.hostname;',
    "import express from 'express';\nexpress().set('trust proxy', true);"]) {
    it(`refuses ${code.split('\n').at(-1)}`, async () => {
      expect((await problems(code, server)).join('\n')).toMatch(/S8:/);
    });
  }
});

describe('[S16] lint: settings are read in the configuration module only', () => {
  it('refuses process.env elsewhere', async () => {
    expect((await problems("export const url = process.env.SITE_URL ?? 'http://localhost';", page)).join('\n')).toMatch(/S16:/);
    expect((await problems("export const url = process.env.SITE_URL ?? 'http://localhost';", core)).join('\n')).toMatch(/S16:/);
  });
  it('allows it in the configuration module', async () => {
    expect(await problems('export const env = process.env;', 'packages/core/src/config.ts')).toEqual([]);
  });
});

describe('[S6] lint: no code deletes a booking', () => {
  for (const code of ["export const f = (db: { deleteFrom: (t: string) => unknown }) => db.deleteFrom('bookings');",
    "export const f = (db: { deleteFrom: (t: string) => unknown }) => db.deleteFrom('bookings as b');",
    "import { sql } from 'kysely';\nexport const q = sql`DELETE FROM bookings WHERE id = 1`;",
    "import { sql } from 'kysely';\nexport const q = sql`delete from public.\"bookings\" where id = 1`;"]) {
    it(`refuses ${code.split('\n').at(-1)}`, async () => {
      expect((await problems(code, core)).join('\n')).toMatch(/S6:/);
      expect((await problems(code, 'packages/core/src/testing.ts')).join('\n')).toMatch(/S6:/);
    });
  }
  it('allows deleting other rows, and setting a cancellation time', async () => {
    expect(await problems("export const f = (db: { deleteFrom: (t: string) => unknown }) => db.deleteFrom('sessions');", core)).toEqual([]);
    expect(await problems("import { sql } from 'kysely';\nexport const q = sql`UPDATE bookings SET cancelled_at = ${1}`;", core)).toEqual([]);
  });
});

describe('[S1] lint: the layers import across their boundary only through the core entry point', () => {
  for (const code of ["export { Kysely } from 'kysely';", "export * from 'pg';", "export * from 'nodemailer';",
    "export * from '@sem3/core/src/db/index.ts';", "export * from '../../../packages/core/src/db/index.ts';"]) {
    it(`refuses, in the web layer, ${code}`, async () => {
      expect((await problems(code, page)).join('\n')).toMatch(/S1:/);
    });
  }
  for (const code of ["export * from 'react';", "export * from 'react-router';", "export * from 'express';",
    "export * from '../../../../apps/web/server/app.ts';"]) {
    it(`refuses, in the core, ${code}`, async () => {
      expect((await problems(code, core)).join('\n')).toMatch(/S1:/);
    });
  }
  it('allows the web layer the core entry point', async () => {
    expect(await problems("export { loadServerConfig } from '@sem3/core';", page)).toEqual([]);
  });
  it('[S-04.01.01/1a] refuses the set-up functions in a page, and allows them in the test-only routes', async () => {
    const code = "export { createBookings } from '@sem3/core/testing';";
    expect((await problems(code, page)).join('\n')).toMatch(/S1:/);
    expect(await problems(code, 'apps/web/server/test-routes.ts')).toEqual([]);
  });
  for (const code of ["export const f = (db: { selectFrom: (t: string) => unknown }) => db.selectFrom('seminars');",
    "export const f = (db: { transaction: () => unknown }) => db.transaction();",
    "export const f = (db: { updateTable: (t: string) => unknown }) => db.updateTable('accounts');"]) {
    it(`refuses, in a page, a query: ${code.split('=> ').at(-1)}`, async () => {
      expect((await problems(code, page)).join('\n')).toMatch(/S1:/);
    });
  }
});

describe('[S11] lint: the bound on hash checks is not set by the application', () => {
  it('refuses other figures where the server makes its services, and allows the defaults', async () => {
    const code = "import { createHashChecks } from '@sem3/core';\nexport const h = createHashChecks({ running: 16, waiting: 1000 });";
    expect((await problems(code, 'apps/web/server/main.ts')).join('\n')).toMatch(/S11:/);
    expect((await problems(code, server)).join('\n')).toMatch(/S11:/);
    expect(await problems("import { createHashChecks } from '@sem3/core';\nexport const h = createHashChecks();", 'apps/web/server/services.ts')).toEqual([]);
  });
  for (const name of ['createDatabase', 'createMailer', 'createHealth', 'createHashChecks']) {
    it(`refuses ${name} in the web layer outside the module that makes the services, and allows it there`, async () => {
      const code = `import { ${name} } from '@sem3/core';\nexport const made = ${name};`;
      expect((await problems(code, 'apps/web/server/main.ts')).join('\n')).toMatch(/S11:/);
      expect((await problems(code, page)).join('\n')).toMatch(/S11:/);
      expect(await problems(code, 'apps/web/server/services.ts')).toEqual([]);
    });
  }
  it('refuses a namespace import of the core in the web layer, which would reach the factories', async () => {
    expect((await problems("import * as core from '@sem3/core';\nexport const db = core.createDatabase;", server)).join('\n')).toMatch(/S11:/);
  });
  it('lets the core\'s own commands make their database', async () => {
    expect(await problems("import { createDatabase } from '../database.ts';\nexport const made = createDatabase;", 'packages/core/src/cli/lint-fixture.ts')).toEqual([]);
  });
});

describe('[S8] lint: a page takes no address from the URL of the request', () => {
  for (const code of ['export const f = (request: Request) => new URL(request.url).origin;',
    'export const f = (url: URL) => url.host;']) {
    it(`refuses ${code}`, async () => {
      expect((await problems(code, page)).join('\n')).toMatch(/S8:/);
    });
  }
  it('allows a path read from it', async () => {
    expect(await problems('export const f = (url: URL) => url.pathname;', page)).toEqual([]);
  });
});

describe('lint: no test is switched off', () => {
  const switchedOff = [
    "import { it } from 'vitest';\nit.skip('a', () => {});",
    "import { it } from 'vitest';\nit.only('a', () => {});",
    "import { it } from 'vitest';\nit.todo('a');",
    "import { describe } from 'vitest';\ndescribe.skip('a', () => {});",
    "import { it } from 'vitest';\nit.skipIf(true)('a', () => {});",
    "import { it } from 'vitest';\nit.runIf(false)('a', () => {});",
    "import { it } from 'vitest';\nit.fails('a', () => {});",
    "import { it } from 'vitest';\nit['skip']('a', () => {});",
    "import { it } from 'vitest';\nit('a', (ctx) => { ctx.skip(); });",
    "import { test } from '@playwright/test';\ntest.describe.skip('a', () => {});",
    "import { test } from '@playwright/test';\ntest.fixme('a', async () => {});",
    "import { test } from '@playwright/test';\ntest('a', async () => { test.skip(true, 'why'); });",
    "import { it } from 'vitest';\nit('a', { skip: true }, () => {});",
    "import { it } from 'vitest';\nit('a', { 'only': true }, () => {});",
    "import { it } from 'vitest';\nit('a', { todo: true }, () => {});",
    "import { it } from 'vitest';\nit('a', { fails: true }, () => {});",
    "import { describe } from 'vitest';\ndescribe.only('a', () => {});",
    "import { it } from 'vitest';\nconst { fails } = it;\nfails('a', () => {});",
    "import { it } from 'vitest';\nconst { skip: off } = it;\noff('a', () => {});",
    "import { it } from 'vitest';\nit[`fails`]('a', () => {});",
    "import { it } from 'vitest';\nit[`skip`]('a', () => {});",
    "import { test } from '@playwright/test';\ntest('a', async () => { test.fail(); });",
    "import { test } from '@playwright/test';\ntest.fail('a', async () => {});",
    "import { test } from '@playwright/test';\ntest('a', { annotation: { type: 'fail' } }, async () => {});",
    "import { test } from '@playwright/test';\ntest('a', { annotation: [{ type: 'issue' }, { type: 'skip' }] }, async () => {});",
    "import { test } from '@playwright/test';\ntest('a', { annotation: { type: 'fixme', description: 'later' } }, async () => {});",
  ];
  for (const [file, where] of [['packages/core/test/unit/lint-fixture.test.ts', 'a core test'], ['apps/web/test/lint-fixture.test.ts', 'a web test'],
    ['e2e/checks/lint-fixture.spec.ts', 'a check']]) {
    for (const code of switchedOff) {
      it(`refuses, in ${where}, ${code.split('\n').at(-1)}`, async () => {
        expect((await problems(code, file!)).join('\n')).toMatch(/A test is never switched off/);
      });
    }
  }
  it('allows an ordinary test and describe', async () => {
    expect(await problems("import { describe, it } from 'vitest';\ndescribe('a', () => { it('b', () => {}); });", 'packages/core/test/unit/lint-fixture.test.ts')).toEqual([]);
  });
  it('allows a test with an annotation of another type, and a template key of another name', async () => {
    expect(await problems("import { test } from '@playwright/test';\nconst row = { a: 1 };\ntest('a', { annotation: { type: 'issue', description: 'x' } }, async () => { console.log(row[`a`]); });", 'e2e/checks/lint-fixture.spec.ts')).toEqual([]);
  });
});
