import { Tabs, TabList, TabSlot, TabTrigger, type TabTriggerSlotProps } from 'expo-router/ui';
import { Pressable, StyleSheet, Text, View, type PressableProps } from 'react-native';

import { MaxContentWidth } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

const TABS = [
  { name: 'index', href: '/', label: 'Today', icon: '♥' },
  { name: 'sleep', href: '/sleep', label: 'Sleep', icon: '☾' },
  { name: 'strain', href: '/strain', label: 'Strain', icon: '▲' },
  { name: 'trends', href: '/trends', label: 'Trends', icon: '∿' },
  { name: 'settings', href: '/settings', label: 'Settings', icon: '⚙' },
] as const;

/** Web preview: a bottom tab bar like the phone app's. */
export default function AppTabs() {
  const theme = useTheme();
  return (
    <Tabs>
      <TabSlot style={{ height: '100%' }} />
      <TabList asChild>
        {/* TabList asChild spreads its style into ours, so pass one flat object, not an array. */}
        <View style={StyleSheet.flatten([styles.bar, { backgroundColor: theme.card, borderColor: theme.border }])}>
          <View style={styles.inner}>
            {TABS.map((t) => (
              <TabTrigger key={t.name} name={t.name} href={t.href} asChild>
                <TabButton icon={t.icon}>{t.label}</TabButton>
              </TabTrigger>
            ))}
          </View>
        </View>
      </TabList>
    </Tabs>
  );
}

function TabButton({ children, isFocused, icon, ...props }: TabTriggerSlotProps & { icon: string }) {
  const theme = useTheme();
  const color = isFocused ? theme.accent : theme.textSecondary;
  return (
    <Pressable {...(props as PressableProps)} accessibilityRole="tab" accessibilityState={{ selected: !!isFocused }} style={styles.tab}>
      <Text style={[styles.icon, { color }]}>{icon}</Text>
      <Text style={[styles.label, { color }]}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingBottom: 'env(safe-area-inset-bottom, 0px)' as never,
  },
  inner: { flexDirection: 'row', width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 8, gap: 2, minHeight: 56, justifyContent: 'center' },
  icon: { fontSize: 18, lineHeight: 22 },
  label: { fontSize: 11, fontWeight: '700' },
});
