import { generateDemoSnapshot } from './demo';
import type { HealthSource } from './source.types';

/** Realistic generated data, for the web preview, simulators and trying the app out. */
export const demoSource: HealthSource = {
  platform: 'demo',
  label: 'Demo data',
  isAvailable: async () => true,
  requestAccess: async () => true,
  read: async (_start, end) => generateDemoSnapshot(end, 90),
};
