import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { computeHistory, type DayReport } from '@/engine/daily';
import { addDays, startOfDay } from '@/engine/math';
import { listSources } from '@/engine/sources';
import { demoSource } from '@/health/demo-source';
import { getHealthSource } from '@/health/source';
import type { HealthSource } from '@/health/source.types';
import { DEFAULT_PROFILE, type HealthSnapshot, type HrvMethod, type Profile } from '@/health/types';

/** Days of history to read: 60 for baselines plus a month of trends. */
const HISTORY_DAYS = 90;
const SETTINGS_KEY = 'pulseline.settings.v1';

export interface Settings {
  profile: Profile;
  hrvMethod: HrvMethod;
  /** The person tapped "Connect" at least once on this device. */
  connected: boolean;
  /** Use generated data instead of the device's health store. */
  useDemo: boolean;
}

const DEFAULT_SETTINGS: Settings = {
  profile: DEFAULT_PROFILE,
  hrvMethod: 'rmssd',
  connected: false,
  useDemo: false,
};

export type Status = 'starting' | 'needs-connect' | 'unavailable' | 'loading' | 'ready' | 'error';

interface HealthData {
  status: Status;
  error?: string;
  source: HealthSource;
  reports: DayReport[];
  /** Every app or device that wrote data, for the source-priority list. */
  sources: string[];
  settings: Settings;
  updatedAt?: number;
  /** Days back from the latest day: 0 = today. Shared by every tab. */
  daysBack: number;
  /** The report for the selected day. */
  day?: DayReport;
  setDaysBack(n: number): void;
  connect(): Promise<void>;
  refresh(): Promise<void>;
  updateSettings(patch: Partial<Settings>): void;
}

const HealthDataContext = createContext<HealthData | null>(null);

export function HealthDataProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [status, setStatus] = useState<Status>('starting');
  const [error, setError] = useState<string>();
  const [snapshot, setSnapshot] = useState<{ data: HealthSnapshot; readAt: number }>();
  const [daysBackRaw, setDaysBackState] = useState(0);
  const deviceSource = useMemo(() => getHealthSource(), []);
  const source = settings?.useDemo ? demoSource : deviceSource;
  const connected = settings?.connected ?? false;
  const loaded = settings !== null;
  const loadId = useRef(0);

  // Load saved settings once.
  useEffect(() => {
    AsyncStorage.getItem(SETTINGS_KEY)
      .then((raw) => {
        const saved = raw ? (JSON.parse(raw) as Partial<Settings>) : {};
        setSettings({ ...DEFAULT_SETTINGS, ...saved, profile: { ...DEFAULT_PROFILE, ...saved.profile } });
      })
      .catch(() => setSettings(DEFAULT_SETTINGS));
  }, []);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => {
      const next = { ...(current ?? DEFAULT_SETTINGS), ...patch };
      AsyncStorage.setItem(SETTINGS_KEY, JSON.stringify(next)).catch(() => {});
      return next;
    });
  }, []);

  /** Reads the health store. Only the source and refreshes trigger this, never profile edits. */
  const load = useCallback(async () => {
    const id = ++loadId.current;
    setStatus('loading');
    setError(undefined);
    try {
      const now = Date.now();
      const data = await source.read(addDays(startOfDay(now), -HISTORY_DAYS), now);
      if (id !== loadId.current) return; // A newer load started; drop this one.
      setSnapshot({ data, readAt: now });
      setDaysBackState(0);
      setStatus('ready');
    } catch (e) {
      if (id !== loadId.current) return;
      setError(e instanceof Error ? e.message : String(e));
      setStatus('error');
    }
  }, [source]);

  // Decide what to show first, then read whenever the source or connection changes.
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    (async () => {
      if (source.platform === 'demo') return load();
      if (!(await source.isAvailable())) return !cancelled && setStatus('unavailable');
      if (!connected) return !cancelled && setStatus('needs-connect');
      return load();
    })();
    return () => {
      cancelled = true;
    };
  }, [loaded, connected, source, load]);

  // Scoring is pure and fast (~70 ms for 90 days), so profile changes just re-score.
  const profile = settings?.profile ?? DEFAULT_PROFILE;
  const hrvMethod = settings?.hrvMethod ?? 'rmssd';
  const reports = useMemo(
    () => (snapshot ? computeHistory(snapshot.data, profile, { hrvMethod, now: snapshot.readAt }) : []),
    [snapshot, profile, hrvMethod],
  );
  const sources = useMemo(
    () => (snapshot ? listSources([...snapshot.data.sleep, ...snapshot.data.heartRate, ...snapshot.data.workouts]) : []),
    [snapshot],
  );

  const connect = useCallback(async () => {
    try {
      if (await source.requestAccess()) {
        updateSettings({ connected: true, useDemo: false });
      } else {
        setError('No health data access was granted. Allow access in the permission screen, then try again.');
        setStatus('error');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus('error');
    }
  }, [source, updateSettings]);

  // Clamp on read too: a new, shorter history must not leave the selection past its end.
  const daysBack = Math.max(0, Math.min(daysBackRaw, reports.length - 1));
  const setDaysBack = useCallback(
    (n: number) => setDaysBackState(Math.max(0, Math.min(n, Math.max(0, reports.length - 1)))),
    [reports.length],
  );
  const day = reports[reports.length - 1 - daysBack];
  const updatedAt = snapshot?.readAt;

  const value = useMemo<HealthData>(
    () => ({
      status,
      error,
      source,
      reports,
      sources,
      settings: settings ?? DEFAULT_SETTINGS,
      updatedAt,
      daysBack,
      day,
      setDaysBack,
      connect,
      refresh: load,
      updateSettings,
    }),
    [status, error, source, reports, sources, settings, updatedAt, daysBack, day, setDaysBack, connect, load, updateSettings],
  );

  return <HealthDataContext.Provider value={value}>{children}</HealthDataContext.Provider>;
}

export function useHealthData(): HealthData {
  const ctx = useContext(HealthDataContext);
  if (!ctx) throw new Error('useHealthData must be used inside HealthDataProvider');
  return ctx;
}
