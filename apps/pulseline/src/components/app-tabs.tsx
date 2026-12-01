import { NativeTabs } from 'expo-router/native-tabs';

import { useTheme } from '@/hooks/use-theme';

/**
 * The platform's own tab bar (UITabBar / Material bottom navigation).
 * Switching tabs doesn't animate: tabs are peers, and people switch dozens
 * of times a day.
 */
export default function AppTabs() {
  const theme = useTheme();
  return (
    <NativeTabs backgroundColor={theme.background} indicatorColor={theme.track} labelStyle={{ selected: { color: theme.text } }}>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="heart.circle.fill" md="favorite" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="sleep">
        <NativeTabs.Trigger.Label>Sleep</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="moon.zzz.fill" md="bedtime" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="strain">
        <NativeTabs.Trigger.Label>Strain</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="flame.fill" md="local_fire_department" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="trends">
        <NativeTabs.Trigger.Label>Trends</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="chart.xyaxis.line" md="monitoring" />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf="gearshape.fill" md="settings" />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
