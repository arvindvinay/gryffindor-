import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { TrendChart } from '@/components/trend-chart';
import { Bar, Body, Card, Muted, SectionTitle } from '@/components/ui';
import type { DayReport } from '@/engine/daily';
import { mean } from '@/engine/math';
import { ZONES } from '@/engine/strain';
import { useTheme } from '@/hooks/use-theme';
import { dayTitle, vsNormal } from '@/lib/format';
import { METRICS, dateLabel, isMetricKey, normalBand, type Metric } from '@/lib/metrics';
import { useHealthData } from '@/state/health-data';

/** Detail sheet for one score or vital: what moved it, its trend, and how it's worked out. */
export default function MetricSheet() {
  const { key } = useLocalSearchParams<{ key: string }>();
  const { reports, daysBack, day } = useHealthData();
  const theme = useTheme();
  if (!isMetricKey(key) || !day) {
    return (
      <View style={[styles.page, { backgroundColor: theme.background }]}>
        <Muted>Nothing to show.</Muted>
      </View>
    );
  }
  const metric = METRICS[key];
  const end = reports.length - daysBack;
  const from = Math.max(0, end - 30);
  const window = reports.slice(from, end);
  const values = window.map(metric.pick);
  const value = metric.pick(day);
  const band = metric.band ? normalBand(reports, metric.pick, from).slice(0, window.length) : undefined;
  const normal = band?.[band.length - 1];
  const normalMid = normal ? (normal[0] + normal[1]) / 2 : undefined;
  const defined = values.filter((v): v is number => v !== undefined);

  return (
    <ScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={styles.page}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>{dayTitle(day, daysBack)}</Text>
          <Text style={[styles.title, { color: theme.text }]}>{metric.title}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={() => router.back()} hitSlop={10} style={[styles.close, { backgroundColor: theme.track }]}>
          <Text style={{ color: theme.text, fontSize: 16, fontWeight: '700' }}>✕</Text>
        </Pressable>
      </View>

      <View style={styles.hero}>
        <Text style={[styles.big, { color: metric.color(theme, value) }]}>
          {value === undefined ? '—' : metric.format(value)}
          {metric.unit && metric.unit !== '%' && value !== undefined ? <Text style={[styles.unit, { color: theme.textSecondary }]}> {metric.unit}</Text> : null}
        </Text>
        {metric.higherIsBetter !== undefined ? <Note {...vsNormal(value, normalMid, metric.higherIsBetter)} /> : null}
      </View>
      <Body>{metric.what}</Body>

      <Breakdown metric={metric} day={day} />

      <Card>
        <SectionTitle>Last 30 days</SectionTitle>
        <TrendChart
          values={values}
          labels={window.map((r) => dateLabel(r.dayStart))}
          color={metric.color(theme, value)}
          band={band}
          min={metric.range?.[0]}
          max={metric.range?.[1]}
          format={(v) => `${metric.format(v)}${metric.unit && metric.unit !== '%' ? ` ${metric.unit}` : ''}`}
        />
        {defined.length ? (
          <View style={styles.stats}>
            <Stat label="Average" value={metric.format(mean(defined)!)} />
            <Stat label="Highest" value={metric.format(Math.max(...defined))} />
            <Stat label="Lowest" value={metric.format(Math.min(...defined))} />
          </View>
        ) : null}
      </Card>

      <Card>
        <SectionTitle>How it’s worked out</SectionTitle>
        <Muted>{metric.how}</Muted>
      </Card>
    </ScrollView>
  );
}

function Note({ note, tone }: { note?: string; tone?: 'good' | 'bad' | 'neutral' }) {
  const theme = useTheme();
  if (!note) return null;
  const color = tone === 'good' ? theme.recovery.high : tone === 'bad' ? theme.recovery.low : theme.textSecondary;
  return <Text style={[styles.note, { color }]}>{note}</Text>;
}

function Stat({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={{ flex: 1 }}>
      <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.statValue, { color: theme.text }]}>{value}</Text>
    </View>
  );
}

