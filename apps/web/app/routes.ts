import { type RouteConfig, index } from '@react-router/dev/routes';

// The route table, configured here rather than from file names (design §4).
export default [index('routes/list.tsx')] satisfies RouteConfig;
