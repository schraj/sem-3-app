import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scriptedDatabase, serve, SETTINGS_ROW, type Served } from './served.ts';

// S22: the settings row is read for each request, so a changed setting shows on the next one.
let siteName = 'sem-3 First Name';
const { db, queries } = scriptedDatabase((sql) => (/from "settings"/.test(sql) ? [{ ...SETTINGS_ROW, site_name: siteName }] : []));
let app: Served;
beforeAll(async () => { app = await serve({ db }); });
afterAll(() => app.close());

describe('[S22] [S-04.03.01/1b] settings per request', () => {
  it('[S-01.03.01/3] a changed site name shows on the next request, read once for each', async () => {
    const first = await (await fetch(app.url('/'))).text();
    expect(first).toContain('<title>Seminars - sem-3 First Name</title>');
    const before = queries.filter((q) => /from "settings"/.test(q)).length;
    siteName = 'sem-3 Second Name';
    const second = await (await fetch(app.url('/'))).text();
    expect(second).toContain('<title>Seminars - sem-3 Second Name</title>');
    expect(second).not.toContain('sem-3 First Name');
    expect(queries.filter((q) => /from "settings"/.test(q)).length - before).toBe(1);
  });
});
