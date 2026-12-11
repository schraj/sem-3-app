import { Link } from 'react-router';
import { listSeminars, shortDate } from '@sem3/core';
import type { Route } from './+types/list';
import { requestContext, servicesContext } from '../context.ts';
import { pageTitle } from '../root.tsx';

// The list of seminars (S-02.01.01, S-02.01.02): for anyone, signed in or not. The loader gives the page what it
// shows, already in the form shown (DR-08), so that nothing of the core reaches the browser's copy of this module.
export async function loader({ context }: Route.LoaderArgs) {
  const { db } = context.get(servicesContext);
  const { now, settings } = context.get(requestContext);
  const seminars = await listSeminars(db, { now, zone: settings.timeZone });
  return {
    seminars: seminars.map((s) => ({
      id: s.id, date: shortDate(s.date), start: s.start, title: s.title, room: s.room,
      places: s.places.full ? 'Full' : `${s.places.left} left`,
    })),
  };
}

export function meta({ matches }: Route.MetaArgs) {
  return [{ title: pageTitle('Seminars', matches[0]?.loaderData) }];
}

export default function SeminarList({ loaderData }: Route.ComponentProps) {
  const { seminars } = loaderData;
  return (
    <main>
      <h1>Upcoming seminars</h1>
      {seminars.length === 0 ? (
        <p>There are no seminars planned at the moment.</p>
      ) : (
        <table className="seminars">
          <thead>
            <tr><th scope="col">Date</th><th scope="col">Time</th><th scope="col">Seminar</th><th scope="col">Room</th><th scope="col">Places</th></tr>
          </thead>
          <tbody>
            {seminars.map((s) => (
              <tr key={s.id}>
                <td>{s.date}</td>
                <td>{s.start}</td>
                <td><Link to={`/seminars/${s.id}`}>{s.title}</Link></td>
                <td>{s.room}</td>
                <td>{s.places}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </main>
  );
}
