import { Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteLoaderData } from 'react-router';
import type { ReactNode } from 'react';
import { readSettings } from '@sem3/core';
import type { Route } from './+types/root';
import { requestContext, servicesContext } from './context.ts';
import './styles.css';

// Every request reads the clock once and the settings once, here, before any loader or action (S4, S22).
export const middleware: Route.MiddlewareFunction[] = [
  async ({ context }) => {
    const { db, clock } = context.get(servicesContext);
    context.set(requestContext, { now: clock(), settings: await readSettings(db) });
  },
];

export async function loader({ context }: Route.LoaderArgs) {
  const { settings } = context.get(requestContext);
  return { siteName: settings.siteName, contactEmail: settings.contactEmail };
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
