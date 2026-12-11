import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReactNode } from 'react';

import { DayStrip } from '@/components/day-strip';
import { Body, Button, Card, Muted, Title } from '@/components/ui';
import { haptic } from '@/lib/haptics';
import { dayTitle } from '@/lib/format';
import { useHealthData } from '@/state/health-data';
import { useTheme } from '@/hooks/use-theme';

const STORE_NAME = Platform.OS === 'ios' ? 'Apple Health' : Platform.OS === 'android' ? 'Health Connect' : 'your health data';

/**
 * Shown instead of a screen until there is data: asks to connect the health
 * store, explains when it's missing, or shows progress and errors.
 */
export function DataGate({ children }: { children: ReactNode }) {
  const { status, error, connect, connectGoogle, refresh, updateSettings, reports, deviceAvailable, google } = useHealthData();
  const theme = useTheme();

  // Keep showing the last results while a refresh runs; the pull-to-refresh spinner shows progress.
  if (status === 'ready' || (status === 'loading' && reports.length > 0)) return <>{children}</>;
  if (status === 'starting' || status === 'loading') {
    return (
      <Card style={styles.center}>
        <ActivityIndicator color={theme.accent} />
        <Muted>Reading the last 90 days…</Muted>
      </Card>
    );
  }
  if (status === 'needs-connect') {
    return (
      <Card>
        <Title style={{ fontSize: 24 }}>Connect your health data</Title>
        <Body>
          Pulseline reads your sleep, heart rate, HRV and workouts to work out how recovered you are each morning and how hard to
          train. Connect {deviceAvailable ? `${STORE_NAME}, Google Health, or both` : 'Google Health'}.
        </Body>
        {deviceAvailable ? <Button label={`Connect ${STORE_NAME}`} onPress={connect} /> : null}
        {google.configured ? (
          <>
            <Button kind={deviceAvailable ? 'secondary' : 'primary'} label="Connect Google Health" onPress={connectGoogle} />
            <Muted>
              Google Health holds data from Fitbit, Pixel Watch and the Google Health app. It’s read from Google with your
              permission; {STORE_NAME} data never leaves this phone.
            </Muted>
          </>
        ) : (
          <Muted>Your health data is read and scored on this phone. Nothing is uploaded.</Muted>
        )}
        <Button kind="secondary" label="Try it with demo data" onPress={() => updateSettings({ useDemo: true })} />
      </Card>
    );
  }
  if (status === 'unavailable') {
    return (
      <Card>
        <Title style={{ fontSize: 24 }}>{STORE_NAME} isn’t available</Title>
        <Body>
          {Platform.OS === 'android'
            ? 'Install or update Health Connect from the Play Store (it is built into Android 14 and later), then come back.'
            : 'This device has no health store.'}
        </Body>
        <Button label="Use demo data" onPress={() => updateSettings({ useDemo: true })} />
      </Card>
    );
  }
  return (
    <Card>
      <Title style={{ fontSize: 24 }}>Couldn’t read your data</Title>
      <Muted>{error}</Muted>
      <Button label="Try again" onPress={refresh} />
    </Card>
  );
}

/** Title row with the selected day and arrows to step through history. */
export function DayHeader({ eyebrow }: { eyebrow: string }) {
  const { day, daysBack, setDaysBack, reports, sourceLabel } = useHealthData();
  const theme = useTheme();
  const canBack = daysBack < reports.length - 1;
  const canForward = daysBack > 0;
  const step = (d: number) => {
    haptic.select();
    setDaysBack(daysBack + d);
  };
  return (
    <View style={{ gap: 10 }}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.eyebrow, { color: theme.textSecondary }]}>
            {eyebrow} · {sourceLabel}
          </Text>
          <Title>{day ? dayTitle(day, daysBack) : 'Today'}</Title>
        </View>
        <Arrow label="‹" hint="Previous day" disabled={!canBack} onPress={() => step(1)} />
        <Arrow label="›" hint="Next day" disabled={!canForward} onPress={() => step(-1)} />
      </View>
      {reports.length > 1 ? <DayStrip /> : null}
    </View>
  );
}

function Arrow({ label, hint, disabled, onPress }: { label: string; hint: string; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.arrow,
        { backgroundColor: pressed ? theme.cardPressed : theme.card, borderColor: theme.border, opacity: disabled ? 0.35 : 1 },
      ]}>
      <Text style={[styles.arrowText, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', paddingVertical: 32 },
  header: { flexDirection: 'row', alignItems: 'flex-end', gap: 8 },
  eyebrow: { fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8 },
  arrow: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  arrowText: { fontSize: 24, fontWeight: '500', marginTop: -2 },
});
