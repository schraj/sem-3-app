// The core: every rule, use case, data access and mail of the application (DR-02, statement S1). The web layer and
// the commands import only from here.
export { loadServerConfig, loadDatabaseConfig, ConfigError, checkSiteUrl } from './config.ts';
export type { ServerConfig, DatabaseConfig, MailSecurity } from './config.ts';
export { systemClock, fixedClock } from './clock.ts';
export type { Clock } from './clock.ts';
export { createDatabase } from './db/index.ts';
export type { Database } from './db/index.ts';
export { migrateToLatest } from './db/migrate.ts';
export { NotAvailableError } from './errors.ts';
export { readSettings } from './use-cases/settings.ts';
export type { Settings } from './use-cases/settings.ts';
export { listSeminars } from './use-cases/list-seminars.ts';
export type { ListedSeminar } from './use-cases/list-seminars.ts';
export { shortDate, longDate } from './rules/dates.ts';
export type { Places } from './rules/places.ts';
export { normalEmail } from './rules/text.ts';
export { returnPath } from './rules/return-path.ts';
export { createHashChecks } from './hash-checks.ts';
export type { HashChecks } from './hash-checks.ts';
export { signIn } from './use-cases/sign-in.ts';
export type { SignInResult } from './use-cases/sign-in.ts';
export { startSession, resolveSession, endSession } from './use-cases/sessions.ts';
export type { SignedIn } from './use-cases/sessions.ts';
export { createMailer } from './mail/transport.ts';
export type { Mailer } from './mail/transport.ts';
export { openSeminar, book } from './use-cases/booking.ts';
export type { SeminarPage, SeminarShown, BookingOutcome } from './use-cases/booking.ts';
