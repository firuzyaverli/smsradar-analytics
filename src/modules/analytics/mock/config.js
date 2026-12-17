import { DEMO_REFERENCE_DATE, DEMO_START_DATE } from '../utils/datePresets'

export const DEMO_CONFIG = {
  seed: 20261130,
  // The data's version: raise it whenever the demo numbers change (the generator or its rules) —
  // Log cells Set from an older version are then marked as old data (user, 10.12.2026).
  version: 5, // 18.12.2026: a past day never changes when a new day comes
  from: DEMO_START_DATE,
  to: DEMO_REFERENCE_DATE,
  referenceDate: DEMO_REFERENCE_DATE,
  baseUsers: 3000,
}
