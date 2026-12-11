import { data, Link } from 'react-router';
import type { Route } from './+types/not-found';
import { pageTitle } from '../root.tsx';

// Any address no other route answers: the not-found page, with status 404, in the site's own frame and with its
// title (S24). As a route of its own, it has what the root loader read for the request, which an error page has not.
export function loader() {
  return data(null, { status: 404 });
}

export function meta({ matches }: Route.MetaArgs) {
  return [{ title: pageTitle('Page not found', matches[0]?.loaderData) }];
}

export default function NotFound() {
  return (
    <main>
      <h1>Page not found</h1>
      <p>There is no page at this address.</p>
      <p><Link to="/">Back to the list</Link></p>
    </main>
  );
}
