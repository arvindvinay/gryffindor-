import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Svg, { G, Line, Path, Rect } from 'react-native-svg';

import { useScrub } from '@/components/scrub';
import type { Night } from '@/engine/sleep';
import type { StressBlock } from '@/engine/stress';
import type { SleepSegment } from '@/health/types';
import { useTheme } from '@/hooks/use-theme';
import { haptic } from '@/lib/haptics';

/** Measures its own width so SVG charts fill the card at any screen size. */
function Sized({ height, children }: { height: number; children: (width: number) => ReactNode }) {
  const [width, setWidth] = useState(0);
  return (
    <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? children(width) : null}
    </View>
  );
}

export interface BarDatum {
  label: string;
  value?: number;
  color?: string;
  /** A tick drawn across the bar, e.g. the sleep need. */
  marker?: number;
}

export function BarChart({
  data,
  max,
  color,
  height = 120,
  selected,
  onSelect,
}: {
  data: BarDatum[];
  max: number;
  color: string;
  height?: number;
  /** Highlighted bar; the others are dimmed. */
  selected?: number;
  /** Makes each bar tappable, e.g. to jump to that day. */
  onSelect?: (index: number) => void;
}) {
  const theme = useTheme();
  const chartH = height - 18;
  return (
    <View accessible={!onSelect} accessibilityLabel={data.map((d) => `${d.label} ${d.value === undefined ? 'no data' : Math.round(d.value)}`).join(', ')}>
      <Sized height={chartH}>
        {(width) => {
          const gap = 6;
          const barW = Math.max(4, (width - gap * (data.length - 1)) / data.length);
          return (
            <Svg width={width} height={chartH}>
              {data.map((d, i) => {
                const x = i * (barW + gap);
                const h = d.value === undefined ? 0 : Math.max(3, (Math.min(d.value, max) / max) * chartH);
                return (
                  <G key={d.label + i}>
                    <Rect x={x} y={0} width={barW} height={chartH} rx={barW / 3} fill={theme.track} />
                    {h > 0 ? (
                      <Rect
                        x={x}
                        y={chartH - h}
                        width={barW}
                        height={h}
                        rx={barW / 3}
                        fill={d.color ?? color}
                        opacity={selected === undefined || selected === i ? 1 : 0.4}
                      />
                    ) : null}
                    {d.marker !== undefined ? (
                      <Rect x={x - 2} y={chartH - (Math.min(d.marker, max) / max) * chartH - 1} width={barW + 4} height={2.5} rx={1} fill={theme.text} opacity={0.65} />
                    ) : null}
                  </G>
                );
              })}
            </Svg>
          );
        }}
      </Sized>
      {onSelect ? (
        <View style={[StyleSheet.absoluteFill, styles.hitRow]}>
          {data.map((d, i) => (
            <Pressable
              key={d.label + i}
              style={{ flex: 1 }}
              accessibilityRole="button"
              accessibilityLabel={`${d.label}: ${d.value === undefined ? 'no data' : Math.round(d.value)}`}
              onPress={() => {
                haptic.select();
                onSelect(i);
              }}
            />
          ))}
        </View>
      ) : null}
      <View style={styles.labels}>
        {data.map((d, i) => (
          <Text
            key={d.label + i}
            style={[styles.axis, { color: selected === i ? theme.text : theme.textSecondary, fontWeight: selected === i ? '800' : '600' }]}>
            {d.label}
          </Text>
        ))}
      </View>
    </View>
  );
}

