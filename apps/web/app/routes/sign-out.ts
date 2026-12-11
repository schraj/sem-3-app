import { redirect } from 'react-router';
import type { Route } from './+types/sign-out';
import { requestContext } from '../context.ts';

// Signing out (S-01.02.01): a form posted from this site's pages (the origin check, DR-12, runs before this). It ends
// the session on the server (S10) and goes to the list. With no session there is nothing to end.

export async function action({ context }: Route.ActionArgs) {
  const { sessions, session, signedIn } = context.get(requestContext);
  if (!signedIn && !session.id) return redirect('/');
  return redirect('/', { headers: { 'Set-Cookie': await sessions.destroySession(session) } });
}

/** A visit to the address signs nobody out. */
export function loader() {
  return redirect('/');
}
