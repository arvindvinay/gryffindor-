import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useTheme } from '@/hooks/use-theme';
import { recoveryColor } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useHealthData } from '@/state/health-data';

const DAYS = 14;

/**
 * The last two weeks as tappable days, each with a dot in that morning's
 * recovery colour, so a bad patch is visible at a glance. Tapping a day
 * selects it on every tab.
 */
export function DayStrip() {
  const { reports, daysBack, setDaysBack } = useHealthData();
  const theme = useTheme();
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const days = reports.slice(-DAYS);

  // Keep the newest day in view.
  useEffect(() => {
    scroller.current?.scrollToEnd({ animated: false });
  }, [days.length]);

  return (
    <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {days.map((r, i) => {
        const back = days.length - 1 - i;
        const selected = back === daysBack;
        const date = new Date(r.dayStart);
        return (
          <Pressable
            key={r.date}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={`${date.toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long' })}, recovery ${r.recovery?.score ?? 'unknown'}`}
            onPress={() => {
              if (back === daysBack) return;
              haptic.select();
              setDaysBack(back);
            }}
            style={({ pressed }) => [
              styles.day,
              { backgroundColor: selected ? theme.text : pressed ? theme.cardPressed : 'transparent' },
            ]}>
            <Text style={[styles.weekday, { color: selected ? theme.background : theme.textSecondary }]}>
              {date.toLocaleDateString([], { weekday: 'narrow' })}
            </Text>
            <Text style={[styles.num, { color: selected ? theme.background : theme.text }]}>{date.getDate()}</Text>
            <View style={[styles.dot, { backgroundColor: recoveryColor(theme, r.recovery?.calibrating ? undefined : r.recovery?.score) }]} />
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/**
 * Swipe the content right for the previous day, left for the next. The page
 * follows the finger with resistance, then springs back as the day changes.
 * Vertical movement cancels it, so scrolling the page still works.
 */
export function SwipeDays({ children }: { children: ReactNode }) {
  const { daysBack, setDaysBack, reports } = useHealthData();
  const reduced = useReducedMotion();
  const dx = useSharedValue(0);
  const maxBack = reports.length - 1;

  const change = (direction: 1 | -1) => {
    const next = daysBack + direction;
    if (next < 0 || next > maxBack) return;
    haptic.select();
    setDaysBack(next);
  };

  const pan = usePanGesture({
    activeOffsetX: [-24, 24],
    failOffsetY: [-12, 12],
    onUpdate: (e) => {
      'worklet';
      // Rubber-band: the content moves a third as far as the finger.
      dx.set(e.translationX * 0.33);
    },
    onDeactivate: (e) => {
      'worklet';
      const flung = Math.abs(e.velocityX) > 600;
      if (e.translationX > 70 || (flung && e.velocityX > 0)) scheduleOnRN(change, 1);
      else if (e.translationX < -70 || (flung && e.velocityX < 0)) scheduleOnRN(change, -1);
      dx.set(withSpring(0, { duration: 400, dampingRatio: 0.8, velocity: e.velocityX * 0.33 }));
    },
  });

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: reduced ? 0 : dx.get() }] }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={[{ gap: 16 }, style]}>{children}</Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  row: { gap: 4, paddingVertical: 2 },
  day: { width: 42, paddingVertical: 8, borderRadius: 14, alignItems: 'center', gap: 3 },
  weekday: { fontSize: 11, fontWeight: '700' },
  num: { fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
