import { Form, Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteLoaderData } from 'react-router';
import type { ReactNode } from 'react';
import { readSettings } from '@sem3/core';
import type { Route } from './+types/root';
import { requestContext, servicesContext } from './context.ts';
import { sessionStorageFor } from './session.server.ts';
import './styles.css';

// Every request reads the clock once and the settings once, and resolves its session once, here, before any loader
// or action (S4, S22, S10). No route opts out: this is the root of every route.
export const middleware: Route.MiddlewareFunction[] = [
  async ({ request, context }) => {
    const services = context.get(servicesContext);
    const now = services.clock();
    const settings = await readSettings(services.db);
    const sessions = sessionStorageFor(services, now);
    const session = await sessions.getSession(request.headers.get('Cookie'));
    const accountId = session.get('accountId'), name = session.get('name');
    const signedIn = accountId && name !== undefined ? { accountId, name } : null;
    context.set(requestContext, { now, settings, signedIn, sessions, session });
  },
];

export async function loader({ context }: Route.LoaderArgs) {
  const { settings, signedIn } = context.get(requestContext);
  return { siteName: settings.siteName, contactEmail: settings.contactEmail, signedInAs: signedIn?.name ?? null };
}

/** The browser title of a page: "{page} - {site name}" (S24). */
export function pageTitle(page: string, root: { siteName: string } | undefined): string {
  return root ? `${page} - ${root.siteName}` : page;
}

export function Layout({ children }: { children: ReactNode }) {
  const site = useRouteLoaderData<typeof loader>('root');
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <header className="site">
          {site && <Link to="/" className="site-name">{site.siteName}</Link>}
          {site && (
            <nav aria-label="Account">
              {site.signedInAs !== null ? (
                <>
                  <span className="signed-in">Signed in as {site.signedInAs}</span>
                  <Form method="post" action="/sign-out"><button type="submit">Sign out</button></Form>
                </>
              ) : (
                <Link to="/sign-in">Sign in</Link>
              )}
            </nav>
          )}
        </header>
        {children}
        {site && <footer className="site">Questions about a seminar? Contact {site.contactEmail}</footer>}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}
