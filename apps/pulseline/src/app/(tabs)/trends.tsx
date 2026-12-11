import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { DataGate } from '@/components/gate';
import { TrendChart } from '@/components/trend-chart';
import { Card, Muted, Screen, SectionTitle, Title } from '@/components/ui';
import { feelAgreement, tagImpacts } from '@/engine/insights';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';
import { METRICS, dateLabel, normalBand, type MetricKey } from '@/lib/metrics';
import { useHealthData } from '@/state/health-data';
import { useJournal } from '@/state/journal';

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

const SHOWN: MetricKey[] = ['recovery', 'hrv', 'restingHr', 'sleep', 'strain', 'respiratoryRate', 'stress'];

function TrendsContent() {
  const { reports } = useHealthData();
  const theme = useTheme();
  const from = Math.max(0, reports.length - 30);
  const days = reports.slice(from);
  const labels = days.map((r) => dateLabel(r.dayStart));

  return (
    <>
      <Insights />
      <Muted>The last 30 days. Drag across a chart to read any day. Shaded bands are your normal range, from the 60 days before each point.</Muted>
      {SHOWN.map((key) => {
        const m = METRICS[key];
        const values = days.map(m.pick);
        const latest = [...values].reverse().find((v) => v !== undefined);
        return (
          <Card key={key}>
            <SectionTitle
              right={
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${m.title} details`}
                  hitSlop={8}
                  onPress={() => {
                    haptic.light();
                    router.push({ pathname: '/metric/[key]', params: { key } });
                  }}>
                  <Text style={[styles.link, { color: theme.accent }]}>Details ›</Text>
                </Pressable>
              }>
              {m.title}
            </SectionTitle>
            <TrendChart
              values={values}
              labels={labels}
              color={m.color(theme, latest)}
              band={m.band ? normalBand(reports, m.pick, from) : undefined}
              min={m.range?.[0]}
              max={m.range?.[1]}
              format={(v) => `${m.format(v)}${m.unit && m.unit !== '%' ? ` ${m.unit}` : ''}`}
            />
          </Card>
        );
      })}
    </>
  );
}

/** What the check-ins reveal: which habits move next-morning recovery, and how well "feel" matches it. */
function Insights() {
  const { reports } = useHealthData();
  const { journal } = useJournal();
  const theme = useTheme();
  const impacts = tagImpacts(reports, journal).filter((i) => Math.abs(i.delta) >= 3);
  const agreement = feelAgreement(reports, journal);

  return (
    <Card>
      <SectionTitle>What affects your recovery</SectionTitle>
      {impacts.length === 0 ? (
        <Muted>
          Check in on the Today tab for a couple of weeks: log how you feel and things like alcohol, late caffeine or a stressful day.
          Pulseline then shows which ones actually change your next-morning recovery.
        </Muted>
      ) : (
        impacts.slice(0, 5).map((i) => {
          const good = i.delta > 0;
          const width = Math.min(100, (Math.abs(i.delta) / 30) * 100);
          return (
            <View key={i.tag} style={{ gap: 6 }} accessible accessibilityLabel={`${i.label}: next-morning recovery ${Math.round(Math.abs(i.delta))} points ${good ? 'higher' : 'lower'}, from ${i.nWith} days.`}>
              <View style={styles.between}>
                <Text style={[styles.tag, { color: theme.text }]}>{i.label}</Text>
                <Text style={[styles.delta, { color: good ? theme.recovery.high : theme.recovery.low }]}>
                  {good ? '+' : '−'}
                  {Math.round(Math.abs(i.delta))} recovery
                </Text>
              </View>
              <View style={[styles.track, { backgroundColor: theme.track }]}>
                <View style={{ width: `${width}%`, height: '100%', borderRadius: 4, backgroundColor: good ? theme.recovery.high : theme.recovery.low }} />
              </View>
              <Muted style={{ fontSize: 12 }}>
                Next morning averaged {Math.round(i.withAvg)}% after {i.nWith} days with it, {Math.round(i.withoutAvg)}% without.
              </Muted>
            </View>
          )
        })
      )}
      {agreement !== undefined ? (
        <Muted>
          {agreement > 0.5
            ? 'How you say you feel lines up closely with your recovery score.'
            : agreement > 0.2
              ? 'How you feel loosely follows your recovery score.'
              : 'How you feel and your recovery score often disagree. Trust your body too; the score is one signal.'}
        </Muted>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  link: { fontSize: 15, fontWeight: '700' },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  tag: { fontSize: 15, fontWeight: '700' },
  delta: { fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
});
