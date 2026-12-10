import type { DriverClass } from './driver.ts';
import { LegacyDriver } from './legacy.ts';
import { NewDriver } from './new.ts';

/** Driver name (targets.json "driver") -> implementation. */
export const drivers: Record<string, DriverClass> = {
  legacy: LegacyDriver,
  new: NewDriver,
};
