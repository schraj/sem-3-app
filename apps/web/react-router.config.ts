import type { Config } from '@react-router/dev/config';

// Framework mode, rendered on the server and hydrated in the browser (DR-01).
export default { ssr: true, appDirectory: 'app', buildDirectory: 'build' } satisfies Config;
