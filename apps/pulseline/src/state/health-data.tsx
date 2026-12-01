import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { computeHistory, type DayReport } from '@/engine/daily';
import { addDays, startOfDay } from '@/engine/math';
import { listSources } from '@/engine/sources';
import { demoSource } from '@/health/demo-source';
import { googleHealthSource } from '@/health/google-source';
import { mergeSnapshots } from '@/health/merge';
import { getHealthSource } from '@/health/source';
import type { HealthSource } from '@/health/source.types';
import { DEFAULT_PROFILE, type HealthSnapshot, type HrvMethod, type Profile } from '@/health/types';

/** Days of history to read: 60 for baselines plus a month of trends. */
const HISTORY_DAYS = 90;
const SETTINGS_KEY = 'pulseline.settings.v1';

export interface Settings {
  profile: Profile;
  hrvMethod: HrvMethod;
  /** The person connected the phone's health store (Apple Health / Health Connect). */
  connected: boolean;
  /** The person connected their Google account for the Google Health API. */
  googleHealth: boolean;
  /** Use generated data instead of real sources. */
  useDemo: boolean;
}

const DEFAULT_SETTINGS: Settings = {
  profile: DEFAULT_PROFILE,
  hrvMethod: 'rmssd',
  connected: false,
  googleHealth: false,
  useDemo: false,
};

export type Status = 'starting' | 'needs-connect' | 'unavailable' | 'loading' | 'ready' | 'error';

export interface GoogleHealthState {
  /** The build has a Google OAuth client, so sign-in can work. */
  configured: boolean;
  connected: boolean;
  account?: string;
  /** Data types Google refused or doesn't have for this account. */
  skipped: string[];
}

interface HealthData {
  status: Status;
  error?: string;
  /** The phone's own store (or demo data). */
  source: HealthSource;
  /** What's being read right now, e.g. "Apple Health + Google Health". */
  sourceLabel: string;
  /** Whether the phone's own store exists on this device. */
  deviceAvailable: boolean;
  google: GoogleHealthState;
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
  connectGoogle(): Promise<void>;
  disconnectGoogle(): Promise<void>;
  refresh(): Promise<void>;
  updateSettings(patch: Partial<Settings>): void;
}

