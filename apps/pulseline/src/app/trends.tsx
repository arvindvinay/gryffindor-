import { StyleSheet, Text, View } from 'react-native';

import { LineChart } from '@/components/charts';
import { DataGate } from '@/components/gate';
import { Card, Muted, Screen, SectionTitle, Title } from '@/components/ui';
import type { DayReport } from '@/engine/daily';
import { mean, stdDev } from '@/engine/math';
import { useTheme } from '@/hooks/use-theme';
import { round } from '@/lib/format';
import { useHealthData } from '@/state/health-data';

export default function TrendsScreen() {
  return (
    <Screen>
      <Title>Trends</Title>
      <DataGate>
        <TrendsContent />
      </DataGate>
    </Screen>
  );
}

/** Rolling ±1 SD band over the previous 60 days, drawn behind each line. */
function normalBand(all: DayReport[], pick: (r: DayReport) => number | undefined, from: number) {
  return all.slice(from).map((_, i) => {
    const window = all
      .slice(Math.max(0, from + i - 60), from + i)
      .map(pick)
      .filter((v): v is number => v !== undefined);
    const m = mean(window);
    const sd = stdDev(window);
    return m === undefined || sd === undefined || window.length < 7 ? undefined : ([m - sd, m + sd] as const);
  });
}

function TrendsContent() {
  const { reports } = useHealthData();
  const theme = useTheme();
  const from = Math.max(0, reports.length - 30);
  const days = reports.slice(from);
  const series: {
    title: string;
    unit: string;
    color: string;
    pick: (r: DayReport) => number | undefined;
    band?: boolean;
    digits?: number;
    range?: [number, number];
  }[] = [
    { title: 'Recovery', unit: '%', color: theme.recovery.high, pick: (r) => r.recovery?.score, range: [0, 100] },
    { title: 'HRV', unit: 'ms', color: theme.accent, pick: (r) => r.vitals.hrvMs, band: true },
    { title: 'Resting heart rate', unit: 'bpm', color: theme.recovery.low, pick: (r) => r.vitals.restingHr, band: true },
    { title: 'Sleep score', unit: '', color: theme.sleep, pick: (r) => r.sleep?.score, range: [0, 100] },
    { title: 'Strain', unit: '', color: theme.strain, pick: (r) => r.strain.score, range: [0, 100] },
    { title: 'Breathing rate', unit: '/min', color: theme.stress, pick: (r) => r.vitals.respiratoryRate, band: true, digits: 1 },
  ];

  return (
    <>
      <Muted>The last 30 days. Shaded bands show your normal range, worked out from the 60 days before each point.</Muted>
      {series.map((s) => {
        const values = days.map(s.pick);
        const latest = [...values].reverse().find((v) => v !== undefined);
        const avg = mean(values.filter((v): v is number => v !== undefined));
        return (
          <Card key={s.title}>
            <SectionTitle right={<Muted>30-day avg {round(avg, s.digits)}{s.unit}</Muted>}>{s.title}</SectionTitle>
            <View style={styles.latest}>
              <Text style={[styles.big, { color: theme.text }]}>{round(latest, s.digits)}</Text>
              <Muted>{s.unit} latest</Muted>
            </View>
            <LineChart
              values={values}
              color={s.color}
              band={s.band ? normalBand(reports, s.pick, from) : undefined}
              min={s.range?.[0]}
              max={s.range?.[1]}
            />
          </Card>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  latest: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  big: { fontSize: 28, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
