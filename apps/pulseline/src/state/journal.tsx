import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import type { Journal, JournalEntry } from '@/engine/insights';
import { generateDemoJournal } from '@/health/demo-journal';
import { useHealthData } from '@/state/health-data';

const JOURNAL_KEY = 'pulseline.journal.v1';

interface JournalState {
  journal: Journal;
  entryFor(date: string): JournalEntry;
  setEntry(date: string, entry: JournalEntry): void;
}

const JournalContext = createContext<JournalState | null>(null);

/**
 * The daily check-in: how you felt and what you did. Real entries are kept
 * on the phone. In demo mode a matching history is generated so the
 * insights have something to show; edits there last until the app closes.
 */
export function JournalProvider({ children }: { children: ReactNode }) {
  const { source, reports } = useHealthData();
  const demo = source.platform === 'demo';
  const [saved, setSaved] = useState<Journal>({});
  const [demoEdits, setDemoEdits] = useState<Journal>({});

  useEffect(() => {
    AsyncStorage.getItem(JOURNAL_KEY)
      .then((raw) => setSaved(raw ? (JSON.parse(raw) as Journal) : {}))
      .catch(() => setSaved({}));
  }, []);

  const demoJournal = useMemo(() => (demo ? generateDemoJournal(reports) : {}), [demo, reports]);
  const journal = useMemo(() => (demo ? { ...demoJournal, ...demoEdits } : saved), [demo, demoJournal, demoEdits, saved]);

  const setEntry = useCallback(
    (date: string, entry: JournalEntry) => {
      if (demo) {
        setDemoEdits((j) => ({ ...j, [date]: entry }));
        return;
      }
      setSaved((j) => {
        const next = { ...j, [date]: entry };
        AsyncStorage.setItem(JOURNAL_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
    },
    [demo],
  );

  const value = useMemo<JournalState>(
    () => ({ journal, setEntry, entryFor: (date) => journal[date] ?? { tags: [] } }),
    [journal, setEntry],
  );
  return <JournalContext.Provider value={value}>{children}</JournalContext.Provider>;
}

export function useJournal(): JournalState {
  const ctx = useContext(JournalContext);
  if (!ctx) throw new Error('useJournal must be used inside JournalProvider');
  return ctx;
}
