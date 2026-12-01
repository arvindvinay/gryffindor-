import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { Fonts } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

interface RingProps {
  /** 0–1 share of the ring to fill. */
  progress: number;
  color: string;
  label: string;
  /** Big number in the middle, already formatted. */
  value: string;
  unit?: string;
  size?: number;
  stroke?: number;
}

/**
 * A score ring. It fills once when the value changes: the reveal explains
 * that a new score has arrived. Reduce Motion skips straight to the end.
 * The fill is an SVG prop driven from the UI thread, so it never waits on JS.
 */
export function Ring({ progress, color, label, value, unit, size = 104, stroke = 10 }: RingProps) {
  const theme = useTheme();
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const fill = useSharedValue(0);

  useEffect(() => {
    fill.set(
      withTiming(Math.max(0, Math.min(1, progress)), {
        duration: 550,
        easing: EASE_OUT,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }, [progress, fill]);

  const animatedProps = useAnimatedProps(() => ({
    strokeDashoffset: circumference * (1 - fill.get()),
  }));

  return (
    <View
      style={styles.wrap}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${label} ${value}${unit ?? ''}`}>
      <View style={{ width: size, height: size }}>
        <Svg width={size} height={size} style={{ transform: [{ rotate: '-90deg' }] }}>
          <Circle cx={size / 2} cy={size / 2} r={radius} stroke={theme.track} strokeWidth={stroke} fill="none" />
          <AnimatedCircle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            animatedProps={animatedProps}
          />
        </Svg>
        <View style={[StyleSheet.absoluteFill, styles.center]}>
          <Text style={[styles.value, { color: theme.text, fontSize: size * 0.28 }]}>
            {value}
            {unit ? <Text style={[styles.unit, { color: theme.textSecondary }]}>{unit}</Text> : null}
          </Text>
        </View>
      </View>
      <Text style={[styles.label, { color: theme.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 8 },
  center: { alignItems: 'center', justifyContent: 'center' },
  value: { fontFamily: Fonts?.rounded, fontWeight: '700', fontVariant: ['tabular-nums'] },
  unit: { fontSize: 13, fontWeight: '600' },
  label: { fontSize: 13, fontWeight: '600', letterSpacing: 0.2 },
});
