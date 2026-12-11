import { data, Form, redirect, useRouteLoaderData } from 'react-router';
import { returnPath, signIn } from '@sem3/core';
import type { Route } from './+types/sign-in';
import { requestContext, servicesContext } from '../context.ts';
import { pageTitle, type loader as rootLoader } from '../root.tsx';

// Signing in (S-01.01.01 to S-01.01.07). The use case decides (S11); this page reads the form, starts the session on
// success and sends the browser where S9 allows.

const REFUSED = 'Sorry, that email address and password do not match our records.';

export function loader({ request }: Route.LoaderArgs) {
  return { next: new URL(request.url).searchParams.get('next') ?? '' };
}

export async function action({ request, context }: Route.ActionArgs) {
  const { db, hashChecks, siteUrl } = context.get(servicesContext);
  const { now, sessions, session } = context.get(requestContext);
  const form = await request.formData();
  const field = (name: string) => { const v = form.get(name); return typeof v === 'string' ? v : ''; };
  const next = field('next');
  const result = await signIn({ db, hashChecks }, { email: field('email'), password: field('password') }, now);
  if (result.outcome === 'refused') // Each refusal is a new form: the address as normalised, the password empty (S-01.01.02/3), also without a reload.
  return data({ message: REFUSED, email: result.email, next, attempt: crypto.randomUUID() });

  // A new session with a new id; the one the browser had, if any, ends (S10).
  if (session.id) await sessions.destroySession(session);
  const fresh = await sessions.getSession();
  fresh.set('accountId', result.accountId);
  return redirect(returnPath(next, siteUrl), { headers: { 'Set-Cookie': await sessions.commitSession(fresh) } });
}

export function meta({ matches }: Route.MetaArgs) {
  return [{ title: pageTitle('Sign in', matches[0]?.loaderData) }];
}

export default function SignIn({ loaderData, actionData }: Route.ComponentProps) {
  const site = useRouteLoaderData<typeof rootLoader>('root');
  const next = actionData?.next ?? loaderData.next;
  return (
    <main>
      <h1>Sign in</h1>
      <div role="alert">{actionData?.message && <p className="message">{actionData.message}</p>}</div>
      <Form method="post" className="sign-in" key={actionData?.attempt ?? 'first'}>
        <input type="hidden" name="next" value={next} />
        <p>
          <label htmlFor="email">Email address</label>
          <input id="email" name="email" type="text" inputMode="email" autoComplete="username" autoCapitalize="none"
            spellCheck={false} defaultValue={actionData?.email ?? ''} />
        </p>
        <p>
          <label htmlFor="password">Password</label>
          <input id="password" name="password" type="password" autoComplete="current-password" />
        </p>
        <p><button type="submit">Sign in</button></p>
      </Form>
      {site && <p className="small">Forgotten your password? Please email {site.contactEmail}.</p>}
    </main>
  );
}
