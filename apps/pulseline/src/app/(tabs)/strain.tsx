import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { BarChart } from '@/components/charts';
import { SwipeDays } from '@/components/day-strip';
import { DataGate, DayHeader } from '@/components/gate';
import { Ring } from '@/components/ring';
import { Tappable, Bar, Body, Card, Muted, Screen, SectionTitle, Stat } from '@/components/ui';
import { ZONES } from '@/engine/strain';
import { useTheme } from '@/hooks/use-theme';
import { LOAD_TEXT, round, shortDay } from '@/lib/format';
import { haptic } from '@/lib/haptics';
import { useHealthData } from '@/state/health-data';

export default function StrainScreen() {
  return (
    <Screen>
      <DayHeader eyebrow="Strain" />
      <DataGate>
        <StrainContent />
      </DataGate>
    </Screen>
  );
}

function StrainContent() {
  const { day, reports, daysBack, setDaysBack } = useHealthData();
  const theme = useTheme();
  if (!day) return null;
  const { strain, strainTarget, load } = day;
  const twoWeeks = reports.slice(0, reports.length - daysBack).slice(-14);
  const openSheet = () => {
    haptic.light();
    router.push({ pathname: '/metric/[key]', params: { key: 'strain' } });
  };
  const zoneMax = Math.max(30, ...strain.zoneMinutes);
  const zoneColors = ['#9AA5B1', '#5BC0F8', '#2FD28A', '#F5C04A', '#F2545B'];

  return (
    <SwipeDays>
      <Card>
        <View style={styles.top}>
          <Tappable label={`Strain ${round(strain.score)}`} hint="Shows where it came from and your trend" onPress={openSheet}>
            <Ring label="Strain" value={round(strain.score)} progress={strain.score / 100} color={theme.strain} size={120} />
          </Tappable>
          <View style={styles.topStats}>
            <Stat label="Target" value={`${strainTarget.low}–${strainTarget.high}`} />
            <Stat label="From workouts" value={`${strain.trimp > 0 ? Math.round((strain.workoutTrimp / strain.trimp) * 100) : 0}%`} />
            <Stat label="Active kcal" value={day.activeKcal.toLocaleString()} />
          </View>
        </View>
        <Muted>
          Strain counts every minute your heart works above 30% of its range, weighting hard minutes far more than easy ones. The
          scale is logarithmic: going from 70 to 80 takes much more than 20 to 30.
        </Muted>
      </Card>

      <Card>
        <SectionTitle>Heart-rate zones</SectionTitle>
        {ZONES.map((z, i) => (
          <View key={z.key} style={{ gap: 6 }}>
            <View style={styles.between}>
              <Muted style={{ color: theme.text, fontWeight: '600' }}>
                {z.label} · {Math.round(z.from * 100)}%+ of reserve
              </Muted>
              <Muted>{Math.round(strain.zoneMinutes[i])} min</Muted>
            </View>
            <Bar value={strain.zoneMinutes[i]} max={zoneMax} color={zoneColors[i]} />
          </View>
        ))}
      </Card>

      <Card>
        <SectionTitle right={<Muted>{load.ratio === undefined ? '' : `ratio ${load.ratio.toFixed(2)}`}</Muted>}>Training load</SectionTitle>
        <Body style={{ fontWeight: '700' }}>{LOAD_TEXT[load.status].label}</Body>
        {load.ratio !== undefined ? (
          <Bar value={load.ratio} max={2} color={load.status === 'optimal' ? theme.recovery.high : theme.recovery.moderate} band={[0.8, 1.3]} height={12} />
        ) : null}
        <Muted>{LOAD_TEXT[load.status].detail}</Muted>
        <Muted>
          Last 7 days averaged {Math.round(load.acute)} load a day against {Math.round(load.chronic)} over 6 weeks. The outlined band
          (0.8–1.3) is where fitness builds safely.
        </Muted>
      </Card>

      <Card>
        <SectionTitle>Last 14 days</SectionTitle>
        <BarChart
          max={100}
          color={theme.strain}
          data={twoWeeks.map((r) => ({ label: shortDay(r.dayStart), value: r.strain.score }))}
          selected={twoWeeks.length - 1}
          onSelect={(i) => setDaysBack(daysBack + (twoWeeks.length - 1 - i))}
        />
        <Muted style={{ fontSize: 12 }}>Tap a day to open it.</Muted>
      </Card>
    </SwipeDays>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'center', gap: 20 },
  topStats: { flex: 1, gap: 12 },
  between: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
});