/** What moved today's number: recovery factors, sleep contributors or strain zones. */
function Breakdown({ metric, day }: { metric: Metric; day: DayReport }) {
  const theme = useTheme();
  if (metric.key === 'recovery' && day.recovery) {
    return (
      <Card>
        <SectionTitle>What moved it today</SectionTitle>
        {day.recovery.calibrating ? <Muted>Still learning your normal; these firm up after about two weeks.</Muted> : null}
        {[...day.recovery.factors]
          .sort((a, b) => b.weight - a.weight)
          .map((f) => (
            <Diverging
              key={f.key}
              label={f.label}
              z={f.z}
              detail={
                f.key === 'sleep'
                  ? `sleep score ${Math.round(f.value)}`
                  : f.baseline !== undefined
                    ? `${round1(f.value)} vs ${round1(f.baseline)} normal`
                    : undefined
              }
            />
          ))}
        <Muted style={{ fontSize: 12 }}>Bars to the right helped your score; bars to the left pulled it down.</Muted>
      </Card>
    );
  }
  if (metric.key === 'sleep' && day.sleep) {
    return (
      <Card>
        <SectionTitle>What shaped it</SectionTitle>
        {day.sleep.contributors.map((c) => (
          <View key={c.key} style={{ gap: 6 }}>
            <View style={styles.between}>
              <Text style={[styles.rowLabel, { color: theme.text }]}>{c.label}</Text>
              <Muted style={{ fontSize: 13 }}>{c.detail}</Muted>
            </View>
            <Bar value={c.score} max={100} color={c.score >= 70 ? theme.sleep : c.score >= 40 ? theme.recovery.moderate : theme.recovery.low} />
          </View>
        ))}
      </Card>
    );
  }
  if (metric.key === 'strain') {
    const zoneMax = Math.max(20, ...day.strain.zoneMinutes);
    return (
      <Card>
        <SectionTitle right={<Muted>target {day.strainTarget.low}–{day.strainTarget.high}</Muted>}>Where it came from</SectionTitle>
        {ZONES.map((z, i) => (
          <View key={z.key} style={{ gap: 6 }}>
            <View style={styles.between}>
              <Text style={[styles.rowLabel, { color: theme.text }]}>{z.label}</Text>
              <Muted style={{ fontSize: 13 }}>{Math.round(day.strain.zoneMinutes[i])} min</Muted>
            </View>
            <Bar value={day.strain.zoneMinutes[i]} max={zoneMax} color={theme.strain} />
          </View>
        ))}
      </Card>
    );
  }
  return null;
}

const round1 = (v: number) => (Math.abs(v) >= 20 ? Math.round(v) : Math.round(v * 10) / 10);

/** A bar that grows right (better than normal) or left (worse) from the middle. */
function Diverging({ label, z, detail }: { label: string; z: number; detail?: string }) {
  const theme = useTheme();
  const pct = Math.min(1, Math.abs(z) / 2.5) * 50;
  const color = z >= 0 ? theme.recovery.high : theme.recovery.low;
  const words = Math.abs(z) < 0.3 ? 'normal' : `${z > 0 ? 'better' : 'worse'} than normal`;
  return (
    <View style={{ gap: 6 }} accessible accessibilityLabel={`${label}: ${words}. ${detail ?? ''}`}>
      <View style={styles.between}>
        <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
        <Muted style={{ fontSize: 13 }}>{detail ?? words}</Muted>
      </View>
      <View style={[styles.track, { backgroundColor: theme.track }]}>
        <View style={[styles.mid, { backgroundColor: theme.textSecondary }]} />
        <View
          style={{
            position: 'absolute',
            top: 0,
            bottom: 0,
            borderRadius: 4,
            backgroundColor: color,
            left: z >= 0 ? '50%' : `${50 - pct}%`,
            width: `${Math.max(pct, 1)}%`,
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, paddingBottom: 48, gap: 16 },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  eyebrow: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.4 },
  close: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  hero: { flexDirection: 'row', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' },
  big: { fontSize: 52, fontWeight: '800', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  unit: { fontSize: 18, fontWeight: '600' },
  note: { fontSize: 15, fontWeight: '700' },
  stats: { flexDirection: 'row', gap: 12, marginTop: 4 },
  statLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  statValue: { fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  rowLabel: { fontSize: 15, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  mid: { position: 'absolute', left: '50%', top: 0, bottom: 0, width: 1, opacity: 0.5 },
});
