// The lockout after wrong passwords (DR-10; S-01.01.03, S-01.01.04, QR-01): the organisation's values, fixed here.
// An account is locked while its count of wrong passwords is at least WRONG_PASSWORDS_TO_LOCK and the last wrong
// password was less than LOCKOUT before now; the sign-in use case applies this in the one statement that records an
// attempt, so that the decision and what is recorded cannot be separated.

export const WRONG_PASSWORDS_TO_LOCK = 5;
export const LOCKOUT = Temporal.Duration.from({ minutes: 15 });

/** A last wrong password after this instant still keeps a full count locked at `now`. */
export function lockedAfter(now: Temporal.Instant): Temporal.Instant {
  return now.subtract(LOCKOUT);
}
