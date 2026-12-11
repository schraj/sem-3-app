import type { Config } from '@react-router/dev/config';

// Framework mode, rendered on the server and hydrated in the browser (DR-01). React Router's own check of an action's
// Origin stays on as the second layer of DR-12: with no `allowedActionOrigins`, it accepts only the origin of the
// request's URL, which server/site-request.ts makes the configured site address for every request.
export default { ssr: true, appDirectory: 'app', buildDirectory: 'build' } satisfies Config;
