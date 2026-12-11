import { router } from 'expo-router';
import { RefreshControl, StyleSheet, Text, View } from 'react-native';

import { Legend, StressStrip } from '@/components/charts';
import { DataGate, DayHeader } from '@/components/gate';
import { Ring } from '@/components/ring';
import { SwipeDays } from '@/components/day-strip';
import { Bar, Body, Card, Muted, PressableCard, Screen, SectionTitle, Stat, Tappable } from '@/components/ui';
import { useTheme } from '@/hooks/use-theme';
import { recoveryColor, recoveryInsight, round, signed, vsNormal } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import type { MetricKey } from '@/lib/metrics';
import { useHealthData } from '@/state/health-data';

export default function TodayScreen() {
  const { status, refresh } = useHealthData();
  return (
    <Screen refreshControl={<RefreshControl refreshing={status === 'loading'} onRefresh={refresh} />}>
      <DayHeader eyebrow="Overview" />
      <DataGate>
        <TodayContent />
      </DataGate>
    </Screen>
  );
}

const WORKOUT_LABEL: Record<string, string> = {
  run: 'Run',
  walk: 'Walk',
  cycle: 'Ride',
  swim: 'Swim',
  strength: 'Strength',
  hiit: 'HIIT',
  yoga: 'Yoga',
  sport: 'Sport',
  other: 'Workout',
};

