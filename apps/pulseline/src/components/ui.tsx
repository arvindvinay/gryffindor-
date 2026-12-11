import type { ReactNode } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BottomTabInset, Fonts, MaxContentWidth, Radius, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

/** Scrollable page with safe-area padding and a readable maximum width. */
export function Screen({ children, refreshControl }: { children: ReactNode; refreshControl?: React.ReactElement }) {
  const theme = useTheme();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
      <ScrollView
        refreshControl={refreshControl as never}
        contentContainerStyle={styles.scroll}
        contentInsetAdjustmentBehavior="automatic">
        <View style={styles.column}>{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.card, borderColor: theme.border }, style]}>{children}</View>;
}

/**
 * A pressable card. Press feedback is a 0.97 scale on press-in (120 ms
 * ease-out), so the touch registers before the finger lifts.
 */
export function PressableCard({
  children,
  style,
  ...props
}: PressableProps & { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const theme = useTheme();
  const press = usePressFeedback(theme.card, theme.cardPressed);
  return (
    <Pressable
      {...props}
      hitSlop={6}
      onPressIn={(e) => {
        press.onPressIn();
        props.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        press.onPressOut();
        props.onPressOut?.(e);
      }}>
      <Animated.View style={[styles.card, { borderColor: theme.border }, press.style, style]}>{children}</Animated.View>
    </Pressable>
  );
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

/**
 * Press feedback: scale to 0.97 (and tint) on press-in over 120 ms ease-out,
 * so the touch registers before the finger lifts. Runs on the UI thread;
 * React never re-renders during the press.
 */
function usePressFeedback(rest: string, pressedColor: string) {
  const pressed = useSharedValue(0);
  const animate = (to: number) =>
    pressed.set(withTiming(to, { duration: 120, easing: EASE_OUT, reduceMotion: ReduceMotion.System }));
  const style = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(pressed.get(), [0, 1], [rest, pressedColor]),
    transform: [{ scale: 1 - 0.03 * pressed.get() }],
  }));
  return { style, onPressIn: () => animate(1), onPressOut: () => animate(0) };
}

/** Wraps anything (a ring, a tile) so it shrinks slightly on press and opens something on tap. */
export function Tappable({
  children,
  onPress,
  label,
  hint,
  style,
}: {
  children: ReactNode;
  onPress: () => void;
  label: string;
  hint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const press = usePressFeedback('transparent', 'transparent');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      hitSlop={4}
      style={style}>
      <Animated.View style={press.style}>{children}</Animated.View>
    </Pressable>
  );
}

export function Title({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  return <Text style={[styles.title, { color: theme.text }, style]}>{children}</Text>;
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.section, { color: theme.text }]}>{children}</Text>
      {right}
    </View>
  );
}

export function Muted({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  return <Text style={[styles.muted, { color: theme.textSecondary }, style]}>{children}</Text>;
}

export function Body({ children, style }: { children: ReactNode; style?: StyleProp<TextStyle> }) {
  const theme = useTheme();
  return <Text style={[styles.body, { color: theme.text }, style]}>{children}</Text>;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary';
}) {
  const theme = useTheme();
  const primary = kind === 'primary';
  const background = primary ? theme.accent : theme.track;
  const press = usePressFeedback(background, background);
  return (
    <Pressable accessibilityRole="button" onPress={onPress} onPressIn={press.onPressIn} onPressOut={press.onPressOut} hitSlop={6}>
      <Animated.View style={[styles.button, press.style]}>
        <Text style={[styles.buttonText, { color: primary ? '#FFFFFF' : theme.text }]}>{label}</Text>
      </Animated.View>
    </Pressable>
  );
}

/** A small label/value pair, e.g. "HRV · 58 ms". */
export function Stat({
  label,
  value,
  unit,
  note,
  tone,
  onPress,
}: {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  tone?: 'good' | 'bad' | 'neutral';
  /** Makes the tile tappable, e.g. to open its detail sheet. */
  onPress?: () => void;
}) {
  const theme = useTheme();
  const noteColor =
    tone === 'good' ? theme.recovery.high : tone === 'bad' ? theme.recovery.low : theme.textSecondary;
  const body = (
    <View style={onPress ? undefined : styles.stat} accessible={!onPress} accessibilityLabel={`${label} ${value} ${unit ?? ''}. ${note ?? ''}`}>
      <Text style={[styles.statLabel, { color: theme.textSecondary }]}>{label}</Text>
      <Text style={[styles.statValue, { color: theme.text }]}>
        {value}
        {unit ? <Text style={[styles.statUnit, { color: theme.textSecondary }]}> {unit}</Text> : null}
      </Text>
      {note ? <Text style={[styles.statNote, { color: noteColor }]}>{note}</Text> : null}
    </View>
  );
  if (!onPress) return body;
  return (
    <Tappable onPress={onPress} label={`${label} ${value} ${unit ?? ''}. ${note ?? ''}`} hint="Shows details and trend" style={styles.stat}>
      {body}
    </Tappable>
  );
}

/** Horizontal progress bar with an optional target band. */
export function Bar({
  value,
  max,
  color,
  band,
  height = 8,
}: {
  value: number;
  max: number;
  color: string;
  band?: [number, number];
  height?: number;
}) {
  const theme = useTheme();
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%` as const;
  return (
    <View style={[styles.barTrack, { backgroundColor: theme.track, height, borderRadius: height }]}>
      {band ? (
        <View
          style={[
            styles.barBand,
            { left: pct(band[0]), width: pct(band[1] - band[0]), borderColor: color, borderRadius: height },
          ]}
        />
      ) : null}
      <View style={{ width: pct(value), height, borderRadius: height, backgroundColor: color }} />
    </View>
  );
}

export const styles = StyleSheet.create({
  scroll: { paddingHorizontal: Spacing.four, paddingBottom: BottomTabInset + Spacing.six },
  column: { width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center', gap: Spacing.four, paddingTop: Spacing.three },
  card: { borderRadius: Radius.card, borderWidth: StyleSheet.hairlineWidth, padding: Spacing.four, gap: Spacing.three },
  title: { fontSize: 30, fontWeight: '800', fontFamily: Fonts?.rounded, letterSpacing: -0.5 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  section: { fontSize: 17, fontWeight: '700' },
  muted: { fontSize: 14, lineHeight: 20 },
  body: { fontSize: 15, lineHeight: 22 },
  button: { borderRadius: Radius.pill, paddingVertical: 14, paddingHorizontal: 20, alignItems: 'center', minHeight: 48, justifyContent: 'center' },
  buttonText: { fontSize: 16, fontWeight: '700' },
  stat: { flexBasis: '30%', flexGrow: 1, gap: 2, minWidth: 96 },
  statLabel: { fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  statValue: { fontSize: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statUnit: { fontSize: 13, fontWeight: '600' },
  statNote: { fontSize: 12, fontWeight: '600' },
  barTrack: { width: '100%', overflow: 'hidden', position: 'relative' },
  barBand: { position: 'absolute', top: 0, bottom: 0, borderWidth: 2, opacity: 0.9 },
});
