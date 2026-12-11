import { ConfigError } from '../config.ts';
import { errorSummary } from '../errors.ts';

export class UsageError extends Error {}

/**
 * Runs a command's body; a refusal prints its reason (never a configuration value) and exits 1. Anything else exits 2
 * and is logged by its name and code only (S18): its message can carry a value.
 */
export async function runCommand(body: () => Promise<void>): Promise<void> {
  try {
    await body();
  } catch (e) {
    if (e instanceof ConfigError || e instanceof UsageError) {
      console.error(e.message);
      process.exitCode = 1;
    } else {
      console.error(`failed: ${errorSummary(e)}`);
      process.exitCode = 2;
    }
  }
}
