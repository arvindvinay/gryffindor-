import { StyleSheet, View } from 'react-native';

import { BarChart, Hypnogram, Legend } from '@/components/charts';
import { DataGate, DayHeader } from '@/components/gate';
import { Ring } from '@/components/ring';
import { Bar, Card, Muted, Screen, SectionTitle, Stat } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { hoursMinutes, shortDay } from '@/lib/format';
import { useHealthData } from '@/state/health-data';

export default function SleepScreen() {
  return (
    <Screen>
      <DayHeader eyebrow="Sleep" />
      <DataGate>
        <SleepContent />
      </DataGate>
    </Screen>
  );
}

function SleepContent() {
  const { day, reports, daysBack } = useHealthData();
  const theme = useTheme();
  if (!day) return null;
  const night = day.night;
  const need = day.sleepNeed;
  const week = reports.slice(0, reports.length - daysBack).slice(-7);

  if (!night) {
    return (
      <Card>
        <SectionTitle>No sleep recorded</SectionTitle>
        <Muted>Wear your watch or ring to bed, or check that its app writes sleep to your health store.</Muted>
      </Card>
    );
  }

  return (
    <>
      <Card>
        <View style={styles.top}>
          <Ring
            label="Sleep score"
            value={String(day.sleep?.score ?? '—')}
            progress={(day.sleep?.score ?? 0) / 100}
            color={theme.sleep}
            size={120}
          />
          <View style={styles.topStats}>
            <Stat label="Asleep" value={hoursMinutes(night.asleepMin)} />
            <Stat label="Needed" value={hoursMinutes(need.totalMin)} />
            <Stat label="Efficiency" value={`${Math.round(night.efficiency * 100)}%`} />
          </View>
        </View>
        <Muted>Recorded by {night.source}</Muted>
      </Card>

      {night.hasStages ? (
        <Card>
          <SectionTitle>Stages</SectionTitle>
          <Hypnogram night={night} />
          <View style={styles.row}>
            <Stat label="Deep" value={hoursMinutes(night.deepMin)} />
            <Stat label="REM" value={hoursMinutes(night.remMin)} />
            <Stat label="Light" value={hoursMinutes(night.lightMin)} />
            <Stat label="Awake" value={hoursMinutes(night.awakeMin)} />
          </View>
        </Card>
      ) : null}

      <Card>
        <SectionTitle>What shaped your score</SectionTitle>
        {day.sleep?.contributors.map((c) => (
          <View key={c.key} style={{ gap: 6 }}>
            <View style={styles.between}>
              <Muted style={{ color: theme.text, fontWeight: '600' }}>{c.label}</Muted>
              <Muted>{c.detail}</Muted>
            </View>
            <Bar value={c.score} max={100} color={c.score >= 70 ? theme.sleep : c.score >= 40 ? theme.recovery.moderate : theme.recovery.low} />
          </View>
        ))}
      </Card>

      <Card>
        <SectionTitle>Tonight’s sleep need</SectionTitle>
        <View style={styles.between}>
          <Muted>Baseline</Muted>
          <Muted>{hoursMinutes(need.baseMin)}</Muted>
        </View>
        <View style={styles.between}>
          <Muted>Extra for yesterday’s strain</Muted>
          <Muted>+{Math.round(need.strainMin)}m</Muted>
        </View>
        <View style={styles.between}>
          <Muted>Paying back sleep debt</Muted>
          <Muted>+{Math.round(need.debtMin)}m</Muted>
        </View>
        {need.napCreditMin > 0 ? (
          <View style={styles.between}>
            <Muted>Naps already taken</Muted>
            <Muted>−{Math.round(need.napCreditMin)}m</Muted>
          </View>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>Last 7 nights</SectionTitle>
        <BarChart
          max={11 * 60}
          color={theme.sleep}
          data={week.map((r) => ({ label: shortDay(r.dayStart), value: r.night?.asleepMin, marker: r.sleepNeed.totalMin }))}
        />
        <Legend
          items={[
            { label: 'Asleep', color: theme.sleep },
            { label: 'Needed', color: theme.text },
          ]}
        />
      </Card>
    </>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  topStats: { flex: 1, gap: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
});
