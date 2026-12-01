import { demoSource } from './demo-source';
import type { HealthSource } from './source.types';

/**
 * Web and any platform without a health store use demo data.
 * iOS loads `source.ios.ts` (Apple Health) and Android `source.android.ts`
 * (Health Connect) instead; Metro picks the file by platform extension.
 */
export function getHealthSource(): HealthSource {
  return demoSource;
}
