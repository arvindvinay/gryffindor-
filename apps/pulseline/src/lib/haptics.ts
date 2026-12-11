import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * One haptic per meaningful event, fired in the same frame as the visual it
 * belongs to. Never the only feedback: many people turn haptics off, and
 * most Android phones barely have them. No-ops on web.
 */
const enabled = Platform.OS === 'ios' || Platform.OS === 'android';

export const haptic = {
  /** A value stepped: day changed, slider detent, segment picked. */
  select() {
    if (enabled) Haptics.selectionAsync().catch(() => {});
  },
  /** Something committed: a check-in saved, a sheet opened from a tap. */
  light() {
    if (enabled) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  },
  success() {
    if (enabled) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  },
};
