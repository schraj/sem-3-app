import { data, Form, Link, redirect } from 'react-router';
import { book, longDate, openSeminar, type SeminarShown } from '@sem3/core';
import type { Route } from './+types/booking';
import { requestContext, servicesContext } from '../context.ts';
import { pageTitle } from '../root.tsx';

// The booking page (S-02.02, S-02.03). Only a signed-in member of staff may open it or book, checked before the
// seminar is looked up (S25); the core decides everything else (S2, S3). The wording is legacy's (`required`).

const CLOSED = 'Sign-up for this seminar has closed.';
const ALREADY = 'You already have a place on this seminar.';
const FULL = 'Sorry, this seminar is full.';
const booked = (email: string) => `Thank you, your place is booked. A confirmation has been sent to ${email}.`;
const notSent = (email: string) => `Thank you, your place is booked. The confirmation could not be sent to ${email}.`;

/** Sign-in first, carrying this seminar's page (S9; a booking sent after the session ended comes back here, B-14). */
const toSignIn = (id: string) => redirect(`/sign-in?next=${encodeURIComponent(`/seminars/${id}`)}`);

/** What the page shows of a seminar, in the form shown (DR-08), so the browser's copy needs nothing of the core. */
const shown = (s: SeminarShown) => ({
  title: s.title, when: `${longDate(s.date)} at ${s.start ?? ''}, ${s.room ?? ''}`,
  description: s.description ? s.description.split(/\r\n|\r|\n/) : [],
});

type Shown = ReturnType<typeof shown>;
type PageState = { seminar: Shown; name: string; state: 'open' | 'closed' | 'booked'; message: string | null };

export async function loader({ params, context }: Route.LoaderArgs) {
  const { signedIn, now, settings } = context.get(requestContext);
  if (!signedIn) throw toSignIn(params.id);
  const page = await openSeminar(context.get(servicesContext).db, params.id, { now, zone: settings.timeZone });
  if (page.kind === 'gone') throw redirect('/');
  return {
    seminar: shown(page.seminar), name: signedIn.name, state: page.kind,
    message: page.kind === 'closed' ? CLOSED : null,
  } satisfies PageState;
}

export async function action({ params, request, context }: Route.ActionArgs) {
  const { signedIn, now, settings } = context.get(requestContext);
  if (!signedIn) throw toSignIn(params.id);
  const { db, mailer, siteUrl } = context.get(servicesContext);
  const form = await request.formData();
  const dietary = form.get('dietary');
  const outcome = await book({ db, mailer, siteUrl },
    { accountId: signedIn.accountId, seminarId: params.id, dietary: typeof dietary === 'string' ? dietary : '' },
    { now, settings });
  const page = (state: PageState['state'], message: string, s: SeminarShown) =>
    data({ seminar: shown(s), name: signedIn.name, state, message } satisfies PageState);
  switch (outcome.kind) {
    case 'gone': throw redirect('/');
    case 'closed': return page('closed', CLOSED, outcome.seminar);
    case 'already-booked': return page('open', ALREADY, outcome.seminar);
    case 'full': return page('open', FULL, outcome.seminar);
    case 'booked':
      return page('booked', outcome.confirmation === 'sent' ? booked(outcome.email) : notSent(outcome.email), outcome.seminar);
  }
}

export function meta({ matches }: Route.MetaArgs) {
  return [{ title: pageTitle('Sign up', matches[0]?.loaderData) }];
}

export default function Booking({ loaderData, actionData }: Route.ComponentProps) {
  const { seminar, name, state, message } = actionData ?? loaderData;
  return (
    <main>
      <h1>{seminar.title}</h1>
      <p className="when">{seminar.when}</p>
      {seminar.description.length > 0 && (
        <p className="description">
          {seminar.description.map((line, i) => <span key={i}>{i > 0 && <br />}{line}</span>)}
        </p>
      )}
      <div role="status" className="outcome">{message && <p className="message">{message}</p>}</div>
      {state === 'open' ? (
        <>
          <Form method="post" className="booking" key={actionData ? `${state}-${message}` : 'first'}>
            <p>Name: <strong>{name}</strong></p>
            <p>
              <label htmlFor="dietary">Dietary needs (optional)</label>
              <textarea id="dietary" name="dietary" rows={3} cols={50} />
            </p>
            <p><button type="submit">Sign up</button></p>
          </Form>
          <p className="small">Sign-up closes at 17:00 the day before.</p>
        </>
      ) : (
        <p><Link to="/">Back to the list</Link></p>
      )}
    </main>
  );
}