const HealthDataContext = createContext<HealthData | null>(null);

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function HealthDataProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [status, setStatus] = useState<Status>('starting');
  const [error, setError] = useState<string>();
  const [snapshot, setSnapshot] = useState<{ data: HealthSnapshot; readAt: number }>();
  const [daysBackRaw, setDaysBackState] = useState(0);
  const [deviceAvailable, setDeviceAvailable] = useState(false);
  const [googleAccount, setGoogleAccount] = useState<string>();
  const [googleSkipped, setGoogleSkipped] = useState<string[]>([]);
  const deviceSource = useMemo(() => getHealthSource(), []);
  const useDemo = settings?.useDemo ?? false;
  const source = useDemo || deviceSource.platform === 'demo' ? demoSource : deviceSource;
  const connected = settings?.connected ?? false;
  const googleConnected = settings?.googleHealth ?? false;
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

  /**
   * Reads every connected source and merges them. Only source changes and
   * refreshes trigger this, never profile edits.
   */
  const load = useCallback(
    async (readDevice: boolean) => {
      const id = ++loadId.current;
      setStatus('loading');
      setError(undefined);
      try {
        const now = Date.now();
        const start = addDays(startOfDay(now), -HISTORY_DAYS);
        const parts: HealthSnapshot[] = [];
        let skipped: string[] = [];
        if (source.platform === 'demo') {
          parts.push(await source.read(start, now));
        } else {
          if (readDevice) parts.push(await source.read(start, now));
          if (googleConnected) {
            const google = await googleHealthSource.read(start, now);
            parts.push(google.snapshot);
            skipped = google.skipped;
          }
        }
        if (id !== loadId.current) return; // A newer load started; drop this one.
        setSnapshot({ data: mergeSnapshots(parts), readAt: now });
        setGoogleSkipped(skipped);
        setDaysBackState(0);
        setStatus('ready');
      } catch (e) {
        if (id !== loadId.current) return;
        setError(message(e));
        setStatus('error');
      }
    },
    [source, googleConnected],
  );

  // Decide what to show first, then read whenever a source or connection changes.
  useEffect(() => {
    if (!loaded) return;
    let cancelled = false;
    (async () => {
      if (source.platform === 'demo') return load(false);
      const available = await source.isAvailable().catch(() => false);
      if (cancelled) return;
      setDeviceAvailable(available);
      const readDevice = available && connected;
      if (readDevice || googleConnected) return load(readDevice);
      setStatus(available || googleHealthSource.isConfigured() ? 'needs-connect' : 'unavailable');
    })();
    return () => {
      cancelled = true;
    };
  }, [loaded, connected, googleConnected, source, load]);

  // Show which Google account is connected.
  useEffect(() => {
    if (googleConnected) googleHealthSource.account().then(setGoogleAccount, () => setGoogleAccount(undefined));
  }, [googleConnected]);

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
      setError(message(e));
      setStatus('error');
    }
  }, [source, updateSettings]);

  const connectGoogle = useCallback(async () => {
    try {
      if (await googleHealthSource.connect()) {
        updateSettings({ googleHealth: true, useDemo: false });
      } else {
        setError('Google Health access wasn’t granted. Sign in again and allow sleep, activity and health metrics.');
        setStatus('error');
      }
    } catch (e) {
      setError(`Google sign-in failed: ${message(e)}`);
      setStatus('error');
    }
  }, [updateSettings]);

  const disconnectGoogle = useCallback(async () => {
    await googleHealthSource.disconnect();
    updateSettings({ googleHealth: false });
  }, [updateSettings]);

  const refresh = useCallback(() => load(deviceAvailable && connected), [load, deviceAvailable, connected]);

  // Clamp on read too: a new, shorter history must not leave the selection past its end.
  const daysBack = Math.max(0, Math.min(daysBackRaw, reports.length - 1));
  const setDaysBack = useCallback(
    (n: number) => setDaysBackState(Math.max(0, Math.min(n, Math.max(0, reports.length - 1)))),
    [reports.length],
  );
  const day = reports[reports.length - 1 - daysBack];
  const updatedAt = snapshot?.readAt;

  const sourceLabel =
    source.platform === 'demo'
      ? source.label
      : [deviceAvailable && connected ? source.label : undefined, googleConnected ? googleHealthSource.label : undefined]
          .filter(Boolean)
          .join(' + ') || source.label;

  const google = useMemo<GoogleHealthState>(
    () => ({
      configured: googleHealthSource.isConfigured(),
      connected: googleConnected,
      account: googleConnected ? googleAccount : undefined,
      skipped: googleSkipped,
    }),
    [googleConnected, googleAccount, googleSkipped],
  );

  const value = useMemo<HealthData>(
    () => ({
      status,
      error,
      source,
      sourceLabel,
      deviceAvailable,
      google,
      reports,
      sources,
      settings: settings ?? DEFAULT_SETTINGS,
      updatedAt,
      daysBack,
      day,
      setDaysBack,
      connect,
      connectGoogle,
      disconnectGoogle,
      refresh,
      updateSettings,
    }),
    [
      status,
      error,
      source,
      sourceLabel,
      deviceAvailable,
      google,
      reports,
      sources,
      settings,
      updatedAt,
      daysBack,
      day,
      setDaysBack,
      connect,
      connectGoogle,
      disconnectGoogle,
      refresh,
      updateSettings,
    ],
  );

  return <HealthDataContext.Provider value={value}>{children}</HealthDataContext.Provider>;
}

export function useHealthData(): HealthData {
  const ctx = useContext(HealthDataContext);
  if (!ctx) throw new Error('useHealthData must be used inside HealthDataProvider');
  return ctx;
}
