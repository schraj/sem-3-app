import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scriptedDatabase, serve, settingsOnly, SETTINGS_ROW, type Served } from './served.ts';

// S24: an address no route answers gets the not-found page with status 404, in the site's frame and with the title
// every page has, "{page} - {site name}".
let app: Served;
beforeAll(async () => { app = await serve({ db: scriptedDatabase(settingsOnly).db }); });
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
});
