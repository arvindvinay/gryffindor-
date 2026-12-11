import { useState } from 'react';
import { useCompetingGestures, usePanGesture, useTapGesture } from 'react-native-gesture-handler';
import { useAnimatedReaction, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/lib/haptics';

/**
 * Drag (or tap) across a chart to pick one of `count` evenly spaced points.
 *
 * The picked point is tracked in a shared value on the UI thread; React only
 * re-renders when it changes to a different point, not on every frame.
 * Horizontal drags only: a vertical movement fails the gesture so the page
 * can still scroll. `inset` is the padding the chart leaves at each end.
 */
export function useScrub(count: number, width: number, initial: number, inset = 0) {
  const [index, setIndex] = useState(initial);
  const picked = useSharedValue(initial);

  const toIndex = (px: number) => {
    'worklet';
    const usable = width - 2 * inset;
    if (count <= 1 || usable <= 0) return 0;
    return Math.max(0, Math.min(count - 1, Math.round(((px - inset) / usable) * (count - 1))));
  };

  const pan = usePanGesture({
    activeOffsetX: [-6, 6],
    failOffsetY: [-12, 12],
    onActivate: (e) => {
      'worklet';
      picked.set(toIndex(e.x));
    },
    onUpdate: (e) => {
      'worklet';
      picked.set(toIndex(e.x));
    },
  });
  const tap = useTapGesture({
    onActivate: (e) => {
      'worklet';
      picked.set(toIndex(e.x));
    },
  });
  const gesture = useCompetingGestures(pan, tap);

  // Cross to the RN runtime only when the picked point changes.
  useAnimatedReaction(
    () => picked.get(),
    (now, before) => {
      if (before !== null && now !== before) {
        scheduleOnRN(setIndex, now);
        scheduleOnRN(haptic.select);
      }
    },
  );

  const select = (i: number) => {
    picked.set(i);
    setIndex(i);
  };

  return { gesture, index: Math.min(index, Math.max(0, count - 1)), select };
}
