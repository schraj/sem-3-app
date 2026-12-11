import { type RouteConfig, index, route } from '@react-router/dev/routes';

// The route table, configured here rather than from file names (design §4).
export default [
  index('routes/list.tsx'),
  route('sign-in', 'routes/sign-in.tsx'),
  route('sign-out', 'routes/sign-out.ts'),
  route('seminars/:id', 'routes/booking.tsx'),
  route('cancel/:token?', 'routes/cancel.tsx'),
  route('*', 'routes/not-found.tsx'),
] satisfies RouteConfig;
