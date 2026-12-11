import { Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';

import { Body, Button, Card, Muted, Screen, SectionTitle, Title } from '@/components/ui';
import { sourceRank } from '@/engine/sources';
import type { Profile } from '@/health/types';
import { useTheme } from '@/hooks/use-theme';
import { useHealthData } from '@/state/health-data';

export default function SettingsScreen() {
  const { source, sourceLabel, settings, sources, updateSettings, connect, updatedAt, status, google, connectGoogle, disconnectGoogle } =
    useHealthData();
  const theme = useTheme();
  const profile = settings.profile;
  const setProfile = (patch: Partial<Profile>) => updateSettings({ profile: { ...profile, ...patch } });

  // Show every known source in its current priority order.
  const ordered = [...sources].sort(
    (a, b) => sourceRank(a, profile.sourcePriority) - sourceRank(b, profile.sourcePriority) || a.localeCompare(b),
  );
  const move = (index: number, delta: number) => {
    const next = [...ordered];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    setProfile({ sourcePriority: next });
  };

  const storeName = Platform.OS === 'ios' ? 'Apple Health' : Platform.OS === 'android' ? 'Health Connect' : undefined;

  return (
    <Screen>
      <Title>Settings</Title>

      <Card>
        <SectionTitle>Data source</SectionTitle>
        <Body>
          Reading from <Text style={{ fontWeight: '700' }}>{sourceLabel}</Text>
          {status === 'ready' && updatedAt ? `, updated ${new Date(updatedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}.
        </Body>
        {storeName ? (
          <>
            <Row label="Use demo data" hint="Generated data for trying the app out">
              <Switch value={settings.useDemo} onValueChange={(useDemo) => updateSettings({ useDemo })} />
            </Row>
            {!settings.useDemo ? <Button kind="secondary" label={`Re-check ${storeName} permissions`} onPress={connect} /> : null}
            {!settings.useDemo && source.openSettings ? (
              <Button kind="secondary" label={`Open ${storeName}`} onPress={() => source.openSettings?.()} />
            ) : null}
          </>
        ) : (
          <Muted>The web preview always uses demo data. Install the app on an iPhone or Android phone to read real data.</Muted>
        )}
      </Card>

      {google.configured ? (
        <Card>
          <SectionTitle right={<Muted>{google.connected ? 'Connected' : 'Not connected'}</Muted>}>Google Health</SectionTitle>
          <Muted>
            Reads Fitbit, Pixel Watch and Google Health app data from your Google account through the Google Health API. Use it
            alongside {storeName ?? 'your phone’s health store'}; duplicates are resolved by the source priority below.
          </Muted>
          {google.connected ? (
            <>
              {google.account ? <Body>Signed in as {google.account}</Body> : null}
              {google.skipped.length ? (
                <Muted>Not available for this account: {google.skipped.join(', ')}.</Muted>
              ) : null}
              <Button kind="secondary" label="Disconnect Google Health" onPress={disconnectGoogle} />
            </>
          ) : (
            <Button label="Connect Google Health" onPress={connectGoogle} />
          )}
        </Card>
      ) : null}

      <Card>
        <SectionTitle>Source priority</SectionTitle>
        <Muted>
          When two devices record the same night or workout, the higher one wins, so nothing is counted twice. Steps and calories
          use whichever source counted the most.
        </Muted>
        {ordered.length === 0 ? <Muted>No sources yet.</Muted> : null}
        {ordered.map((s, i) => (
          <View key={s} style={[styles.sourceRow, { borderColor: theme.border }]}>
            <Text style={[styles.rank, { color: theme.textSecondary }]}>{i + 1}</Text>
            <Text style={[styles.sourceName, { color: theme.text }]} numberOfLines={1}>
              {s}
            </Text>
            <Small label="↑" hint={`Move ${s} up`} disabled={i === 0} onPress={() => move(i, -1)} />
            <Small label="↓" hint={`Move ${s} down`} disabled={i === ordered.length - 1} onPress={() => move(i, 1)} />
          </View>
        ))}
      </Card>

      <Card>
        <SectionTitle>About you</SectionTitle>
        <Muted>Age sets your estimated maximum heart rate; sex adjusts how strain weights effort.</Muted>
        <Row label="Age">
          <Stepper value={profile.age} suffix=" yrs" onChange={(age) => setProfile({ age: Math.max(13, Math.min(100, age)) })} />
        </Row>
        <Row label="Sex">
          <Segmented
            value={profile.sex}
            options={[
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
              { value: 'unspecified', label: 'Other' },
            ]}
            onChange={(sex) => setProfile({ sex })}
          />
        </Row>
        <Row label="Base sleep need">
          <Stepper
            value={profile.baseSleepNeedHours}
            step={0.25}
            suffix=" h"
            onChange={(h) => setProfile({ baseSleepNeedHours: Math.max(5, Math.min(11, h)) })}
          />
        </Row>
      </Card>

      <Card>
        <SectionTitle>HRV method</SectionTitle>
        <Muted>
          RMSSD tracks short-term recovery and is what most research uses. Apple Watch stores SDNN; Pulseline calculates RMSSD from
          beat-to-beat data when it’s there and falls back to SDNN otherwise.
        </Muted>
        <Segmented
          value={settings.hrvMethod}
          options={[
            { value: 'rmssd', label: 'RMSSD' },
            { value: 'sdnn', label: 'SDNN' },
          ]}
          onChange={(hrvMethod) => updateSettings({ hrvMethod })}
        />
      </Card>

      <Card>
        <SectionTitle>Privacy</SectionTitle>
        <Muted>
          Everything is scored on this phone. Pulseline has no account and no server. Apple Health and Health Connect data never
          leave the phone; Google Health data is downloaded from Google to the phone, only if you connect it.
        </Muted>
        <Muted>Pulseline is a wellness app, not a medical device. Talk to a doctor about symptoms.</Muted>
      </Card>
    </Screen>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  const theme = useTheme();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowLabel, { color: theme.text }]}>{label}</Text>
        {hint ? <Muted style={{ fontSize: 12 }}>{hint}</Muted> : null}
      </View>
      {children}
    </View>
  );
}

function Small({ label, hint, disabled, onPress }: { label: string; hint: string; disabled?: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.small, { backgroundColor: pressed ? theme.cardPressed : theme.track, opacity: disabled ? 0.3 : 1 }]}>
      <Text style={[styles.smallText, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

function Stepper({ value, step = 1, suffix, onChange }: { value: number; step?: number; suffix?: string; onChange: (v: number) => void }) {
  const theme = useTheme();
  return (
    <View style={styles.stepper}>
      <Small label="−" hint="Decrease" onPress={() => onChange(value - step)} />
      <Text style={[styles.stepValue, { color: theme.text }]}>
        {value}
        {suffix}
      </Text>
      <Small label="+" hint="Increase" onPress={() => onChange(value + step)} />
    </View>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const theme = useTheme();
  return (
    <View style={[styles.segmented, { backgroundColor: theme.track }]} accessibilityRole="radiogroup">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(o.value)}
            style={[styles.segment, selected && { backgroundColor: theme.card }]}>
            <Text style={[styles.segmentText, { color: selected ? theme.text : theme.textSecondary }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  rowLabel: { fontSize: 15, fontWeight: '600' },
  sourceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
  rank: { width: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sourceName: { flex: 1, fontSize: 15, fontWeight: '600' },
  small: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  smallText: { fontSize: 18, fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  stepValue: { minWidth: 64, textAlign: 'center', fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  segmented: { flexDirection: 'row', borderRadius: 12, padding: 3 },
  segment: { paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, minHeight: 40, justifyContent: 'center', flexGrow: 1, alignItems: 'center' },
  segmentText: { fontSize: 14, fontWeight: '700' },
});
