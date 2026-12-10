import { ConfigError } from '../config.ts';

export class UsageError extends Error {}

/** Runs a command's body; a refusal prints its reason (never a configuration value) and exits 1, anything else 2. */
export async function runCommand(body: () => Promise<void>): Promise<void> {
  try {
    await body();
  } catch (e) {
    if (e instanceof ConfigError || e instanceof UsageError) {
      console.error(e.message);
      process.exitCode = 1;
    } else {
      console.error(e instanceof Error ? `${e.name}: ${e.message}` : 'failed');
      process.exitCode = 2;
    }
  }
}
