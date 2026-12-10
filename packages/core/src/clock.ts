// The one source of the current instant (statement S4). A request or a command reads it once and passes the instant
// on; no rule or query reads the system clock or the database's clock. Tests pass a fixed clock.
export type Clock = () => Temporal.Instant;

export const systemClock: Clock = () => Temporal.Now.instant();

export const fixedClock = (at: Temporal.Instant | string): Clock => {
  const instant = typeof at === 'string' ? Temporal.Instant.from(at) : at;
  return () => instant;
};