/** Line chart with an optional shaded "normal range" band behind it. */
export function LineChart({
  values,
  color,
  band,
  height = 120,
  min,
  max,
}: {
  values: (number | undefined)[];
  color: string;
  band?: (readonly [number, number] | undefined)[];
  height?: number;
  min?: number;
  max?: number;
}) {
  const theme = useTheme();
  const defined = values.filter((v): v is number => v !== undefined);
  const bandValues = (band ?? []).flatMap((b) => (b ? [b[0], b[1]] : []));
  const lo = min ?? Math.min(...defined, ...bandValues);
  const hi = max ?? Math.max(...defined, ...bandValues);
  const span = hi - lo || 1;

  return (
    <Sized height={height}>
      {(width) => {
        const x = (i: number) => (values.length <= 1 ? 0 : (i / (values.length - 1)) * width);
        const y = (v: number) => height - 6 - ((v - lo) / span) * (height - 12);
        let path = '';
        values.forEach((v, i) => {
          if (v === undefined) return;
          path += `${path && values[i - 1] !== undefined ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
        });
        let bandPath = '';
        if (band) {
          const top = band.map((b, i) => (b ? `${x(i).toFixed(1)},${y(b[1]).toFixed(1)}` : undefined)).filter(Boolean);
          const bottom = band
            .map((b, i) => (b ? `${x(i).toFixed(1)},${y(b[0]).toFixed(1)}` : undefined))
            .filter(Boolean)
            .reverse();
          if (top.length > 1) bandPath = `M${top.join('L')}L${bottom.join('L')}Z`;
        }
        const last = values.length - 1;
        return (
          <Svg width={width} height={height}>
            {bandPath ? <Path d={bandPath} fill={color} opacity={0.12} /> : null}
            <Line x1={0} x2={width} y1={height - 1} y2={height - 1} stroke={theme.border} strokeWidth={1} />
            <Path d={path} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
            {values[last] !== undefined ? <Rect x={x(last) - 4} y={y(values[last]!) - 4} width={8} height={8} rx={4} fill={color} /> : null}
          </Svg>
        );
      }}
    </Sized>
  );
}

const STAGE_ROW: Record<SleepSegment['stage'], number> = { awake: 0, rem: 1, light: 2, asleep: 2, inBed: 2, deep: 3 };
const STAGE_NAME: Record<SleepSegment['stage'], string> = {
  awake: 'Awake',
  rem: 'REM sleep',
  light: 'Light sleep',
  asleep: 'Asleep',
  inBed: 'In bed',
  deep: 'Deep sleep',
};
/** Points the finger can land on across the night (about one per 3 minutes for an 8-hour night). */
const HYPNO_STEPS = 160;

/**
 * Sleep stages across the night, the way a sleep lab draws them. Drag across
 * it to read the time and stage at any moment of the night.
 */
export function Hypnogram({ night }: { night: Night }) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const { gesture, index } = useScrub(HYPNO_STEPS + 1, width, HYPNO_STEPS);
  const height = 128;
  const rowH = height / 4;
  const color: Record<SleepSegment['stage'], string> = {
    awake: theme.stage.awake,
    rem: theme.stage.rem,
    light: theme.stage.light,
    asleep: theme.stage.light,
    inBed: theme.track,
    deep: theme.stage.deep,
  };
  const fmt = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const span = night.end - night.start || 1;
  const at = night.start + (span * index) / HYPNO_STEPS;
  // Gaps between segments are time awake.
  const atStage = night.segments.find((s) => s.stage !== 'inBed' && at >= s.start && at < s.end)?.stage ?? 'awake';
  const scrubbing = index < HYPNO_STEPS;

  return (
    <View>
      <Text style={[styles.readout, { color: theme.text }]} accessibilityLiveRegion="polite">
        {scrubbing ? (
          <>
            <Text style={{ color: color[atStage] }}>● </Text>
            {STAGE_NAME[atStage]} at {fmt(at)}
          </>
        ) : (
          `${fmt(night.start)} – ${fmt(night.end)}`
        )}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ height, justifyContent: 'space-around' }}>
          {['Awake', 'REM', 'Light', 'Deep'].map((l) => (
            <Text key={l} style={[styles.axis, { color: theme.textSecondary, textAlign: 'right' }]}>
              {l}
            </Text>
          ))}
        </View>
        <View style={{ flex: 1 }}>
          <GestureDetector gesture={gesture}>
            <View
              style={{ height }}
              onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
              accessible
              accessibilityRole="adjustable"
              accessibilityLabel={`Sleep stages from ${fmt(night.start)} to ${fmt(night.end)}`}>
              {width > 0 ? (
                <Svg width={width} height={height}>
                  {[0, 1, 2, 3].map((r) => (
                    <Line key={r} x1={0} x2={width} y1={(r + 0.5) * rowH} y2={(r + 0.5) * rowH} stroke={theme.border} strokeWidth={1} />
                  ))}
                  {night.segments
                    .filter((s) => s.stage !== 'inBed')
                    .map((s, i) => {
                      const x = ((s.start - night.start) / span) * width;
                      const w = Math.max(1.5, ((s.end - s.start) / span) * width);
                      const row = STAGE_ROW[s.stage];
                      return <Rect key={i} x={x} y={row * rowH + 6} width={w} height={rowH - 12} rx={3} fill={color[s.stage]} />;
                    })}
                  {scrubbing ? (
                    <Line x1={(index / HYPNO_STEPS) * width} x2={(index / HYPNO_STEPS) * width} y1={0} y2={height} stroke={theme.text} strokeWidth={1.5} opacity={0.6} />
                  ) : null}
                </Svg>
              ) : null}
            </View>
          </GestureDetector>
          <View style={styles.labels}>
            <Text style={[styles.axis, { color: theme.textSecondary }]}>{fmt(night.start)}</Text>
            <Text style={[styles.axis, { color: theme.textSecondary }]}>{fmt(night.end)}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

/** One thin strip per 15 minutes of the waking day, coloured by stress level. */
export function StressStrip({ blocks }: { blocks: StressBlock[] }) {
  const theme = useTheme();
  const colors: Record<StressBlock['level'], string> = {
    none: 'transparent',
    rest: theme.track,
    low: `${theme.stress}55`,
    medium: `${theme.stress}AA`,
    high: theme.stress,
    active: theme.strain,
  };
  return (
    <Sized height={36}>
      {(width) => {
        const w = width / Math.max(1, blocks.length);
        return (
          <Svg width={width} height={36}>
            {blocks.map((b, i) => (
              <Rect key={b.start} x={i * w} y={0} width={Math.max(1, w - 1)} height={36} rx={1.5} fill={colors[b.level]} />
            ))}
          </Svg>
        );
      }}
    </Sized>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  const theme = useTheme();
  return (
    <View style={styles.legend}>
      {items.map((i) => (
        <View key={i.label} style={styles.legendItem}>
          <View style={[styles.dot, { backgroundColor: i.color }]} />
          <Text style={[styles.axis, { color: theme.textSecondary }]}>{i.label}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  hitRow: { flexDirection: 'row', bottom: 18 },
  readout: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  axis: { fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
