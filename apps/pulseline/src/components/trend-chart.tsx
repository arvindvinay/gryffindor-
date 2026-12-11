import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { useScrub } from '@/components/scrub';
import { useTheme } from '@/hooks/use-theme';

interface TrendChartProps {
  values: (number | undefined)[];
  /** One label per value, e.g. "Tue 2 Dec", shown for the picked point. */
  labels: string[];
  color: string;
  /** Shaded "your normal" range per point. */
  band?: (readonly [number, number] | undefined)[];
  min?: number;
  max?: number;
  height?: number;
  format: (v: number) => string;
}

/**
 * A line chart you can read with your finger: drag across it (or tap) and
 * the value and date for that day appear above, with a cursor and dot on
 * the line. Defaults to the latest day.
 */
export function TrendChart({ values, labels, color, band, min, max, height = 132, format }: TrendChartProps) {
  const theme = useTheme();
  const [width, setWidth] = useState(0);
  const last = Math.max(0, values.length - 1);

  const defined = values.filter((v): v is number => v !== undefined);
  const bandValues = (band ?? []).flatMap((b) => (b ? [b[0], b[1]] : []));
  const lo = min ?? Math.min(...defined, ...bandValues);
  const hi = max ?? Math.max(...defined, ...bandValues);
  const span = hi - lo || 1;
  // Keep 6px clear at each end so the first and last dots aren't clipped.
  const inset = 6;
  const { gesture, index } = useScrub(values.length, width, last, inset);
  const px = (i: number) => (values.length <= 1 ? width / 2 : inset + (i / (values.length - 1)) * (width - 2 * inset));
  const py = (v: number) => height - 8 - ((v - lo) / span) * (height - 16);

  let path = '';
  values.forEach((v, i) => {
    if (v === undefined) return;
    path += `${path && values[i - 1] !== undefined ? 'L' : 'M'}${px(i).toFixed(1)},${py(v).toFixed(1)}`;
  });
  let bandPath = '';
  if (band) {
    const top = band.map((b, i) => (b ? `${px(i).toFixed(1)},${py(b[1]).toFixed(1)}` : undefined)).filter(Boolean);
    const bottom = band
      .map((b, i) => (b ? `${px(i).toFixed(1)},${py(b[0]).toFixed(1)}` : undefined))
      .filter(Boolean)
      .reverse();
    if (top.length > 1) bandPath = `M${top.join('L')}L${bottom.join('L')}Z`;
  }

  const picked = values[index];
  const normal = band?.[index];

  return (
    <View>
      <View style={styles.readout} accessibilityLiveRegion="polite">
        <Text style={[styles.value, { color: theme.text }]}>{picked === undefined ? '—' : format(picked)}</Text>
        <Text style={[styles.label, { color: theme.textSecondary }]}>
          {labels[index]}
          {normal ? ` · normal ${format(normal[0])}–${format(normal[1])}` : ''}
        </Text>
      </View>
      <GestureDetector gesture={gesture}>
        <View
          style={{ height }}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={`Chart. ${labels[index]}: ${picked === undefined ? 'no data' : format(picked)}`}>
          {width > 0 ? (
            <Svg width={width} height={height}>
              {bandPath ? <Path d={bandPath} fill={color} opacity={0.13} /> : null}
              <Line x1={0} x2={width} y1={height - 1} y2={height - 1} stroke={theme.border} strokeWidth={1} />
              <Path d={path} stroke={color} strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
              {picked !== undefined ? (
                <>
                  <Line x1={px(index)} x2={px(index)} y1={0} y2={height} stroke={color} strokeWidth={1.5} opacity={0.5} />
                  <Circle cx={px(index)} cy={py(picked)} r={5} fill={theme.card} stroke={color} strokeWidth={2.5} />
                </>
              ) : null}
            </Svg>
          ) : null}
        </View>
      </GestureDetector>
      <Text style={[styles.hint, { color: theme.textSecondary }]}>Drag across the chart to read any day</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  readout: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginBottom: 6, flexWrap: 'wrap' },
  value: { fontSize: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  label: { fontSize: 13, fontWeight: '600' },
  hint: { fontSize: 11, marginTop: 6 },
});
