/**
 * One data model for every health store.
 *
 * Apple Health (HealthKit) and Android Health Connect describe the same things
 * differently. Each adapter converts its store into this shape so the scoring
 * engine never needs to know where data came from. Times are epoch
 * milliseconds so the engine is plain, testable TypeScript.
 */

export type Platform = 'apple-health' | 'health-connect' | 'google-health' | 'demo';

/** A reading at one moment, e.g. a heart-rate or HRV measurement. */
export interface PointSample {
  time: number;
  value: number;
  /** App or device that wrote the sample, e.g. "Apple Watch" or "com.ouraring.oura". */
  source: string;
}

/** A quantity spread over an interval, e.g. steps or active calories. */
export interface IntervalSample {
  start: number;
  end: number;
  value: number;
  source: string;
}

export type SleepStage = 'awake' | 'light' | 'deep' | 'rem' | 'asleep' | 'inBed';

export interface SleepSegment {
  start: number;
  end: number;
  stage: SleepStage;
  source: string;
}

export type WorkoutKind =
  | 'run'
  | 'walk'
  | 'cycle'
  | 'swim'
  | 'strength'
  | 'hiit'
  | 'yoga'
  | 'sport'
  | 'other';

export interface Workout {
  id: string;
  start: number;
  end: number;
  kind: WorkoutKind;
  /** Kilocalories, when the source reports them. */
  energyKcal?: number;
  source: string;
}

export type HrvMethod = 'rmssd' | 'sdnn';

export interface HrvSample extends PointSample {
  /** HealthKit reports SDNN; Health Connect and beat-to-beat data give RMSSD. */
  method: HrvMethod;
}

export interface HealthSnapshot {
  platform: Platform;
  rangeStart: number;
  rangeEnd: number;
  sleep: SleepSegment[];
  /** Beats per minute. */
  heartRate: PointSample[];
  /** Milliseconds. */
  hrv: HrvSample[];
  /** Beats per minute, as calculated by the store (used only as a fallback). */
  restingHeartRate: PointSample[];
  /** Breaths per minute. */
  respiratoryRate: PointSample[];
  /** Percent, 0–100. */
  oxygenSaturation: PointSample[];
  /** Degrees Celsius above (+) or below (−) the wearer's normal. */
  temperatureDeviation: PointSample[];
  /** ml/kg/min. */
  vo2Max: PointSample[];
  workouts: Workout[];
  steps: IntervalSample[];
  activeEnergyKcal: IntervalSample[];
}

export interface Profile {
  /** Years. Used for maximum heart rate. */
  age: number;
  sex: 'female' | 'male' | 'unspecified';
  /** Hours of sleep the person aims for before adjustments. */
  baseSleepNeedHours: number;
  /** Highest-priority source first. Sources not listed rank after listed ones. */
  sourcePriority: string[];
}

export const DEFAULT_PROFILE: Profile = {
  age: 32,
  sex: 'unspecified',
  baseSleepNeedHours: 8,
  sourcePriority: [],
};

export function emptySnapshot(platform: Platform, rangeStart: number, rangeEnd: number): HealthSnapshot {
  return {
    platform,
    rangeStart,
    rangeEnd,
    sleep: [],
    heartRate: [],
    hrv: [],
    restingHeartRate: [],
    respiratoryRate: [],
    oxygenSaturation: [],
    temperatureDeviation: [],
    vo2Max: [],
    workouts: [],
    steps: [],
    activeEnergyKcal: [],
  };
}
