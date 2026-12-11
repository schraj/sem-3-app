import { Form, isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useLocation, useRouteError, useRouteLoaderData } from 'react-router';
import { useEffect, useRef, type ReactNode } from 'react';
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

/** Whether an error page is the not-found page; every other error page is the not-available page (S17). */
const notFound = (error: unknown) => isRouteErrorResponse(error) && error.status === 404;

/**
 * After a navigation in the browser to another page, focus moves to the new page's main heading (S24), as a page load
 * would leave a screen reader at the top of the new page. The heading is made focusable by script only, so it is never
 * in the tab order. The first render (the page as loaded) is left alone: the browser places focus then. A form whose
 * answer is the same page (a refused sign-in, a booking, a cancellation) leaves focus where it is: its outcome is
 * announced by the status or alert region it changes, which a move of focus would talk over.
 */
function useFocusHeadingAfterNavigation() {
  const { key, pathname, search } = useLocation();
  const shown = useRef({ key, page: pathname + search });
  useEffect(() => {
    const before = shown.current;
    if (before.key === key) return;
    shown.current = { key, page: pathname + search };
    if (before.page === pathname + search) return;
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }, [key, pathname, search]);
}

export function Layout({ children }: { children: ReactNode }) {
  useFocusHeadingAfterNavigation();
  const error = useRouteError();
  // The not-available page shows nothing read from the database: no site name, no contact line (S17).
  const rootData = useRouteLoaderData<typeof loader>('root');
  const site = error && !notFound(error) ? undefined : rootData;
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

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const root = useRouteLoaderData<typeof loader>('root');
  if (notFound(error)) {
    return (
      <main>
        <title>{pageTitle('Page not found', root)}</title>
        <h1>Page not found</h1>
        <p>There is no page at this address.</p>
        <p><Link to="/">Back to the list</Link></p>
      </main>
    );
  }
  return (
    <main>
      <title>Not available</title>
      <h1>Not available</h1>
      <p>The seminar booking site is not available at the moment. Please try again later.</p>
    </main>
  );
}