function TodayContent() {
  const { day, reports, daysBack } = useHealthData();
  const theme = useTheme();
  if (!day) return null;
  const recovery = day.recovery;
  const factor = (key: string) => recovery?.factors.find((f) => f.key === key);
  const hrv = factor('hrv');
  const rhr = factor('restingHr');
  const resp = factor('respiratoryRate');
  const oxygen = factor('oxygen');
  const prior = reports.slice(0, reports.length - daysBack);
  const recent = prior.slice(-31, -1);
  const usualSteps = recent.length ? recent.reduce((t, r) => t + r.steps, 0) / recent.length : undefined;

  const open = (key: MetricKey) => {
    haptic.light();
    router.push({ pathname: '/metric/[key]', params: { key } });
  };

  return (
    <SwipeDays>
      <Card>
        <View style={styles.rings}>
          <Tappable label={`Recovery ${recovery?.score ?? 'unknown'}`} hint="Shows what moved it" onPress={() => open('recovery')}>
            <Ring
              label="Recovery"
              value={recovery ? String(recovery.score) : '—'}
              unit={recovery ? '%' : undefined}
              progress={(recovery?.score ?? 0) / 100}
              color={recoveryColor(theme, recovery?.score)}
            />
          </Tappable>
          <Tappable label={`Sleep ${day.sleep?.score ?? 'unknown'}`} hint="Shows what shaped it" onPress={() => open('sleep')}>
            <Ring
              label="Sleep"
              value={day.sleep ? String(day.sleep.score) : '—'}
              progress={(day.sleep?.score ?? 0) / 100}
              color={theme.sleep}
            />
          </Tappable>
          <Tappable label={`Strain ${round(day.strain.score)}`} hint="Shows where it came from" onPress={() => open('strain')}>
            <Ring label="Strain" value={round(day.strain.score)} progress={day.strain.score / 100} color={theme.strain} />
          </Tappable>
        </View>
        <Body>{recoveryInsight(recovery)}</Body>
        <Muted style={{ fontSize: 12 }}>Tap a ring to see what moved it · swipe to change day</Muted>
      </Card>

      <PressableCard onPress={() => router.navigate('/strain')} accessibilityHint="Opens strain details">
        <SectionTitle right={<Muted>Target {day.strainTarget.low}–{day.strainTarget.high}</Muted>}>Strain target</SectionTitle>
        <Bar value={day.strain.score} max={100} color={theme.strain} band={[day.strainTarget.low, day.strainTarget.high]} height={12} />
        <Muted>
          {day.strain.score < day.strainTarget.low
            ? `${Math.round(day.strainTarget.low - day.strain.score)} more to reach today's target.`
            : day.strain.score > day.strainTarget.high
              ? 'Past your target. Extra strain today will cost you tomorrow.'
              : 'In your target range. Nicely judged.'}
        </Muted>
      </PressableCard>

      <Card>
        <SectionTitle right={<Muted>last night · tap for trend</Muted>}>Vitals</SectionTitle>
        <View style={styles.grid}>
          <Stat
            label={`HRV ${day.vitals.hrvMethod === 'sdnn' ? '(SDNN)' : ''}`}
            value={round(day.vitals.hrvMs)}
            unit="ms"
            {...vsNormal(day.vitals.hrvMs, hrv?.baseline, true)}
            onPress={() => open('hrv')}
          />
          <Stat label="Resting HR" value={round(day.vitals.restingHr)} unit="bpm" {...vsNormal(day.vitals.restingHr, rhr?.baseline, false)} onPress={() => open('restingHr')} />
          <Stat
            label="Breathing"
            value={round(day.vitals.respiratoryRate, 1)}
            unit="/min"
            {...vsNormal(day.vitals.respiratoryRate, resp?.baseline, false)}
            onPress={() => open('respiratoryRate')}
          />
          <Stat label="Blood O₂" value={round(day.vitals.oxygenSaturation)} unit="%" {...vsNormal(day.vitals.oxygenSaturation, oxygen?.baseline, true)} onPress={() => open('oxygen')} />
          <Stat
            label="Temperature"
            value={signed(day.vitals.temperatureDeviation)}
            unit="°C"
            note={day.vitals.temperatureDeviation === undefined ? undefined : 'vs your normal'}
            tone={Math.abs(day.vitals.temperatureDeviation ?? 0) > 0.5 ? 'bad' : 'neutral'}
            onPress={() => open('temperature')}
          />
          <Stat
            label="Steps"
            value={day.steps.toLocaleString()}
            {...(daysBack === 0 ? { note: 'so far today', tone: 'neutral' as const } : vsNormal(day.steps, usualSteps, true))}
            onPress={() => open('steps')}
          />
        </View>
      </Card>

      <PressableCard onPress={() => open('stress')} accessibilityRole="button" accessibilityHint="Shows your stress trend">
        <SectionTitle right={<Muted>{day.stress.score === undefined ? '' : `${day.stress.score} / 100`}</Muted>}>Stress</SectionTitle>
        {day.stress.blocks.length ? (
          <>
            <StressStrip blocks={day.stress.blocks} />
            <Legend
              items={[
                { label: 'Calm', color: theme.track },
                { label: 'Stressed', color: theme.stress },
                { label: 'Active', color: theme.strain },
              ]}
            />
            <Muted>
              {day.stress.highMinutes > 0
                ? `${day.stress.highMinutes} minutes of high stress — heart rate raised while you were still.`
                : 'No high-stress stretches. Raised heart rate came from moving, not from sitting still.'}
            </Muted>
          </>
        ) : (
          <Muted>No daytime heart-rate readings yet.</Muted>
        )}
      </PressableCard>

      {day.workouts.length ? (
        <Card>
          <SectionTitle>Workouts</SectionTitle>
          {day.workouts.map((w) => (
            <View key={w.id} style={styles.workout}>
              <Text style={[styles.workoutName, { color: theme.text }]}>{WORKOUT_LABEL[w.kind]}</Text>
              <Muted>
                {Math.round((w.end - w.start) / 60000)} min
                {w.energyKcal ? ` · ${Math.round(w.energyKcal)} kcal` : ''} · {w.source}
              </Muted>
            </View>
          ))}
        </Card>
      ) : null}
    </SwipeDays>
  );
}

const styles = StyleSheet.create({
  rings: { flexDirection: 'row', justifyContent: 'space-around', flexWrap: 'wrap', rowGap: 16 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18, columnGap: 12 },
  workout: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  workoutName: { fontSize: 16, fontWeight: '700' },
});
