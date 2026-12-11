import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { formPost, scriptedDatabase, serve, settingsOnly, SETTINGS_ROW, type Served } from './served.ts';

// S24: an address no route answers gets the not-found page with status 404, in the site's frame and with the title
// every page has, "{page} - {site name}".
// Test-only routes off, as they are unless switched on (S16).
let app: Served;
beforeAll(async () => { app = await serve({ db: scriptedDatabase(settingsOnly).db, testRoutes: false }); });
afterAll(() => app.close());

describe('[S24] the not-found page', () => {
  for (const path of ['/sem-3-nothing-here', '/cancel/sem3NotFoundT0kenAAAAAAAAAAAAAAAAAAAAAAAA/extra', '/seminars/4/extra']) {
    it(`${path}: 404, its title, the site's header and footer`, async () => {
      const res = await fetch(app.url(path));
      expect(res.status).toBe(404);
      const html = await res.text();
      expect(html).toContain(`<title>Page not found - ${SETTINGS_ROW.site_name}</title>`);
      expect(html).toContain('<h1>Page not found</h1>');
      expect(html).toMatch(new RegExp(`class="site-name"[^>]*>${SETTINGS_ROW.site_name}<`));
      expect(html).toContain('>Sign in</a>');
      expect(html).toMatch(new RegExp(`Contact (<!-- -->)?${SETTINGS_ROW.contact_email}</footer>`));
    });
  }
  // A form sent to an address no page answers is not found either; it is not refused as a method the page does not
  // take, which would show the not-available page.
  for (const [method, path] of [['POST', '/sem-3-nothing-here'], ['PUT', '/sem-3-nothing-here'], ['DELETE', '/sem-3-nothing-here'],
    ['POST', '/test-only/seminars'], ['POST', '/test-only/accounts']] as const) {
    it(`[S16] ${method} ${path}: 404 and the not-found page`, async () => {
      const res = await fetch(app.url(path), { ...formPost({ title: 'sem-3-x' }), method });
      expect(res.status).toBe(404);
      expect(await res.text()).toContain(`<title>Page not found - ${SETTINGS_ROW.site_name}</title>`);
    });
  }
});
