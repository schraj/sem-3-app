import type { Config } from '@react-router/dev/config';

// Framework mode, rendered on the server and hydrated in the browser (DR-01). React Router's own check of an action's
// Origin stays on as the second layer of DR-12: with no `allowedActionOrigins`, it accepts only the origin of the
// request's URL, which server/site-request.ts makes the configured site address for every request. React Router checks only the
// actions of routes that render a page: a route with an action and no component (sign-out) has the first layer alone,
// the application's own check of Origin before any route runs.
export default { ssr: true, appDirectory: 'app', buildDirectory: 'build' } satisfies Config;
