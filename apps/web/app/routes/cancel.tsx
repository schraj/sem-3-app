import { createContext, data, Form, Link } from 'react-router';
import { cancelBooking, findCancellable, longDate } from '@sem3/core';
import type { Route } from './+types/cancel';
import { requestContext, servicesContext } from '../context.ts';
import { pageTitle } from '../root.tsx';

// The cancel page (S-03.01). The link is the permission (S7, S25): no sign-in is needed. Every link that names no live
// booking gets the one not-found answer, with status 404, on GET and POST alike; the core decides which that is.
// The wording is legacy's (`required`).

const GONE = 'This booking could not be found, or it has already been cancelled.';
const cancelled = (title: string) => `Your place at ${title} has been cancelled. Thank you for letting us know.`;

type PageState =
  | { state: 'question'; question: { name: string; title: string; when: string } }
  | { state: 'cancelled' | 'gone'; message: string };

const gone = () => data({ state: 'gone', message: GONE } satisfies PageState, { status: 404 });

/** Set by the action when it has just cancelled the booking, for the loader that runs after it in the same request. */
const justCancelled = createContext(false);

export async function loader({ params, context }: Route.LoaderArgs) {
  const page = await findCancellable(context.get(servicesContext).db, params.token ?? '');
  // After a confirming post the page shows the action's answer, and the booking it has just cancelled is gone: that is
  // not a link that names no booking, so the status is the action's, not 404.
  if (page.kind === 'gone') return context.get(justCancelled) ? ({ state: 'gone', message: GONE } satisfies PageState) : gone();
  const b = page.booking;
  return data({ state: 'question', question: { name: b.name, title: b.title, when: `${longDate(b.date)} at ${b.start ?? ''}` } } satisfies PageState);
}

export async function action({ params, context }: Route.ActionArgs) {
  const outcome = await cancelBooking(context.get(servicesContext).db, params.token ?? '', context.get(requestContext).now);
  if (outcome.kind === 'gone') return gone();
  context.set(justCancelled, true);
  return data({ state: 'cancelled', message: cancelled(outcome.title) } satisfies PageState);
}

export function meta({ matches }: Route.MetaArgs) {
  return [{ title: pageTitle('Cancel', matches[0]?.loaderData) }];
}

export default function Cancel({ loaderData, actionData }: Route.ComponentProps) {
  const page: PageState = actionData ?? loaderData;
  return (
    <main>
      <h1>Cancel a place</h1>
      <div role="status" className="outcome">{page.state !== 'question' && <p className="message">{page.message}</p>}</div>
      {page.state === 'question' && (
        <>
          <p className="question">
            Cancel the place for <strong>{page.question.name}</strong> at <strong>{page.question.title}</strong> on {page.question.when}?
          </p>
          <Form method="post">
            <button type="submit">Yes, cancel my place</button>
          </Form>
        </>
      )}
      <p><Link to="/">Back to the list</Link></p>
    </main>
  );
}
