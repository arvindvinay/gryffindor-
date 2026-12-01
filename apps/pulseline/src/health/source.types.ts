import type { HealthSnapshot, Platform } from './types';

/** What every health store adapter provides. */
export interface HealthSource {
  platform: Platform;
  /** Name shown to the person, e.g. "Apple Health". */
  label: string;
  /** False on devices without the store (e.g. Health Connect not installed). */
  isAvailable(): Promise<boolean>;
  /** Shows the system permission screen. Resolves true when it was shown or already granted. */
  requestAccess(): Promise<boolean>;
  /** Reads everything needed for scoring between two times (epoch ms). */
  read(start: number, end: number): Promise<HealthSnapshot>;
  /** Opens the store's own settings so the person can change permissions. */
  openSettings?(): void;
}
